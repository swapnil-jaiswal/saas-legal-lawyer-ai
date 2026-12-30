// Long-input core checks: 12 parties, 40 facts, 60 paragraphs and 28 annexures, with Hindi and English mixed.
// Invented names, dates and sentences only. Every expected label comes from the template and the formatter.
import { describe, expect, it } from 'vitest';
import { buildCaseDocument } from './buildDocument';
import { buildPart } from './parts';
import { buildIndexPlan } from './indexPlan';
import { resolveExportRefs } from './exportRefs';
import { numberGroups, formatNumber } from './numbering';
import { SECTION_CATALOGUE } from './sections';
import { annexureLabelMaker, annexureReferences, checkAnnexures, renumberInOrder } from './annexures';
import { annexureNumberWarnings } from './annexureNumberChecks';
import { notesBeforeDownload, moveRowToItsPlace } from './notesBeforeDownload';
import { COURT_TEMPLATE_DATA } from './templateData';
import { emptyMatter, parseMatterBody } from './matterOps';
import { PAPER_CHOICES_KEY } from './paperChoices';
import type { CourtTemplateV1 } from './courtFormat';
import type { Annexure, Basis, ChronologyEntry, Fact, MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from './matter';
import type { CaseDocument, DocBlock } from './document';
import type { BuildCaseDocumentFn } from './signatures45';
import type { PartValues } from './export';

const NOW = '2031-05-01T10:00:00.000Z';
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: 'Invented party' });

const VALUES: PartValues = { advocateName: 'Adv. Zorvan Quillfeather', advocateEnrolment: 'ZQ-2031-1',
  place: 'Invented Town', date: '01.05.2031', caseNumber: 'Zq 42 of 2031', deponent: 'Zorvan Quillfeather' };

const sectionsOf = (m: MatterBodyV1, t: CourtTemplateV1): Map<string, string> => {
  const order: string[] = [];
  const groups = new Map<string, { groupId: string; style: string; sections: { sectionId: string;
    paragraphs: { id: string; text: string }[] }[] }>();
  for (const spec of SECTION_CATALOGUE) {
    const rule = t.numbering[spec.id];
    const revision = m.sections[spec.id]?.revisions[0];
    if (rule === undefined || revision === undefined) continue;
    const section = { sectionId: spec.id, paragraphs: revision.paragraphs.map((p) => ({ id: p.id, text: p.text })) };
    const seen = groups.get(rule.group);
    if (seen === undefined) {
      order.push(rule.group);
      groups.set(rule.group, { groupId: rule.group, style: rule.style, sections: [section] });
    } else seen.sections.push(section);
  }
  const labels = new Map<string, string>();
  for (const groupId of order) for (const item of numberGroups([groups.get(groupId)!])) labels.set(item.id, item.label);
  return labels;
};

const ids = () => { let n = 0; return () => `b-${++n}`; };

const build = (m: MatterBodyV1, t: CourtTemplateV1, document: 'petition' | 'stay' = 'petition'): CaseDocument =>
  buildCaseDocument({ document, title: 'Zq writ petition', matter: m, template: t, labels: sectionsOf(m, t),
    values: VALUES, paperSize: 'A4', unconfirmed: [], usedFallback: false, now: NOW, newId: ids() },
  { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan } as Parameters<BuildCaseDocumentFn>[1]);

const textsOf = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return [];
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')));
  return [b.runs.map((r) => r.text).join('')];
});

const revisionOf = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: '2031-05-01T09:00:00Z', paragraphs, instruction: null, model: null, promptVersion: null }],
});

const para = (id: string, text: string, basis: Basis | null = null): Paragraph => ({ id, text, factIds: [], basis });

const baseMatter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), paperLayout: 2, draftLanguage: 'en',
  parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r-1', 'respondent', 1, 'Mirel Tandakar')],
  caseDetails: { court: 'Zq Invented Court', bench: 'Zq Invented Bench', caseNumber: 'Zq 42 of 2031',
    advocateName: 'Adv. Zorvan Quillfeather', advocateEnrolment: 'ZQ-2031-1', place: 'Invented Town', date: '2031-05-01' },
  ...over,
});

