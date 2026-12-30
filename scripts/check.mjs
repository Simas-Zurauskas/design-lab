// SYSTEM — `yarn verify`: the design rules of AGENTS.md and the problems of `yarn links`, one line each, nothing when all
// is well:
//   src/hifi/screen-02.html:14  token  text-red-500 is not a theme token — theme.css has primary, ink, …
// `yarn verify <file or folder> …` looks at those files only (a run without files also finds what an edit broke elsewhere), `--json`
// prints the problems as data. It is not called `yarn check`: Yarn has a command of that name, and it always passes.
// Tailwind itself says what a class compiles to, through the stylesheet the build uses, so a colour from outside
// theme.css is found in whatever utility it sits. That call (__unstable__loadDesignSystem) can change in any release:
// package.json pins the version, and test/check.test.mjs fails when it no longer answers as expected here.
// An agent's edits go through scripts/check-hook.mjs, which calls check() for the edited file.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import postcss from 'postcss';
import { parser } from 'posthtml-parser';
import { readArgs } from './lib/cli.mjs';
import { FILLER } from './lib/filler.mjs';
import { inlineIcons } from './lib/icons.mjs';
import { __unstable__loadDesignSystem as loadDesignSystem } from 'tailwindcss';
import { BARE, BETWEEN, mapSrcset } from './lib/refs.mjs';
import { analyze, devicesProblem, elements } from './links.mjs';
import { isLaunch, mailOf, storeTexts } from './lib/launch.mjs';
import { isFeature, isGray, isScreenPage, PART_PAGES, SCREEN_PAGES, SCREENS_ON_A_PAGE, STEPS } from './lib/pieces.mjs';

const require = createRequire(import.meta.url);

/** @typedef {{ file: string, line: number, rule: string, what: string }} Problem — `line` 0: the file as a whole */

const read = (/** @type {string} */ path) => readFileSync(path, 'utf8');
const ROUND = '`yarn new round` and `yarn new variant` write this layout: start from them, or copy a section of another round';
const lineAt = (/** @type {string} */ text, /** @type {number} */ index) => {
  let line = 1;
  for (let i = text.indexOf('\n'); i >= 0 && i < index; i = text.indexOf('\n', i + 1)) line++;
  return line;
};
const escapeRe = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---- colours ----------------------------------------------------------------------------------------------------------

