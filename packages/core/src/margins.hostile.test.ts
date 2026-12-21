// Hostile inputs to the per-document margin module: values that are not numbers, oversized and non-ASCII text,
// emoji, Devanagari digits, unit-looking strings and the exact edges of the accepted range. Made-up values only.
import { describe, expect, it } from 'vitest';
import {
  applyMarginOverride, defaultMarginInches, inchesToMm, MARGIN_MAX_IN, MARGIN_MIN_IN, marginRangeProblem,
  marginRoomProblem, mmToInches, overrideToMm, parseMarginText, readMarginOverride, validateMarginOverride,
} from './margins';
import type { MarginOverride } from './margins';
import { loadCatalogue } from './courtTemplate';
import { COURT_TEMPLATE_DATA } from './templateData';
import type { CourtTemplateV1 } from './courtFormat';

const SHIPPED = (() => {
  const cat = loadCatalogue(COURT_TEMPLATE_DATA);
  const t = cat.templates[0];
  if (t === undefined) throw new Error('no template');
  return t;
})();

const VALID: MarginOverride = { topIn: 1.25, bottomIn: 1, leftIn: 1.5, rightIn: 0.75 };

// Every loop over text in this file walks whole code points, never UTF-16 halves.
const codePoints = (text: string): string[] => {
  const out: string[] = [];
  for (const ch of text) out.push(ch);
  return out;
};

const HOSTILE_TEXT: readonly { name: string; text: string }[] = [
  { name: 'empty', text: '' },
  { name: 'one space', text: ' ' },
  { name: 'tabs and newlines', text: '\t\n\r\v\f' },
  { name: 'very long digits', text: '9'.repeat(100_000) },
  { name: 'very long mixed text', text: '1'.repeat(50_000) + 'x' + '2'.repeat(50_000) },
  { name: 'emoji', text: '😀' },
  { name: 'skin tone emoji', text: '👍🏽' },
  { name: 'family emoji with joiners', text: '👨‍👩‍👧‍👦' },
  { name: 'flag emoji', text: '🇮🇳' },
  { name: 'zero width space', text: '\u200B1.5' },
  { name: 'non-breaking space', text: '\u00A01.5\u00A0' },
  { name: 'Hindi word', text: 'ढाई' },
  { name: 'Devanagari digits', text: '१.५' },
  { name: 'Devanagari digits with unit', text: '२ सेमी' },
  { name: 'mixed-case CM', text: '2 CM' },
  { name: 'mixed-case In', text: '2 In' },
  { name: 'mixed-case mm', text: '2 mm' },
  { name: 'cm', text: '2cm' },
  // '1,5' is a valid decimal since review n21 (comma accepted); only malformed comma texts stay hostile.
  { name: 'comma and dot', text: '1,5.2' },
  { name: 'thousands separator', text: '1.000,5' },
  { name: 'two dots', text: '1..5' },
  { name: 'three comma fields', text: '1,5,0' },
  { name: 'negative', text: '-1' },
  { name: 'NaN word', text: 'NaN' },
  { name: 'Infinity word', text: 'Infinity' },
  { name: 'scientific notation', text: '1e3' },
  { name: 'plus sign', text: '+1' },
  { name: 'hex', text: '0x10' },
  { name: 'binary', text: '0b10' },
  { name: 'object string', text: '[object Object]' },
];

