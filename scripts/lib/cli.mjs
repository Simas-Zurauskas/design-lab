// What every command of the lab does with its arguments: --help prints the command's own header comment and does nothing
// else; an option or a word it does not take is refused, never read as a file or a name. Tests: test/cli.test.mjs.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/** a wrong argument: the message says what would be right */
export class Refused extends Error {}

/** what parseArgs throws */
export const wrongOption = (/** @type {unknown} */ e) => e instanceof Error && 'code' in e && String(e.code).startsWith('ERR_PARSE_ARGS');

/** the comment a script starts with, without the notes to its editors */
export const usage = (/** @type {string} */ url) =>
  (readFileSync(fileURLToPath(url), 'utf8').match(/^(?:\/\/.*\n)+/)?.[0] ?? '')
    .replace(/^\/\/ ?/gm, '')
    .replace(/\s*Tests: test\/[\s\S]*$/, '')
    .trim();

/** `--help`, wherever it stands: the usage, and the end */
export function help(/** @type {string} */ url, argv = process.argv.slice(2)) {
  if (!argv.some((a) => a === '--help' || a === '-h')) return;
  console.log(usage(url));
  process.exit(0);
}

/**
 * The arguments of a command, as parseArgs gives them; a wrong one ends it with status 2.
 * @template {import('node:util').ParseArgsConfig} T
 * @param {string} url the script's import.meta.url @param {T} config
 * @returns {ReturnType<typeof parseArgs<T>>}
 */
export function readArgs(url, config) {
  help(url);
  try {
    return parseArgs(config);
  } catch (e) {
    if (!wrongOption(e)) throw e;
    const [said] = /** @type {Error} */ (e).message.split('. To specify'); // the rest is about words that start with a dash
    console.error(`✗ ${said}\n  --help says what there is`);
    process.exit(2);
  }
}
