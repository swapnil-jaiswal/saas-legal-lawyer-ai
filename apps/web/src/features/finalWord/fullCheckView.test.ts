// The words and pieces of one difference on the full final Word check screen. Invented data only.
import { describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { Piece, PieceMark, WordCompare, WordItem } from '@arzi/core/wordFull/types';
import type { T } from '../../contractNext';
import { kindText, markText, neighbourContext, placeText, sideTokens, smallCount } from './fullCheckView';

const t: T = (key, params) => translate('en', key, params);

const piece = (kind: Piece['kind'], text: string, mark?: PieceMark): Piece =>
  ({ kind, text, ...(mark === undefined ? {} : { mark }) });

const item = (over: Partial<WordItem> & { index: number }): WordItem => ({
  kind: 'changed',
  part: 'body',
  paragraph: { draft: 1, file: 1 },
  draft: [],
  file: [],
  marks: [],
  ...over,
});

const compare = (items: WordItem[], parts: WordCompare['parts'] = []): WordCompare => ({
  state: items.length > 0 ? 'differences' : 'none',
  items,
  parts,
  couldNot: [],
  matchPercent: 100,
  unlike: false,
  notes: { numberedParagraphs: 0, oldFonts: [], unusedParts: [], counts: [], notText: [], calculatedFields: 0 },
});

describe('placeText', () => {
  it('names a body paragraph, using the side that has pieces when one is empty', () => {
    expect(placeText(t, item({ index: 0, paragraph: { draft: 4, file: 4 } }))).toBe('Body, paragraph 4');
    expect(placeText(t, item({ index: 0, paragraph: { draft: 0, file: 9 }, file: [piece('text', 'x')] }))).toBe('Body, paragraph 9');
  });
  it('names a header, footer, note, comment, text box and an unused part', () => {
    expect(placeText(t, item({ index: 0, part: 'header:2:first' }))).toBe('Header 2');
    expect(placeText(t, item({ index: 0, part: 'footer:3:even' }))).toBe('Footer 3');
    expect(placeText(t, item({ index: 0, part: 'footnotes', inside: { kind: 'note', id: '7' } }))).toBe('Footnote 7');
    expect(placeText(t, item({ index: 0, part: 'endnotes', inside: { kind: 'note', id: '2' } }))).toBe('Endnote 2');
    expect(placeText(t, item({ index: 0, part: 'comments', inside: { kind: 'comment', id: '5' } }))).toBe('Comment 5');
    expect(placeText(t, item({ index: 0, inside: { kind: 'box', id: '3' } }))).toBe('Text box 3');
    expect(placeText(t, item({ index: 0, part: 'unused:word/header9.xml' }))).toBe('word/header9.xml: not used in the document');
  });
});

describe('kindText', () => {
  it('says nothing for a plain change and the kind words for every other kind', () => {
    expect(kindText(t, item({ index: 0 }))).toBeNull();
    expect(kindText(t, item({ index: 0, kind: 'tracked_deleted' }))).toBe('marked as deleted in Word');
    expect(kindText(t, item({ index: 0, kind: 'tracked_inserted' }))).toBe('inserted in Word (tracked)');
    expect(kindText(t, item({ index: 0, kind: 'comment', anchoredTo: 'the fee' }))).toBe('comment on “the fee”');
    expect(kindText(t, item({ index: 0, kind: 'number_added' }))).toBe('automatic number added');
    expect(kindText(t, item({ index: 0, kind: 'number_removed' }))).toBe('automatic number removed');
    expect(kindText(t, item({ index: 0, kind: 'part_added' }))).toBe('part added');
    expect(kindText(t, item({ index: 0, kind: 'part_removed' }))).toBe('part removed');
  });
  it('shows both instructions of a changed field', () => {
    const changed = item({ index: 0, kind: 'field_changed', fields: {
      draft: { instruction: ' HYPERLINK "a" ', code: 'HYPERLINK', calculated: false },
      file: { instruction: ' HYPERLINK "b" ', code: 'HYPERLINK', calculated: false },
    } });
    expect(kindText(t, changed)).toBe('field changed:  HYPERLINK "a"  →  HYPERLINK "b" ');
  });
});

describe('sideTokens', () => {
  it('shows what cannot be seen as its word where it stands', () => {
    const it0 = item({ index: 0, draft: [piece('text', 'a\u00a0b\u200dc'), piece('tab', ''), piece('line_break', ''),
      piece('page_break', '')] });
    const tokens = sideTokens(t, it0, 'draft');
    expect(tokens.map((token) => token.text)).toEqual(['a', '[no-break space]', 'b', '[joiner]', 'c', '[tab]', '[line break]', '[page break]']);
  });
  it('shows each space of a small difference as [space] and leaves the spaces of any other alone', () => {
    const small = item({ index: 0, marks: ['small'], draft: [piece('text', 'a  b')] });
    expect(sideTokens(t, small, 'draft').map((token) => token.text)).toEqual(['a', '[space]', '[space]', 'b']);
    const plain = item({ index: 0, draft: [piece('text', 'a  b')] });
    expect(sideTokens(t, plain, 'draft').map((token) => token.text)).toEqual(['a  b']);
  });
  it('shows the saved value of a field as text, and a calculated field start as its word', () => {
    const info = { instruction: ' PAGE ', code: 'PAGE', calculated: true };
    const page = item({ index: 0, fields: { draft: info, file: info }, draft: [
      piece('field_start', '', { field: 0 }), piece('text', '2', { field: 0 }), piece('field_end', '', { field: 0 }),
    ] });
    expect(sideTokens(t, page, 'draft').map((token) => token.text)).toEqual(['{page number}', '2']);
    const other = { instruction: ' SECTIONPAGES ', code: 'SECTIONPAGES', calculated: true };
    const sections = item({ index: 0, fields: { file: other }, file: [piece('field_start', '', { field: 0 })] });
    expect(sideTokens(t, sections, 'file').map((token) => token.text)).toEqual(['{field SECTIONPAGES}']);
    const link = { instruction: ' HYPERLINK "x" ', code: 'HYPERLINK', calculated: false };
    const hyperlink = item({ index: 0, fields: { file: link }, file: [piece('field_start', '', { field: 0 }), piece('text', 'x', { field: 0 })] });
    expect(sideTokens(t, hyperlink, 'file').map((token) => token.text)).toEqual(['x']);
  });
  it('puts the words of a tracked or hidden piece right after it, once in a run', () => {
    const it0 = item({ index: 0, draft: [
      piece('text', 'gone', { tracked: 'deleted' }), piece('text', ' too', { tracked: 'deleted' }),
      piece('text', 'new', { tracked: 'inserted' }), piece('text', 'dark', { hidden: true }),
    ] });
    const tokens = sideTokens(t, it0, 'draft');
    expect(tokens.map((token) => `${token.role}:${token.text}`)).toEqual([
      'struck:gone', 'note:marked as deleted in Word', 'struck: too', 'text:new', 'note:inserted in Word (tracked)',
      'text:dark', 'note:hidden in Word',
    ]);
  });
});

describe('neighbourContext', () => {
  const words = (n: number, at: number): string => Array.from({ length: n }, (_, i) => `w${at + i}`).join(' ');
  it('takes up to eight words from the equal stretch before and after the item, each side its own', () => {
    const before = Array.from({ length: 10 }, (_, i) => `b${i}`).join(' ');
    const after = Array.from({ length: 10 }, (_, i) => `a${i}`).join(' ');
    const it0 = item({ index: 0, draft: [piece('text', 'old')], file: [piece('text', 'new')] });
    const result = compare([it0], [{
      key: 'body',
      stretches: [
        { same: true, draft: [piece('text', before)], file: [piece('text', before.replace('b8', 'B8'))] },
        { same: false, item: 0 },
        { same: true, draft: [piece('text', after)], file: [piece('text', after)] },
      ],
    }]);
    expect(neighbourContext(result, it0, 'draft')).toEqual({ before: '… b2 b3 b4 b5 b6 b7 b8 b9', after: `a0 a1 a2 a3 a4 a5 a6 a7 …` });
    expect(neighbourContext(result, it0, 'file').before).toContain('B8');
  });
  it('takes what it has when the stretch is short and nothing when there is no neighbouring equal stretch', () => {
    const it0 = item({ index: 0 });
    const result = compare([it0], [{ key: 'body', stretches: [
      { same: true, draft: [piece('text', 'one two')], file: [piece('text', 'one two')] },
      { same: false, item: 0 },
    ] }]);
    expect(neighbourContext(result, it0, 'draft')).toEqual({ before: 'one two', after: '' });
    expect(neighbourContext(result, it0, 'file')).toEqual({ before: 'one two', after: '' });
    expect(neighbourContext(compare([it0]), it0, 'draft')).toEqual({ before: '', after: '' });
  });
  it('reads a tab and a paragraph end as a word break', () => {
    const it0 = item({ index: 0 });
    const result = compare([it0], [{ key: 'body', stretches: [
      { same: true, draft: [piece('text', `${words(3, 0)}`), piece('tab', ''), piece('text', 'z'), piece('paragraph_end', '\n')],
        file: [piece('text', 'x')] },
      { same: false, item: 0 },
    ] }]);
    // The paragraph end before the item stays a word break where the context meets it.
    expect(neighbourContext(result, it0, 'draft').before).toBe('w0 w1 w2 z ');
  });
});

describe('markText and smallCount', () => {
  it('counts the items marked small without moving any of them', () => {
    const items = [item({ index: 0, marks: ['small'] }), item({ index: 1, marks: ['date'] }), item({ index: 2, marks: ['small', 'number'] })];
    expect(smallCount(compare(items))).toBe(2);
    expect(items.map((entry) => entry.index)).toEqual([0, 1, 2]);
  });
  it('gives the chip word of each mark', () => {
    expect(markText(t, 'date')).toBe('date');
    expect(markText(t, 'amount')).toBe('amount');
    expect(markText(t, 'citation')).toBe('citation');
    expect(markText(t, 'number')).toBe('number');
    expect(markText(t, 'hidden')).toBe('hidden');
    expect(markText(t, 'small')).toBe('small');
  });
});
