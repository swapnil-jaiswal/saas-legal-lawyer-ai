// The draft's file is really written and really read back, so the comparison starts from the words Word would show.
import { describe, expect, it, vi } from 'vitest';
import { checkFinalWord } from '@arzi/core/finalWord';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1, Paragraph } from '@arzi/core/matter';
import { parseCourtTemplate, unconfirmedPaths } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { readDraftAsFile, readEditedFile } from './finalWordReaders';
import { writeZipStore } from '../../export/zip';

const NOW = '2030-12-12T10:00:00.000Z';
const parsed = parseCourtTemplate(COURT_TEMPLATE_DATA[0]);
if (!parsed.ok) throw new Error('template');
const TEMPLATE = parsed.template;
const matterWith = (...texts: string[]): MatterBodyV1 => ({ ...emptyMatter(), sections: { facts: {
  sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, at): Paragraph => ({ id: `f${at + 1}`, text, factIds: [], basis: 'records' })) }] } } });
const inputFor = (matter: MatterBodyV1): Parameters<typeof readDraftAsFile>[0] => {
  let n = 0;
  const unconfirmed = unconfirmedPaths(TEMPLATE);
  return {
    // A gate that would stop the download: a citation is not confirmed and an import is pending.
    gateInput: { matter, template: TEMPLATE, unconfirmed, citationGate: { allowed: false, blocking: [], unlisted: 1 },
      annexures: { items: [], complete: true }, importPending: true, defects: [] },
    fileName: 'invented.docx',
    build: { matter, document: 'petition', template: TEMPLATE, usedFallback: false, unconfirmed, paperSize: 'legal', title: 'Invented writ',
      labels: new Map([['f1', '1'], ['f2', '2']]),
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }, now: NOW, newId: () => `n${++n}` },
  };
};

