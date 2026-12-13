// What the file holds for the case details, proved through the real export chain (gate, build, parts, write) for
// both document kinds: every detail the advocate typed is printed where the template asks for it, an empty detail is
// a run of underscores, and no {{placeholder}} of any kind survives anywhere in the file. A placeholder in a printed
// paragraph now stops the export before a file exists, so the sweep is proved with the gate held open: it is the last
// guard, and it must still work for text that reaches the document model from anywhere else.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, DocumentId } from '@arzi/core/matter';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { PartValues } from '@arzi/core/export';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { readZipEntry } from './zip';
import { runExport } from './runExport';
import { createExportDeps, type DownloadBrowser } from '../app/exportDeps';

const AT = '2030-01-10T10:00:00.000Z';
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

const VALUES: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null,
  deponent: null };

const matter = (caseDetails: MatterBodyV1['caseDetails']): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null,
  bareFacts: 'Zorvan Quillfeather was dismissed by Mirel Tandakar (invented).', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [],
  // One printed paragraph, in words. A brace pair in a paragraph of this section now stops the export, so that case
  // is proved on its own below, and the sweep is proved with the gate held open.
  sections: {
    facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [
      { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'f-1', text: 'An invented fact about the matter.', factIds: [], basis: null }] },
    ] },
  },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], caseDetails,
});

const storedInflate = async (): Promise<Uint8Array> => {
  // The writer stores every entry, so a reader never needs to inflate one.
  throw new Error('stored entry');
};

