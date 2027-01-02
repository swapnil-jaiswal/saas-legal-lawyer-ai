// The package readers of the full final Word check: the picked file's sort into parts or a refusal, and the draft's
// own file written in memory into parts.
import { describe, expect, it, vi } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1, Paragraph } from '@arzi/core/matter';
import { parseCourtTemplate, unconfirmedPaths } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { writeZipStore } from '../../export/zip';
import { readDraftPackage, readEditedPackage } from './packages';

const encoder = new TextEncoder();
const NOW = '2030-12-12T10:00:00.000Z';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const docXml = (body: string): string => `<w:document xmlns:w="${W}"><w:body>${body}</w:body></w:document>`;
const wordDocx = (text: string): Uint8Array => writeZipStore([
  { name: 'word/document.xml', data: encoder.encode(docXml(`<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`)) },
]);
const fileOf = (bytes: Uint8Array, name = 'invented.docx'): File => new File([Uint8Array.from(bytes)], name);

const parsed = parseCourtTemplate(COURT_TEMPLATE_DATA[0]);
if (!parsed.ok) throw new Error('template');
const TEMPLATE = parsed.template;
const matterWith = (...texts: string[]): MatterBodyV1 => ({ ...emptyMatter(), sections: { facts: {
  sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, at): Paragraph => ({ id: `f${at + 1}`, text, factIds: [], basis: 'records' })) }] } } });
const inputFor = (matter: MatterBodyV1): Parameters<typeof readDraftPackage>[0] => {
  let n = 0;
  const unconfirmed = unconfirmedPaths(TEMPLATE);
  return {
    gateInput: { matter, template: TEMPLATE, unconfirmed, citationGate: { allowed: false, blocking: [], unlisted: 1 },
      annexures: { items: [], complete: true }, importPending: true, defects: [] },
    fileName: 'invented.docx',
    build: { matter, document: 'petition', template: TEMPLATE, usedFallback: false, unconfirmed, paperSize: 'legal',
      title: 'Invented writ', labels: new Map([['f1', '1'], ['f2', '2']]),
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
      now: NOW, newId: () => `n${++n}` },
  };
};

const utf16 = (text: string): number[] => [...text].flatMap((ch) => [ch.charCodeAt(0), 0]);
const fib = (locked: boolean): number[] => [0xec, 0xa5, 0, 0, 0, 0, 0, 0, 0, 0, 0, locked ? 1 : 0];
const oleOf = (parts: number[]): Uint8Array =>
  Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...parts]);

describe('readEditedPackage', () => {
  it('reads a Word file into its parts', async () => {
    const result = await readEditedPackage(fileOf(wordDocx('The shop was sealed.')));
    expect('parts' in result).toBe(true);
    if ('parts' in result) {
      expect(result.parts.get('word/document.xml')).toBeInstanceOf(Uint8Array);
    }
  });

  it('says a PDF is a PDF', async () => {
    const pdf = encoder.encode('%PDF-1.7 invented attachment');
    expect(await readEditedPackage(fileOf(pdf, 'invented.pdf'))).toEqual({ refusal: 'pdf' });
  });

  it('says an old Word .doc is to be saved as .docx', async () => {
    const old = oleOf([...utf16('WordDocument'), ...fib(false)]);
    expect(await readEditedPackage(fileOf(old, 'invented.doc'))).toEqual({ refusal: 'old_doc' });
  });

  it('says a locked compound file is locked with a password', async () => {
    const locked = oleOf(utf16('EncryptedPackage'));
    expect(await readEditedPackage(fileOf(locked, 'locked-invented.docx'))).toEqual({ refusal: 'password' });
    const oldLocked = oleOf([...utf16('WordDocument'), ...fib(true)]);
    expect(await readEditedPackage(fileOf(oldLocked, 'old-locked-invented.docx'))).toEqual({ refusal: 'password' });
  });

  it('says a zip whose directory cannot be read is damaged', async () => {
    const damaged = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5]);
    expect(await readEditedPackage(fileOf(damaged))).toEqual({ refusal: 'damaged' });
    expect(await readEditedPackage(fileOf(encoder.encode('plain words')))).toEqual({ refusal: 'damaged' });
  });

  it('says a Word file with no text in any part is empty', async () => {
    const zip = writeZipStore([{ name: 'word/document.xml', data: encoder.encode(docXml('')) }]);
    expect(await readEditedPackage(fileOf(zip))).toEqual({ refusal: 'empty' });
  });

  it('says a zip without a main document has no document', async () => {
    const zip = writeZipStore([{ name: 'word/styles.xml', data: encoder.encode('<w:styles/>') }]);
    expect(await readEditedPackage(fileOf(zip))).toEqual({ refusal: 'no_document' });
  });

  it('names the size limit for a file over it and reads nothing', async () => {
    const big = { name: 'big.docx', type: '', size: 20 * 1024 * 1024 + 1, arrayBuffer: vi.fn() } as unknown as File;
    expect(await readEditedPackage(big)).toEqual({ refusal: 'too_large' });
    expect(big.arrayBuffer).not.toHaveBeenCalled();
  });
});

describe('readDraftPackage', () => {
  it('reports a draft with a hidden name not put back', async () => {
    expect(await readDraftPackage(inputFor(matterWith('The name [[PARTY_1]] stands here.'))))
      .toEqual({ refusal: 'hidden_name' });
  });

  it('writes the draft file in memory and reads it into its parts', async () => {
    const result = await readDraftPackage(inputFor(matterWith('The shop was sealed on 12.03.2030.')));
    expect('parts' in result).toBe(true);
    if ('parts' in result) {
      expect(result.parts.get('word/document.xml')).toBeInstanceOf(Uint8Array);
    }
  });
});