describe('finalWordReaders', () => {
  it('reports a draft with a hidden name not put back instead of saying it could not be prepared', async () => {
    await expect(readDraftAsFile(inputFor(matterWith('The name [[PARTY_1]] stands here.')))).rejects.toThrow('hidden name');
  });
  it('reports a damaged or unnumbered hidden form, and leaves an ordinary double bracket alone', async () => {
    for (const form of ['[[PARTY_X]]', '[[PARTY]]', '[[PARTY_1A]]']) {
      await expect(readDraftAsFile(inputFor(matterWith(`The name ${form} stands here.`)))).rejects.toThrow('hidden name');
    }
    const text = await readDraftAsFile(inputFor(matterWith('The form [[invented]] stands here.')));
    expect(text).toContain('invented');
  });
  it('reports a mixed-case or single-bracket form with a number as a hidden name', async () => {
    for (const form of ['[[Party 3]]', '[[PARTY 3]]', '[PARTY_1]', '[Party 3]']) {
      await expect(readDraftAsFile(inputFor(matterWith(`The name ${form} stands here.`)))).rejects.toThrow('hidden name');
    }
  });
  it('reads a sound file when the hidden code stands only in a superseded revision, and still refuses it in printing text', async () => {
    const old = { rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'f1', text: 'The name [[PARTY_1]] stood here.', factIds: [], basis: 'records' as const }] };
    const now = { rev: 2, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'f1', text: 'The shop was sealed on 12.03.2030.', factIds: [], basis: 'records' as const }] };
    const matter: MatterBodyV1 = { ...emptyMatter(), sections: { facts: { sectionId: 'facts', status: 'approved', currentRev: 2,
      staleBecause: null, revisions: [old, now] } } };
    const text = await readDraftAsFile(inputFor(matter));
    expect(text).toContain('sealed on 12.03.2030');
    const bare: MatterBodyV1 = { ...matter, sections: { facts: { ...matter.sections.facts!, revisions: [old,
      { ...now, paragraphs: [{ id: 'f1', text: 'The name [[PARTY]] stands here.', factIds: [], basis: 'records' }] }] } } };
    await expect(readDraftAsFile(inputFor(bare))).rejects.toThrow('hidden name');
  });
  it('leaves an ordinary word in brackets alone, while capitals alone stay a hidden name', async () => {
    for (const form of ['[[party]]', '[[Party]]']) {
      const text = await readDraftAsFile(inputFor(matterWith(`The word ${form} stands here.`)));
      expect(text).toContain('stands here');
    }
    await expect(readDraftAsFile(inputFor(matterWith('The name [[PARTY]] stands here.')))).rejects.toThrow('hidden name');
  });
  it('reads the draft through its own Word file, one paragraph a line with its number, and downloads nothing', async () => {
    const url = vi.spyOn(URL, 'createObjectURL');
    const text = await readDraftAsFile(inputFor(matterWith('The shop was sealed on 12.03.2030.', 'The fee was Rs. 5,00,000/-.')));
    const lines = (text ?? '').split('\n').map((line) => line.trim());
    expect(lines.filter((line) => /sealed on 12\.03\.2030/.test(line))).toHaveLength(1);
    expect(lines.find((line) => /sealed on/.test(line))).toMatch(/^1/);
    expect(lines.some((line) => /Rs\. 5,00,000\/-/.test(line))).toBe(true);
    expect(url).not.toHaveBeenCalled();
    url.mockRestore();
  });
  it('finds the one date that differs between two real files', async () => {
    const before = await readDraftAsFile(inputFor(matterWith('The shop was sealed on 12.03.2030.', 'The fee was Rs. 5,00,000/-.')));
    const after = await readDraftAsFile(inputFor(matterWith('The shop was sealed on 21.03.2030.', 'The fee was Rs. 5,00,000/-.')));
    const report = checkFinalWord(before ?? '', after ?? '');
    expect(report.unlike).toBe(false);
    expect(report.findings.filter((one) => one.kind === 'date').map((one) => one.words)).toEqual(['12.03.2030', '21.03.2030']);
    // The untouched draft gives no value and no lost paragraph number; its own unfilled places are shown as blanks.
    const same = checkFinalWord(before ?? '', before ?? '').findings;
    expect(same.filter((one) => one.kind !== 'blank')).toEqual([]);
  });
  it('answers the refusal for a file that is no Word file', async () => {
    expect(await readEditedFile(new File(['plain words'], 'edited.docx'))).toEqual({ refusal: 'not_read' });
  });
  it('reads a valid Word file with an empty body as empty text, for the comparison to judge', async () => {
    const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>';
    const zip = writeZipStore([{ name: 'word/document.xml', data: new TextEncoder().encode(xml) }]);
    expect(await readEditedFile(new File([Uint8Array.from(zip)], 'empty-invented.docx'))).toEqual({ text: '' });
  });
  it('says a locked Word file is protected by a password, not to save it again', async () => {
    const ole = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(await readEditedFile(new File([ole], 'locked-invented.docx'))).toEqual({ refusal: 'password' });
  });
  it('says an old Word file is to be saved as .docx in Word', async () => {
    const utf16 = (text: string) => [...text].flatMap((ch) => [ch.charCodeAt(0), 0]);
    const fib = [0xec, 0xa5, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
    const old = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...utf16('WordDocument'), ...fib]);
    expect(await readEditedFile(new File([old], 'old-invented.docx'))).toEqual({ refusal: 'old_doc' });
  });
  it('keeps the password message for an encrypted compound file', async () => {
    const utf16 = (text: string) => [...text].flatMap((ch) => [ch.charCodeAt(0), 0]);
    const locked = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...utf16('EncryptedPackage')]);
    expect(await readEditedFile(new File([locked], 'encrypted-invented.docx'))).toEqual({ refusal: 'password' });
    const fibLocked = [0xec, 0xa5, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01];
    const oldLocked = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...utf16('WordDocument'), ...fibLocked]);
    expect(await readEditedFile(new File([oldLocked], 'old-locked-invented.docx'))).toEqual({ refusal: 'password' });
  });
  it('reads a real old .doc file as an old .doc, and caps a directory entry size at the file length', async () => {
    const bytes = new Uint8Array(4096);
    const put16 = (at: number, v: number) => { bytes[at] = v & 0xff; bytes[at + 1] = (v >> 8) & 0xff; };
    const put32 = (at: number, v: number) => {
      bytes[at] = v & 0xff; bytes[at + 1] = (v >> 8) & 0xff; bytes[at + 2] = (v >> 16) & 0xff; bytes[at + 3] = (v >>> 24) & 0xff;
    };
    bytes.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
    put16(0x1e, 9);
    put16(0x20, 6);
    put32(0x30, 1);
    put32(0x38, 0xffffffff);
    put32(0x3c, 0xfffffffe);
    put32(0x4c, 0);
    for (let i = 1; i < 109; i += 1) put32(0x4c + i * 4, 0xffffffff);
    put32(512, 0xfffffffe);
    for (let i = 1; i < 128; i += 1) put32(512 + i * 4, 0xffffffff);
    const dir = 1024;
    bytes[dir + 0x42] = 5;
    put16(dir + 0x40, 2);
    put32(dir + 0x74, 0xfffffffe);
    put32(dir + 0x78, 0);
    const ent = dir + 128;
    put32(ent + 0x74, 0);
    put32(ent + 0x78, 0x80000000);
    bytes[ent + 0x42] = 2;
    put16(ent + 0x40, 24);
    'WordDocument'.split('').forEach((ch, i) => { bytes[ent + i * 2] = ch.charCodeAt(0); bytes[ent + i * 2 + 1] = 0; });
    const Real = globalThis.Uint8Array;
    const guard = function (this: unknown, ...args: unknown[]) {
      if (typeof args[0] === 'number' && args[0] > bytes.length) throw new RangeError('reserved too much');
      return new (Real as unknown as new (...a: unknown[]) => Uint8Array)(...args);
    } as unknown as typeof Uint8Array;
    const previous = globalThis.Uint8Array;
    globalThis.Uint8Array = guard;
    try {
      expect(await readEditedFile(new File([bytes], 'old-invented.doc'))).toEqual({ refusal: 'old_doc' });
    } finally {
      globalThis.Uint8Array = previous;
    }
  });
  it('names the size limit for a file over it, and reads nothing', async () => {
    const big = { name: 'big.docx', type: '', size: 20 * 1024 * 1024 + 1, arrayBuffer: vi.fn() } as unknown as File;
    expect(await readEditedFile(big)).toEqual({ refusal: 'too_large' });
    expect(big.arrayBuffer).not.toHaveBeenCalled();
  });
});

