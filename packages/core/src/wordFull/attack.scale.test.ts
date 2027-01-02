// Attack tests for the full final Word check: scale, Devanagari, place and whitespace. The web path is tested in
// apps/web/src/features/finalWord/attack.view.test.ts.
// Every name, place, date, amount and sentence is invented. Each test builds a package and asks the real check.
import { describe, expect, it } from 'vitest';
import { doc, para, writeDoc } from './testKit';
import type { DocSpec } from './testKit';
import { check, words } from './proofKit';
import type { WordCompare, WordItem } from './types';

const specs = (draft: DocSpec, file: DocSpec): WordCompare => check(writeDoc(draft), writeDoc(file));

const draftWords = (item: WordItem): string => words(item.draft);
const fileWords = (item: WordItem): string => words(item.file);

describe('scale: a very long paragraph', () => {
  it('30000 words, one change in the middle and one at the end: shown with the right words, and the check ends', () => {
    const count = 30000;
    const draftWordsList = Array.from({ length: count }, (_, i) => `w${i}`);
    const fileWordsList = [...draftWordsList];
    fileWordsList[15000] = 'Zorawar';
    fileWordsList[count - 1] = 'Kelvani';
    const result = specs(doc(para(draftWordsList.join(' '))), doc(para(fileWordsList.join(' '))));
    expect(result.state).toBe('differences');
    const draftShown = result.items.map(draftWords).join('|');
    const fileShown = result.items.map(fileWords).join('|');
    expect(draftShown).toContain('w15000');
    expect(fileShown).toContain('Zorawar');
    expect(fileShown).toContain('Kelvani');
    // The item must show the changed words, not the whole paragraph.
    for (const item of result.items) {
      expect(draftWords(item).length, `draft words of item ${item.index}`).toBeLessThan(200);
      expect(fileWords(item).length, `file words of item ${item.index}`).toBeLessThan(200);
    }
  }, 60000);
});

describe('Devanagari paper', () => {
  const base = (line: string): DocSpec => doc(
    para('यह कि वादी ने दिनांक १२.०३.२०३० को नगर में दिए।'),
    para('साक्ष्य के रूप में सुन्द्रक का कथन दर्ज है।'),
    para(line),
  );

  it('one word changed is shown with the right words and place', () => {
    const result = specs(base('अंतिम पंक्ति यहाँ है।'), base('अंतिम पंक्ति वहाँ है।'));
    expect(result.state).toBe('differences');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]!.part).toBe('body');
    expect(result.items[0]!.paragraph).toEqual({ draft: 3, file: 3 });
    expect(draftWords(result.items[0]!)).toContain('यहाँ');
    expect(fileWords(result.items[0]!)).toContain('वहाँ');
  });

  it('a nukta word change is shown with the right words', () => {
    const draft = base('फ़कीर का नाम लिखा है।');
    const file = base('फ़कीर का नाम लिखा है।');
    file.sections[0]!.blocks[2] = para('फ़कीर का काम लिखा है।');
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    expect(fileWords(result.items[0]!)).toContain('काम');
    expect(draftWords(result.items[0]!)).toContain('नाम');
  });

  it('the same letter composed and decomposed (nukta) is no difference', () => {
    const a = doc(para('फ़कीर आया।'));
    const b = doc(para('फ\u093cकीर आया।'));
    const result = specs(a, b);
    expect(result.state).toBe('none');
  });

  it('one matra changed is shown with the right words', () => {
    const draft = base('अंतिम पंक्ति यहाँ है।');
    const file = base('अंतिम पंक्ति यहाँ है।');
    file.sections[0]!.blocks[1] = para('साक्ष्य के रूप में सिन्द्रक का कथन दर्ज है।');
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]!.paragraph).toEqual({ draft: 2, file: 2 });
    expect(draftWords(result.items[0]!)).toContain('सुन्द्रक');
    expect(fileWords(result.items[0]!)).toContain('सिन्द्रक');
  });

  it('a Hindi digit changed is shown with the right words', () => {
    const draft = base('अंतिम पंक्ति यहाँ है।');
    const file = base('अंतिम पंक्ति यहाँ है।');
    file.sections[0]!.blocks[0] = para('यह कि वादी ने दिनांक १२.०३.२०३१ को नगर में दिए।');
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    expect(result.items).toHaveLength(1);
    expect(fileWords(result.items[0]!)).toContain('२०३१');
    expect(draftWords(result.items[0]!)).toContain('२०३०');
  });

  it('a ZWNJ added inside a word is shown with the right words', () => {
    const draft = base('साक्ष्य में क्ष का अक्षर है।');
    const file = base('साक्ष्य में क्\u200cष का अक्षर है।');
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]!.part).toBe('body');
    expect(fileWords(result.items[0]!)).toContain('क्\u200cष');
  });
});

