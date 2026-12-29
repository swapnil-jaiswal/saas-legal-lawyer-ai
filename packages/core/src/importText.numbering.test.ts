// Word's automatic paragraph numbers, and the note that footnotes were left out. Invented words only.
import { withNumber } from './importNumbering';
import { describe, expect, it } from 'vitest';
import { extractImportText } from './importText';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const lvl = (i: number, fmt: string, text: string, extra = '') =>
  `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/>${extra}</w:lvl>`;
const NUMBERING = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0">${lvl(0, 'decimal', '%1.')}${lvl(1, 'lowerLetter', '(%2)')}`
  + `${lvl(2, 'lowerRoman', '%1.%2.%3')}</w:abstractNum>`
  + `<w:abstractNum w:abstractNumId="1">${lvl(0, 'hindiNumbers', '%1.')}${lvl(1, 'bullet', 'o')}</w:abstractNum>`
  + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>'
  + '<w:num w:numId="3"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="12"/></w:lvlOverride></w:num>'
  + '</w:numbering>';
const STYLES = `<w:styles ${W}><w:style w:type="paragraph" w:styleId="Base"><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>`
  + '<w:style w:type="paragraph" w:styleId="Child"><w:basedOn w:val="Base"/></w:style></w:styles>';

const p = (text: string, num?: [number, number], style?: string) => '<w:p><w:pPr>'
  + (style === undefined ? '' : `<w:pStyle w:val="${style}"/>`)
  + (num === undefined ? '' : `<w:numPr><w:ilvl w:val="${num[1]}"/><w:numId w:val="${num[0]}"/></w:numPr>`)
  + `</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;

const read = (body: string, parts: Record<string, string> = {}) => {
  const all: Record<string, string> = { 'word/document.xml': `<w:document ${W}><w:body>${body}</w:body></w:document>`,
    'word/numbering.xml': NUMBERING, 'word/styles.xml': STYLES, ...parts };
  return extractImportText({ fileName: 'order.docx', mime: null, bytes: new Uint8Array([0x50, 0x4b, 3, 4]), pasted: null },
    { unzip: async (_zip, name) => (all[name] === undefined ? null : new TextEncoder().encode(all[name])) });
};

describe('numbers Word puts before paragraphs', () => {
  it('writes levels, restarts, overrides and style numbering as Word shows them', async () => {
    const r = await read(p('one', [1, 0]) + p('sub', [1, 1]) + p('sub', [1, 1]) + p('deep', [1, 2]) + p('two', [1, 0])
      + p('again', [1, 1]) + p('plain') + p('styled', undefined, 'Child') + p('none', [0, 0], 'Child')
      + p('twelve', [3, 0]) + p('next', [1, 0]) + p('hindi', [2, 0]) + p('dot', [2, 1]));
    expect(r.text.split('\n')).toEqual(['1. one', '(a) sub', '(b) sub', '1.b.i deep', '2. two', '(a) again', 'plain',
      '3. styled', 'none', '12. twelve', '13. next', '१. hindi', 'dot']);
  });

  it('does not write a number typed by hand a second time', async () => {
    const r = await read(p('1. typed', [1, 0]) + p('2) typed', [1, 0]) + p('3 acres of land', [1, 0]) + p('4.5 lakh', [1, 0]));
    expect(r.text.split('\n')).toEqual(['1. typed', '2) typed', '3. 3 acres of land', '4. 4.5 lakh']);
  });

  it('reads the words as before when the numbering part is missing, broken or too large', async () => {
    for (const numbering of ['', '<w:numbering', '<!DOCTYPE x><a/>', `<w:numbering>${' '.repeat(5_000_000)}</w:numbering>`,
      `<a ${'x'.repeat(2_000_000)}>`, NUMBERING.replace('</w:numbering>', '')]) {
      expect((await read(p('one', [1, 0]), { 'word/numbering.xml': numbering })).text).toBe('one');
    }
  });
});

describe('footnotes left out', () => {
  const body = '<w:p><w:r><w:t>Held</w:t></w:r><w:r><w:footnoteReference w:id="1"/></w:r></w:p>';
  const notes = (words: string) => `<w:footnotes ${W}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:t>x</w:t></w:r></w:p>`
    + `</w:footnote><w:footnote w:id="1"><w:p><w:r><w:t>${words}</w:t></w:r></w:p></w:footnote></w:footnotes>`;

  it('says so only when a note of the writer holds words', async () => {
    expect((await read(body, { 'word/footnotes.xml': notes('See the register') })).footnotesLeft).toBe(true);
    expect((await read(body, { 'word/footnotes.xml': notes(' ') })).footnotesLeft).toBeUndefined();
    expect((await read(body)).footnotesLeft).toBeUndefined();
  });

  it('keeps the number before words that only look like one, and takes long runs of spaces in its stride', () => {
    for (const [label, text] of [['(a) ', 'A. Sharma was appointed'], ['3. ', '3 - 4 months later'], ['i. ', 'I. Khan came'],
      ['7. ', '7 - storeyed'], ['(c) ', 'C. Ramesh'],
      ['10. ', '10:30 a.m. he came']] as const) expect(withNumber(label, text)).toBe(label + text);
    for (const [label, text] of [['(a) ', '(a) typed'], ['(a) ', 'a) typed'], ['1. ', '1.\ttyped'], ['1. ', '(1) typed'],
      ['A. ', 'A. typed']] as const) expect(withNumber(label, text)).toBe(text);
    const spaces = ' '.repeat(200_000);
    const start = performance.now();
    expect(withNumber('1. ', `${spaces}x`)).toBe(`1. ${spaces}x`);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
