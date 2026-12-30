// `yarn dev` — the lab at http://localhost:1234, following every edit. `--port <n>`; `--host`: also for other devices on
// the network (a phone), otherwise only this computer can open it.
// Nothing is built ahead: a page is compiled when a browser asks for it (scripts/lib/compile.mjs, the build's own compiler)
// and kept until one of its files changes, so a lab of thousands of screens starts as fast as an empty one. Nothing is
// written to disk either; `yarn build` can run beside it.
// After an edit only what it changed is touched: a page made of the edited file reloads — on a canvas, that one screen —
// and a stylesheet is swapped in place. The page at the top of a tab holds the one connection and passes the news on
// to the screens in it (lib/live.js). Every news has a number and every page the number of the last one it was made after:
// what was still loading when a news came asks for it. An edit of the lab's own scripts starts the server again (keep). Tests: test/dev.test.mjs.
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync, watch } from 'node:fs';
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { hostname } from 'node:os';
import { dirname, extname, join, posix, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { readArgs } from './lib/cli.mjs';
import { compiler, SCRIPT } from './lib/compile.mjs';
import { decode } from './lib/refs.mjs';
import { deviceOf } from './lib/screens.mjs';
import { TYPES } from './lib/types.mjs';

/** @typedef {import('./lib/compile.mjs').Page} Page */
/** @typedef {import('./lib/compile.mjs').Kind} Kind */
/** @typedef {{ page: Page, stamps: Map<string, number> }} Kept a compiled page, and the age of each file it was made of */

const INDEX = '/lab-index.js';
const PICTURES = '/.pictures';
/** when a file last became what it is, 0 when there is none (ctime: a file moved into place keeps its old mtime) */
const time = (/** @type {string} */ file) => statSync(file, { throwIfNoEntry: false })?.ctimeMs ?? 0;
const short = (/** @type {string} */ text) => createHash('sha256').update(text).digest('hex').slice(0, 8);
const esc = (/** @type {string} */ text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/**
 * @param {string} root the lab
 * @param {{ port?: number, host?: boolean, log?: (line: string) => void }} [options] port 0: any free one
 */
export async function serveLab(root, { port = 1234, host = false, log = console.log } = {}) {
  const lab = compiler(root);
  /** @type {Map<string, Kept>} */
  const pages = new Map();
  /** pages whose last answer was an error: any edit can mend them @type {Set<string>} */
  const failed = new Set();
  /** @typedef {{ n: number, pages: string[], styles: Record<string, string>, all: boolean }} News */
  /** @type {News[]} */
  const told = [];
  let last = 0;
  /** what was asked for, by `kind:path` @type {Map<string, Promise<import('./lib/compile.mjs').Made & { version: string }>>} */
  const made = new Map();
  /** the version of each stylesheet the browsers have @type {Map<string, string>} */
  const sent = new Map();
  /** @type {Promise<string> | null} */
  let index = null;
  /** said already, so a page that is asked for again does not repeat it @type {Map<string, string>} */
  const said = new Map();
  const say = (/** @type {string} */ about, /** @type {string[]} */ problems) => {
    const text = problems.map((p) => `✗ ${p}`).join('\n');
    if (text && said.get(about) !== text) log(text);
    said.set(about, text);
  };

  /** a page, compiled again only when one of its files is another than it was: an edit the watcher missed counts too */
  const pageAt = (/** @type {string} */ path) => {
    const kept = pages.get(path);
    if (kept && [...kept.stamps].every(([file, at]) => time(file) === at)) return kept.page;
    if (kept) lab.forget();
    const page = lab.page(path);
    pages.set(path, { page, stamps: new Map([...page.files, ...page.devices.keys()].map((file) => [file, time(file)])) });
    return page;
  };
  const make = (/** @type {Kind} */ kind, /** @type {string} */ path) => {
    const key = `${kind}:${path}`;
    if (!made.has(key))
      made.set(
        key,
        (async () => {
          const file = kind === 'css' ? await lab.style(path) : await lab.script(path, kind === 'module');
          say(key, file.problems);
          return { ...file, version: short(file.code) };
        })(),
      );
    return /** @type {Promise<import('./lib/compile.mjs').Made & { version: string }>} */ (made.get(key));
  };

  // ------------------------------------------------------------------------------------------------ what a browser asks

  const html = async (/** @type {string} */ path) => {
    const n = last; // before anything is read
    try {
      const page = pageAt(path);
      failed.delete(path);
      say(path, page.problems);
      const text = await lab.finish(page, async (kind, file) => {
        const { version } = await make(kind, file);
        if (kind === 'css') sent.set(file, version);
        return { path: file, query: `?${kind === 'module' ? 'module&amp;' : ''}v=${version}` };
      });
      return { status: 200, text, n };
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      say(path, [`${path}: ${why}`]);
      failed.add(path);
      return { status: 500, text: notice(`${path} does not build`, why), n };
    }
  };
  const notice = (/** @type {string} */ title, /** @type {string} */ why) =>
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>` +
    '<style>body{margin:0;padding:32px 24px;font:16px/1.5 system-ui,sans-serif;color:#1f2937;background:#fff}h1{margin:0 0 8px;font-size:20px;line-height:1.3}p{margin:0;max-width:60ch;overflow-wrap:anywhere}</style>' +
    `</head><body><h1>${esc(title)}</h1><p>${esc(why)}</p></body></html>`;

  /** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
  const answer = async (req, res) => {
    const { pathname, searchParams, search } = new URL(req.url ?? '/', 'http://localhost');
    const send = (/** @type {number} */ status, /** @type {string} */ type, /** @type {string} */ body, cache = 'no-store') =>
      void res.writeHead(status, { 'content-type': TYPES[type], 'cache-control': cache }).end(body);
    const page = (/** @type {{ status: number, text: string, n: number }} */ { status, text, n }) =>
      send(
        status,
        '.html',
        text.replace(
          /<head\b[^>]*>|$/i,
          (head) =>
            `${head}<script data-lab-news="${n}" data-lab-pictures="${PICTURES}">${readFileSync(new URL('./lib/live.js', import.meta.url), 'utf8')}</script>`,
        ), // first: before any frame asks for it
      );

    if (pathname === INDEX) {
      res.setHeader('cross-origin-resource-policy', 'same-origin'); // a list of all designs: not for the script of another site
      return send(200, '.js', await (index ??= findIndex(root)));
    }
    if (pathname === PICTURES) return picture(searchParams, res);
    const path = decode(pathname.slice(1));
    const kind = lab.kindOf(path || '.');
    if (kind === 'folder') {
      if (path && !path.endsWith('/')) return void res.writeHead(307, { location: `${pathname}/${search}` }).end();
      const file = posix.join(path, 'index.html');
      if (lab.kindOf(file) === 'file') return page(await html(file));
    } else if (kind === 'file' && /\.html$/i.test(path)) return page(await html(path));
    else if (kind === 'file' && searchParams.has('v') && (/\.css$/i.test(path) || SCRIPT.test(path))) {
      const as = /\.css$/i.test(path) ? 'css' : searchParams.has('module') ? 'module' : 'js';
      const { code, version } = await make(as, path);
      return send(200, as === 'css' ? '.css' : '.js', code, version === searchParams.get('v') ? 'public, max-age=31536000, immutable' : 'no-store');
    } else if (kind === 'file') return file(req, res, join(lab.src, path));
    else if (lab.kindOf(`${path}.html`) === 'file') return page(await html(`${path}.html`)); // the address a hosted lab has
    page({ status: 404, text: notice('No such page', `${path} is not in src/.`), n: last });
  };

  /** @type {ReturnType<typeof import('./lib/pictures.mjs').pictures> | null} */
  let taken = null;
  /** a small picture of a screen, for a canvas zoomed out (lib/pictures.mjs) @param {URLSearchParams} about @param {import('node:http').ServerResponse} res */
  const picture = async (about, res) => {
    const of = (/** @type {string} */ name) => about.get(name) ?? '';
    const none = () => void res.writeHead(204, { 'cache-control': 'no-store' }).end();
    const url = URL.parse(of('page'), 'http://localhost');
    const [width, height] = ['w', 'h'].map((side) => Number(of(side)));
    if (url?.hostname !== 'localhost' || ![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 4000)) return none();
    const asked = decode(url.pathname.slice(1));
    const path = lab.kindOf(asked) === 'file' ? asked : `${asked}.html`;
    if (lab.kindOf(path) !== 'file' || !/\.html$/i.test(path)) return none();
    const [device, mode] = [of('device'), of('mode')];
    const name = (/** @type {unknown[]} */ parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
    const screen = name([path, url.search, width, height, device, mode]);
    const { pictures } = await import('./lib/pictures.mjs');
    taken ??= pictures(join(root, '.dev', 'pictures'), log);
    /** @type {Buffer | null} */
    let png;
    if (about.has('last')) png = taken.last(screen);
    else {
      const { status, text } = await html(path);
      if (status !== 200) return none();
      const version = name([text, [...pageAt(path).assets].map((file) => [file, time(join(lab.src, file))])]);
      const bare = `${url.search}${/[?&]bare\b/.test(url.search) ? '' : `${url.search ? '&' : '?'}bare`}`;
      const at = `http://localhost:${open}${url.pathname}${bare}`;
      png = await taken.get({ of: screen, version, url: at, width, height, device, mode }, () => !res.destroyed);
    }
    if (!png) return none();
    res.writeHead(200, { 'content-type': TYPES['.png'], 'cache-control': 'no-cache', 'cross-origin-resource-policy': 'same-origin' }).end(png);
  };

  /** a file as it is, or the part of it a video player asks for */
  const file = (/** @type {import('node:http').IncomingMessage} */ req, /** @type {import('node:http').ServerResponse} */ res, /** @type {string} */ path) => {
    const { size, mtimeMs } = statSync(path);
    const etag = `"${size.toString(36)}-${mtimeMs.toString(36)}"`;
    const head = {
      'content-type': TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
      etag,
      'accept-ranges': 'bytes',
    };
    if (req.headers['if-none-match'] === etag) return void res.writeHead(304, head).end();
    const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '') ?? [];
    if (!a && !b) {
      res.writeHead(200, { ...head, 'content-length': size });
      return void createReadStream(path)
        .on('error', () => res.destroy())
        .pipe(res);
    }
    const start = a ? Number(a) : Math.max(0, size - Number(b));
    const end = a && b ? Math.min(Number(b), size - 1) : size - 1;
    if (start > end) return void res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
    res.writeHead(206, { ...head, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}` });
    createReadStream(path, { start, end })
      .on('error', () => res.destroy())
      .pipe(res);
  };

  // ------------------------------------------------------------------------------------------------ what an edit changes

  /** the open tabs @type {Set<import('node:stream').Duplex>} */
  const tabs = new Set();
  /** @param {Set<string>} changed files, as absolute paths @returns {Promise<Omit<News, 'n'>>} */
  const follow = async (changed) => {
    lab.forget();
    index = null;
    // of a folder that was moved or removed, the system names the folder only
    const moved = [...changed].filter((f) => !statSync(f, { throwIfNoEntry: false })?.isFile()).map((f) => f + sep);
    const hit = (/** @type {string} */ f) => changed.has(f) || (moved.some((dir) => f.startsWith(dir)) && !existsSync(f));
    const hitIn = (/** @type {Set<string>} */ paths) => [...paths].some((p) => hit(join(lab.src, p)));
    const arrived = (/** @type {Set<string>} */ missing) => [...missing].some((p) => lab.kindOf(p));
    const reload = new Set();
    let all = false;
    const remake = [];
    for (const [key, was] of [...made]) {
      const { files, scans, assets, missing } = await was;
      if (key.startsWith('css:')) {
        const redrawn = hitIn(assets) || arrived(missing); // the same address, another picture
        all ||= redrawn;
        if (scans || redrawn || [...files].some(hit)) {
          made.delete(key);
          remake.push(key.slice(4));
        }
      } else if (scans || [...files].some(hit)) {
        made.delete(key);
        for (const [path, { page }] of pages) if (page.html.includes(`\0${key}\0`)) reload.add(path);
      }
    }
    for (const [path, { page }] of pages) {
      const redrawn = [...page.devices].some(([file, said]) => hit(file) && deviceChanged(path, file, said)); // of a screen it shows, a canvas has the device only
      if (redrawn || [...page.files].some(hit) || hitIn(page.assets) || arrived(page.missing) || !lab.holds(page)) reload.add(path);
    }
    for (const path of failed) reload.add(path);
    for (const file of changed) if (file.endsWith('.html')) reload.add(lab.from(file)); // also one that did not exist
    for (const path of reload) pages.delete(path); // one that was read while the file was being written has the old text under the new date
    /** @type {Record<string, string>} */
    const styles = {};
    for (const path of remake) {
      if (lab.kindOf(path) !== 'file') continue;
      const { version } = await make('css', path);
      if (sent.get(path) !== version) styles[path] = version;
      sent.set(path, version);
    }
    return { pages: [...reload], styles, all };
  };
  const deviceChanged = (/** @type {string} */ path, /** @type {string} */ file, /** @type {string} */ was) => {
    if (JSON.stringify((existsSync(file) && deviceOf(readFileSync(file, 'utf8'))) || {}) !== was) return true;
    pages.get(path)?.stamps.set(file, time(file));
    return false;
  };

  const started = performance.timeOrigin + performance.now(); // finer than Date.now(), as the age of a file is
  /** the age each edited file had when it was last followed: the system reports some edits twice, and late @type {Map<string, number>} */
  const followed = new Map();
  /** @type {Set<string>} */
  let edits = new Set();
  /** @type {NodeJS.Timeout | undefined} */
  let soon;
  let working = false;
  const flush = async () => {
    if (working) return;
    working = true;
    while (edits.size) {
      const changed = new Set(
        [...edits].filter((file) => {
          const at = time(file);
          const news = at !== followed.get(file) && (!at || at >= started);
          followed.set(file, at);
          return news;
        }),
      );
      edits = new Set();
      if (!changed.size) continue;
      const start = performance.now();
      try {
        const news = await follow(changed);
        told.push({ n: ++last, ...news });
        if (told.length > 500) told.shift();
        for (const tab of tabs) tab.write(frame(JSON.stringify(told.at(-1))));
        const names = [...changed].map(lab.from);
        log(`${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''} · ${Math.round(performance.now() - start)} ms`);
      } catch (e) {
        log(`✗ ${e instanceof Error ? e.message : e}`);
      }
    }
    working = false;
  };
  const watcher = watch(lab.src, { recursive: true }, (_, name) => {
    if (!name || /(?:^|[\\/])\.|~$/.test(name)) return; // .DS_Store, an editor's swap file
    edits.add(join(lab.src, name));
    clearTimeout(soon);
    soon = setTimeout(flush, 20); // an editor writes a file in more than one step
  });
  watcher.on('error', (e) => log(`✗ edits are not followed any more (${e.message}): restart yarn dev`));

  // ------------------------------------------------------------------------------------------------ the server

  /** asked by one of this computer's own addresses: another site can make its name lead here, and would read the designs */
  const ours = (/** @type {import('node:http').IncomingMessage} */ req) => {
    const name = URL.parse(`http://${req.headers.host}`)?.hostname.replace(/^\[|\]$/g, '') ?? '';
    return isIP(name) > 0 || name === 'localhost' || name.endsWith('.local') || name === hostname().toLowerCase();
  };
  const handler = (/** @type {import('node:http').IncomingMessage} */ req, /** @type {import('node:http').ServerResponse} */ res) => {
    if (!ours(req)) return void res.writeHead(403, { 'content-type': TYPES['.txt'] }).end('Open yarn dev by this computer’s address, not by another name.');
    return answer(req, res).catch((e) => {
      log(`✗ ${req.url}: ${e instanceof Error ? e.message : e}`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  };
  /** a tab connects (WebSocket: a browser keeps no more than six event streams to one address, over all its tabs) */
  const connect = (/** @type {import('node:http').IncomingMessage} */ req, /** @type {import('node:stream').Duplex} */ socket) => {
    const key = req.headers['sec-websocket-key'];
    const { origin, host: at } = req.headers;
    if (!key || !ours(req) || (origin && URL.parse(origin)?.host !== at)) return void socket.destroy(); // another site's page may not listen in
    const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    tabs.add(socket);
    // what it missed since it was made; when that is not known any more, everything
    const since = Number(new URL(req.url ?? '/', 'http://localhost').searchParams.get('since') ?? last);
    const missed = since > last || since < last - told.length ? [{ n: last, pages: [], styles: {}, all: true }] : told.filter((news) => news.n > since);
    for (const news of missed) socket.write(frame(JSON.stringify(news)));
    const gone = () => {
      tabs.delete(socket);
      socket.destroy();
    };
    socket.on('data', (d) => (d[0] & 15) === 8 && gone()); // the page closes; it says nothing else
    for (const event of ['close', 'end', 'error']) socket.on(event, gone);
  };

  const servers = [];
  const listen = async (/** @type {number} */ port) => {
    // this computer has two addresses, and localhost can mean either
    for (const address of host ? [undefined] : ['127.0.0.1', '::1']) {
      const server = createServer(handler).on('upgrade', connect);
      const taken = await new Promise((done) => {
        server.once('error', done);
        server.listen(port, address, () => done(null));
      });
      if (taken && address === '::1' && taken.code !== 'EADDRINUSE') continue; // a computer without IPv6
      if (taken) {
        for (const s of servers.splice(0)) s.close();
        if (taken.code === 'EADDRINUSE') return 0;
        throw taken;
      }
      servers.push(server);
      port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
    }
    return port;
  };
  let open = 0;
  for (let n = 0; n < 20 && !open; n++) open = await listen(port && port + n);
  if (!open) throw new Error(`the ports ${port} to ${port + 19} are all in use: yarn dev --port <another>`);

  return {
    url: `http://localhost:${open}`,
    port: open,
    close() {
      watcher.close();
      taken?.close();
      clearTimeout(soon);
      for (const tab of tabs) tab.destroy();
      for (const s of servers) {
        s.closeAllConnections();
        s.close();
      }
    },
  };
}

/** a text message as a WebSocket sends it */
function frame(/** @type {string} */ text) {
  const body = Buffer.from(text);
  const head = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.alloc(body.length < 65536 ? 4 : 10);
  if (head.length === 4) {
    head.set([0x81, 126]);
    head.writeUInt16BE(body.length, 2);
  } else if (head.length === 10) {
    head.set([0x81, 127]);
    head.writeBigUInt64BE(BigInt(body.length), 2);
  }
  return Buffer.concat([head, body]);
}

/** the find box's list, made beside the server: on a large lab it takes a while */
const findIndex = (/** @type {string} */ root) =>
  new Promise((/** @type {(js: string) => void} */ done) => {
    const worker = new Worker(new URL('./lib/find-index.mjs', import.meta.url), { workerData: { findIndex: root } });
    worker.on('message', done);
    worker.on('error', () => done('')); // Find then has this page only; what is wrong with the pages, they say themselves
  });

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = readArgs(import.meta.url, { options: { port: { type: 'string', short: 'p' }, host: { type: 'boolean' } } });
  if (values.port && !(/^\d+$/.test(values.port) && Number(values.port) < 65536)) {
    console.error(`✗ --port ${values.port}: a number up to 65535`);
    process.exit(2);
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  if (process.env.LAB_DEV_SERVER) {
    // the server itself, started by the lines below
    process.on('disconnect', () => process.exit());
    const { url, port } = await serveLab(root, { ...values, port: values.port ? Number(values.port) : undefined });
    process.send?.({ url, port });
  } else keep(root, process.argv.slice(2));
}

/** The server runs in a process of its own, so that an edit of the workbench's scripts, which are read once, starts it again: at the same
 *  address, and the open pages load again by themselves. One that does not start says why and waits for the next edit.
 * @param {string} root @param {string[]} args */
function keep(root, args) {
  /** @type {import('node:child_process').ChildProcess | undefined} */
  let server;
  let known = '';
  let edited = false;
  const start = () => {
    edited = false;
    server = fork(fileURLToPath(import.meta.url), args, { env: { ...process.env, LAB_DEV_SERVER: '1' } });
    server.on('message', (/** @type {{ url: string, port: number }} */ { url, port }) => {
      console.log(known ? 'The scripts of the lab changed: started again.' : `Design Lab: ${url}`);
      if (known !== url && known) console.log(`Design Lab: ${url}`);
      known = url;
      args = [...args.filter((a, i) => !/^(-p|--port)/.test(a) && !/^(-p|--port)$/.test(args[i - 1] ?? '')), '--port', String(port)];
    });
    server.on('exit', (code) => {
      server = undefined;
      if (edited) return start();
      if (!known) process.exit(code ?? 1);
      console.log('✗ The lab stopped. It starts again after the next edit of its scripts.');
    });
  };
  /** @type {NodeJS.Timeout | undefined} */
  let soon;
  const again = () => {
    clearTimeout(soon);
    soon = setTimeout(() => {
      edited = true;
      if (server) server.kill();
      else start();
    }, 300); // an editor, or an agent, changes several at once
  };
  watch(join(root, 'scripts'), { recursive: true }, again).on('error', () => {});
  // by its folder: an editor saves a file by putting a new one in its place, and a watch on the file itself stays with the old one
  watch(root, (_, name) => name === 'package.json' && again()).on('error', () => {});
  for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP'])) process.on(signal, () => process.exit());
  start();
}
