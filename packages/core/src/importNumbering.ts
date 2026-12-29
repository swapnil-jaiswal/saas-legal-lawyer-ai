// The numbers Word puts before paragraphs by itself. They are not in the text of word/document.xml: they are counted
// from word/numbering.xml and word/styles.xml. Anything this reader is not sure of gives no number, never a guess.
// Also: whether a footnote or endnote part holds words, so the import can say that they were left out.

/** A part above this size is not looked at. Word's own numbering and styles parts are far smaller. */
const MAX_PART_CHARS = 4 * 1024 * 1024;
const MAX_TAG_CHARS = 16 * 1024;
const MAX_LEVEL_TEXT = 64;
const LEVELS = 9;

type Attributes = Readonly<Record<string, string>>;
interface Visitor {
  open(local: string, attributes: Attributes, path: readonly string[]): void
  close?(local: string): void
  text?(chunk: string, path: readonly string[]): void
}

const ATTRIBUTE = /(?:^|\s)([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (value: string): string => value.replace(/&(#x[0-9A-Fa-f]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos);/g, (whole, name: string) => {
  if (name[0] !== '#') return ENTITIES[name] ?? whole;
  const code = name[1] === 'x' ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});

// One pass over the tags, in the order they stand. Elements and attributes are told by their local names, and the
// old branch (mc:Fallback) is skipped. False for a part that is too large or whose tags do not nest.
const walk = (xml: string, visitor: Visitor, limit = MAX_PART_CHARS): boolean => {
  if (xml.length > limit) return false;
  const names: string[] = [];
  const path: string[] = [];
  let skipped = 0;
  let roots = 0;
  let at = 0;
  for (;;) {
    const lt = xml.indexOf('<', at);
    if (lt < 0) break;
    if (skipped === 0 && lt > at) visitor.text?.(xml.slice(at, lt), path);
    if (xml.startsWith('<!--', lt) || xml.startsWith('<?', lt)) {
      const mark = xml[lt + 1] === '?' ? '?>' : '-->';
      const end = xml.indexOf(mark, lt + 2);
      if (end < 0) return false;
      at = end + mark.length;
      continue;
    }
    if (xml.startsWith('<!', lt)) return false;
    let end = lt + 1;
    let quote = '';
    for (; end < xml.length && end - lt <= MAX_TAG_CHARS; end += 1) {
      const c = xml[end] as string;
      if (quote !== '') { if (c === quote) quote = ''; }
      else if (c === '"' || c === "'") quote = c;
      else if (c === '>') break;
    }
    if (xml[end] !== '>') return false;
    at = end + 1;
    const closing = xml[lt + 1] === '/';
    const selfClosing = xml[end - 1] === '/';
    const inner = xml.slice(lt + (closing ? 2 : 1), selfClosing ? end - 1 : end);
    const name = /^[^\s/<]+/.exec(inner)?.[0];
    if (name === undefined) return false;
    const local = name.slice(name.indexOf(':') + 1);
    if (!closing) {
      if (names.length === 0) roots += 1;
      names.push(name);
      path.push(local);
      if (skipped > 0 || local === 'Fallback') skipped += 1;
      else {
        const attributes: Record<string, string> = {};
        for (const match of inner.slice(name.length).matchAll(ATTRIBUTE)) {
          const key = match[1] as string;
          if (!key.startsWith('xmlns')) attributes[key.slice(key.indexOf(':') + 1)] = decode(match[2] ?? match[3] ?? '');
        }
        visitor.open(local, attributes, path);
      }
    }
    if (closing || selfClosing) {
      if (names.pop() !== name) return false;
      path.pop();
      if (skipped > 0) skipped -= 1;
      else visitor.close?.(local);
    }
  }
  return names.length === 0 && roots === 1;
};

interface Level {
  start: number
  format: string
  text: string
  suffix: string
  restart: number | null
  legal: boolean
  hidden: boolean
  style: string | null
}
interface Abstract { levels: (Level | undefined)[]; styleLink: string | null; numStyleLink: string | null }
interface Num { abstract: string; levels: (Level | undefined)[]; starts: (number | undefined)[] }
interface Style { basedOn: string | null; numId: string | null; level: string | null }

const levelIndex = (value: string | null | undefined): number | null =>
  value != null && /^[0-8]$/.test(value.trim()) ? Number(value) : null;
const wholeNumber = (value: string | undefined): number | null =>
  value !== undefined && /^\d{1,6}$/.test(value.trim()) ? Number(value) : null;
const isOff = (value: string | undefined): boolean => value === '0' || value === 'false' || value === 'off';

const newLevel = (): Level => ({ start: 0, format: 'decimal', text: '', suffix: 'tab', restart: null, legal: false,
  hidden: false, style: null });

const readDefinitions = (xml: string): { abstracts: Map<string, Abstract>; nums: Map<string, Num> } | null => {
  const abstracts = new Map<string, Abstract>();
  const nums = new Map<string, Num>();
  let abstract: Abstract | null = null;
  let num: Num | null = null;
  let level: Level | null = null;
  let override: number | null = null;
  const whole = walk(xml, {
    open: (local, a, path) => {
      const value = a['val'];
      const parent = path[path.length - 2];
      if (local === 'abstractNum') {
        abstract = { levels: [], styleLink: null, numStyleLink: null };
        abstracts.set(a['abstractNumId'] ?? '', abstract);
      } else if (local === 'num') {
        num = { abstract: '', levels: [], starts: [] };
        nums.set(a['numId'] ?? '', num);
      } else if (local === 'abstractNumId' && num !== null) num.abstract = value ?? '';
      else if (local === 'styleLink' && abstract !== null) abstract.styleLink = value ?? null;
      else if (local === 'numStyleLink' && abstract !== null) abstract.numStyleLink = value ?? null;
      else if (local === 'lvlOverride') override = levelIndex(a['ilvl']);
      else if (local === 'startOverride' && num !== null && override !== null) {
        const start = wholeNumber(value);
        if (start !== null) num.starts[override] = start;
      } else if (local === 'lvl') {
        const index = levelIndex(a['ilvl']);
        const holder = num ?? abstract;
        if (index === null || holder === null) return;
        level = newLevel();
        holder.levels[index] = level;
      } else if (level !== null && parent === 'lvl') {
        if (local === 'start') level.start = wholeNumber(value) ?? 0;
        else if (local === 'numFmt') level.format = value ?? '';
        else if (local === 'lvlText') level.text = (value ?? '').length <= MAX_LEVEL_TEXT ? value ?? '' : '';
        else if (local === 'suff') level.suffix = value ?? 'tab';
        else if (local === 'lvlRestart') level.restart = wholeNumber(value);
        else if (local === 'isLgl') level.legal = !isOff(value);
        else if (local === 'pStyle') level.style = value ?? null;
      } else if (level !== null && local === 'vanish' && parent === 'rPr' && path[path.length - 3] === 'lvl') {
        level.hidden = !isOff(value);
      } else if (level !== null && local === 'numFmt') level.format = value ?? '';   // inside mc:Choice
    },
    close: (local) => {
      if (local === 'abstractNum') abstract = null;
      else if (local === 'num') num = null;
      else if (local === 'lvl') level = null;
      else if (local === 'lvlOverride') override = null;
    },
  });
  return whole ? { abstracts, nums } : null;
};

// Paragraph styles are what a paragraph can name; numbering styles are what a w:numStyleLink points at, and they
// are kept apart because only a paragraph style can be a paragraph's own.
const readStyles = (xml: string | null): { styles: Map<string, Style>; numbering: Map<string, Style>; fallback: string | null } => {
  const styles = new Map<string, Style>();
  const numbering = new Map<string, Style>();
  let fallback: string | null = null;
  let style: Style | null = null;
  const whole = xml !== null && walk(xml, {
    open: (local, a, path) => {
      if (local === 'style') {
        style = null;
        const type = a['type'];
        if (type !== 'paragraph' && type !== 'numbering') return;
        style = { basedOn: null, numId: null, level: null };
        if (type === 'numbering') { numbering.set(a['styleId'] ?? '', style); return; }
        styles.set(a['styleId'] ?? '', style);
        if (a['default'] !== undefined && !isOff(a['default'])) fallback = a['styleId'] ?? null;
      } else if (style !== null) {
        const parent = path[path.length - 2];
        if (local === 'basedOn' && parent === 'style') style.basedOn = a['val'] ?? null;
        else if (local === 'numId' && parent === 'numPr') style.numId = a['val'] ?? null;
        else if (local === 'ilvl' && parent === 'numPr') style.level = a['val'] ?? null;
      }
    },
    close: (local) => { if (local === 'style') style = null; },
  });
  return whole ? { styles, numbering, fallback }
    : { styles: new Map(), numbering: new Map(), fallback: null };
};

/** True when the default paragraph style, or the one it is based on, carries a list. */
export const defaultStyleNumbered = (stylesXml: string | null): boolean => {
  const { styles, fallback } = readStyles(stylesXml);
  const seen = new Set<string>();
  for (let at = fallback; at !== null && !seen.has(at) && seen.size < 20;) {
    seen.add(at);
    const style = styles.get(at);
    if (style === undefined) return false;
    if (style.numId !== null) return true;
    at = style.basedOn;
  }
  return false;
};

const ROMAN: readonly (readonly [number, string])[] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'],
  [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
const roman = (n: number): string | null => {
  if (n < 1 || n > 3999) return null;
  let rest = n;
  let out = '';
  for (const [size, letters] of ROMAN) while (rest >= size) { out += letters; rest -= size; }
  return out;
};
// Word repeats the letter past the end of the alphabet: z, aa, bb.
const letter = (n: number, alphabet: string): string | null =>
  n < 1 || n > alphabet.length * 30 ? null
    : (alphabet[(n - 1) % alphabet.length] as string).repeat(Math.floor((n - 1) / alphabet.length) + 1);
const LATIN = 'abcdefghijklmnopqrstuvwxyz';

const written = (n: number, format: string): string | null => {
  switch (format) {
    case 'decimal': return String(n);
    case 'decimalZero': return String(n).padStart(2, '0');
    case 'lowerLetter': return letter(n, LATIN);
    case 'upperLetter': return letter(n, LATIN)?.toUpperCase() ?? null;
    case 'lowerRoman': return roman(n);
    case 'upperRoman': return roman(n)?.toUpperCase() ?? null;
    case 'hindiNumbers': return String(n).replace(/\d/g, (d) => String.fromCharCode(0x0966 + Number(d)));
    // Word's "hindiVowels" is the consonant list क ख ग; the letters run from क to ह.
    case 'hindiVowels': return n <= 33 ? 'कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह'[n - 1] ?? null : null;
    case 'none': case 'bullet': return '';   // a referenced level with no number of its own leaves its place empty
    default: return null;
  }
};

/** The label of the next paragraph with these properties, with what follows it, or null when it shows no number. */
export type Numberer = (style: string | null, numId: string | null, level: string | null) => string | null;

export const numberer = (numberingXml: string, stylesXml: string | null): Numberer | null => {
  const definitions = readDefinitions(numberingXml);
  if (definitions === null) return null;
  const { abstracts, nums } = definitions;
  const { styles, numbering, fallback } = readStyles(stylesXml);
  // Counters belong to the abstract list: two w:num of one list count on, unless one of them says where to start.
  const counters = new Map<string, (number | undefined)[]>();
  // The start value the last parent paragraph gave each level it restarted: its own w:num override, else the
  // level's start.
  const restarts = new Map<string, (number | undefined)[]>();
  const started = new Set<string>();

  const fromStyle = (id: string | null): { numId: string | null; level: string | null } => {
    let numId: string | null = null;
    let level: string | null = null;
    const seen = new Set<string>();
    for (let at = id; at !== null && !seen.has(at) && seen.size < 20;) {
      seen.add(at);
      const style = styles.get(at);
      if (style === undefined) break;
      numId ??= style.numId;
      level ??= style.level;
      at = style.basedOn;
    }
    return { numId, level };
  };

  // The num a numbering style names, through the numbering styles it is based on.
  const numberingNum = (id: string): string | null => {
    let numId: string | null = null;
    const seen = new Set<string>();
    for (let at: string | null = id; at !== null && !seen.has(at) && seen.size < 20;) {
      seen.add(at);
      const style = numbering.get(at);
      if (style === undefined) break;
      numId ??= style.numId;
      at = style.basedOn;
    }
    return numId;
  };

  // A list that only points to a list style keeps its levels, and its counters, in the list the style names.
  // A link that circles back gives no list, never a loop.
  const listOf = (id: string): [string, Abstract] | null => {
    const seen = new Set<string>();
    let key: string | null = id;
    while (key !== null) {
      if (seen.has(key)) return null;
      seen.add(key);
      const list = abstracts.get(key);
      if (list === undefined) return null;
      if (list.numStyleLink === null) return [key, list];
      const numId = numberingNum(list.numStyleLink);
      key = numId === null ? null : nums.get(numId)?.abstract ?? null;
    }
    return null;
  };

  return (styleId, directNum, directLevel) => {
    const style = styleId ?? fallback;
    const inherited = fromStyle(style);
    const numId = directNum ?? inherited.numId;
    if (numId === null) return null;
    const num = nums.get(numId);
    const found = num === undefined ? null : listOf(num.abstract);
    if (num === undefined || found === null) return null;
    const [key, list] = found;
    const levels = (i: number): Level | undefined => num.levels[i] ?? list.levels[i];
    let index = levelIndex(directLevel ?? inherited.level);
    if (index === null) {
      const tied = style === null ? -1 : list.levels.findIndex((l) => l?.style === style);
      index = tied < 0 ? 0 : tied;
    }
    const level = levels(index);
    if (level === undefined) return null;

    let count = counters.get(key);
    if (count === undefined) { count = []; counters.set(key, count); }
    let restartAt = restarts.get(key);
    if (restartAt === undefined) { restartAt = []; restarts.set(key, restartAt); }
    const override = num.starts[index];
    const once = `${numId}:${index}`;
    // A level restarted by a parent paragraph of another w:num of the same list counts from that parent
    // paragraph's start value; otherwise an override holds when the level first starts and again each time it
    // restarts under a new parent. A w:num that names its own start may also take it when another w:num of the
    // same list has already counted.
    const restarted = restartAt[index];
    restartAt[index] = undefined;
    if (restarted !== undefined) {
      // A child w:num that replaces the level keeps its own start there.
      count[index] = num.levels[index] !== undefined ? (override ?? level.start) : restarted;
      started.add(once);
    } else if (override !== undefined && (count[index] === undefined || !started.has(once))) {
      started.add(once);
      count[index] = override;
    } else count[index] = count[index] === undefined ? level.start : (count[index] as number) + 1;
    for (let i = 0; i < index; i += 1) {
      const fromParent = restartAt[i];
      restartAt[i] = undefined;
      count[i] ??= fromParent ?? levels(i)?.start ?? 0;
    }
    for (let i = index + 1; i < LEVELS; i += 1) {
      const restart = levels(i)?.restart ?? null;
      if (restart === null || (restart > 0 && index < restart)) {
        count[i] = undefined;
        restartAt[i] = num.starts[i] ?? levels(i)?.start ?? 0;
      }
    }

    if (level.hidden || level.format === 'bullet') return null;
    let unknown = false;
    const label = level.text.replace(/%([1-9])/g, (_, digit: string) => {
      const i = Number(digit) - 1;
      const own = levels(i);
      const format = own?.format ?? 'decimal';
      const out = written(count[i] ?? own?.start ?? 0, level.legal && format !== 'decimalZero' ? 'decimal' : format);
      if (out === null) unknown = true;
      return out ?? '';
    });
    if (unknown || label.trim() === '') return null;
    return level.suffix === 'nothing' ? label : `${label} `;
  };
};

const OPENING = '([{';
const CLOSING = ')]}:।';
const STOPS = '.\u002d\u2013\u2014';
const SPACE = /\s/;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** True when the text itself begins with the number: "3.", "3)", "(a)" or "3" and a tab, letters in the same case. */
const typedByHand = (label: string, text: string): boolean => {
  let from = 0;
  let to = label.length;
  while (from < to && (OPENING.includes(label[from]!) || SPACE.test(label[from]!))) from += 1;
  while (to > from && (CLOSING.includes(label[to - 1]!) || STOPS.includes(label[to - 1]!) || SPACE.test(label[to - 1]!))) to -= 1;
  const core = label.slice(from, to);
  if (core === '') return false;
  let at = 0;
  while (at < text.length && SPACE.test(text[at]!)) at += 1;
  const bracket = OPENING.includes(text[at] ?? ' ');
  if (bracket) at += 1;
  if (!text.startsWith(core, at)) return false;
  at += core.length;
  const next = text[at] ?? '';
  // "10:30 a.m." is a time and no number 10.
  if (next === ':' && LETTER_OR_DIGIT.test(text[at + 1] ?? '')) return false;
  if (next === '\t' || (next !== '' && CLOSING.includes(next))) return true;
  // "3 - 4 months later" and "A. Sharma" are words of the paragraph. A stop counts only right behind the number and
  // before a space, and a letter with a bare stop only when the list itself writes its letters without brackets.
  if (next !== '.' || bracket) return false;
  if (LETTER_OR_DIGIT.test(text[at + 1] ?? '')) return false;
  return /\p{N}$/u.test(core) || label.trim().endsWith('.');
};

/** The paragraph with its number before it. A number the advocate also typed by hand is not written twice. */
export const withNumber = (label: string, text: string): string =>
  text.trim() === '' || typedByHand(label, text) || text.startsWith(`${label.trim()} `) ? text : label + text;

/** True when a footnote or endnote part holds a note of the writer's own with words in it. */
export const hasNoteWords = (xml: string): boolean => {
  let own = false;
  let found = false;
  walk(xml, {
    open: (local, a) => {
      if (local === 'footnote' || local === 'endnote') own = a['type'] === undefined || a['type'] === 'normal';
    },
    text: (chunk, path) => { if (own && path[path.length - 1] === 't' && chunk.trim() !== '') found = true; },
  }, Number.POSITIVE_INFINITY);   // long notes are ordinary, and the unzip already limits the size of a part
  return found;
};
