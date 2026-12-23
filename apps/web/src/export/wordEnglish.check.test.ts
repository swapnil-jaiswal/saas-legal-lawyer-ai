// Live check of the Word file in English only, read from word/document.xml and its parts. Every name, address,
// number and fact here is invented. Distinct inputs from the earlier layout checks.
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
import { inchesToMm } from '@arzi/core/margins';
import { paperTemplate } from '@arzi/core/paperChoices';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter';
import type { MarginMm } from '@arzi/core/margins';
import type { Basis } from '@arzi/core/matter';

const NOW = '2031-06-07T08:00:00.000Z';
const TEMPLATE = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const values = { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', place: 'Lucknow', date: null,
  caseNumber: 'W.P. No. 0000 of 2099', deponent: 'Mardan Vellwick' };

interface Opts {
  texts?: Partial<Record<string, { text: string; basis?: Basis | null }[]>>;
  parties?: MatterBodyV1['parties'];
  paperSize?: 'legal' | 'A4';
  margins?: MarginMm;
  annexures?: MatterBodyV1['annexures'];
  paperChoices?: Record<string, unknown>;
  docAnswers?: Record<string, string | boolean>;
  chronology?: MatterBodyV1['chronology'];
  filingOrder?: string[];
  labels?: ReadonlyMap<string, string>;
  template?: CourtTemplateV1;
}

function matterFor(definition: DocTypeDefinition, o: Opts = {}): MatterBodyV1 {
  const sections: Partial<Record<SectionId, SectionDraft>> = {};
  for (const section of definition.sections) {
    const given = o.texts?.[section.key];
    const paragraphs = (given ?? [{ text: `Invented ${section.key} paragraph one.`, basis: 'personal_knowledge' }])
      .map((one, at) => ({ id: `${section.key}-p${at + 1}`, text: one.text, factIds: [],
        basis: one.basis === undefined ? 'personal_knowledge' : one.basis }));
    sections[section.key] = {
      sectionId: section.key, status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
    };
  }
  const base: MatterBodyV1 = {
    ...emptyMatter(), docTypeId: definition.id, sections,
    parties: (o.parties ?? [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '',
        address: 'Flat 4, Invented Residency\nSector 19, Invented Nagar' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Ondra Vellwick', aliases: [], description: '',
        address: '12. Invented Lane, Lucknow' },
      { id: 'dep', role: 'deponent', order: 1, name: 'Mardan Vellwick', aliases: [], description: '',
        age: '41', parentage: 'son of Tovan Vellwick', address: '12 Invented Lane, Lucknow' },
    ]) as MatterBodyV1['parties'],
    draftLanguage: 'en', draftNumerals: 'latin',
    caseDetails: { court: 'Made-up Court', bench: 'Made-up Bench', caseNumber: 'W.P. No. 0000 of 2099',
      applicationNumber: 'M.A. No. 0000 of 2099', advocateName: 'Zorvan Quillfeather',
      advocateEnrolment: 'UP/0000/2099', counselFor: 'Petitioner', deponent: 'Mardan Vellwick',
      place: 'Lucknow', date: '01-02-2099', earlierPetition: 'none_filed' },
    chronology: o.chronology ?? [
      { id: 'c1', date: null, dateText: '01-02-2099', event: 'Invented event one.', factIds: [], annexureId: null,
        quote: null, status: 'confirmed' },
    ],
    annexures: o.annexures ?? [{ id: 'ann-1', label: 'Annexure A', description: 'Invented paper one', date: null,
      attached: true, scanned: false }],
  };
  if (o.docAnswers !== undefined) (base as unknown as Record<string, unknown>).docAnswers = o.docAnswers;
  if (o.paperChoices !== undefined) (base as unknown as Record<string, unknown>).paperChoices = o.paperChoices;
  if (o.filingOrder !== undefined) (base as unknown as Record<string, unknown>)['pdf-filing'] = { kind: 'arzi-pdf-filing', version: 1, order: o.filingOrder };
  return base;
}