describe('long inputs in the core', () => {
  it('numbers 12 parties in the cause title and reads one shortened row as several', () => {
    const t = template();
    const parties: Party[] = [
      party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'petitioner', 2, 'Mirel Tandakar'),
      party('p-3', 'petitioner', 3, 'Rovan Selk'), party('p-4', 'petitioner', 4, 'Kestra Vindrel'),
      party('p-5', 'petitioner', 5, 'Obald Mernik'), party('p-6', 'petitioner', 6, 'Tavrik Tavrosh'),
      party('r-1', 'respondent', 1, 'Nurel Dunmar and others'),
      party('x-1', 'proforma_respondent', 1, 'Silvan Kesterly'), party('x-2', 'proforma_respondent', 2, 'Ardan Brindel'),
      party('x-3', 'proforma_respondent', 3, 'Belen Orvane'), party('x-4', 'proforma_respondent', 4, 'Corin Selk'),
      party('x-5', 'proforma_respondent', 5, 'Darel Vindrel'),
    ];
    expect(parties).toHaveLength(12);
    const m = baseMatter({ parties, [PAPER_CHOICES_KEY]: { partyLabelsByCount: true } } as never);
    m.sections = {
      synopsis: revisionOf('synopsis', [para('sy-1', 'The order should be set aside.')]),
      facts: revisionOf('facts', [para('f-1', 'The order dated 1 May 2031 was passed.', 'records')]),
      grounds: revisionOf('grounds', [para('g-1', 'The order is without hearing.', 'records')]),
      prayer: revisionOf('prayer', [para('pr-1', 'The order may be set aside.', null)]),
      affidavit: revisionOf('affidavit', [para('af-1', 'I say the facts are true.', 'personal_knowledge')]),
      verification: revisionOf('verification', [para('vr-1', 'I verify the facts are true.', 'personal_knowledge')]),
    };
    const doc = build(m, t);
    const cause = doc.sections.find((s) => s.part === 'cause_title');
    const lines = textsOf(cause?.blocks ?? []);
    expect(lines.filter((line) => /^\d+\. /.test(line))).toEqual([
      '1. Zorvan Quillfeather', '2. Mirel Tandakar', '3. Rovan Selk', '4. Kestra Vindrel', '5. Obald Mernik',
      '6. Tavrik Tavrosh', '1. Nurel Dunmar and others', '2. Silvan Kesterly', '3. Ardan Brindel',
      '4. Belen Orvane', '5. Corin Selk', '6. Darel Vindrel',
    ]);
    // The single respondent row names several respondents, so the side reads plural.
    expect(lines).toContain('\u2026Respondents');
    expect(lines).not.toContain('\u2026Respondent');
    expect(lines).toContain('\u2026Petitioners');
    expect(lines).toContain('\u2026Proforma Respondents');
  });

  it('numbers 40 facts and 60 grounds in mixed Hindi and English, past Z and back to A', () => {
    const t = template();
    const facts: Fact[] = Array.from({ length: 40 }, (_, i) => ({
      id: `f-${i + 1}`, text: i % 2 === 0 ? `Invented fact ${i + 1} says the order was wrong.`
        : `कथा ${i + 1} में आदेश दिनांकित है।`, source: 'advocate', status: 'confirmed', quote: null,
      createdAt: '2031-04-01T09:00:00Z',
    }));
    const factParas: Paragraph[] = Array.from({ length: 40 }, (_, i) => para(`fp-${i + 1}`,
      i % 2 === 0 ? `The petitioner repeats fact ${i + 1}.` : `याची ने तथ्य ${i + 1} दोहराया।`, 'records'));
    const grounds: Paragraph[] = Array.from({ length: 60 }, (_, i) => para(`g-${i + 1}`,
      i % 2 === 0 ? `Ground ${i + 1} says the order is void.${i > 0 ? ` See paragraph {{para:g-${i}}}.` : ''}`
        : `आधार ${i + 1} कहता है कि आदेश शून्य है।${i > 0 ? ` पैराग्राफ ${i} देखें।` : ''}`, 'records'));
    const m = baseMatter({
      facts, annexures: [],
      sections: {
        synopsis: revisionOf('synopsis', [para('sy-1', 'The order should be set aside.')]),
        facts: revisionOf('facts', factParas),
        grounds: revisionOf('grounds', grounds),
        prayer: revisionOf('prayer', [para('pr-1', 'The order may be set aside.', null)]),
        affidavit: revisionOf('affidavit', [para('af-1', 'I say the facts are true.', 'personal_knowledge')]),
        verification: revisionOf('verification', [para('vr-1', 'I verify the facts are true.', 'personal_knowledge')]),
      },
    });
    const labels = sectionsOf(m, t);
    expect(labels.get('fp-1')).toBe('1');
    expect(labels.get('fp-40')).toBe('40');
    expect(labels.get('g-1')).toBe('A');
    expect(labels.get('g-26')).toBe('Z');
    expect(labels.get('g-27')).toBe('AA');
    expect(labels.get('g-60')).toBe('BH');
    const doc = build(m, t);
    expect(doc.warnings.filter((w) => w.code === 'section_missing' || w.code === 'ref_missing')).toEqual([]);
    const groundsSection = doc.sections.find((s) => s.sectionId === 'grounds');
    const printed = (groundsSection?.blocks ?? []).flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b.label]))
      .filter((label): label is string => label !== null);
    expect(printed).toHaveLength(60);
    expect(printed[0]).toBe('A.');
    expect(printed[25]).toBe('Z.');
    expect(printed[26]).toBe('AA.');
    expect(printed[59]).toBe('BH.');
    const all = doc.sections.flatMap((s) => textsOf(s.blocks)).join('\n');
    expect(all).toContain('See paragraph Z.');
    expect(all).toContain('पैराग्राफ 27 देखें।');
    expect(all).not.toContain('{{para:');
    expect(all).not.toContain('[?]');
    expect(all).toContain('याची ने तथ्य 40 दोहराया।');
  });

  it('labels 28 annexures A to Z then AA and AB, and reads the later labels in the text', () => {
    const t = template();
    t.annexures.labelPattern = 'Annexure {n}';
    t.annexures.style = 'upper_alpha';
    const labelOf = annexureLabelMaker(t.annexures.labelPattern, formatNumber, t.annexures.style);
    const labels = Array.from({ length: 28 }, (_, i) => labelOf(i + 1));
    expect(labels.slice(0, 3)).toEqual(['Annexure A', 'Annexure B', 'Annexure C']);
    expect(labels[25]).toBe('Annexure Z');
    expect(labels[26]).toBe('Annexure AA');
    expect(labels[27]).toBe('Annexure AB');
    const annexures: Annexure[] = labels.map((label, i) => ({ id: `an-${i + 1}`, label,
      description: `Invented paper ${i + 1}`, date: null, attached: true, scanned: false }));
    const m = baseMatter({ annexures, bareFacts: 'The record holds Annexure Z, Annexure AA and Annexure AB. '
      + 'Earlier papers are Annexure A and Annexure B.' });
    const refs = annexureReferences(m, labelOf).map((r) => r.label);
    expect(refs).toContain('Annexure Z');
    expect(refs).toContain('Annexure AA');
    expect(refs).toContain('Annexure AB');
    expect(refs).toContain('Annexure A');
    expect(refs).toContain('Annexure B');
    const report = checkAnnexures(m, t, formatNumber);
    const statusOf = (label: string): string | undefined => report.items.find((one) => one.label === label)?.status;
    for (const label of ['Annexure Z', 'Annexure AA', 'Annexure AB', 'Annexure A', 'Annexure B']) {
      expect(statusOf(label), label).toBe('attached');
    }
    expect(report.items.find((one) => one.label === 'Annexure C')?.status).toBe('listed_not_referenced');
    expect(annexureNumberWarnings(m, t, formatNumber)).toEqual([]);
    const renumbered = renumberInOrder(annexures, labelOf);
    expect(renumbered.annexures[26]?.label).toBe('Annexure AA');
    expect(renumbered.annexures[27]?.label).toBe('Annexure AB');
  });

  it('plans index rows for every section and all 28 annexures, each page field pointing at a placed bookmark', () => {
    const t = template();
    t.annexures.labelPattern = 'Annexure {n}';
    t.annexures.style = 'upper_alpha';
    const labelOf = annexureLabelMaker(t.annexures.labelPattern, formatNumber, t.annexures.style);
    const annexures: Annexure[] = Array.from({ length: 28 }, (_, i) => ({ id: `an-${i + 1}`,
      label: labelOf(i + 1), description: `Invented paper ${i + 1}`, date: null, attached: true, scanned: false }));
    const m = baseMatter({
      annexures,
      sections: {
        synopsis: revisionOf('synopsis', [para('sy-1', 'The order should be set aside.')]),
        facts: revisionOf('facts', [para('f-1', 'The order dated 1 May 2031 was passed.', 'records')]),
        grounds: revisionOf('grounds', [para('g-1', 'The order is void.', 'records')]),
        prayer: revisionOf('prayer', [para('pr-1', 'The order may be set aside.', null)]),
        affidavit: revisionOf('affidavit', [para('af-1', 'I say the facts are true.', 'personal_knowledge')]),
        verification: revisionOf('verification', [para('vr-1', 'I verify the facts are true.', 'personal_knowledge')]),
      },
    });
    const doc = build(m, t);
    const index = doc.sections[0];
    const table = (index?.blocks ?? []).find((b) => b.kind === 'table');
    expect(table?.kind).toBe('table');
    if (table?.kind !== 'table') return;
    const rows = table.rows.slice(1);
    expect(rows.length).toBeGreaterThanOrEqual(28 + 5);
    const annexureRows = rows.filter((row) => row.cells.some((cell) => 'text' in cell.value && /^Annexure /.test(cell.value.text)));
    expect(annexureRows).toHaveLength(28);
    const labelsInIndex = annexureRows.map((row) => row.cells.map((cell) => ('text' in cell.value ? cell.value.text : ''))
      .find((text) => /^Annexure /.test(text)));
    expect(labelsInIndex).toContain('Annexure Z');
    expect(labelsInIndex).toContain('Annexure AA');
    expect(labelsInIndex).toContain('Annexure AB');
    const serials = rows.map((row) => row.cells.map((cell) => ('text' in cell.value ? cell.value.text : ''))[0]);
    expect(serials).toEqual(rows.map((_, i) => String(i + 1)));
    const sectionTargets = new Map<string, string>();
    for (const section of doc.sections) {
      const head = section.blocks.find((b) => b.kind === 'heading');
      const first = section.blocks.find((b) => b.kind !== 'pageBreak' && b.bookmark !== null && b.bookmark !== undefined);
      if (head?.kind !== 'heading' || first === undefined || first.kind === 'pageBreak' || first.bookmark === null
        || first.bookmark === undefined) continue;
      sectionTargets.set(head.runs.map((r) => r.text).join('').replace(/\s+/g, ' ').trim(), first.bookmark);
    }
    for (const row of rows) {
      const description = row.cells[1]?.value;
      const name = description !== undefined && 'text' in description ? description.text : '';
      if (annexureRows.includes(row)) continue;
      const page = row.cells[3];
      expect(page !== undefined && 'pageRef' in page.value, name).toBe(true);
      if (page === undefined || !('pageRef' in page.value)) continue;
      expect(doc.bookmarks, name).toContain(page.value.pageRef);
      expect(sectionTargets.has(name), name).toBe(true);
      expect(page.value.pageRef, name).toBe(sectionTargets.get(name));
    }
    for (const row of annexureRows) {
      const page = row.cells[3];
      expect(page !== undefined && 'text' in page.value ? page.value.text : 'x').toBe('');
    }
    expect(new Set(doc.bookmarks).size).toBe(doc.bookmarks.length);
  });

  it('prints 30 chronology rows in date order and moves a misplaced row back into order', () => {
    const t = template();
    const rowsInOrder: ChronologyEntry[] = Array.from({ length: 30 }, (_, i) => {
      const month = String((i % 12) + 1).padStart(2, '0');
      const day = String((i % 28) + 1).padStart(2, '0');
      const year = 2030 + Math.floor(i / 12);
      return { id: `c-${i + 1}`, date: `${year}-${month}-${day}`, dateText: `${day} ${month}/${year}`.replace(/\//g, ' '),
        event: i % 3 === 0 ? `घटना ${i + 1} दर्ज की गई।` : `Invented event ${i + 1} on the record.`,
        factIds: [], annexureId: null, quote: null, status: 'confirmed' as const };
    }).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
    const dates = rowsInOrder.map((r) => r.date ?? '');
    expect([...dates].sort()).toEqual(dates);
    const m = baseMatter({
      chronology: rowsInOrder,
      sections: {
        synopsis: revisionOf('synopsis', [para('sy-1', 'The order should be set aside.')]),
        facts: revisionOf('facts', [para('f-1', 'The order dated 1 May 2031 was passed.', 'records')]),
        grounds: revisionOf('grounds', [para('g-1', 'The order is void.', 'records')]),
        prayer: revisionOf('prayer', [para('pr-1', 'The order may be set aside.', null)]),
        affidavit: revisionOf('affidavit', [para('af-1', 'I say the facts are true.', 'personal_knowledge')]),
        verification: revisionOf('verification', [para('vr-1', 'I verify the facts are true.', 'personal_knowledge')]),
      },
    });
    const doc = build(m, t);
    const datesSection = doc.sections.find((s) => s.sectionId === 'list_of_dates');
    const table = (datesSection?.blocks ?? []).find((b) => b.kind === 'table');
    expect(table?.kind).toBe('table');
    if (table?.kind !== 'table') return;
    expect(table.rows).toHaveLength(30);
    const printedDates = table.rows.map((row) => row.cells[1]?.value);
    expect(printedDates.length).toBe(30);
    const cellText = (cell: (typeof table.rows)[number]['cells'][number] | undefined): string =>
      cell !== undefined && 'text' in cell.value ? cell.value.text : '';
    expect(table.rows.map((row) => cellText(row.cells[0]))).toEqual(rowsInOrder.map((r) => r.dateText));
    expect(table.rows.map((row) => cellText(row.cells[1]))).toEqual(rowsInOrder.map((r) => r.event));
    expect(notesBeforeDownload({ matter: m, document: 'petition', template: t, left: [] })
      .filter((one) => one.kind === 'date_order' && one.detail === 'list_out_of_order')).toEqual([]);
    // A row put out of place is noted at that row, and the move puts it back before the later row above it.
    const outOfOrder = structuredClone(m);
    const moved = outOfOrder.chronology[8]!;
    outOfOrder.chronology.splice(8, 1);
    outOfOrder.chronology.splice(20, 0, moved);
    const notes = notesBeforeDownload({ matter: outOfOrder, document: 'petition', template: t, left: [] })
      .filter((one) => one.kind === 'date_order' && one.detail === 'list_out_of_order');
    expect(notes.length).toBeGreaterThanOrEqual(1);
    const fixed = moveRowToItsPlace(outOfOrder.chronology, moved.id);
    const fixedDates = fixed.map((r) => r.date ?? '');
    expect([...fixedDates].sort()).toEqual(fixedDates);
    const roundTrip = parseMatterBody(JSON.parse(JSON.stringify(m)) as Record<string, unknown>);
    expect(roundTrip.ok).toBe(true);
  });
});