describe('place: right part and right paragraph', () => {
  it('the same text moved from body to footnote is shown in both parts', () => {
    const draft: DocSpec = {
      sections: [{ blocks: [para('First line.'), para('Moved words here.'), para('Last line.')] }],
      footnotes: { 1: [para('Note one stays.')] },
    };
    const file: DocSpec = {
      sections: [{ blocks: [para('First line.'), para('Last line.')] }],
      footnotes: { 1: [para('Note one stays.'), para('Moved words here.')] },
    };
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    const parts = result.items.map((item) => item.part);
    expect(parts).toEqual(['body', 'footnotes']);
    expect(draftWords(result.items[0]!)).toContain('Moved words here.');
    expect(fileWords(result.items[1]!)).toContain('Moved words here.');
  });

  it('two identical paragraphs where only the second changes give paragraph 2', () => {
    const draft = doc(para('Repeat line.'), para('Repeat line.'), para('End.'));
    const file = doc(para('Repeat line.'), para('Repeat line changed.'), para('End.'));
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]!.paragraph).toEqual({ draft: 2, file: 2 });
    expect(draftWords(result.items[0]!)).toBe('');
    expect(fileWords(result.items[0]!)).toContain('changed');
  });

  it('a change in the last paragraph of the second section header is header:2:default', () => {
    const draft: DocSpec = {
      sections: [
        { blocks: [para('First section.')] },
        { blocks: [para('Second section.')], header: { default: [para('Head one.'), para('Head two.'), para('Head last.')] } },
      ],
    };
    const file: DocSpec = {
      sections: [
        { blocks: [para('First section.')] },
        { blocks: [para('Second section.')], header: { default: [para('Head one.'), para('Head two.'), para('Head end.')] } },
      ],
    };
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]!.part).toBe('header:2:default');
    expect(result.items[0]!.paragraph).toEqual({ draft: 3, file: 3 });
    expect(draftWords(result.items[0]!)).toContain('last');
    expect(fileWords(result.items[0]!)).toContain('end');
  });

  it('the same word changed in two places of one paragraph gives two items in order', () => {
    const draft = doc(para('One kelp and two kelp then end.'));
    const file = doc(para('One zor and two kelv then end.'));
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    expect(result.items).toHaveLength(2);
    expect(result.items.map((item) => item.index)).toEqual([0, 1]);
    expect(draftWords(result.items[0]!)).toContain('kelp');
    expect(fileWords(result.items[0]!)).toContain('zor');
    expect(draftWords(result.items[1]!)).toContain('kelp');
    expect(fileWords(result.items[1]!)).toContain('kelv');
  });
});

describe('whitespace only changes are shown, never none', () => {
  it('a tab replaced by spaces', () => {
    const draft = doc(para('Left', { tab: true }, 'Right'));
    const file = doc(para('Left   Right'));
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.some((item) => item.draft.some((piece) => piece.kind === 'tab'))).toBe(true);
    expect(fileWords(result.items[0]!)).toBe('   ');
  });

  it('a non-breaking space for a space', () => {
    const draft = doc(para('The sum of Rs. 5,000 is paid.'));
    const file = doc(para('The sum of Rs.\u00a05,000 is paid.'));
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    expect(result.items).toHaveLength(1);
    expect(draftWords(result.items[0]!)).toBe(' ');
    expect(fileWords(result.items[0]!)).toBe('\u00a0');
  });

  it('two paragraphs joined into one', () => {
    const draft = doc(para('First part.'), para('Second part.'));
    const file = doc(para('First part. Second part.'));
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.some((item) => item.draft.some((piece) => piece.kind === 'paragraph_end'))).toBe(true);
  });

  it('one paragraph split in two', () => {
    const draft = doc(para('First part. Second part.'));
    const file = doc(para('First part.'), para('Second part.'));
    const result = specs(draft, file);
    expect(result.state).toBe('differences');
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.some((item) => item.file.some((piece) => piece.kind === 'paragraph_end'))).toBe(true);
  });
});
