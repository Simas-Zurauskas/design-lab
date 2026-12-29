// <include src="components/x.html">{"json": "locals"}</include>: a page with its parts put in. A part is included by its
// path from src/, sees its locals as `this.<name>`, and may use {{ expressions }}, <if> / <elseif> / <else> and
// <each loop="x in …"> (posthtml-expressions). Without a body its locals are {}.
// A part asked for a second time with the same locals is kept: what hundreds of screens include with the same words is not
// worked out hundreds of times (every expansion starts a script context of its own). Not the first time: most locals are
// a screen's own, and keeping those would hold a large lab in memory.
// The build, `yarn dev` and `yarn links` all read pages through this. Tests: test/include.test.mjs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import posthtmlExpressions from 'posthtml-expressions';
import { parser } from 'posthtml-parser';

/** @type {(options: { locals: any }) => (tree: any[]) => any[]} its types describe an ES module; it is CommonJS */
const expressions = /** @type {any} */ (posthtmlExpressions);

/** @typedef {{ nodes: any[], files: Set<string> }} Expanded a tree of posthtml-parser, and the parts in it */

/** does a part have anything to work out? Comments and scripts may show template code */
const hasCode = (/** @type {string} */ html) => /\{\{|<(?:if|each|switch)[\s>]/.test(html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ''));

const isNode = (/** @type {any} */ n) => n !== null && typeof n === 'object';
/** @returns {any} */
const copy = (/** @type {any} */ n) => (isNode(n) ? { ...n, attrs: n.attrs && { ...n.attrs }, content: n.content?.map(copy) } : n);

/** what stands between <include> and </include>, a tag in it aside */
const bodyOf = (/** @type {any} */ n, /** @type {(tag: string) => void} */ markup) => {
  let out = '';
  for (const c of n.content ?? []) {
    if (!isNode(c)) out += c ?? '';
    else if (c.tag === false || Array.isArray(c)) out += bodyOf(Array.isArray(c) ? { content: c } : c, markup);
    else markup(c.tag);
  }
  return out;
};

/**
 * @param {string} src
 * @param {object} [options]
 * @param {(part: string) => boolean} [options.skip] parts to leave out, by their path
 * @param {boolean} [options.lenient] a part whose locals are not JSON goes in as written, instead of an error
 */
export function includer(src, { skip = () => false, lenient = false } = {}) {
  /** @type {Map<string, Expanded>} */
  const known = new Map();
  /** what was asked for once */
  const seen = new Set();

  /** one part with its locals @returns {Expanded} */
  const part = (/** @type {string} */ path, /** @type {string} */ locals, /** @type {string[]} */ within) => {
    const key = `${path}\n${locals}`;
    const before = known.get(key);
    if (before) return before;
    if (within.includes(path)) throw new Error(`${path} includes itself (${[...within, path].join(' → ')})`);
    const file = join(src, path);
    let source;
    try {
      source = readFileSync(file, 'utf8');
    } catch {
      throw new Error(`<include src="${path}">: no such file in src/`);
    }
    let tree = parser(source);
    if (locals || hasCode(source)) {
      let values;
      try {
        values = JSON.parse(locals || '{}');
      } catch (e) {
        if (!lenient) throw new Error(`<include src="${path}">: what is in it is not JSON (${/** @type {Error} */ (e).message})`, { cause: e });
      }
      try {
        if (values) tree = expressions({ locals: values })(tree);
      } catch (e) {
        throw new Error(`${path}: ${/** @type {Error} */ (e).message}`, { cause: e });
      }
    }
    const files = new Set([file]);
    const made = { nodes: fill(tree, files, [...within, path]), files };
    if (seen.has(key)) known.set(key, made);
    else seen.add(key);
    return made;
  };

  /** `nodes` with every include in them replaced by its part @returns {any[]} */
  const fill = (/** @type {any[]} */ nodes, /** @type {Set<string>} */ files, /** @type {string[]} */ within) =>
    nodes.flatMap((n) => {
      if (!isNode(n)) return [n];
      if (n.tag === false) return fill(n.content ?? [], files, within);
      if (n.tag !== 'include') {
        if (n.content) n.content = fill(n.content, files, within);
        return [n];
      }
      const path = n.attrs?.src;
      if (!path) throw new Error('an <include> without a src');
      if (skip(path)) return [];
      const locals = bodyOf(n, (tag) => {
        if (!lenient) throw new Error(`<include src="${path}">: a <${tag}> in its locals, which are text only`);
      })
        .replace(/\n/g, '')
        .trim();
      const made = part(path, locals, within);
      for (const f of made.files) files.add(f);
      return known.has(`${path}\n${locals}`) ? made.nodes.map(copy) : made.nodes;
    });

  return {
    /** a page's text, expanded @returns {Expanded} */
    expand(/** @type {string} */ html) {
      const files = new Set();
      return { nodes: fill(parser(html), files, []), files };
    },
    /** a part changed */
    forget() {
      known.clear();
      seen.clear();
    },
  };
}