describe('long inputs round 2: shortened rows that close with punctuation', () => {
  const causeLinesOf = (respondentName: string, t = template()): string[] => {
    const m = baseMatter({
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 1, respondentName)],
      [PAPER_CHOICES_KEY]: { partyLabelsByCount: true },
    } as never);
    const cause = build(m, t).sections.find((s) => s.part === 'cause_title');
    return textsOf(cause?.blocks ?? []);
  };

  it('reads a shortened respondent row that ends with closing punctuation as several', () => {
    const names = ['Nurel Dunmar and others.', 'Nurel Dunmar and others,', 'Nurel Dunmar and others;',
      'Nurel Dunmar and another.', 'Nurel Dunmar व अन्य।', 'Nurel Dunmar एवं अन्य।'];
    for (const name of names) {
      const lines = causeLinesOf(name);
      expect(lines, name).toContain('\u2026Respondents');
      expect(lines, name).not.toContain('\u2026Respondent');
    }
  });

  it('keeps the plural earlier-petition words when the one petitioner row closes with punctuation', () => {
    const m = baseMatter({
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather and others.'),
        party('r-1', 'respondent', 1, 'Mirel Tandakar')],
      caseDetails: { ...baseMatter().caseDetails, earlierPetition: 'none_filed' },
    });
    const all = build(m, template()).sections.flatMap((s) => textsOf(s.blocks)).join('\n');
    expect(all).toContain("No earlier petition on this cause has been filed by the petitioners in this Hon'ble Court or in any other court.");
    expect(all).not.toContain("No earlier petition on this cause has been filed by the petitioner in this Hon'ble Court or in any other court.");
  });
});

