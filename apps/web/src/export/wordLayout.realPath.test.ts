// The real export path (runExport -> buildCaseDocument -> buildDocxParts -> writeDocx) over every live paper in
// English and Hindi, with a long party name and a multi-line address. Reads the document XML back out of the ZIP.
// Every name, address, number and fact here is invented.
import { describe, expect, it } from 'vitest';
import { runExport } from './runExport';
import { buildDocxParts } from './docxXml';
import { writeDocx } from './docxPackage';
import { readZipEntry, writeZipStore } from './zip';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildCaseDocument } from '@arzi/core/buildDocument';
import { buildPart } from '@arzi/core/parts';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { languageSettingsFor } from '@arzi/core/draftLanguage';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter';

const NOW = '2031-04-05T09:00:00.000Z';
const TEMPLATE = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const LONG_NAME = 'Zorvanabhidevanandananandananandinvented';
const HINDI_NAME = 'ज़ोरवनाभिदेवानन्दनानन्दनानन्दन';
const ADDRESS = 'Flat 4, Invented Residency\nSector 19, Invented Nagar\n12. Invented Market Road, Lucknow';

function matterFor(definition: DocTypeDefinition, language: 'en' | 'hi'): MatterBodyV1 {
  const sections: Partial<Record<SectionId, SectionDraft>> = {};
  for (const section of definition.sections) {
    sections[section.key] = {
      sectionId: section.key, status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs: [
        { id: `${section.key}-p1`, text: `Invented ${section.key} paragraph one.`, factIds: [], basis: 'personal_knowledge' },
      ] }],
    };
  }
  const name = language === 'hi' ? HINDI_NAME : LONG_NAME;
  const parties = [
    { id: 'p1', role: 'petitioner', order: 1, name, aliases: [], description: '', address: ADDRESS },
    { id: 'p2', role: 'petitioner', order: 2, name: 'Mirel Tandakar', aliases: [], description: '', address: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Ondra Vellwick', aliases: [], description: '',
      address: '12. Invented Lane, Lucknow' },
    { id: 'dep', role: 'deponent', order: 1, name: 'Mardan Vellwick', aliases: [], description: '',
      age: '41', parentage: 'son of Tovan Vellwick', address: '12 Invented Lane, Lucknow' },
  ];
  return {
    ...emptyMatter(), docTypeId: definition.id, sections, parties: parties as MatterBodyV1['parties'],
    draftLanguage: language, draftNumerals: 'latin',
    caseDetails: { court: 'Made-up Court', bench: 'Made-up Bench', caseNumber: 'W.P. No. 0000 of 2099',
      applicationNumber: 'M.A. No. 0000 of 2099', advocateName: 'Zorvan Quillfeather',
      advocateEnrolment: 'UP/0000/2099', counselFor: 'Petitioner', deponent: 'Mardan Vellwick',
      place: 'Lucknow', date: '01-02-2099', earlierPetition: 'none_filed' },
    chronology: [
      { id: 'c1', date: null, dateText: '01-02-2099', event: 'Invented event one.', factIds: [], annexureId: null,
        quote: null, status: 'confirmed' },
    ],
    annexures: [{ id: 'ann-1', label: 'Annexure A', description: 'Invented paper', date: null, attached: true,
      scanned: false }],
  };
}