// a function call on a variable (rgb(from var(--color-ink) …), rgb(var(--x) / 50%)) reads a token, the others are values
const RAW = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\((?!\s*(?:from\s+)?var\()/i;
const NAMED = new RegExp(
  `(?<![\\w-])(?:${(
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral ' +
    'cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid ' +
    'darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick ' +
    'floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender ' +
    'lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen ' +
    'lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid ' +
    'mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy ' +
    'oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
    'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen ' +
    'steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'
  ).replaceAll(' ', '|')})(?![\\w(-])`,
  'i',
);
const COLOURED = /^(--.*|.*color|background.*|border.*|outline.*|fill|stroke|box-shadow|text-shadow|text-decoration.*|filter|backdrop-filter)$/i;
const GRAY = /^(gray-\d+|white|black)$/;

/**
 * The first colour in a CSS value that the medium does not allow, or null.
 * @param {string} property @param {string} value @param {'token' | 'gray'} medium @param {Set<string>} tokens
 */
function offColour(property, value, medium, tokens) {
  if (/^(-webkit-)?mask/i.test(property)) return null; // a mask reads how opaque a colour is, not its hue
  const plain = value.replace(/url\((?:"[^"]*"|'[^']*'|[^)]*)\)|"[^"]*"|'[^']*'/gi, ' ');
  for (const [, name] of plain.matchAll(/var\(\s*--color-([\w-]+)/g))
    if (medium === 'gray' ? !GRAY.test(name) : !tokens.has(name)) return `var(--color-${name})`;
  const raw = plain.match(RAW)?.[0];
  if (raw) return raw.endsWith('(') ? `${raw}…)` : raw;
  const named = COLOURED.test(property) ? plain.replace(/var\([^)]*\)/g, ' ').match(NAMED)?.[0] : undefined;
  return named && !(medium === 'gray' && /^(white|black|gr[ae]y)$/i.test(named)) ? named : null;
}

/**
 * The declarations of a stylesheet, a <style> block or a style attribute, block by block.
 * @param {string} css
 * @returns {{ property: string, value: string, index: number }[][]}
 */
export function cssBlocks(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')); // same length: an index stays true
  /** @type {{ property: string, value: string, index: number }[][]} */
  const blocks = [[]];
  const open = [blocks[0]];
  let from = 0;
  const statement = (/** @type {number} */ to) => {
    const part = text.slice(from, to);
    const index = from + part.search(/\S|$/);
    const [, property, value] = part.match(/^\s*(@apply(?=\s)|[\w-]+(?=\s*:))\s*:?([\s\S]*)$/) ?? [];
    if (property) open.at(-1)?.push({ property, value: value.trim(), index });
    from = to + 1;
  };
  for (const { 0: token, index } of text.matchAll(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\([^"')]*\)|[{};]/gi)) {
    if (token === ';') statement(index);
    else if (token === '{') {
      from = index + 1; // what stood before it is a selector
      open.push([]);
      blocks.push(/** @type {any} */ (open.at(-1)));
    } else if (token === '}') {
      statement(index);
      if (open.length > 1) open.pop();
    }
  }
  statement(text.length);
  return blocks;
}

// ---- parts and classes as written -------------------------------------------------------------------------------------

/** the text of every {{ … }}, condition, loop … in a part: the places that can read a local */
const expressionsIn = (/** @type {string} */ html) =>
  [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/\{\{([\s\S]*?)\}\}|\s(?:condition|loop|expression|with|n)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
    .map((m) => m[1] ?? m[2] ?? m[3])
    .join('\n');

/** the classes in a class attribute, including the ones a {{ … }} can add. A word glued to an expression is unfinished: left out */
export function classesIn(/** @type {string} */ value) {
  /** @type {string[]} */
  const added = [];
  const literal = value.replace(/\{\{([\s\S]*?)\}\}/g, (all, code, at) => {
    const glued = { before: /\S/.test(value[at - 1] ?? ' '), after: /\S/.test(value[at + all.length] ?? ' ') };
    for (const m of code.matchAll(/'([^']*)'|"([^"]*)"/g)) {
      const text = m[1] ?? m[2];
      const before = code.slice(0, m.index);
      const after = code.slice(m.index + m[0].length);
      if (/([=!]==?|\[)\s*$/.test(before) || /^\s*([=!]==?|\])/.test(after)) continue; // compared or used as a key, not a class
      const words = text.split(/\s+/).filter(Boolean);
      if ((glued.before || /\+\s*$/.test(before)) && !/^\s/.test(text)) words.shift();
      if ((glued.after || /^\s*\+/.test(after)) && !/\s$/.test(text)) words.pop();
      added.push(...words);
    }
    return '\u0001';
  });
  return [...new Set([...literal.split(/\s+/).filter((c) => c && !c.includes('\u0001')), ...added])];
}

const distance = (/** @type {string} */ a, /** @type {string} */ b) => {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};
/** `known` with the likely meant name first, cut to what fits a line */
export const list = (/** @type {Iterable<string>} */ known, /** @type {string} */ meant) => {
  const names = [...known].sort((a, b) => distance(a, meant) - distance(b, meant));
  return names.length > 8 ? `${names.slice(0, 8).join(', ')} …` : names.join(', ');
};

// the utilities that take their value from a token: with one of these in front, a name Tailwind does not know is a mistake.
// Any other unknown name may be the design's own hook
const FROM_TOKEN =
  /^-?(bg|text|border(-[trblxyse])?|divide|ring|ring-offset|inset-ring|outline|fill|stroke|from|via|to|decoration|shadow|inset-shadow|drop-shadow|text-shadow|accent|caret|placeholder|rounded(-[trblse]{1,2})?|font|leading|tracking|animate)-[a-z]/;

// ---- the check --------------------------------------------------------------------------------------------------------

const MAX_GUIDE = 20 * 1024; // bytes of AGENTS.md, and of CLAUDE.md, which loads it: every agent reads all of it, every session
const SCAFFOLD_LINE = '<include src="_lab/screen/chrome.html"></include>';

/**
 * @param {string} root the lab's folder
 * @param {{ only?: string[] | null }} [options] `only`: these files (absolute paths); whether a screen is on a canvas is left
 *   out then, it takes the whole lab to know
 * @returns {Promise<Problem[]>}
 */
export async function check(root, { only = null } = {}) {
  const src = join(root, 'src');
  const rel = (/** @type {string} */ path) => relative(src, path).split(sep).join('/');
  const everything = () =>
    readdirSync(src, { withFileTypes: true, recursive: true })
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name));
  const files = (only ?? everything()).filter((p) => /\.(html|css)$/.test(p) && !/^(_lab\/|index\.html$|\.\.)/.test(rel(p)));
  /** @type {Problem[]} */
  const problems = [];
  const report = (/** @type {string} */ path, /** @type {number} */ line, /** @type {string} */ rule, /** @type {string} */ what) =>
    problems.push({ file: relative(root, path).split(sep).join('/'), line, rule, what });

  // ---- Tailwind, reading the build's own stylesheet; the tokens are the colours defined on the way outside Tailwind
  /** @type {Set<string>} */
  const tokens = new Set();
  const tailwind = dirname(require.resolve('tailwindcss/package.json'));
  /** @type {string[]} */
  const sheets = [];
  const sheet = (/** @type {string} */ id, /** @type {string} */ base) => {
    if (/^(https?:)?\/\//.test(id)) return { path: id, base, content: '' };
    const path = id === 'tailwindcss' ? join(tailwind, 'index.css') : id.startsWith('.') ? resolve(base, id) : require.resolve(id);
    if (!existsSync(path)) {
      report(join(base, 'styles.css'), 0, 'include', `imports ${id}: no such file`);
      return { path, base, content: '' };
    }
    const content = read(path);
    if (!path.startsWith(tailwind)) {
      sheets.push(path);
      for (const [, name] of content.matchAll(/--color-([\w-]+)\s*:/g)) tokens.add(name);
    }
    return { path, base: dirname(path), content };
  };
  const entry = join(src, 'styles.css');
  let design;
  try {
    design = await loadDesignSystem(sheet(entry, src).content, {
      base: src,
      loadStylesheet: async (id, base) => sheet(id, base),
      loadModule: async (id, base) => {
        const path = id.startsWith('.') ? resolve(base, id) : require.resolve(id);
        return { path, base: dirname(path), module: (await import(pathToFileURL(path).href)).default };
      },
    });
  } catch (e) {
    // one stylesheet that cannot be read, and no class can be judged: that is the one problem to say. Tailwind does not name the file
    const [why] = (e instanceof Error ? e.message : String(e)).split('\n');
    for (const path of sheets) {
      try {
        postcss.parse(read(path));
      } catch (x) {
        const { line = 0, reason = why } = /** @type {import('postcss').CssSyntaxError} */ (x);
        report(path, line, 'css', `${reason} — no page has a style until this is mended`);
      }
    }
    if (!problems.length) {
      const name = why.match(/[`']([^`']+)[`']/)?.[1] ?? '';
      const path = sheets.find((p) => name && read(p).includes(name)) ?? entry;
      report(
        path,
        name && read(path).includes(name) ? lineAt(read(path), read(path).indexOf(name)) : 0,
        'css',
        `${why} — no page has a style until this is mended`,
      );
    }
    return problems;
  }
  /** @type {Map<string, string | null>} */
  const compiled = new Map();
  const cssOf = (/** @type {string} */ name) => {
    if (!compiled.has(name)) compiled.set(name, design.candidatesToCss([name])[0]);
    return compiled.get(name);
  };
  /** @type {Set<string> | undefined} */
  let written; // every class some stylesheet or <style> block of the project defines — read when the first unknown name turns up
  const isWritten = (/** @type {string} */ name) => {
    written ??= new Set(
      readdirSync(src, { recursive: true, encoding: 'utf8' })
        .filter((f) => /\.(css|html)$/.test(f))
        .flatMap((f) => (f.endsWith('.css') ? read(join(src, f)) : [...read(join(src, f)).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1])))
        .flatMap((css) => [...css.replace(/\/\*[\s\S]*?\*\//g, ' ').matchAll(/\.(-?[_a-z][\w-]*)/gi)].map((m) => m[1])),
    );
    return written.has(name);
  };

  // ---- which colours a file may use: hi-fi reads tokens, a wireframe is gray, the rest (rounds, the design system) is free
  const mediumOf = (/** @type {string} */ path) => {
    const p = rel(path);
    if (isFeature(p)) return isGray(p) ? 'gray' : /\/screen-|\/parts\/|\.css$/.test(p) ? 'token' : null;
    if (/^components\/hifi\/|^components\/index\.html$|^hifi\/(screen-[^/]*\.html$|.*\.css$)/.test(p)) return 'token';
    // a round of logos or splashes has colours of its own, as Explorations (logo-studio, splash-studio write them)
    if (/^(brand|emails|store|website)\/(?!(.*\/)?(round|splash|branding)\b|screen-s\d)/.test(p)) return 'token';
    if (/^components\/wf\/|^wireframes\/(screen-[^/]*\.html$|.*\.css$)/.test(p)) return 'gray';
    return null;
  };
  const advice = (/** @type {'token' | 'gray'} */ medium, /** @type {string} */ meant) =>
    medium === 'token' ? `is not a theme token — theme.css has ${list(tokens, meant)}` : 'is not gray — wireframes use gray-*, white and black only';

  /** a class: a mistake, a colour the medium does not allow, or null */
  const classProblem = (/** @type {string} */ name, /** @type {'token' | 'gray' | null} */ medium) => {
    const css = cssOf(name);
    const base = name.replace(/^(?:[^[\]:]|\[[^\]]*\])*:/, '').replace(/^!/, '');
    if (!css) {
      if (!/:/.test(name.replace(/\[[^\]]*\]/g, '')) && !FROM_TOKEN.test(base)) return null; // a hook
      if (isWritten(name)) return null;
      if (isWritten(base))
        return { rule: 'class', what: `${name} makes no CSS — ${base} is not a Tailwind class, so ${name.slice(0, -base.length)} does nothing on it` };
      const utility = base.match(FROM_TOKEN)?.[1];
      const near = utility && [...tokens].find((t) => distance(`${utility}-${t}`, base) <= Math.min(2, t.length / 3));
      return { rule: 'class', what: `${name} makes no CSS — no such token or utility${near ? `, did you mean ${utility}-${near}?` : ''}` };
    }
    if (!medium) return null;
    const used = [...css.matchAll(/var\(--color-([\w-]+)/g)].map((m) => m[1]).find((c) => (medium === 'gray' ? !GRAY.test(c) : !tokens.has(c)));
    const inside = [...name.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1].replace(/^[\w-]+:/, '').replaceAll('_', ' ')).join(' ');
    const typed = inside && !/^-?(mask|content|\[mask)/.test(base) && offColour('color', inside, medium, tokens);
    return used || typed ? { rule: medium, what: `${name} ${advice(medium, (used || base).replace(/-\d+$/, ''))}` } : null;
  };

  // ---- 1. each file as written
  /** @type {string[]} */
  const entries = JSON.parse(read(join(root, 'package.json'))).source ?? [];
  const built = entries.map(
    (glob) =>
      new RegExp(
        `^${glob
          .replace(/^(\.\/)?src\//, '')
          .split('*')
          .map(escapeRe)
          .join('[^/]*')}$`,
      ),
  );
  const checkCss = (
    /** @type {string} */ path,
    /** @type {string} */ css,
    /** @type {number} */ line,
    /** @type {(index: number) => 'token' | 'gray' | null} */ mediumAt,
  ) => {
    for (const block of cssBlocks(css)) {
      for (const { property, value, index } of block) {
        const medium = mediumAt(index);
        const at = line + lineAt(css, index) - 1;
        if (property === '@apply') {
          for (const name of value.split(/\s+/)) {
            const found = medium && classProblem(name, medium);
            if (found) report(path, at, found.rule, found.what);
          }
        } else if (medium && !value.includes('{{')) {
          const off = offColour(property, value, medium, tokens);
          if (off) report(path, at, medium, `${property}: ${off} ${advice(medium, off.replace(/^var\(--color-|-?\d*\)$/g, ''))}`);
        }
      }
      const timeline = block.find((d) => d.property === 'animation-timeline');
      const shorthand = block.find((d) => d.property === 'animation');
      if (timeline && shorthand)
        report(
          path,
          line + lineAt(css, shorthand.index) - 1,
          'timeline',
          'animation: next to animation-timeline is dropped by yarn dev — write animation-name, animation-timing-function … instead',
        );
    }
  };
  const known = new Set(files.map(rel));
  const isPart = (/** @type {string} */ part) => known.has(part) || existsSync(join(src, part)); // the set is the quick answer
  /** @type {Map<string, string>} */
  const localsRead = new Map();
  const unexpanded = new Set(); // files with an include already reported for shipping its template code
  const checkInclude = (/** @type {string} */ path, /** @type {any} */ node, /** @type {(needle?: string) => number} */ at) => {
    const part = node.attrs?.src;
    if (part?.includes('{{')) return; // chosen by a local
    if (!part || !isPart(part)) return void report(path, at(part), 'include', `${part ?? 'an include without src'}: no such file — the path starts at src/`);
    const body = (node.content ?? [])
      .filter((/** @type {unknown} */ c) => typeof c === 'string')
      .join('')
      .trim();
    const tag = node.content?.find((/** @type {any} */ c) => c?.tag)?.tag;
    if (tag) return void report(path, at(part), 'include', `a <${tag}> in the locals of ${part}: they are text only`);
    if (!localsRead.has(part)) localsRead.set(part, expressionsIn(read(join(src, part))));
    const code = localsRead.get(part) ?? '';
    if (!body) return;
    let locals;
    try {
      locals = JSON.parse(body.replace(/\n/g, ''));
    } catch (e) {
      if (body.includes('{{')) return; // filled in from the including part's own locals
      const why = e instanceof Error ? e.message.replace(/ in JSON.*| \(line.*/s, '') : '';
      unexpanded.add(path);
      return void report(path, at(), 'include', `the locals of ${part} are not JSON (${why}), so its {{ }} would show as text`);
    }
    if (part.startsWith('_lab/')) return;
    if (/\bthis\b(?!\s*(\?\.|\.|\[\s*['"]))/.test(code)) return; // hands its locals on as a whole
    // a word inside a string ('text-[22px]') is no local
    const names = code.replace(/\[\s*(['"])([\w$-]+)\1\s*\]/g, '.$2').replace(/'[^'\n]*'|"[^"\n]*"/g, "''");
    for (const key of Object.keys(locals)) {
      if (new RegExp(`(?<![\\w$])${escapeRe(key)}(?![\\w$])`).test(names)) {
        if (/class/i.test(key) && typeof locals[key] === 'string') checkClasses(path, locals[key], mediumOf(path), at);
        continue;
      }
      const has = new Set([...code.matchAll(/\bthis\.(\w+)/g)].map((m) => m[1]));
      report(path, at(`"${key}"`), 'include', `${part} has no local "${key}"${has.size ? ` — it reads ${list(has, key)}` : ''}`);
    }
  };
  const checkClasses = (
    /** @type {string} */ path,
    /** @type {string} */ value,
    /** @type {'token' | 'gray' | null} */ medium,
    /** @type {(needle?: string) => number} */ at,
  ) => {
    for (const name of classesIn(value)) {
      const found = classProblem(name, medium);
      if (found) report(path, at(name), found.rule, found.what);
    }
  };

  for (const path of files.filter((p) => p.endsWith('.css'))) {
    const text = read(path);
    // styles.css holds the wireframe kit's recipes and, around them, the rules of the content on the theme
    const devices = rel(path) === 'theme.css' && text.replace(/\/\*[\s\S]*?\*\//g, (m) => ' '.repeat(m.length)).match(/--devices\s*:([^;}]*)/);
    const off = devices && devicesProblem(devices[1]);
    if (off) report(path, lineAt(text, devices.index ?? 0), 'device', `--devices: ${off}`);
    const kit = path === entry ? [text.indexOf('/* ==== wireframes'), text.indexOf('/* ==== end wireframes')] : [0, 0];
    checkCss(path, text, 1, (i) => (path === entry ? (i > kit[0] && i < kit[1] ? 'gray' : 'token') : mediumOf(path)));
  }
  for (const path of files.filter((p) => p.endsWith('.html'))) {
    const text = read(path);
    const medium = mediumOf(path);
    const starts = [0];
    for (const m of text.matchAll(/\n/g)) starts.push(m.index + 1);
    const isKit = /^wireframes\//.test(rel(path)) || medium === 'gray';
    if (/<html[\s>]/i.test(text) && !built.some((entry) => entry.test(rel(path))))
      report(path, 0, 'build', 'never built — a page is index.html, round-*.html or screen-*.html');

    for (const { node, ancestors } of elements(parser(text, { sourceLocations: true }))) {
      const a = node.attrs ?? {};
      const { start, end } = node.location;
      const from = starts[start.line - 1] + start.column - 1;
      const at = (/** @type {string | undefined} */ needle = undefined) => {
        const i = needle ? text.indexOf(needle, from) : -1;
        return i >= 0 && i < starts[end.line - 1] + end.column ? lineAt(text, i) : start.line;
      };
      if (node.tag === 'include') checkInclude(path, node, at);
      if (node.tag === 'script') {
        const store = /\b(localStorage|sessionStorage|indexedDB)\b/.exec((node.content ?? []).join(''))?.[1];
        if (!isKit && store && 'data-lab-script' in a)
          report(path, at(store), 'script', `${store} is shared by every frame and outlives ↺ — keep it with Lab.state.set('name', value) (rule 3)`);
        if (isKit) report(path, at(), 'script', 'a wireframe holds no <script> — use a link, aria-pressed or role="radio" (rule 3)');
        else if (!('data-lab-script' in a))
          report(
            path,
            at(),
            'script',
            'a <script> in a design — use a link, aria-pressed or role="radio" (rule 3); a script on purpose is marked <script data-lab-script>',
          );
      }
      for (const name of Object.keys(a))
        if (/^on[a-z]+$/.test(name))
          report(path, at(`${name}=`), 'script', `${name}="…" is a script in a design — use a link, aria-pressed or role="radio" (rule 3)`);
      if (a.role === 'radiogroup' && !a['aria-label'] && !a['aria-labelledby'])
        report(path, at('radiogroup'), 'name', 'a radiogroup with no name — add aria-label="…", what is being chosen (rule 3)');
      if (/(^|\s)lab-board(\s|$)/.test(a.class ?? '') && !/(^|\s)w-|\{\{/.test(a.class) && !/(^|[;\s])width\s*:/.test(a.style ?? ''))
        report(path, at('lab-board'), 'board', 'a board with no width — add one, w-[896px]: nothing else sizes it (rule 5)');
      if ([node, ...ancestors].some((n) => /(^|\s)lab-board(\s|$)/.test(n.attrs?.class ?? '')))
        for (const name of classesIn(a.class ?? ''))
          if (/^((max-)?(sm|md|lg|xl|2xl)|(min|max)-\[[^\]]*\]):/.test(name))
            report(path, at(name), 'board', `${name}: the window does not size a board, so no viewport breakpoint in it (rule 5)`);
      if (a.class) checkClasses(path, a.class, medium, at);
      if (node.tag === 'style') checkCss(path, (node.content ?? []).join(''), at(), () => medium);
      if (typeof a.style === 'string') checkCss(path, a.style, at('style='), () => medium);
      if (medium && !ancestors.some((n) => /^(mask|clippath)$/i.test(n.tag)))
        for (const name of ['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color', 'color']) {
          const off = typeof a[name] === 'string' && !a[name].includes('{{') && offColour(name, a[name], medium, tokens);
          if (off)
            report(path, at(`${name}=`), medium, `${name}="${a[name]}" ${advice(medium, off)}${medium === 'token' ? '; use a class, or currentColor' : ''}`);
        }
    }
  }

  // ---- 2. each page as the build expands it, and the link map's problems
  /** @type {Map<string, string[]>} */
  const partsOf = new Map();
  /** a page and every part in it, the page first */
  const sources = (/** @type {string} */ path, /** @type {Set<string>} */ seen = new Set()) => {
    if (seen.has(path) || !existsSync(path)) return seen;
    seen.add(path);
    if (!partsOf.has(path))
      partsOf.set(
        path,
        [...read(path).matchAll(/<include\s[^>]*?src="([^"{]+)"/g)].map((m) => join(src, m[1])),
      );
    for (const part of partsOf.get(path) ?? []) sources(part, seen);
    return seen;
  };
  /** where a piece of an expanded page stands in the sources: the page if it has it, else the part that does */
  const locate = (/** @type {string} */ path, /** @type {string | null | undefined} */ needle) => {
    if (needle)
      for (const file of sources(path)) {
        const text = read(file).replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '));
        const i = text.indexOf(needle);
        if (i >= 0) return { file, line: lineAt(text, i) };
      }
    return { file: path, line: 0 };
  };
  const reportAt = (/** @type {string} */ path, /** @type {string | null | undefined} */ needle, /** @type {string} */ rule, /** @type {string} */ what) => {
    const { file, line } = locate(path, needle);
    report(file, line, rule, what);
  };
  /** @type {Map<string, string | null>} */
  const iconErrors = new Map();
  const iconError = (/** @type {string} */ name) => {
    if (!iconErrors.has(name)) {
      try {
        inlineIcons([{ tag: 'i', attrs: { 'data-lucide': name } }]);
        iconErrors.set(name, null);
      } catch (e) {
        iconErrors.set(name, e instanceof Error ? e.message.split(';')[0] : String(e));
      }
    }
    return iconErrors.get(name);
  };
  /** the pictures, videos and sounds a tag loads from the lab */
  const picturesOf = (/** @type {any} */ node) => {
    if (!/^(img|source|video|audio)$/.test(node.tag ?? '')) return [];
    /** @type {string[]} */
    const urls = [];
    const keep = (/** @type {string} */ url) => (urls.push(url.trim()), url);
    for (const url of [node.attrs?.src, node.attrs?.poster]) if (url) keep(url);
    if (node.attrs?.srcset) mapSrcset(node.attrs.srcset, keep);
    return urls.filter((url) => url && !/^([a-z][\w+.-]*:|\/\/|#)|\{\{/i.test(url));
  };
  const isThere = (/** @type {string} */ page, /** @type {string} */ url) => {
    const [file] = url.split(/[?#]/);
    let name = file;
    try {
      name = decodeURI(file);
    } catch {
      // a stray %: the name as written
    }
    return existsSync(name.startsWith('/') ? join(src, name) : join(dirname(page), name));
  };
  /** template code that would ship as text */
  const leftover = (/** @type {string} */ path, /** @type {any} */ node) => {
    const own = [
      node.tag,
      ...Object.entries(node.attrs ?? {}).flat(),
      ...(node.content ?? []).filter((/** @type {unknown} */ c) => typeof c === 'string' && !c.startsWith('<!')),
    ];
    const code = own.find((s) => typeof s === 'string' && s.includes('{{'));
    const tag = /^(each|if|elseif|else|switch)$/.test(node.tag ?? '');
    if (!code && !tag) return;
    const needle = tag ? `<${node.tag}` : (code.match(/\{\{.*/)?.[0] ?? '{{');
    const between = Object.keys(node.attrs ?? {}).some((k) => k.includes('{{'));
    const why = between ? BETWEEN : BARE;
    reportAt(path, needle, 'template', `raw template code in the page — ${why}`);
  };

  /** a page that only opens another one */
  const sendsOn = (/** @type {{ node: any }[]} */ all) => all.some(({ node }) => node.attrs?.['http-equiv']?.toLowerCase() === 'refresh');
  const hasClass = (/** @type {any} */ node, /** @type {string} */ name) => (node.attrs?.class ?? '').split(/\s+/).includes(name);
  /** @typedef {{ node: any, ancestors: any[] }[]} All */
  const holds = (/** @type {All} */ all, /** @type {any} */ block, /** @type {string} */ name) =>
    all.some(({ node, ancestors }) => hasClass(node, name) && ancestors.includes(block));
  /** every standard page but Explorations has the shared layout: a first card, then sections with a head @returns {boolean} */
  const sharedLayout = (/** @type {string} */ path, /** @type {All} */ all) => {
    const START = '`yarn new package`, `yarn new feature` and `yarn new component` write this layout';
    const body = all.find(({ node }) => hasClass(node, 'lab-sheet-body'))?.node;
    if (!body || !hasClass(body, 'rd-page')) {
      report(path, 0, 'layout', `not on the shared layout, .lab-sheet-body.rd-page — ${START}`);
      return false;
    }
    const blocks = all.filter(({ node, ancestors }) => hasClass(node, 'lab-sheet-section') && ancestors.includes(body)).map(({ node }) => node);
    if (!blocks[0] || !holds(all, blocks[0], 'rd-over'))
      reportAt(path, 'lab-sheet-section', 'layout', `the first section says what the page is, .rd-over — ${START}`);
    for (const block of blocks)
      if (holds(all, block, 'lab-screen') && !(hasClass(block, 'rd-dir') && holds(all, block, 'rd-head')))
        reportAt(path, block.attrs.id ? `id="${block.attrs.id}"` : 'lab-sheet-section', 'layout', `a row of screens is a .rd-dir with a .rd-head — ${START}`);
    return true;
  };
  /** Components, the wireframe Kit and a feature's page: a section for every part of its folder */
  const partsPage = (/** @type {string} */ path, /** @type {All} */ all, /** @type {string} */ folder) => {
    const under = (/** @type {any} */ block, /** @type {string} */ name) => holds(all, block, name);
    const shown = new Set();
    for (const { node } of all) {
      const part = node.attrs?.['data-lab-part'];
      if (part === undefined) continue;
      shown.add(part);
      if (!isPart(part)) reportAt(path, `"${part}"`, 'part', `${part}: no such file — the path starts at src/`);
      if (!under(node, 'kt-rule')) reportAt(path, `"${part}"`, 'part', `${part} has no rule — <p class="kt-rule">, when to use it, in one line`);
      if (!under(node, 'kt-spec')) reportAt(path, `"${part}"`, 'part', `${part} shows no state — a figure.kt-spec for each`);
    }
    const there = existsSync(join(src, folder)) ? readdirSync(join(src, folder)).filter((f) => f.endsWith('.html')) : [];
    for (const f of there)
      if (!shown.has(`${folder}/${f}`))
        report(path, 0, 'part', `${folder}/${f} is not shown — add its <section data-lab-part>; yarn new component writes both`);
    if (!isFeature(rel(path))) return;
    const steps = all.find(({ node }) => 'data-lab-steps' in (node.attrs ?? {}))?.node.attrs['data-lab-steps'];
    if (!STEPS.includes(steps))
      reportAt(path, 'data-lab-steps', 'step', `${steps === undefined ? 'no step' : `"${steps}" is no step`} — data-lab-steps is one of ${STEPS.join(', ')}`);
  };

  /** a round page has the one layout (_lab/sheet/round.css): the overview, then each direction with its head */
  const roundLayout = (/** @type {string} */ path, /** @type {All} */ all) => {
    const has = hasClass;
    const body = all.find(({ node }) => has(node, 'lab-sheet-body'))?.node;
    if (!body) return;
    if (!has(body, 'rd-page')) reportAt(path, 'lab-sheet-body', 'round', `without class rd-page the round is not laid out — ${ROUND}`);
    const blocks = all.filter(({ node, ancestors }) => has(node, 'lab-sheet-section') && ancestors.includes(body)).map(({ node }) => node);
    blocks.forEach((block, i) => {
      const near = block.attrs.id ? `id="${block.attrs.id}"` : 'lab-sheet-section';
      const shows = (/** @type {string} */ name) => holds(all, block, name);
      if (i === 0 && !shows('rd-over')) reportAt(path, near, 'round', `the first section is the overview, .rd-over — ${ROUND}`);
      if (!has(block, 'rd-sec')) reportAt(path, near, 'round', `a section of a round is .lab-sheet-section.rd-sec — ${ROUND}`);
      else if (shows('lab-screen') && !shows('rd-grid') && !shows('rd-head'))
        reportAt(path, near, 'round', `a direction starts with its number and name, .rd-head — ${ROUND}`);
    });
    for (const { node, ancestors } of all)
      if (node.tag === 'style' && !ancestors.includes(body) && /position\s*:\s*(sticky|fixed)/.test((node.content ?? []).join('')))
        reportAt(
          path,
          (node.content ?? []).join('').match(/position\s*:\s*(sticky|fixed)/)?.[0],
          'round',
          'nothing on a round page stays on top while it scrolls',
        );
  };

  const sections = analyze(src, {
    only,
    visit: (path, all) => {
      const reported = [...sources(path)].some((f) => unexpanded.has(f));
      for (const { node, ancestors } of all) {
        if (!reported && ![node, ...ancestors].some((n) => /^(script|style|code|pre)$/.test(n.tag))) leftover(path, node);
        const icon = node.attrs?.['data-lucide'];
        const wrong = icon && !icon.includes('{{') && iconError(icon);
        if (wrong) reportAt(path, icon, 'icon', wrong);
        for (const file of picturesOf(node)) if (!isThere(path, file)) reportAt(path, file, 'file', `${file}: no such picture`);
      }
      if (/^explorations\/round-\d+\.html$/.test(rel(path))) roundLayout(path, all);
      const parts =
        isFeature(rel(path)) && /\/index\.html$/.test(rel(path)) ? `${rel(path).split('/')[0]}/parts` : PART_PAGES.find((p) => p.page === rel(path))?.folder;
      const [section, name] = rel(path).split('/');
      const front = name === 'index.html' && ([...SCREEN_PAGES, 'design-system'].includes(section) || isLaunch(section)) && !sendsOn(all);
      if (front && SCREEN_PAGES.includes(section) && all.some(({ node }) => hasClass(node, 'lab-screen')))
        report(path, 0, 'layout', 'screens are on a package page, round-<package>.html — `yarn new package` makes it');
      else if ((parts || front || isScreenPage(rel(path))) && sharedLayout(path, all) && parts) partsPage(path, all, parts);
      const screens = isScreenPage(rel(path)) ? all.filter(({ node }) => hasClass(node, 'lab-screen')).length : 0;
      if (screens > SCREENS_ON_A_PAGE)
        report(
          path,
          0,
          'layout',
          `${screens} screens on one page, ${SCREENS_ON_A_PAGE} at most — split it by journey: \`yarn new package\` for each part, and move its rows there`,
        );
      if (rel(path) === 'store/index.html')
        for (const p of storeTexts(all.slice(0, 1).map((e) => e.node)).problems) reportAt(path, p.match(/^[\w-]+="[^"]*"/)?.[0], 'store', p);
      if (/^emails\/screen-/.test(rel(path))) {
        const mail = mailOf(read(path));
        const missing = ['sender', 'subject', 'preview'].filter((name) => !mail?.[name]?.trim());
        if (!mail)
          report(
            path,
            0,
            'mail',
            'no mail window — first in <body> goes <include src="_lab/kit/mail.html">{"sender": …}</include>, the mail in the <main> after it',
          );
        else if (missing.length)
          reportAt(path, '_lab/kit/mail.html', 'mail', `the mail has no ${missing.join(', no ')} — the inbox shows ${missing.length > 1 ? 'them' : 'it'}`);
      }
      if (!/^screen-/.test(rel(path).split('/')[1])) return; // boards repeat a part, and its ids, on purpose
      /** @type {Map<string, number>} */
      const ids = new Map();
      for (const { node } of all) if (node.attrs?.id) ids.set(node.attrs.id, (ids.get(node.attrs.id) ?? 0) + 1);
      for (const [id, n] of ids) if (n > 1) reportAt(path, `"${id}"`, 'id', `id "${id}" is used ${n} times — a label or an anchor reaches only the first`);
      for (const { node, ancestors } of all) {
        const a = node.attrs ?? {};
        for (const name of ['aria-labelledby', 'aria-describedby', 'for'])
          for (const id of String(a[name] ?? '')
            .split(/\s+/)
            .filter(Boolean))
            if (!ids.has(id)) reportAt(path, id, 'id', `${name}="${id}" points at no element`);
        if (a.role === 'radio' && !ancestors.some((/** @type {any} */ n) => n.attrs?.role === 'radiogroup'))
          reportAt(path, 'role="radio"', 'control', 'role="radio" outside a role="radiogroup": choosing it can not clear the others (rule 3)');
        if (a.role === 'button' && node.tag !== 'button')
          reportAt(path, 'role="button"', 'control', `<${node.tag} role="button"> — use <button> or <a href> (rule 3)`);
      }
      if (sendsOn(all)) return;
      if (![...sources(path)].some((f) => read(f).includes('src="_lab/screen/chrome.html"')))
        report(path, 0, 'lab-line', `no lab line — the last thing in <body> is ${SCAFFOLD_LINE}`);
      if (!all.some(({ node }) => node.tag === 'title' && node.content?.join('').trim()))
        report(path, 0, 'title', 'no <title> — the plain name its caption on the canvas has too');
    },
  });
  for (const section of sections) {
    // a link or a name made of unexpanded {{ }} is the template problem again
    for (const p of section.problems.filter((x) => !x.what.includes('{{'))) reportAt(join(src, p.file), p.near, 'links', p.what);
    for (const s of section.unframed)
      report(join(src, section.name, s.file), 0, 'canvas', 'on no page — add its figure.lab-screen (yarn new screen writes both), or delete the file');
  }

  for (const guide of [join(root, 'AGENTS.md'), join(root, 'CLAUDE.md')])
    if ((!only || only.includes(guide)) && existsSync(guide) && statSync(guide).size > MAX_GUIDE)
      report(
        guide,
        0,
        'size',
        `${statSync(guide).size} bytes, the limit is ${MAX_GUIDE} — every agent reads all of it; move detail to a part's header comment or src/_lab/README.md`,
      );

  return [...new Map(problems.map((p) => [JSON.stringify(p), p])).values()].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
}

export const format = (/** @type {Problem} */ p) => `${p.file}${p.line ? `:${p.line}` : ''}  ${p.rule}  ${p.what}`;

/** the workbench's own files that differ from the last commit: worth a word, since a design task has no business there */
function changedSystemFiles(/** @type {string} */ root) {
  const system = ['src/_lab', 'src/index.html', 'scripts', 'test', '.github', '.claude', ':(glob)*.json', ':(glob)*.mjs', ':(glob).*rc*', '_headers'];
  const { status, stdout } = spawnSync('git', ['status', '--porcelain', '--untracked-files=all', '--', ...system], { cwd: root, encoding: 'utf8' });
  return status === 0
    ? stdout
        .split('\n')
        .filter(Boolean)
        .map((l) => l.slice(3))
    : []; // no git here: nothing to compare with
}

/** the places that still have the words `yarn new` wrote: no fault, and not finished */
function notFilledIn(/** @type {string} */ root) {
  const src = join(root, 'src');
  return readdirSync(src, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.html'))
    .map((e) => join(e.parentPath, e.name))
    .flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, i) => (Object.values(FILLER).some((words) => line.includes(words)) ? `${relative(root, file).split(sep).join('/')}:${i + 1}` : [])),
    );
}

const AT_MOST = 50; // lines: past that a list is not read
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const { positionals, values } = readArgs(import.meta.url, { allowPositionals: true, options: { json: { type: 'boolean' } } });
  const only = positionals.map((a) => resolve(a));
  const wrong = only.find((p) => !existsSync(p));
  if (wrong) {
    console.error(`✗ ${wrong}: no such file — yarn verify [file or folder …] [--json]`);
    process.exit(2);
  }
  const files = only.flatMap((p) => {
    if (!statSync(p).isDirectory()) return p;
    const inside = readdirSync(p, { withFileTypes: true, recursive: true }).filter((e) => e.isFile());
    return inside.map((e) => join(e.parentPath, e.name));
  });
  const problems = await check(root, { only: only.length ? files : null });
  if (values.json) console.log(JSON.stringify(problems, null, 1));
  else {
    for (const p of problems.slice(0, AT_MOST)) console.log(format(p));
    if (problems.length > AT_MOST) console.log(`… ${problems.length - AT_MOST} more: yarn verify <file> for one file, --json for all`);
  }
  const system = only.length ? [] : changedSystemFiles(root);
  if (system.length)
    console.error(
      `Note: workbench files changed since the last commit: ${system.slice(0, 6).join(', ')}${system.length > 6 ? ` and ${system.length - 6} more` : ''}`,
    );
  const open = only.length ? [] : notFilledIn(root);
  if (open.length)
    console.error(`Note: still the words of yarn new, write your own: ${open.slice(0, 6).join(', ')}${open.length > 6 ? ` and ${open.length - 6} more` : ''}`);
  if (problems.length) process.exitCode = 1;
}