describe('long inputs round 2: mixed shortened row forms', () => {
  const causeLinesOf = (respondentName: string): string[] => {
    const m = baseMatter({
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 1, respondentName)],
      [PAPER_CHOICES_KEY]: { partyLabelsByCount: true },
    } as never);
    const cause = build(m, template()).sections.find((s) => s.part === 'cause_title');
    return textsOf(cause?.blocks ?? []);
  };

  it('reads ampersand, counted, bracketed, abbreviated and Hindi conjunction rows as several', () => {
    const names = ['Nurel Dunmar & others', 'Nurel Dunmar & Others', 'Nurel Dunmar और अन्य',
      'Nurel Dunmar तथा अन्य', 'Nurel Dunmar and 3 others', 'Nurel Dunmar and two others',
      'Nurel Dunmar & 2 others', 'Nurel Dunmar and others (since deceased)', 'Nurel Dunmar and anr.'];
    for (const name of names) {
      const lines = causeLinesOf(name);
      expect(lines, name).toContain('\u2026Respondents');
      expect(lines, name).not.toContain('\u2026Respondent');
    }
  });

  it('keeps one party for a firm or a ministry whose name carries and', () => {
    for (const name of ['Quill and Sons', 'Ministry of Health and Family Welfare']) {
      const lines = causeLinesOf(name);
      expect(lines, name).toContain('\u2026Respondent');
      expect(lines, name).not.toContain('\u2026Respondents');
    }
  });

  it('prints the plural side word when the template has no party layout and no plural bracket', () => {
    const t = template();
    delete t.causeTitle.partyLayout;
    const m = baseMatter({
      parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r-1', 'respondent', 1, 'Nurel Dunmar and others')],
      [PAPER_CHOICES_KEY]: { partyLabelsByCount: true },
    } as never);
    const cause = build(m, t).sections.find((s) => s.part === 'cause_title');
    const lines = textsOf(cause?.blocks ?? []);
    expect(lines).toContain('Respondents: Nurel Dunmar and others');
    expect(lines).toContain('Petitioner: Zorvan Quillfeather');
  });
});