describe('parts of the file the check does not read', () => {
  const enc = (text: string) => new TextEncoder().encode(text);
  const WML = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const body = `<w:document xmlns:w="${WML}"><w:body><w:p><w:r><w:t>1. The shop was sealed on 12.03.2030.</w:t></w:r><w:r><w:footnoteReference w:id="1"/></w:r></w:p></w:body></w:document>`;
  const notes = `<w:footnotes xmlns:w="${WML}"><w:footnote w:id="1"><w:p><w:r><w:t>See the register.</w:t></w:r></w:p></w:footnote></w:footnotes>`;
  it('says a file with footnotes holding words was not fully checked', async () => {
    const zip = writeZipStore([{ name: 'word/document.xml', data: enc(body) }, { name: 'word/footnotes.xml', data: enc(notes) }]);
    const read = await readEditedFile(new File([Uint8Array.from(zip)], 'notes-invented.docx'));
    expect('text' in read && read.notesLeft).toBe(true);
  });
  it('says a file with a page header holding words was not fully checked', async () => {
    const xml = `<w:document xmlns:w="${WML}"><w:body><w:p><w:r><w:t>1. The shop was sealed on 12.03.2030.</w:t></w:r></w:p></w:body></w:document>`;
    const header = `<w:hdr xmlns:w="${WML}"><w:p><w:r><w:t>IN THE COURT OF THE DISTRICT JUDGE</w:t></w:r></w:p></w:hdr>`;
    const zip = writeZipStore([{ name: 'word/document.xml', data: enc(xml) }, { name: 'word/header1.xml', data: enc(header) }]);
    const read = await readEditedFile(new File([Uint8Array.from(zip)], 'header-invented.docx'));
    expect('text' in read && read.notesLeft).toBe(true);
  });
  it('gives no warning for a footer that holds only a page number', async () => {
    const body = `<w:document xmlns:w=\"${WML}\"><w:body><w:p><w:r><w:t>1. The shop was sealed on 12.03.2030.</w:t></w:r></w:p></w:body></w:document>`;
    const footer = `<w:ftr xmlns:w=\"${WML}\"><w:p><w:r><w:fldChar w:fldCharType=\"begin\"/></w:r>`
      + `<w:r><w:instrText xml:space=\"preserve\"> PAGE </w:instrText></w:r>`
      + `<w:r><w:fldChar w:fldCharType=\"separate\"/></w:r><w:r><w:t>1</w:t></w:r>`
      + `<w:r><w:fldChar w:fldCharType=\"end\"/></w:r></w:p></w:ftr>`;
    const zip = writeZipStore([{ name: 'word/document.xml', data: enc(body) }, { name: 'word/footer1.xml', data: enc(footer) }]);
    expect(await readEditedFile(new File([Uint8Array.from(zip)], 'footer-invented.docx'))).toEqual({ text: '1. The shop was sealed on 12.03.2030.' });
  });
  it('gives no warning for a footer that says only Page 1 of 3', async () => {
    const body = `<w:document xmlns:w=\"${WML}\"><w:body><w:p><w:r><w:t>1. The shop was sealed on 12.03.2030.</w:t></w:r></w:p></w:body></w:document>`;
    const footer = `<w:ftr xmlns:w=\"${WML}\"><w:p><w:r><w:t xml:space=\"preserve\">Page 1 of 3</w:t></w:r></w:p></w:ftr>`;
    const zip = writeZipStore([{ name: 'word/document.xml', data: enc(body) }, { name: 'word/footer1.xml', data: enc(footer) }]);
    expect(await readEditedFile(new File([Uint8Array.from(zip)], 'footer-invented.docx'))).toEqual({ text: '1. The shop was sealed on 12.03.2030.' });
  });
  it('still warns for a footer that holds words', async () => {
    const body = `<w:document xmlns:w=\"${WML}\"><w:body><w:p><w:r><w:t>1. The shop was sealed on 12.03.2030.</w:t></w:r></w:p></w:body></w:document>`;
    const footer = `<w:ftr xmlns:w=\"${WML}\"><w:p><w:r><w:t>Advocate for the petitioner</w:t></w:r></w:p></w:ftr>`;
    const zip = writeZipStore([{ name: 'word/document.xml', data: enc(body) }, { name: 'word/footer1.xml', data: enc(footer) }]);
    const read = await readEditedFile(new File([Uint8Array.from(zip)], 'footer-invented.docx'));
    expect('text' in read && read.notesLeft).toBe(true);
  });
  it('leaves a plain file without notes, headers or footers unmarked', async () => {
    const xml = `<w:document xmlns:w="${WML}"><w:body><w:p><w:r><w:t>1. The shop was sealed on 12.03.2030.</w:t></w:r></w:p></w:body></w:document>`;
    const zip = writeZipStore([{ name: 'word/document.xml', data: enc(xml) }]);
    const read = await readEditedFile(new File([Uint8Array.from(zip)], 'plain-invented.docx'));
    expect(read).toEqual({ text: '1. The shop was sealed on 12.03.2030.' });
  });
});