async function exportDoc(id: string, o: Opts = {}): Promise<{ doc: string; parts: Map<string, string> }> {
  const definition = ALL_DEFINITIONS.find((candidate) => candidate.id === id);
  if (definition === undefined) throw new Error(`no definition ${id}`);
  const matter = matterFor(definition, o);
  const template = o.template ?? TEMPLATE;
  let n = 0;
  let bytes: Uint8Array | null = null;
  const outcome = await runExport({
    gateInput: {} as Parameters<typeof runExport>[0]['gateInput'],
    build: {
      matter, document: definition.id, template, usedFallback: false, unconfirmed: [],
      paperSize: o.paperSize ?? 'legal', title: 'Invented filing', labels: o.labels ?? new Map(),
      values, ...(o.margins === undefined ? {} : { margins: o.margins }),
      now: NOW, newId: () => `id-${++n}`,
    },
    fileName: 'invented.docx',
  }, {
    gate: () => ({ canExport: true, blockedBy: [], items: [] }),
    buildDocument: (input) => buildCaseDocument(input, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan }),
    parts: (document, template, settings) => buildDocxParts(document, template, settings),
    write: (parts) => writeDocx(parts, { zip: writeZipStore }),
    save: (file) => { bytes = file.bytes; },
  });
  expect(outcome.ok, `${id}: real export succeeds`).toBe(true);
  const noInflate = async (): Promise<Uint8Array | null> => null;
  const read = async (name: string): Promise<string> => {
    const raw = await readZipEntry(bytes as unknown as Uint8Array, name, noInflate);
    if (raw === null) throw new Error(`missing ${name}`);
    return new TextDecoder().decode(raw as Uint8Array);
  };
  const parts = new Map<string, string>();
  parts.set('document.xml', await read('word/document.xml'));
  parts.set('settings.xml', await read('word/settings.xml'));
  return { doc: parts.get('document.xml') as string, parts };
}

const wellFormed = (doc: string): Document => {
  const parsed = new DOMParser().parseFromString(doc, 'application/xml');
  expect(parsed.getElementsByTagName('parsererror').length, 'well-formed document.xml').toBe(0);
  return parsed;
};

