// The addresses in a page's markup: finding every one, and putting another in its place. The build (compile.mjs) and the
// releases (../release.mjs) read pages with it. It reads tags, not text: a page that writes about markup is left alone.
// Tests: test/refs.test.mjs.

export const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i; // https:, mailto:, data:, #anchor, //host — nothing to resolve
const ATTRS = `(?:"[^"]*"|'[^']*'|[^>"'])*`;
// a comment · an element whose body is not markup (its body is group 4) · any other opening tag
const TOKEN = new RegExp(`<!--[\\s\\S]*?-->|(<(script|style|textarea|title)\\b(${ATTRS})>)([\\s\\S]*?)(</\\2\\s*>)|<[a-z]${ATTRS}>`, 'gi');
const ATTR = /([^\s"'<>/=]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)/g;
const URL_ATTRS = new Set(['href', 'xlink:href', 'src', 'poster']);

const ENTITIES = /** @type {Record<string, string>} */ ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' });
/** what an attribute or a text says */
export const unescapeHtml = (/** @type {string} */ s) =>
  s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] !== '#' ? (ENTITIES[e] ?? m) : String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))),
  );
/** an address as the file is called */
export const decode = (/** @type {string} */ url) => {
  try {
    return decodeURIComponent(url);
  } catch {
    return url; // a stray % is part of the name
  }
};

const STRING = `"(?:\\\\[\\s\\S]|[^"\\\\])*"|'(?:\\\\[\\s\\S]|[^'\\\\])*'|&quot;.*?&quot;|&#39;.*?&#39;`;
const URL_CALL = `\\burl\\(\\s*(?:${STRING}|(?:\\\\[\\s\\S]|[^"'()\\s\\\\])+)\\s*\\)`;
// a comment · an @import · a url() · an image-set() · any other string, which may say anything
const CSS = new RegExp(
  `/\\*[\\s\\S]*?\\*/|(@import\\s+)?(?:(${URL_CALL})|(${STRING}))|\\bimage-set\\(((?:${URL_CALL}|${STRING}|\\([^()]*\\)|[^()"'])*)\\)`,
  'gi',
);
const IN_SET = new RegExp(`\\btype\\([^)]*\\)|(${URL_CALL}|${STRING})`, 'gi');
/**
 * Every address in CSS (of a url, an image-set, an import) put through `ref`, which returns the one to write. Comments
 * and other strings are left alone: a data: url often has a url() in it.
 * @param {string} css
 * @param {(url: string, isImport: boolean) => string} ref
 */
