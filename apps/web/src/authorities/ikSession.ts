// S2-7: judgments are kept for the session only. The scope clears the judgment cache when the account changes or the
// advocate signs out (account null). A reload starts with an empty in-memory cache by itself.
// judgmentLeaks: what a stored draft holds of a judgment beyond the passage the advocate confirmed. Today a draft
// stores offsets and a digest only, so it must hold nothing: every run of `minRun` or more characters of the judgment
// (whitespace collapsed) found in the stored JSON is returned, except runs inside an allowed passage.
import type { JudgmentCache } from '../contract';

export interface IkSessionScope { accountChanged(account: string | null): void }

export const createIkSessionScope = (cache: Pick<JudgmentCache, 'clear'>): IkSessionScope => {
  // undefined: nobody has said who is signed in yet. null: the advocate signed out on purpose.
  let last: string | null | undefined;
  // The account that signed in last, which survives the sign-out that followed it.
  let lastSignedIn: string | null = null;
  return {
    accountChanged(account: string | null): void {
      if (last === undefined) {
        // The session has just started and holds nothing yet: nothing to clear either way.
        last = account;
        if (account !== null) lastSignedIn = account;
        return;
      }
      if (account === last) return;
      // A change of account always clears. Signing out always clears. Signing back into the account that just signed
      // out clears nothing a second time: the sign-out already emptied the cache and nothing was kept since.
      const clears = account === null ? last !== null : account !== lastSignedIn;
      last = account;
      if (account !== null) lastSignedIn = account;
      if (clears) cache.clear();
    },
  };
};

/** Characters of a judgment that count as a leak when they are found in a stored draft. Short common phrases are not. */
const DEFAULT_MIN_RUN = 24;
/** Some character no judgment carries, used to cut the passages the advocate confirmed out of a stored text. */
const CUT = '\u0000';
const BASE = 33;

/** BASE to the power one less than the window width, modulo 2^32: what a rolling window takes off as it moves on. */
const power = (width: number): number => {
  let p = 1;
  for (let i = 0; i < width - 1; i += 1) p = Math.imul(p, BASE) >>> 0;
  return p;
};

const collapse = (text: string): string => text.replace(/\s+/g, ' ');

/** A stored text that is not JSON still holds the escapes JSON would have written into it. */
const unescape = (text: string): string => text.replace(
  /\\(u[0-9a-fA-F]{4}|[nrt"]|\\)/g,
  (_whole, token: string) => {
    if (token.startsWith('u')) return String.fromCharCode(parseInt(token.slice(1), 16));
    if (token === '"') return '"';
    if (token === '\\') return '\\';
    return ' ';
  },
);

/** Every text a stored body may hold: the JSON's own strings, or the raw text when it is not JSON. */
const textsIn = (storedJson: string): string[] => {
  const found: string[] = [];
  const visit = (value: unknown): void => {
    if (typeof value === 'string') { found.push(value); return; }
    if (Array.isArray(value)) { for (const item of value) visit(item); return; }
    if (value !== null && typeof value === 'object') {
      for (const item of Object.values(value as Record<string, unknown>)) visit(item);
    }
  };
  try {
    visit(JSON.parse(storedJson) as unknown);
    return found;
  } catch {
    return [unescape(storedJson)];
  }
};

const hashAt = (text: string, at: number, width: number): number => {
  let hash = 0;
  for (let i = at; i < at + width; i += 1) hash = (Math.imul(hash, BASE) + text.charCodeAt(i)) >>> 0;
  return hash;
};

interface WindowHashes {
  has(hash: number): boolean;
}

/**
 * The hashes of every window of `width` characters of a text, as a bit table of one megabyte, so a long judgment
 * needs no per-window objects. A rolling window, so one run over a judgment of any length is linear work; a hash
 * that matches is confirmed against the text itself, so a collision cannot invent a run.
 */
const WINDOW_BITS = 1 << 23;
const windowHashes = (text: string, width: number, pow: number): WindowHashes => {
  const bits = new Uint8Array(WINDOW_BITS >>> 3);
  const add = (hash: number): void => {
    const at = hash & (WINDOW_BITS - 1);
    bits[at >>> 3] = (bits[at >>> 3] as number) | (1 << (at & 7));
  };
  if (text.length >= width) {
    let hash = hashAt(text, 0, width);
    add(hash);
    for (let i = 1; i + width <= text.length; i += 1) {
      hash = (Math.imul((hash - Math.imul(text.charCodeAt(i - 1), pow)) >>> 0, BASE)
        + text.charCodeAt(i + width - 1)) >>> 0;
      add(hash);
    }
  }
  return {
    has(hash: number): boolean {
      const at = hash & (WINDOW_BITS - 1);
      return ((bits[at >>> 3] as number) & (1 << (at & 7))) !== 0;
    },
  };
};

/** Cuts the passages the advocate confirmed out of one stored text, so what is left is everything beyond them. */
const beyondAllowed = (text: string, allowed: readonly string[]): string[] => {
  let rest = collapse(text);
  for (const passage of allowed) {
    const needle = collapse(passage);
    if (needle.length === 0) continue;
    rest = rest.split(needle).join(CUT);
  }
  return rest.split(CUT);
};

/** Adds the runs of `other` that the judgment carries, growing each one as far as the two texts agree. */
const collectRuns = (piece: string, judgment: string, hashes: WindowHashes, minRun: number, pow: number,
  out: Set<string>): void => {
  const text = collapse(piece);
  if (text.length < minRun) return;
  let at = 0;
  let hash = hashAt(text, 0, minRun);
  while (at + minRun <= text.length) {
    const window = text.slice(at, at + minRun);
    const where = hashes.has(hash) ? judgment.indexOf(window) : -1;
    if (where === -1) {
      if (at + minRun === text.length) break;
      hash = (Math.imul((hash - Math.imul(text.charCodeAt(at), pow)) >>> 0, BASE)
        + text.charCodeAt(at + minRun)) >>> 0;
      at += 1;
      continue;
    }
    let start = at;
    let before = where;
    while (start > 0 && before > 0 && text.charCodeAt(start - 1) === judgment.charCodeAt(before - 1)) {
      start -= 1;
      before -= 1;
    }
    let end = at + minRun;
    let after = where + minRun;
    while (end < text.length && after < judgment.length && text.charCodeAt(end) === judgment.charCodeAt(after)) {
      end += 1;
      after += 1;
    }
    out.add(text.slice(start, end));
    // Everything inside this run is part of it: carry on past it rather than reporting its every window.
    at = end;
    if (at + minRun > text.length) break;
    hash = hashAt(text, at, minRun);
  }
};

export const judgmentLeaks = (storedJson: string, judgmentText: string, allowedPassages: readonly string[],
  minRun?: number): string[] => {
  const asked = minRun === undefined || !Number.isFinite(minRun) ? DEFAULT_MIN_RUN : Math.floor(minRun);
  const width = asked < 8 ? 8 : asked;
  const judgment = collapse(judgmentText);
  if (judgment.length < width) return [];
  const pow = power(width);
  const hashes = windowHashes(judgment, width, pow);
  const leaks = new Set<string>();
  for (const stored of textsIn(storedJson)) {
    for (const piece of beyondAllowed(stored, allowedPassages)) {
      collectRuns(piece, judgment, hashes, width, pow, leaks);
    }
  }
  return [...leaks];
};