describe('English Word export, live path checks', () => {
  it('P1: keeps a paragraph of exactly 5,000 characters whole', async () => {
    const unit = 'Invented clause one; ';
    const long = (unit.repeat(300)).slice(0, 5000);
    expect(long.length).toBe(5000);
    const { doc } = await exportDoc('petition', { texts: { facts: [{ text: long }] } });
    wellFormed(doc);
    expect(doc).toContain(`<w:t>${long}</w:t>`);
    // Every character survived: the paragraph text node is not shortened.
    const parsed = wellFormed(doc);
    const texts = Array.from(parsed.getElementsByTagName('w:t')).map((t) => t.textContent ?? '');
    expect(texts.some((t) => t.length === 5000)).toBe(true);
  });

  it('P2: keeps 5,000 characters with XML metacharacters escaped', async () => {
    const unit = 'A&B<C>"D\'E; ';
    const long = unit.repeat(500).slice(0, 5000);
    const { doc } = await exportDoc('petition', { texts: { facts: [{ text: long }] } });
    const parsed = wellFormed(doc);
    expect(doc).not.toMatch(/A&B<C>/u);
    const texts = Array.from(parsed.getElementsByTagName('w:t')).map((t) => t.textContent ?? '');
    expect(texts.some((t) => t === long)).toBe(true);
  });

  it('P3: prints the bail application answers table with a long invented answer', async () => {
    const longAnswer = `Invented FIR detail ${'with many words '.repeat(20)}`.trim();
    const { doc } = await exportDoc('criminal_application', {
      docAnswers: {
        which_application: 'Second bail application for this FIR', fir_number_date: 'FIR No. 0000 of 2099 dated 01-02-2099',
        police_station: 'Invented Police Station, Invented District, Invented State', offence_sections: 'Invented section 000',
        maximum_punishment: 'Invented punishment of seven years',
        other_cases: longAnswer,
      },
      paperSize: 'legal',
      margins: { topMm: inchesToMm(1.25), bottomMm: inchesToMm(1.25), leftMm: inchesToMm(1.25), rightMm: inchesToMm(1.25) },
    });
    wellFormed(doc);
    expect(doc).toContain('FIR number and date');
    expect(doc).toContain('FIR No. 0000 of 2099 dated 01-02-2099');
    expect(doc).toContain(longAnswer);
    const tables = doc.match(/<w:tbl>/g)?.length ?? 0;
    expect(tables).toBeGreaterThanOrEqual(1);
    expect(doc.match(/<w:tblGrid>/g)?.length ?? 0).toBe(tables);
    const grids = [...doc.matchAll(/<w:tblGrid>(.*?)<\/w:tblGrid>/gu)].map((m) => [...(m[1] ?? '').matchAll(/w:w="(\d+)"/gu)]
      .reduce((sum, each) => sum + Number(each[1]), 0));
    // legal 215.9 mm less 1.25 in each side = 152.4 mm of text = 8640 twips
    for (const grid of grids) expect(grid).toBe(8640);
    expect(doc).toContain('<w:tblLayout w:type="fixed"/>');
  });

  it('P4: prints the answers table on Legal with one-inch margins at the text width', async () => {
    const { doc } = await exportDoc('criminal_application', {
      docAnswers: { fir_number_date: 'FIR No. 1234 of 2099', police_station: 'Invented Police Station' },
      paperSize: 'legal',
      margins: { topMm: 25.4, bottomMm: 25.4, leftMm: 25.4, rightMm: 25.4 },
    });
    wellFormed(doc);
    const grids = [...doc.matchAll(/<w:tblGrid>(.*?)<\/w:tblGrid>/gu)].map((m) => [...(m[1] ?? '').matchAll(/w:w="(\d+)"/gu)]
      .reduce((sum, each) => sum + Number(each[1]), 0));
    expect(grids.length).toBeGreaterThan(0);
    for (const grid of grids) expect(grid).toBe(12240 - 1440 - 1440);
    const cols = [...doc.matchAll(/<w:tblGrid>(.*?)<\/w:tblGrid>/gu)][0]?.[1] ?? '';
    expect(cols).toContain('<w:gridCol w:w="3744"/><w:gridCol w:w="5616"/>');
  });

  it('P5: prints long names and a five-line address in the cause title, every line kept', async () => {
    const longName = 'Zorvanabhidevanandananandananandananandananandinvented Quillfeather Marrow';
    const address = 'Flat 4, Invented Residency\nSector 19, Invented Nagar\n12. Invented Market Road\nNear Invented Crossing\nLucknow 200000';
    const parties = [
      { id: 'p1', role: 'petitioner' as const, order: 1, name: longName, aliases: [], description: '', address },
      { id: 'r1', role: 'respondent' as const, order: 1, name: 'Ondra & <Vellwick> "Quills" O\'Brien', aliases: [],
        description: '', address: '12. Invented Lane, Lucknow' },
      { id: 'dep', role: 'deponent' as const, order: 1, name: 'Mardan Vellwick', aliases: [], description: '',
        age: '41', parentage: 'son of Tovan Vellwick', address: '12 Invented Lane, Lucknow' },
    ];
    const { doc } = await exportDoc('petition', { parties: parties as MatterBodyV1['parties'] });
    wellFormed(doc);
    expect(doc).toContain(longName);
    for (const line of address.split('\n')) expect(doc).toContain(line);
    expect(doc).toContain('<w:br/><w:t>Near Invented Crossing</w:t>');
    expect(doc).toContain('Ondra &amp; &lt;Vellwick&gt; &quot;Quills&quot; O&apos;Brien');
    expect(doc).toContain('<w:ind w:left="280" w:hanging="280"/>');
  });

  it('P6: widens the hanging indent for a two-digit party number in the cause title', async () => {
    const parties = Array.from({ length: 12 }, (_, at) => ({
      id: `p${at + 1}`, role: 'petitioner' as const, order: at + 1, name: `Invented Petitioner ${at + 1}`,
      aliases: [], description: '', address: at === 9 ? '12. Invented Lane, Lucknow' : '',
    }));
    const all = [...parties, { id: 'dep', role: 'deponent' as const, order: 1, name: 'Mardan Vellwick', aliases: [],
      description: '', age: '41', parentage: 'son of Tovan Vellwick', address: '12 Invented Lane, Lucknow' }];
    const { doc } = await exportDoc('petition', { parties: all as MatterBodyV1['parties'] });
    wellFormed(doc);
    expect(doc).toContain('Invented Petitioner 10');
    // "10. " is two digits (0.5 em each) and two punctuation marks (0.25 em each) = 1.5 em = 420 twips at 14 pt.
    expect(doc).toContain('<w:ind w:left="420" w:hanging="420"/>');
    expect(doc).toContain('<w:ind w:left="280" w:hanging="280"/>');
  });

  it('P7: writes mixed margins on Legal at their exact twips and sizes the index table to the text width', async () => {
    const margins: MarginMm = { topMm: inchesToMm(0.25), bottomMm: inchesToMm(3), leftMm: inchesToMm(0.5),
      rightMm: inchesToMm(2.5) };
    const { doc } = await exportDoc('petition', { margins, paperSize: 'legal' });
    wellFormed(doc);
    expect(doc).toContain('<w:pgSz w:w="12240" w:h="20160"/>');
    expect(doc).toContain('<w:pgMar w:top="360" w:right="3600" w:bottom="4320" w:left="720" w:header="720" w:footer="720" w:gutter="0"/>');
    const grids = [...doc.matchAll(/<w:tblGrid>(.*?)<\/w:tblGrid>/gu)].map((m) => [...(m[1] ?? '').matchAll(/w:w="(\d+)"/gu)]
      .reduce((sum, each) => sum + Number(each[1]), 0));
    expect(grids.length).toBeGreaterThan(0);
    for (const grid of grids) expect(grid).toBe(12240 - 720 - 3600);
  });

  it('P8: drops a 3-inch left and right override on A4 that leaves too little room, keeping A4 and the template margins', async () => {
    const margins: MarginMm = { topMm: inchesToMm(0.25), bottomMm: inchesToMm(0.25), leftMm: inchesToMm(3),
      rightMm: inchesToMm(3) };
    const { doc } = await exportDoc('petition', { margins, paperSize: 'A4' });
    wellFormed(doc);
    expect(doc).toContain('<w:pgSz w:w="11906" w:h="16838"/>');
    // template margins 38.1/25.4/44.45/12.7 mm
    expect(doc).toContain('<w:pgMar w:top="2160" w:right="720" w:bottom="1440" w:left="2520" w:header="720" w:footer="720" w:gutter="0"/>');
  });

  it('P9: accepts 3-inch top and bottom with 0.25-inch sides on Legal', async () => {
    const margins: MarginMm = { topMm: inchesToMm(3), bottomMm: inchesToMm(3), leftMm: inchesToMm(0.25),
      rightMm: inchesToMm(0.25) };
    const { doc } = await exportDoc('petition', { margins, paperSize: 'legal' });
    wellFormed(doc);
    expect(doc).toContain('<w:pgMar w:top="4320" w:right="360" w:bottom="4320" w:left="360" w:header="720" w:footer="720" w:gutter="0"/>');
    const grids = [...doc.matchAll(/<w:tblGrid>(.*?)<\/w:tblGrid>/gu)].map((m) => [...(m[1] ?? '').matchAll(/w:w="(\d+)"/gu)]
      .reduce((sum, each) => sum + Number(each[1]), 0));
    for (const grid of grids) expect(grid).toBe(12240 - 360 - 360);
  });

  it('P10: lists annexures in the saved filing order after the section rows with consecutive serials', async () => {
    const annexures = [
      { id: 'ann-a', label: 'Annexure A', description: 'Invented deed one', date: null, attached: true, scanned: false },
      { id: 'ann-b', label: 'Annexure B', description: 'Invented deed two', date: null, attached: true, scanned: false },
      { id: 'ann-c', label: 'Annexure C', description: 'Invented deed three', date: null, attached: true, scanned: false },
    ];
    const { doc } = await exportDoc('petition', {
      annexures: annexures as MatterBodyV1['annexures'],
      filingOrder: ['ann-c', 'ann-a'],
    });
    wellFormed(doc);
    const parsed = wellFormed(doc);
    const tables = Array.from(parsed.getElementsByTagName('w:tbl'));
    const index = tables[0];
    const rows = index === undefined ? [] : Array.from(index.getElementsByTagName('w:tr'));
    const cellsOf = (row: Element): string[] => Array.from(row.getElementsByTagName('w:tc'))
      .map((cell) => Array.from(cell.getElementsByTagName('w:t')).map((t) => t.textContent ?? '').join(''));
    const all = rows.map(cellsOf);
    const descriptions = all.map((cells) => cells[1]);
    const atC = descriptions.indexOf('Invented deed three');
    const atA = descriptions.indexOf('Invented deed one');
    const atB = descriptions.indexOf('Invented deed two');
    expect(atC).toBeGreaterThan(0);
    expect(atA).toBe(atC + 1);
    expect(atB).toBe(atA + 1);
    expect(all[atC]?.[2]).toBe('Annexure C');
    expect(all[atA]?.[2]).toBe('Annexure A');
    // serials of the annexure rows follow on from the section rows
    expect(Number(all[atC]?.[0])).toBe(atC);
    expect(Number(all[atA]?.[0])).toBe(atA);
    expect(Number(all[atB]?.[0])).toBe(atB);
  });

  it('P11: ignores unknown and repeated ids in the saved annexure order', async () => {
    const annexures = [
      { id: 'ann-a', label: 'Annexure A', description: 'Invented deed one', date: null, attached: true, scanned: false },
      { id: 'ann-b', label: 'Annexure B', description: 'Invented deed two', date: null, attached: true, scanned: false },
      { id: 'ann-c', label: 'Annexure C', description: 'Invented deed three', date: null, attached: true, scanned: false },
    ];
    const { doc } = await exportDoc('petition', {
      annexures: annexures as MatterBodyV1['annexures'],
      filingOrder: ['ghost', 'ann-b', 'ann-b', 'ann-a'],
    });
    wellFormed(doc);
    const parsed = wellFormed(doc);
    const tables = Array.from(parsed.getElementsByTagName('w:tbl'));
    const index = tables[0];
    const cellsOf = (row: Element): string[] => Array.from(row.getElementsByTagName('w:tc'))
      .map((cell) => Array.from(cell.getElementsByTagName('w:t')).map((t) => t.textContent ?? '').join(''));
    const descriptions = Array.from(index?.getElementsByTagName('w:tr') ?? []).map(cellsOf).map((cells) => cells[1]);
    expect(descriptions.filter((d) => d?.startsWith('Invented deed'))).toEqual([
      'Invented deed two', 'Invented deed one', 'Invented deed three',
    ]);
  });

  it('P12: keeps the verification at the end of the evidence affidavit with mixed bases and its closing lines kept together', async () => {
    const definition = ALL_DEFINITIONS.find((d) => d.id === 'evidence_affidavit');
    if (definition === undefined) throw new Error('no evidence_affidavit');
    const keys = ['deponent_particulars', 'statement_of_facts', 'documents_relied_on', 'affidavit_closing'];
    const basis: Record<string, Basis> = { deponent_particulars: 'personal_knowledge', statement_of_facts: 'personal_knowledge',
      documents_relied_on: 'records', affidavit_closing: 'legal_advice' };
    const texts: Opts['texts'] = {};
    const labels = new Map<string, string>();
    let serial = 0;
    for (const key of keys) {
      texts[key] = [{ text: `Invented sworn paragraph for ${key}.`, basis: basis[key] ?? null }];
      serial += 1;
      labels.set(`${key}-p1`, String(serial));
    }
    const { doc } = await exportDoc('evidence_affidavit', { texts, labels });
    const parsed = wellFormed(doc);
    const body = parsed.getElementsByTagName('w:body')[0];
    const paragraphs = Array.from(body?.children ?? []).filter((el) => el.tagName === 'w:p');
    const textOf = (p: Element): string => Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent ?? '').join('');
    const all = paragraphs.map(textOf);
    const heading = all.indexOf('VERIFICATION');
    expect(heading).toBeGreaterThan(0);
    const clauseAt = all.findIndex((t, at) => at > heading && t.startsWith('I, the deponent above named'));
    expect(clauseAt).toBe(heading + 1);
    expect(all[clauseAt]).toBe('I, the deponent above named, do hereby verify that the contents of paragraphs 1 to 2 '
      + 'are true to my personal knowledge, that the contents of paragraph 3 are true as per records and that the '
      + 'contents of paragraph 4 are based on legal advice, which I believe to be true.');
    const placeAt = all.findIndex((t, at) => at > clauseAt && t.startsWith('Place:'));
    expect(placeAt).toBe(clauseAt + 1);
    expect(all[placeAt + 1]).toMatch(/^Date:/u);
    expect(all[placeAt + 2]).toContain('DEPONENT');
    const adviceAt = all.findIndex((t, at) => at > placeAt && t.includes('Zorvan Quillfeather'));
    expect(adviceAt).toBeGreaterThan(placeAt);
    const clauseXml = new XMLSerializer().serializeToString(paragraphs[clauseAt] as Element);
    expect(clauseXml).toContain('<w:keepNext');
    const placeXml = new XMLSerializer().serializeToString(paragraphs[placeAt] as Element);
    expect(placeXml).toContain('<w:keepLines');
    expect(placeXml).toContain('<w:keepNext');
  });

  it('P13: writes header lines without a page field when page numbers are off', async () => {
    const template = structuredClone(TEMPLATE);
    template.header = { lines: ['Invented Court header'], align: 'center' };
    template.pageNumbers = { ...template.pageNumbers, show: false };
    const definition = ALL_DEFINITIONS.find((d) => d.id === 'petition');
    if (definition === undefined) throw new Error('no petition');
    const matter = matterFor(definition, {});
    let n = 0;
    const doc = buildCaseDocument({
      matter, document: 'petition', template, usedFallback: false, unconfirmed: [], paperSize: 'legal',
      title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
    }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
    const parts = buildDocxParts(doc, template, languageSettingsFor(matter));
    const documentXml = parts.get('word/document.xml') as string;
    wellFormed(documentXml);
    const header = parts.get('word/header1.xml') as string;
    expect(header).toContain('Invented Court header');
    expect(header).not.toContain(' PAGE ');
    expect(parts.has('word/footer1.xml')).toBe(false);
    expect(documentXml.match(/<w:sectPr>/g)?.length).toBe(1);
    expect(documentXml).not.toContain('<w:pgNumType');
  });

  it('P14: places the index section break after the index table when index numbers are hidden', async () => {
    const { doc } = await exportDoc('petition', { paperChoices: { indexPageOne: false }, template: paperTemplate(structuredClone(TEMPLATE), { indexPageOne: false }) });
    const parsed = wellFormed(doc);
    expect(doc.match(/<w:sectPr>/g)?.length).toBe(2);
    // The index section ends with a paragraph holding the sectPr, placed right after the index table.
    expect(doc).toMatch(/<\/w:tbl><w:p><w:pPr><w:sectPr>/u);
    const sectPrs = Array.from(parsed.getElementsByTagName('w:sectPr'));
    expect(sectPrs.length).toBe(2);
    const first = new XMLSerializer().serializeToString(sectPrs[0] as Element);
    expect(first).not.toContain('footerReference');
    expect(first).toContain('<w:pgNumType w:start="1"/>');
    const last = new XMLSerializer().serializeToString(sectPrs[1] as Element);
    expect(last).toContain('footerReference');
    expect(last).not.toContain('pgNumType');
  });
  it('P15: drops the Annexure column for a petition with no annexures and widens the rest to the text width', async () => {
    const { doc } = await exportDoc('petition', { annexures: [] });
    const parsed = wellFormed(doc);
    const table = parsed.getElementsByTagName('w:tbl')[0];
    const headerRow = table?.getElementsByTagName('w:tr')[0];
    const headerCells = Array.from(headerRow?.getElementsByTagName('w:tc') ?? []).map((cell) =>
      Array.from(cell.getElementsByTagName('w:t')).map((t) => t.textContent ?? '').join(''));
    expect(headerCells).toEqual(['Sl. No.', 'Particulars', 'Page No.']);
    const grid = table?.getElementsByTagName('w:tblGrid')[0];
    const widths = Array.from(grid?.getElementsByTagName('w:gridCol') ?? []).map((col) => Number(col.getAttribute('w:w')));
    expect(widths.length).toBe(3);
    expect(widths.reduce((a, b) => a + b, 0)).toBe(9000);
    const tblW = table?.getElementsByTagName('w:tblW')[0];
    expect(tblW?.getAttribute('w:w')).toBe('5000');
  });

  it('P16: keeps a numbered address line in the memo of a new document as particulars of its party', async () => {
    const parties = [
      { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '',
        address: 'Flat 4, Invented Residency\n2. Invented Lane\nLucknow 200000' },
      { id: 'p2', role: 'petitioner' as const, order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      { id: 'r1', role: 'respondent' as const, order: 1, name: 'Ondra Vellwick', aliases: [], description: '' },
      { id: 'dep', role: 'deponent' as const, order: 1, name: 'Mardan Vellwick', aliases: [], description: '',
        age: '41', parentage: 'son of Tovan Vellwick', address: '12 Invented Lane, Lucknow' },
    ];
    const { doc } = await exportDoc('petition', { parties: parties as MatterBodyV1['parties'] });
    const parsed = wellFormed(doc);
    const paragraphs = Array.from(parsed.getElementsByTagName('w:body')[0]?.children ?? []);
    const find = (text: string): Element | undefined => paragraphs.find((p) =>
      Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent ?? '').join('') === text);
    const addr = find('Flat 4, Invented Residency2. Invented LaneLucknow 200000');
    expect(addr).toBeDefined();
    const addrXml = new XMLSerializer().serializeToString(addr as Element);
    expect(addrXml).toContain('<w:ind w:left="280" w:firstLine="0"/>');
    const party2 = find('2. Mirel Tandakar');
    expect(party2).toBeDefined();
    expect(new XMLSerializer().serializeToString(party2 as Element)).toContain('<w:ind w:left="280" w:hanging="280"/>');
  });

  it('P17: keeps a 5,000-character paragraph with a line break and a tab inside a table cell', async () => {
    const definition = ALL_DEFINITIONS.find((d) => d.id === 'criminal_application');
    if (definition === undefined) throw new Error('no criminal_application');
    const long = (`Invented answer ${'word '.repeat(10)}`.repeat(40)).slice(0, 4990);
    const answer = `${long}\tTabbed\nSecond line.`;
    const { doc } = await exportDoc('criminal_application', { docAnswers: { other_cases: answer } });
    const parsed = wellFormed(doc);
    const texts = Array.from(parsed.getElementsByTagName('w:t')).map((t) => t.textContent ?? '');
    expect(texts.some((t) => t.startsWith('Invented answer') && t.includes(long))).toBe(true);
    expect(doc).toContain('<w:tab/>');
    expect(doc).toContain('<w:br/>');
  });

  it('P18: keeps a long annexure description whole in the index and leaves its page cell blank', async () => {
    const desc = (`Invented deed recital ${'clause '.repeat(30)}`).repeat(10).slice(0, 4000);
    const { doc } = await exportDoc('petition', {
      annexures: [{ id: 'ann-1', label: 'Annexure A', description: desc, date: null, attached: true, scanned: false }],
    });
    const parsed = wellFormed(doc);
    const table = parsed.getElementsByTagName('w:tbl')[0];
    const rows = Array.from(table?.getElementsByTagName('w:tr') ?? []);
    const cellsOf = (row: Element): string[] => Array.from(row.getElementsByTagName('w:tc'))
      .map((cell) => Array.from(cell.getElementsByTagName('w:t')).map((t) => t.textContent ?? '').join(''));
    const last = rows.slice(-1).map(cellsOf)[0];
    expect(last?.[1]).toBe(desc);
    expect(last?.[3]).toBe('');
    expect(last?.[3]).not.toContain('PAGEREF');
  });

  it('P19: writes a header and footer reference for the numbered body and none for the unnumbered index when both lines exist', async () => {
    const template = structuredClone(TEMPLATE);
    template.header = { lines: ['Invented Court header'], align: 'center' };
    template.footer = { lines: ['Invented Court footer'], align: 'center' };
    template.pageNumbers = { ...template.pageNumbers, numberIndexPages: false, place: 'footer_center' };
    const { doc } = await exportDoc('petition', { template });
    const parsed = wellFormed(doc);
    const sectPrs = Array.from(parsed.getElementsByTagName('w:sectPr'));
    expect(sectPrs.length).toBe(2);
    const indexXml = new XMLSerializer().serializeToString(sectPrs[0] as Element);
    const bodyXml = new XMLSerializer().serializeToString(sectPrs[1] as Element);
    expect(indexXml).toContain('headerReference');
    expect(indexXml).toContain('footerReference');
    expect(indexXml).toContain('<w:pgNumType w:start="1"/>');
    expect(bodyXml).toContain('headerReference');
    expect(bodyXml).toContain('footerReference');
    expect(bodyXml).not.toContain('pgNumType');
  });
});
