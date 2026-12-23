// S2-7: the hard cases of judgmentLeaks beyond the planner's tests: a long judgment inside a second, JSON escapes,
// a stored body that is not JSON at all, the allowed passages, and the words that must not count as a leak.
import { describe, expect, it } from 'vitest';
import { judgmentLeaks } from './ikSession';

const JUDGMENT = 'The appellant Quillmere was never served with the notice. ' +
  'The Board of Varnal acted without hearing. Hence the order is set aside and the matter remitted.';

/** A judgment of about the length a real report reaches, made of numbered sentences so every run of it is unique. */
const longJudgment = (): string => {
  const sentences: string[] = [];
  let at = 0;
  let length = 0;
  while (length < 500_000) {
    at += 1;
    const sentence = `Paragraph ${at} records that exhibit number ${at * 7} was produced by the office ` +
      'and that the party relying on it was heard on that day.';
    sentences.push(sentence);
    length += sentence.length + 1;
  }
  return sentences.join(' ');
};

const escapeAsJson = (text: string): string =>
  [...text].map((ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`).join('');

describe('judgmentLeaks: a long judgment', () => {
  it('checks a 500000 character judgment inside a second and finds nothing in a draft of offsets', () => {
    const judgment = longJudgment();
    expect(judgment.length).toBeGreaterThanOrEqual(500_000);
    const stored = JSON.stringify({ authorities: [{ passage: { id: 'p1', start: 4, end: 40, sha256: 'b'.repeat(64) } }] });
    const started = performance.now();
    const leaks = judgmentLeaks(stored, judgment, []);
    const took = performance.now() - started;
    expect(leaks).toEqual([]);
    expect(took).toBeLessThan(1000);
  });

  it('still finds a run taken from the far end of that judgment inside a second', () => {
    const judgment = longJudgment();
    const tail = judgment.slice(-400, -300);
    const started = performance.now();
    const leaks = judgmentLeaks(JSON.stringify({ note: `Quoted: ${tail}` }), judgment, []);
    const took = performance.now() - started;
    expect(leaks.length).toBeGreaterThan(0);
    expect(took).toBeLessThan(1000);
  });
});

describe('judgmentLeaks: how the stored text is written', () => {
  it('reads the escapes JSON writes for a newline and for a Devanagari letter', () => {
    const hi = 'अपीलकर्ता को कभी भी नोटिस नहीं दिया गया और बोर्ड ने सुनवाई के बिना आदेश पारित किया।';
    const lineWrapped = JSON.stringify({ q: 'The Board of Varnal acted\nwithout hearing.' });
    expect(judgmentLeaks(lineWrapped, JUDGMENT, []).length).toBeGreaterThan(0);
    // The same Hindi text written out with \u escapes instead of the letters themselves.
    const escaped = `{"q":"${escapeAsJson(hi.slice(0, 60))}"}`;
    expect(judgmentLeaks(escaped, hi, []).length).toBeGreaterThan(0);
  });

  it('reads a stored body that is not JSON at all', () => {
    const raw = 'saved text: The Board of Varnal acted without hearing.\\n\\nNext line.';
    expect(judgmentLeaks(raw, JUDGMENT, []).length).toBeGreaterThan(0);
  });

  it('finds a run in a stored non-JSON text whose judgment holds a backslash before n', () => {
    const left = 'A'.repeat(15);
    const right = 'B'.repeat(15);
    const judgment = `${left}\\n${right}`;
    expect(judgment.length).toBe(32);
    const stored = `note: ${left}\\\\n${right} end`;
    expect(judgmentLeaks(stored, judgment, []).length).toBeGreaterThan(0);
  });

  it('looks inside nested lists and objects, and never at numbers', () => {
    const nested = JSON.stringify({ a: [{ b: { c: ['x', 'The Board of Varnal acted without hearing.'] } }] });
    expect(judgmentLeaks(nested, JUDGMENT, []).length).toBeGreaterThan(0);
    expect(judgmentLeaks(JSON.stringify({ start: 4, end: 40, len: 123456789 }), JUDGMENT, [])).toEqual([]);
  });
});

describe('judgmentLeaks: what may stay', () => {
  it('allows a passage wherever it stands, and each allowed passage alike', () => {
    const first = 'The appellant Quillmere was never served with the notice.';
    const second = 'The Board of Varnal acted without hearing.';
    expect(judgmentLeaks(JSON.stringify({ a: first, b: second }), JUDGMENT, [first, second])).toEqual([]);
    expect(judgmentLeaks(JSON.stringify({ a: `${first} ${first}` }), JUDGMENT, [first])).toEqual([]);
  });

  it('matches an allowed passage however its spacing was stored', () => {
    const passage = 'The Board of Varnal acted without hearing.';
    expect(judgmentLeaks(JSON.stringify({ a: 'The Board of Varnal   acted without\nhearing.' }), JUDGMENT, [passage]))
      .toEqual([]);
  });

  it('counts nothing below the shortest run, and reports nothing for a judgment shorter than it', () => {
    expect(judgmentLeaks(JSON.stringify({ q: 'the order is' }), JUDGMENT, [])).toEqual([]);
    expect(judgmentLeaks(JSON.stringify({ q: 'The appellant' }), 'Short.', [])).toEqual([]);
    // The shortest run may be asked for, and then a shorter phrase does count.
    expect(judgmentLeaks(JSON.stringify({ q: 'the order is' }), JUDGMENT, [], 12).length).toBeGreaterThan(0);
  });

  it('needs a run of the shortest length: a sentence sharing only a short phrase is not a leak', () => {
    // Shares "The Board of Varnal " with the judgment, which is shorter than the shortest run.
    expect(judgmentLeaks(JSON.stringify({ q: 'The Board of Varnal met quietly.' }), JUDGMENT, [])).toEqual([]);
    // The other direction: a shared run longer than the shortest length counts even when the rest of the sentence is
    // not the judgment's, because that much of the judgment was copied.
    expect(judgmentLeaks(JSON.stringify({ q: 'The Board of Varnal acted without a hearing.' }), JUDGMENT, []).length)
      .toBeGreaterThan(0);
  });

  it('reports each run once, and the run it reports is the judgment’s own words', () => {
    const stored = JSON.stringify({ a: 'The Board of Varnal acted without hearing.', b: 'The Board of Varnal acted without hearing.' });
    const leaks = judgmentLeaks(stored, JUDGMENT, []);
    expect(leaks).toEqual(['The Board of Varnal acted without hearing.']);
  });
});
