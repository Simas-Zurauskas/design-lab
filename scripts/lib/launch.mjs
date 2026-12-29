// The pages for launch, Brand, Emails, Store listing and Website: what they are called, what the stores accept, which files
// an export writes. The compiler fills the pages from it (pieces.mjs), `yarn verify` checks them (check.mjs), `yarn export`
// writes the files (export.mjs). The limits are Apple's and Google's, read on 2026-12-29: developer.apple.com/help/app-store-connect
// (App information, Platform version information, Screenshot specifications), support.google.com/googleplay/android-developer
// (9859152, 9866151). Tests: test/launch.test.mjs, test/export.test.mjs.
import { elements, textOf } from '../links.mjs';
import { Refused } from './cli.mjs';

/** @typedef {{ file: string, px?: number, scale?: number, opaque?: boolean }} Picture px: its width whatever the element's; scale: times the element's */
/** @typedef {{ svg: boolean, ico: boolean, pictures: Picture[], size?: [number, number], square?: boolean }} Plan */
/** @typedef {{ name: string, limit: number, bytes?: boolean }} Field */

/** pages a product gets when they are made (`yarn new brand`). `unit`: what a screen on it is called; none: it has no count in the sidebar */
export const LAUNCH = [
  { side: 'brand', name: 'Brand', icon: 'stamp' },
  { side: 'emails', name: 'Emails', icon: 'mail', unit: 'email' },
  { side: 'store', name: 'Store listing', icon: 'store' },
  { side: 'website', name: 'Website', icon: 'globe', unit: 'page' },
];
export const isLaunch = (/** @type {string} */ side) => LAUNCH.some((p) => p.side === side);

/** the texts of a listing, in the order the store asks for them @type {Record<string, Record<string, Field>>} */
export const TEXTS = {
  'App Store': {
    name: { name: 'Name', limit: 30 },
    subtitle: { name: 'Subtitle', limit: 30 },
    promo: { name: 'Promotional text', limit: 170 },
    description: { name: 'Description', limit: 4000 },
    keywords: { name: 'Keywords', limit: 100, bytes: true },
  },
  'Google Play': {
    name: { name: 'Name', limit: 30 },
    short: { name: 'Short description', limit: 80 },
    description: { name: 'Full description', limit: 4000 },
  },
};

/** the pictures of a listing: drawn at the size a person sees, written at the size the store takes */
export const PICTURES = {
  iphone: { name: 'iPhone', w: 440, h: 956, scale: 3 },
  ipad: { name: 'iPad', w: 1032, h: 1376, scale: 2 },
  'play-phone': { name: 'Android phone', w: 360, h: 640, scale: 3 },
  'play-feature': { name: 'Google Play feature graphic', w: 1024, h: 500, scale: 1 },
};

const one = (/** @type {string} */ s) => s.replace(/\s+/g, ' ').trim();
/** a text as it is pasted into the store: paragraphs with an empty line between them */
const pasted = (/** @type {any} */ n) => {
  const paragraphs = (n.content ?? []).filter((/** @type {any} */ c) => c?.tag === 'p');
  return (paragraphs.length ? paragraphs.map((/** @type {any} */ p) => one(textOf(p.content))) : [one(textOf(n.content ?? []))]).join('\n\n');
};

/**
 * The texts of the stores on a page: `<dl data-lab-store="App Store"><div data-lab-text="name">…</div></dl>`.
 * @param {any[]} nodes the page, expanded
 */
export function storeTexts(nodes) {
  /** @type {string[]} */
  const problems = [];
  const stores = [...elements(nodes)]
    .map((e) => e.node)
    .filter((n) => n.attrs?.['data-lab-store'] !== undefined)
    .map((node) => {
      const store = node.attrs['data-lab-store'];
      const fields = TEXTS[store] ?? {};
      if (!TEXTS[store]) problems.push(`data-lab-store="${store}" is no store: there is ${Object.keys(TEXTS).join(', ')}`);
      const written = new Map(
        [...elements(node.content)].flatMap(({ node: n }) => (n.attrs?.['data-lab-text'] === undefined ? [] : [[n.attrs['data-lab-text'], n]])),
      );
      for (const key of written.keys())
        if (TEXTS[store] && !fields[key]) problems.push(`data-lab-text="${key}" is not asked for by ${store}: there is ${Object.keys(fields).join(', ')}`);
      const texts = Object.entries(fields).map(([key, { name, limit, bytes }]) => {
        const own = written.get(key);
        const text = own ? pasted(own) : '';
        const used = bytes ? Buffer.byteLength(text) : [...text].length;
        if (used > limit) problems.push(`data-lab-text="${key}": ${used} ${bytes ? 'bytes' : 'characters'}, ${store} takes ${limit}: ${used - limit} too many`);
        return { key, name, content: text ? own.content : null, used, limit, bytes: Boolean(bytes) };
      });
      return { node, texts };
    });
  return { stores, problems };
}

/** the locals of the mail window in a mail's file (_lab/kit/mail.html): who it is from, its subject, … @returns {Record<string, string> | null} */
export function mailOf(/** @type {string} */ html) {
  const locals = html.replace(/<!--[\s\S]*?-->/g, '').match(/<include\s+src="_lab\/kit\/mail\.html"\s*>([\s\S]*?)<\/include>/)?.[1];
  if (locals === undefined) return null;
  try {
    return JSON.parse(locals.replace(/\n/g, '') || '{}');
  } catch {
    return {}; // the include itself is reported
  }
}

const KINDS = ['svg', 'png@1,2,3', 'favicon', 'app-icon', 'og', 'store@3'];
/** the files one `data-export-as` asks for */
export function planOf(/** @type {string} */ name, /** @type {string} */ as) {
  /** @type {Plan} */
  const plan = { svg: false, ico: false, pictures: [] };
  const scaleOf = (/** @type {string} */ s) => {
    const scale = Number(s);
    return scale > 0 && scale <= 10 ? scale : refuse(`"${name}": a scale is more than 0 and at most 10, not ${scale}`);
  };
  for (const kind of as.trim().split(/\s+/)) {
    const scales = /^png(?:@(\d+(?:\.\d+)?(?:,\d+(?:\.\d+)?)*))?$/.exec(kind);
    const store = /^store@(\d+(?:\.\d+)?)$/.exec(kind);
    if (kind === 'svg') plan.svg = true;
    else if (scales) {
      for (const scale of (scales[1] ?? '1').split(',').map(scaleOf)) plan.pictures.push({ file: `${name}${scale === 1 ? '' : `@${scale}x`}.png`, scale });
    } else if (store) plan.pictures.push({ file: `${name}.png`, scale: scaleOf(store[1]), opaque: true });
    else if (kind === 'favicon') {
      plan.ico = plan.square = true;
      plan.pictures.push({ file: 'apple-touch-icon.png', px: 180, opaque: true }, { file: 'icon-192.png', px: 192 }, { file: 'icon-512.png', px: 512 });
    } else if (kind === 'app-icon') {
      plan.square = true;
      plan.pictures.push({ file: `${name}-1024.png`, px: 1024, opaque: true }, { file: `${name}-512.png`, px: 512 });
    } else if (kind === 'og') {
      plan.size = [1200, 630];
      plan.pictures.push({ file: `${name}.png`, scale: 1, opaque: true });
    } else refuse(`"${name}": there is no data-export-as="${kind}" — there is ${KINDS.join(', ')}`);
  }
  return plan;
}
/** @returns {never} */
function refuse(/** @type {string} */ message) {
  throw new Refused(message);
}