/** One export through the real steps; the parts and the saved bytes come back for inspection. */
async function exportOnce(document: DocumentId, m: MatterBodyV1, options: { openGate?: boolean } = {}) {
  const seen: { parts?: ReadonlyMap<string, string>; bytes?: Uint8Array } = {};
  let n = 0;
  const browser: DownloadBrowser = { createUrl: () => 'blob:made-up', click: () => undefined, revokeUrl: () => undefined };
  const real = createExportDeps(browser);
  const outcome = await runExport({
    gateInput: { matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [] },
    build: { matter: m, document, template: template(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
      title: 'Zq Invented Writ', labels: new Map(), values: VALUES, now: AT, newId: () => `id-${(n += 1)}` },
    fileName: 'zq-invented.docx',
  }, {
    ...real,
    // The sweep is the last guard, so it is proved without the gate in front of it.
    gate: options.openGate === true ? () => ({ canExport: true, items: [], blockedBy: [] }) : real.gate,
    write: (parts) => {
      seen.parts = parts;
      seen.bytes = real.write(parts);
      return seen.bytes;
    },
    save: (file) => {
      seen.bytes = file.bytes;
    },
  });
  return { outcome, parts: seen.parts, saved: seen.bytes ?? new Uint8Array(0) };
}

const textOf = async (zip: Uint8Array, name: string): Promise<string> => {
  const bytes = await readZipEntry(zip, name, storedInflate);
  return bytes === null ? '' : new TextDecoder().decode(bytes);
};

describe('the file the court details reach', () => {
  const typed = { court: 'Zq Invented Court Line', bench: 'Zq Invented Bench Line', caseNumber: 'Zq No. 42',
    advocateName: 'Zq Invented Advocate', advocateEnrolment: 'ENR-9-9', counselFor: 'Zq Invented Side',
    deponent: 'Zq Invented Deponent', place: 'Zq Invented Town', date: 'Zq 1 of Month, 2030' };

  for (const document of ['petition', 'stay'] as const) {
    it(`prints the typed details and no brace pair anywhere in the ${document}`, async () => {
      const { outcome, parts, saved } = await exportOnce(document, matter(typed));
      expect(outcome.ok).toBe(true);
      expect(parts).not.toBeNull();
      const doc = (parts as unknown as ReadonlyMap<string, string>).get('word/document.xml') ?? '';
      expect(doc.length).toBeGreaterThan(0);
      expect(doc).not.toContain('{{');
      expect(doc).not.toContain('}}');
      // Every part of the package, not only the document: no placeholder survives in one either.
      for (const [name, xml] of parts as unknown as ReadonlyMap<string, string>) {
        expect(xml, name).not.toContain('{{');
        expect(xml, name).not.toContain('}}');
      }
      // And the same holds in the bytes that were actually written.
      expect(saved.length).toBeGreaterThan(0);
      const file = await textOf(saved, 'word/document.xml');
      expect(file).not.toContain('{{');
      expect(file).not.toContain('}}');
      if (document === 'petition') {
        expect(file).toContain('Zorvan Quillfeather');
        for (const value of [typed.court, typed.bench, typed.caseNumber, typed.advocateName, typed.advocateEnrolment,
          typed.counselFor, typed.place, typed.date]) expect(file).toContain(value);
      }
    });

    it(`prints a blank for each empty detail in the ${document}, never a token`, async () => {
      const { outcome, parts } = await exportOnce(document, matter({ court: '', bench: '  ', place: typed.place }));
      expect(outcome.ok).toBe(true);
      const doc = (parts as unknown as ReadonlyMap<string, string>).get('word/document.xml') ?? '';
      expect(doc).toContain('__________');
      expect(doc).toContain(typed.place);
      expect(doc).not.toContain('{{');
      expect(doc).not.toContain('}}');
      // A detail nobody entered is a blank, not a guessed court or bench.
      expect(doc).not.toContain('Zq Invented Court Line');
    });
  }

  it('builds a paragraph with a brace pair into the blank it stands for', async () => {
    const m = matter(typed);
    const withBraces = { ...m, sections: { ...m.sections, facts: { ...m.sections.facts!, revisions: [
      { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'f-1', text: 'An invented fact about {{court}} and {{not_a_placeholder}}.', factIds: [], basis: null }] },
    ] } } };
    const { parts } = await exportOnce('petition', withBraces, { openGate: true });
    const doc = (parts as unknown as ReadonlyMap<string, string>).get('word/document.xml') ?? '';
    expect(doc).toContain('An invented fact about __________ and __________.');
  });

  // The neighbours of the case above: the gate now stops this export, so no file is written at all.
  it('stops the download when a printed paragraph holds a placeholder', async () => {
    const m = matter(typed);
    const withBraces = { ...m, sections: { ...m.sections, facts: { ...m.sections.facts!, revisions: [
      { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'f-1', text: 'An invented fact about {{court}}.', factIds: [], basis: null }] },
    ] } } };
    const { outcome, parts, saved } = await exportOnce('petition', withBraces);
    expect(outcome).toMatchObject({ ok: false, reason: 'gate_blocked', blockedBy: ['placeholder_left'] });
    expect(parts).toBeUndefined();
    expect(saved.length).toBe(0);
  });

  it('prints no brace or bracket delimiter in the written file and keeps the words a typed pair holds', async () => {
    const m = matter(typed);
    const paragraphs = [
      { id: 'f-1', text: `An invented ground [[note]] and a half token {{cite: now.`, factIds: [], basis: null },
      { id: 'f-2', text: `A good reference {{para:f-2}} and a broken one {{para:nothere}}.`, factIds: [], basis: null },
    ];
    const withText = { ...m, sections: { ...m.sections, facts: { ...m.sections.facts!, revisions: [
      { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs },
    ] } } };
    const { outcome, parts, saved } = await exportOnce('petition', withText, { openGate: true });
    expect(outcome.ok).toBe(true);
    for (const [name, xml] of parts as unknown as ReadonlyMap<string, string>) {
      expect(xml, name).not.toMatch(/\{\{|\}\}|\[\[|\]\]/);
    }
    const file = await textOf(saved, 'word/document.xml');
    expect(file).not.toMatch(/\{\{|\}\}|\[\[|\]\]/);
    expect(file).not.toContain('[?]');
    expect(file).toContain('An invented ground note and a half token');
    if (outcome.ok) expect(outcome.warnings.some((w) => w.code === 'ref_missing')).toBe(true);
  });
});