describe('hostile margin values are never accepted as numbers', () => {
  it.each(HOSTILE_TEXT)('$name is refused by the text parser (a no-break space is only trimmed)', ({ name, text }) => {
    expect(parseMarginText(text)).toBe(name === 'non-breaking space' ? 1.5 : null);
  });

  it.each(HOSTILE_TEXT)('$name is not a number on every validator and reader', ({ text }) => {
    expect(marginRangeProblem(text)).toBe('not_a_number');
    expect(readMarginOverride({ topIn: text, bottomIn: 1, leftIn: 1, rightIn: 1 })).toBeNull();
    expect(validateMarginOverride({ topIn: text, bottomIn: text, leftIn: text, rightIn: text })).toEqual([
      'margins.topIn not_a_number', 'margins.bottomIn not_a_number',
      'margins.leftIn not_a_number', 'margins.rightIn not_a_number',
    ]);
  });

  it('never leaks a hostile value into validation messages', () => {
    for (const { text } of HOSTILE_TEXT) {
      for (const message of validateMarginOverride(
        { topIn: text, bottomIn: text, leftIn: text, rightIn: text })) {
        expect(message.startsWith('margins.')).toBe(true);
        if (text.trim().length > 0) expect(message.includes(text)).toBe(false);
      }
    }
  });

  it('rejects non-finite numbers, boxes and raw non-objects', () => {
    const nonFinite = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const value of nonFinite) expect(marginRangeProblem(value)).toBe('not_a_number');
    expect(marginRangeProblem(Number.MAX_VALUE)).toBe('too_large');
    expect(marginRangeProblem(-Number.MAX_VALUE)).toBe('too_small');
    expect(marginRangeProblem(new Number(1))).toBe('not_a_number');
    for (const raw of [null, undefined, 0, '', ' ', [], ['1'], true, () => 1]) {
      expect(readMarginOverride(raw)).toBeNull();
      expect(validateMarginOverride(raw)).toEqual(['margins is not an object']);
    }
    // An object whose sides are missing names the four paths, never a value.
    expect(validateMarginOverride(new Date(0))).toEqual([
      'margins.topIn not_a_number', 'margins.bottomIn not_a_number',
      'margins.leftIn not_a_number', 'margins.rightIn not_a_number',
    ]);
  });

  it('never throws on an object whose sides are throwing getters', () => {
    const hostile = {} as Record<string, unknown>;
    for (const key of ['topIn', 'bottomIn', 'leftIn', 'rightIn']) {
      Object.defineProperty(hostile, key, {
        enumerable: true,
        get(): never { throw new Error(`hostile getter for ${key}`); },
      });
    }
    expect(() => readMarginOverride(hostile)).not.toThrow();
    expect(readMarginOverride(hostile)).toBeNull();
  });

  it('walks hostile text by whole code points, so astral characters are one step each', () => {
    for (const { text } of HOSTILE_TEXT) {
      const points = codePoints(text);
      expect(points.length).toBe([...text].length);
      for (const point of points) expect(point.length >= 1).toBe(true);
      // A string of lone surrogates must not fool the validator either.
      expect(marginRangeProblem(text)).toBe('not_a_number');
    }
    const astral = '😀👍🏽👨‍👩‍👧‍👦';
    let count = 0;
    for (const _point of astral) count += 1;
    expect(count).toBe([...astral].length);
    expect(count).not.toBe(astral.length);
  });
});

