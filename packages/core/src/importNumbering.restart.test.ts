// Word's automatic paragraph numbers: a lower level restarted under a parent paragraph of another w:num of the
// same list takes the start value of the parent paragraph's w:num, not the child's own. Invented words only.
import { describe, expect, it } from 'vitest';
import { extractImportText } from './importText';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const lvl = (i: number, fmt: string, text: string) =>
  `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/></w:lvl>`;
const p = (text: string, num: [number, number]) => '<w:p><w:pPr>'
  + `<w:numPr><w:ilvl w:val="${num[1]}"/><w:numId w:val="${num[0]}"/></w:numPr>`
  + `</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
const num = (id: number, start: number | null) => `<w:num w:numId="${id}"><w:abstractNumId w:val="0"/>`
  + (start === null ? '' : `<w:lvlOverride w:ilvl="1"><w:startOverride w:val="${start}"/></w:lvlOverride>`)
  + '</w:num>';

const numbering = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0">`
  + `${lvl(0, 'decimal', '%1.')}${lvl(1, 'decimal', '%1.%2')}${lvl(2, 'decimal', '%1.%2.%3')}</w:abstractNum>`
  + `${num(1, null)}${num(2, 5)}${num(3, 5)}${num(4, 8)}</w:numbering>`;

const lvlFrom = (i: number, start: number, fmt: string, text: string) =>
  `<w:lvl w:ilvl="${i}"><w:start w:val="${start}"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/></w:lvl>`;

// A child w:num that replaces level 1 with letters from (e), over a parent list whose decimal level 1 starts at 0.
const groundNumbering = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0">`
  + `${lvl(0, 'decimal', '%1.')}${lvlFrom(1, 0, 'decimal', '(%2)')}</w:abstractNum>`
  + `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`
  + `<w:num w:numId="2"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="1">`
  + `<w:lvl w:ilvl="1"><w:start w:val="5"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="(%2)"/></w:lvl>`
  + `</w:lvlOverride></w:num></w:numbering>`;

const read = (body: string, numberingXml = numbering) => {
  const all: Record<string, string> = {
    'word/document.xml': `<w:document ${W}><w:body>${body}</w:body></w:document>`,
    'word/numbering.xml': numberingXml,
  };
  return extractImportText({ fileName: 'order.docx', mime: null, bytes: new Uint8Array([0x50, 0x4b, 3, 4]), pasted: null },
    { unzip: async (_zip, name) => (all[name] === undefined ? null : new TextEncoder().encode(all[name])) });
};

describe('a level restarted under a parent paragraph of another w:num of the same list', () => {
  it('restarts from the parent w:num start, not the child override', async () => {
    const r = await read(p('one', [1, 0]) + p('two', [1, 0]) + p('three', [1, 0]) + p('leaf', [2, 1]));
    expect(r.text.split('\n')).toEqual(['1. one', '2. two', '3. three', '3.1 leaf']);
  });

  it('takes the parent override over the child override', async () => {
    const r = await read(p('one', [3, 0]) + p('two', [3, 0]) + p('leaf', [4, 1]));
    expect(r.text.split('\n')).toEqual(['1. one', '2. two', '2.5 leaf']);
  });

  it('counts a level never written with the parent override', async () => {
    const r = await read(p('one', [3, 0]) + p('two', [3, 0]) + p('deep', [4, 2]));
    expect(r.text.split('\n')).toEqual(['1. one', '2. two', '2.5.1 deep']);
  });

  it('keeps the child level start and format where the child replaces the level', async () => {
    const r = await read(p('first head', [1, 0]) + p('First ground', [2, 1]) + p('Second ground', [2, 1]),
      groundNumbering);
    expect(r.text.split('\n')).toEqual(['1. first head', '(e) First ground', '(f) Second ground']);
  });
});
