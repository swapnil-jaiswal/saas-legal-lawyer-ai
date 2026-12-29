// Word's automatic paragraph numbers: an override that restarts under a new parent, a list style link, and a
// default paragraph style that carries a list. Invented words only.
import { describe, expect, it } from 'vitest';
import { extractImportText } from './importText';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const lvl = (i: number, fmt: string, text: string, extra = '') =>
  `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/>${extra}</w:lvl>`;
const p = (text: string, num?: [number, number], style?: string) => '<w:p><w:pPr>'
  + (style === undefined ? '' : `<w:pStyle w:val="${style}"/>`)
  + (num === undefined ? '' : `<w:numPr><w:ilvl w:val="${num[1]}"/><w:numId w:val="${num[0]}"/></w:numPr>`)
  + `</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
const bare = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;

const read = (body: string, parts: Record<string, string> = {}) => {
  const all: Record<string, string> = { 'word/document.xml': `<w:document ${W}><w:body>${body}</w:body></w:document>`,
    ...parts };
  return extractImportText({ fileName: 'order.docx', mime: null, bytes: new Uint8Array([0x50, 0x4b, 3, 4]), pasted: null },
    { unzip: async (_zip, name) => (all[name] === undefined ? null : new TextEncoder().encode(all[name])) });
};

describe('an override holds each time its level restarts', () => {
  const numbering = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0">`
    + `${lvl(0, 'decimal', '%1.')}${lvl(1, 'decimal', '(%2)')}</w:abstractNum>`
    + '<w:num w:numId="1"><w:abstractNumId w:val="0"/>'
    + '<w:lvlOverride w:ilvl="1"><w:startOverride w:val="5"/></w:lvlOverride></w:num></w:numbering>';

  it('gives 1. / (5) / (6) / 2. / (5) for the parent and child sequence', async () => {
    const r = await read(p('one', [1, 0]) + p('alpha', [1, 1]) + p('beta', [1, 1]) + p('two', [1, 0])
      + p('gamma', [1, 1]), { 'word/numbering.xml': numbering });
    expect(r.text.split('\n')).toEqual(['1. one', '(5) alpha', '(6) beta', '2. two', '(5) gamma']);
  });
});

describe('a list that links to a numbering style', () => {
  const numbering = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:numStyleLink w:val="ListStyle"/></w:abstractNum>`
    + `<w:abstractNum w:abstractNumId="1">${lvl(0, 'decimal', '%1.')}</w:abstractNum>`
    + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'
    + '<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>';
  const styles = `<w:styles ${W}><w:style w:type="numbering" w:styleId="ListStyle">`
    + '<w:pPr><w:numPr><w:numId w:val="2"/></w:numPr></w:pPr></w:style></w:styles>';

  it('takes its levels, and its count, from the list the style names', async () => {
    const r = await read(p('first', [1, 0]) + p('second', [1, 0]) + p('third', [2, 0]),
      { 'word/numbering.xml': numbering, 'word/styles.xml': styles });
    expect(r.text.split('\n')).toEqual(['1. first', '2. second', '3. third']);
  });

  it('gives no number when the links go in a circle', async () => {
    const looped = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:numStyleLink w:val="Loop"/></w:abstractNum>`
      + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';
    const loopStyles = `<w:styles ${W}><w:style w:type="numbering" w:styleId="Loop">`
      + '<w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style></w:styles>';
    const r = await read(p('clear', [1, 0]), { 'word/numbering.xml': looped, 'word/styles.xml': loopStyles });
    expect(r.text).toBe('clear');
  });
});

describe('a default paragraph style that carries a list', () => {
  const numbering = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0">`
    + `${lvl(0, 'decimal', '%1.')}${lvl(1, 'lowerLetter', '(%2)')}</w:abstractNum>`
    + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';
  const styles = `<w:styles ${W}><w:style w:type="paragraph" w:styleId="Normal" w:default="1">`
    + '<w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style></w:styles>';

  it('numbers paragraphs that name no style at all', async () => {
    const r = await read(bare('first') + bare('second'), { 'word/numbering.xml': numbering, 'word/styles.xml': styles });
    expect(r.text.split('\n')).toEqual(['1. first', '2. second']);
  });
});