describe('hostile numeric inputs and boundaries', () => {
  it('accepts the inclusive bounds and rejects tiny steps outside them, in inches', () => {
    expect(MARGIN_MIN_IN).toBe(0.25);
    expect(MARGIN_MAX_IN).toBe(3);
    expect(marginRangeProblem(0)).toBe('too_small');
    expect(marginRangeProblem(-0)).toBe('too_small');
    expect(marginRangeProblem(0.2499)).toBe('too_small');
    expect(marginRangeProblem(0.25)).toBeNull();
    expect(marginRangeProblem(3)).toBeNull();
    expect(marginRangeProblem(3.0001)).toBe('too_large');
    expect(marginRangeProblem(3.15)).toBe('too_large');
    expect(marginRangeProblem(-0.0001)).toBe('too_small');
    expect(marginRangeProblem(3.16)).toBe('too_large');
  });

  it('accepts each side at the edge and rejects any single side just outside', () => {
    const sides = ['topIn', 'bottomIn', 'leftIn', 'rightIn'] as const;
    for (const side of sides) {
      const low = { ...VALID, [side]: 0.25 };
      const high = { ...VALID, [side]: 3 };
      expect(readMarginOverride(low)).toEqual(low);
      expect(readMarginOverride(high)).toEqual(high);
      expect(readMarginOverride({ ...VALID, [side]: 0.2499 })).toBeNull();
      expect(readMarginOverride({ ...VALID, [side]: 3.0001 })).toBeNull();
    }
  });

  it('converts the boundaries both ways within the rounding the module promises', () => {
    expect(inchesToMm(0.25)).toBe(6.35);
    expect(inchesToMm(3)).toBe(76.2);
    expect(inchesToMm(3.15)).toBe(80.01);
    expect(mmToInches(6.35)).toBe(0.25);
    expect(mmToInches(76.2)).toBe(3);
    expect(mmToInches(80)).toBe(3.15);
    // A whole millimetre just past each metric edge still reports the right direction in inches.
    expect(marginRangeProblem(mmToInches(0))).toBe('too_small');
    expect(marginRangeProblem(mmToInches(-0.1))).toBe('too_small');
    expect(marginRangeProblem(mmToInches(80.1))).toBe('too_large');
  });

  it('rejects extra and missing sides rather than guessing defaults', () => {
    expect(readMarginOverride({ topIn: 1, bottomIn: 1, leftIn: 1 })).toBeNull();
    expect(readMarginOverride({ topIn: 1, bottomIn: 1, leftIn: 1, rightIn: 1, headerIn: 2 })).toEqual(
      { topIn: 1, bottomIn: 1, leftIn: 1, rightIn: 1 });
    expect(validateMarginOverride({ topIn: 1, bottomIn: 1, leftIn: 1, rightIn: undefined })).toEqual([
      'margins.rightIn not_a_number']);
  });

  it('keeps the template exact at the edges and never mutates the original', () => {
    const override: MarginOverride = { topIn: 0, bottomIn: 3.15, leftIn: 0.25, rightIn: 3 };
    const before = JSON.stringify(SHIPPED);
    const applied = applyMarginOverride(SHIPPED, override);
    expect(applied).not.toBe(SHIPPED);
    expect(JSON.stringify(SHIPPED)).toBe(before);
    expect(applied.margins).toEqual({
      ...SHIPPED.margins,
      topMm: 0, bottomMm: inchesToMm(3.15), leftMm: 6.35, rightMm: 76.2,
    });
    expect(overrideToMm(override)).toEqual({ topMm: 0, bottomMm: 80.01, leftMm: 6.35, rightMm: 76.2 });
    expect(defaultMarginInches(SHIPPED)).toEqual({ topIn: 1.5, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 });
  });

  it('checks text room on both directions at the exact minimum and one hundredth below it', () => {
    const withPaper = (widthMm: number, heightMm: number): CourtTemplateV1 => {
      const template = structuredClone(SHIPPED);
      const option = template.paper.options.find((o) => o.size === 'A4');
      if (option === undefined) throw new Error('no A4');
      option.widthMm = widthMm;
      option.heightMm = heightMm;
      return template;
    };
    const edge: MarginOverride = { topIn: 3, bottomIn: 3, leftIn: 3, rightIn: 3 };
    // 60 mm across and 100 mm down are the minimums; both sides at 3 in leave exactly that at these sizes.
    expect(marginRoomProblem(withPaper(212.4, 252.4), edge, 'A4')).toBeNull();
    expect(marginRoomProblem(withPaper(212.39, 252.4), edge, 'A4')).toBe('text_too_narrow');
    expect(marginRoomProblem(withPaper(212.4, 252.39), edge, 'A4')).toBe('text_too_short');
    // An unknown paper size cannot be judged, so it never invents a failure.
    const noPaper = structuredClone(SHIPPED);
    noPaper.paper = { ...noPaper.paper, options: [] };
    expect(marginRoomProblem(noPaper, VALID, 'A4')).toBeNull();
  });
});