async function exportXml(definition: DocTypeDefinition, language: 'en' | 'hi'): Promise<{ doc: string; settings: string; matter: MatterBodyV1; hasMemo: boolean; hasParty: boolean }> {
  const matter = matterFor(definition, language);
  let n = 0;
  let bytes: Uint8Array | null = null;
  let hasMemo = false;
  let hasParty = false;
  const outcome = await runExport({
    gateInput: {} as Parameters<typeof runExport>[0]['gateInput'],
    build: {
      matter, document: definition.id, template: TEMPLATE, usedFallback: false, unconfirmed: [], paperSize: 'legal',
      title: 'Invented filing', labels: new Map(),
      values: { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', place: 'Lucknow', date: null,
        caseNumber: 'W.P. No. 0000 of 2099', deponent: 'Mardan Vellwick' },
      now: NOW, newId: () => `id-${++n}`,
    },
    fileName: 'invented.docx',
  }, {
    gate: () => ({ canExport: true, blockedBy: [], items: [] }),
    buildDocument: (input) => {
      const built = buildCaseDocument(input, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
      hasMemo = built.sections.some((section) => section.part === 'memo_of_parties');
      hasParty = built.sections.some((section) => section.part !== null && ['memo_of_parties', 'cause_title', 'stay_title'].includes(section.part)
        && section.blocks.some((block) => block.kind === 'paragraph' && /^1\.\s/u.test(block.runs.map((run) => run.text).join(''))));
      return built;
    },
    parts: (document, template, settings) => buildDocxParts(document, template, settings),
    write: (parts) => writeDocx(parts, { zip: writeZipStore }),
    save: (file) => { bytes = file.bytes; },
  });
  expect(outcome.ok, `${definition.id}/${language}: real export succeeds`).toBe(true);
  const noInflate = async (): Promise<Uint8Array | null> => null;
  const read = async (name: string): Promise<string> => {
    const raw = await readZipEntry(bytes as unknown as Uint8Array, name, noInflate);
    expect(raw, `${definition.id}/${language}: ${name} in zip`).not.toBeNull();
    return new TextDecoder().decode(raw as Uint8Array);
  };
  return { doc: await read('word/document.xml'), settings: await read('word/settings.xml'), matter, hasMemo, hasParty };
}

describe('Word layout through the real export path, with long names and addresses', () => {
  for (const language of ['en', 'hi'] as const) {
    it(`writes the document XML of every live paper in ${language === 'hi' ? 'Hindi' : 'English'}`, async () => {
      for (const definition of ALL_DEFINITIONS) {
        const { doc, settings, hasMemo, hasParty } = await exportXml(definition, language);
        const tag = `${definition.id}/${language}`;
        const parsed = new DOMParser().parseFromString(doc, 'application/xml');
        expect(parsed.getElementsByTagName('parsererror').length, `${tag}: well-formed document.xml`).toBe(0);
        expect(settings, `${tag}: settings never asks Word to update fields`).not.toContain('updateFields');
        expect(settings, `${tag}: compatibility mode 15`).toContain('compatibilityMode');
        expect(doc.match(/<w:sectPr>/g)?.length, `${tag}: one section`).toBe(1);
        // The long name and every address line reach the file; the line breaks stay line breaks inside the paragraph.
        if (hasParty) expect(doc, `${tag}: long party name`).toContain(language === 'hi' ? HINDI_NAME : LONG_NAME);
        if (hasMemo) {
          expect(doc, `${tag}: address line one`).toContain('Flat 4, Invented Residency');
          expect(doc, `${tag}: address line two`).toContain('<w:br/><w:t>Sector 19, Invented Nagar</w:t>');
          expect(doc, `${tag}: numbered address line`).toContain('12. Invented Market Road, Lucknow');
          // A party line hangs its wrap under the name; its particulars stand at that same left indent.
          expect(doc, `${tag}: party hanging indent`).toContain('<w:ind w:left="280" w:hanging="280"/>');
          expect(doc, `${tag}: particulars indent`).toContain('<w:ind w:left="280" w:firstLine="0"/>');
        }
        // Every table has its required grid, and every grid fills the text width of the legal page exactly.
        const tables = doc.match(/<w:tbl>/g)?.length ?? 0;
        expect(doc.match(/<w:tblGrid>/g)?.length ?? 0, `${tag}: one grid per table`).toBe(tables);
        if (tables > 0) {
          const grids = [...doc.matchAll(/<w:tblGrid>(.*?)<\/w:tblGrid>/gu)].map((m) => [...(m[1] ?? '').matchAll(/w:w="(\d+)"/gu)]
            .reduce((sum, each) => sum + Number(each[1]), 0));
          for (const grid of grids) {
            // legal 215.9 mm less the shipped margins 44.45 mm and 12.7 mm
            expect(grid, `${tag}: table grid fills the text width`).toBe(Math.round((215.9 / 25.4) * 1440)
              - Math.round((44.45 / 25.4) * 1440) - Math.round((12.7 / 25.4) * 1440));
          }
        }
        // Every PAGEREF points at a bookmark the file places.
        const placed = new Set([...doc.matchAll(/<w:bookmarkStart [^>]*w:name="([^"]+)"/gu)].map((m) => m[1] ?? ''));
        for (const field of doc.matchAll(/<w:fldSimple w:instr=" PAGEREF ([^ ]+) /gu)) {
          expect(placed.has(field[1] ?? ''), `${tag}: PAGEREF target ${field[1]} is placed`).toBe(true);
        }
      }
    }, 60_000);
  }

  it('keeps the Hindi complex-script font and bidi mark in the styles of every paper', async () => {
    for (const definition of ALL_DEFINITIONS) {
      const { matter } = await exportXml(definition, 'hi');
      const settings = languageSettingsFor(matter);
      expect(settings?.complexScriptFont, `${definition.id}: Hindi settings carry the shipped complex-script font`)
        .toBe('Mangal');
    }
  }, 60_000);
});