export function mapCss(css, ref) {
  const one = (/** @type {string} */ m, isImport = false) => {
    const [, open, q = '', quoted, bare, close] = /^(url\(\s*)?(?:(&quot;|&#39;|["'])([\s\S]*)\2|([\s\S]*?))(\s*\))?$/i.exec(m) ?? [];
    const raw = quoted ?? bare ?? '';
    const url = raw.replace(/\\(?:([\da-f]{1,6})\s?|([\s\S]))/gi, (_, hex, c) => (hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : c));
    const to = ref(url, isImport);
    if (to === url) return m;
    return `${open ?? ''}${q}${to.replace(q.length === 1 ? new RegExp(`[${q}\\\\]`, 'g') : /[\s"'()\\]/g, '\\$&')}${q}${close ?? ''}`;
  };
  return css.replace(CSS, (m, rule, call, string, set) => {
    if (set !== undefined) return m.replace(set, () => set.replace(IN_SET, (/** @type {string} */ all, /** @type {string} */ v) => (v ? one(v) : all)));
    if (call) return (rule ?? '') + one(call, !!rule);
    return rule ? rule + one(string, true) : m;
  });
}

/** srcset: each candidate is a url up to the next space, then a descriptor up to the next comma (a data: url has commas) */
export const mapSrcset = (/** @type {string} */ set, /** @type {(url: string) => string} */ ref) =>
  set.replace(/([\s,]*)([^\s,]\S*)([^,]*)/g, (m, gap, url, rest) => {
    const end = /,+$/.exec(url)?.[0] ?? ''; // `a.png, b.png`: no descriptor, the comma ends the url
    return end ? gap + ref(url.slice(0, -end.length)) + end + mapSrcset(rest, ref) : gap + ref(url) + rest;
  });

export const BARE = 'an <include> without a body is never expanded: give it one, `<include src="…">{}</include>`';
export const BETWEEN = 'an expression between attributes is never expanded: put it inside a value, `class="a {{ … }}"`';
/** template code the build left in a page, one message per kind — comments, scripts and <code> / <pre> may show it */
export const leftovers = (/** @type {string} */ html) => {
  const page = html.replace(/<!--[\s\S]*?-->|<(script|style|code|pre)\b[\s\S]*?<\/\1\s*>/gi, '');
  const found = new Set();
  // a tag with its quoted values taken out still has {{: the expression stands where an attribute name goes
  for (const [tag] of page.matchAll(new RegExp(`<[a-z]${ATTRS}>`, 'gi'))) {
    if (/\{\{/.test(tag.replace(/=\s*(?:"[^"]*"|'[^']*')/g, ''))) found.add(BETWEEN);
    else if (/\{\{/.test(tag)) found.add(BARE);
  }
  if (/\{\{/.test(page.replace(new RegExp(`<[a-z]${ATTRS}>`, 'gi'), '')) || /<(?:each|if)[\s>]/i.test(page)) found.add(BARE);
  return [...found].map((cause) => `template code left in the page — ${cause}`);
};

/**
 * Every URL a page's tags carry — href, src, poster, srcset, a style attribute's and a <style>'s url() — put through
 * `ref`, which returns the URL to write. Comments and the bodies of script, textarea and title are left alone.
 * @param {string} html
 * @param {(url: string, at: { tag: string, attr: string, source: string }) => string} ref `source` is the whole opening tag; `attr` of a <style>: '' or '@import'
 */
export function mapRefs(html, ref) {
  const css = (/** @type {string} */ s, /** @type {{ tag: string, attr: string, source: string }} */ at) =>
    mapCss(s, (url, isImport) => ref(url, isImport ? { ...at, attr: '@import' } : at));
  const tag = (/** @type {string} */ t) => {
    const name = /^<([\w-]+)/.exec(t)?.[1].toLowerCase() ?? '';
    return t.replace(ATTR, (m, attr, eq, value) => {
      const q = /^["']/.test(value) ? value[0] : '';
      const raw = q ? value.slice(1, -1) : value;
      const key = attr.toLowerCase();
      const at = { tag: name, attr: key, source: t };
      if (URL_ATTRS.has(key) || (key === 'data' && name === 'object')) return `${attr}${eq}${q}${ref(raw, at)}${q}`;
      if (key === 'srcset' || key === 'imagesrcset') return `${attr}${eq}${q}${mapSrcset(raw, (url) => ref(url, at))}${q}`;
      return key === 'style' ? `${attr}${eq}${q}${css(raw, at)}${q}` : m;
    });
  };
  return html.replace(TOKEN, (m, open, element, _attrs, body, close) => {
    if (m.startsWith('<!--')) return m;
    return open ? tag(open) + (element.toLowerCase() === 'style' ? css(body, { tag: 'style', attr: '', source: open }) : body) + close : tag(m);
  });
}

const NAMED =
  /(["'`])([^"'`\n\\?#:<>{}]+\.(?:png|jpe?g|webp|avif|gif|svg|mp4|webm|mov|mp3|wav|m4a|json|lottie|glb|gltf|woff2?|ttf|otf|vtt))(?:[?#][^"'`\n]*)?\1/gi;
/** the files a script loads by their name, `'img/after.png'`: a browser reads them from the page's folder */
export const namesIn = (/** @type {string} */ code) => [...code.matchAll(NAMED)].map((m) => m[2]);
