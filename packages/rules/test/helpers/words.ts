import { allRoles } from '../../src';
import type { GameState } from '../../src/model/state';

// Everything the game holds and shows has words where words belong: a title, a label, a line, a cause, a kind, a name.
// A few fields may be empty, named below with why. No text says `undefined` or `NaN`: that is a value gone missing.
const MAY_BE_EMPTY = new Set([
  // What an action did, when it did nothing worth saying.
  'outcome',
  // A player's typed text, a note or a claim's input, kept as typed.
  'input',
  'note',
  'notes',
]);
// Places where an empty string is the value: the dawn and the close of an autoplay day are lines with no heading, and
// the Balloonist remembers a player with no character as a type of ''.
const EMPTY_AT = [/\.autoplay\.record\[\d+\]\.text$/, /\.state\.last$/];
const LOST = /\bundefined\b|\bNaN\b|\[object Object\]|\(nobody\)|\(\s*\)|[;:,]\s*$|[;:,]\s*[.;:,]|\s\.$|^\s*[;:,.]/;

// The characters the app ships with, before any test makes one up.
const SHIPPED = new Set<string>(allRoles().map((r) => r.id));

/**
 * Whether a picker may have no prompt: on a phone, the Cannibal's hidden ability asks with no words, so as not to give
 * away what they ate; anywhere, a role made up in a test may have none.
 */
export const quietPrompts = (s: GameState, phone = false) =>
  [...s.abilities.values()].some((a) => (phone && a.roleId === 'cannibal') || !SHIPPED.has(a.roleId));

/** The paths of any blank or broken text in what the game holds or shows. */
export function blanks(x: unknown, quiet = false, path = '', out: string[] = []): string[] {
  if (typeof x === 'string') {
    const key = path.slice(path.lastIndexOf('.') + 1).replace(/\[\d+\]$/, '');
    if (!x.trim() && !MAY_BE_EMPTY.has(key) && !(quiet && key === 'prompt') && !EMPTY_AT.some((r) => r.test(path)))
      out.push(path);
    // A decision's key is an id, not words.
    else if (LOST.test(x) && !path.includes('.key.')) out.push(`${path} (${x.slice(0, 60)})`);
  } else if (x instanceof Map) {
    for (const [k, v] of x) blanks(v, quiet, `${path}.${String(k)}`, out);
  } else if (x instanceof Set) {
    [...x].forEach((v, i) => blanks(v, quiet, `${path}[${i}]`, out));
  } else if (Array.isArray(x)) {
    x.forEach((v, i) => blanks(v, quiet, `${path}[${i}]`, out));
  } else if (x && typeof x === 'object') {
    // The Balloonist's choice needs no words beyond its options, which name each player's type; nor does a decision
    // of a role made up in a test.
    const o = x as { description?: unknown; key?: { kind?: unknown } };
    const bare = o.description === '' && (quiet || o.key?.kind === 'balloonist');
    // A field of options names each one in words, not by its id (a role made up in a test may not).
    const f = x as { kind?: unknown; options?: unknown; labels?: Record<string, unknown> };
    if (!quiet && f.kind === 'option' && Array.isArray(f.options)) {
      for (const id of f.options)
        if (typeof id === 'string' && typeof f.labels?.[id] !== 'string') out.push(`${path}.labels.${id}`);
    }
    for (const [k, v] of Object.entries(x)) if (!(bare && k === 'description')) blanks(v, quiet, `${path}.${k}`, out);
  }
  return out;
}

export function noBlanks(what: string, x: unknown, quiet = false) {
  const found = blanks(x, quiet);
  if (found.length) throw new Error(`Blank text in ${what}: ${found.slice(0, 5).join(', ')}`);
}
