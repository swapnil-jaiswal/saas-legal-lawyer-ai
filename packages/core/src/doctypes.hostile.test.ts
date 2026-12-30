// A hostile look at every document type after version 1: the text of the matter that the file prints, the download
// gate that must see the same text, the date fields, the sworn sections, the backup and the long draft. Every string
// here is invented (Zorvan Quillfeather, Mirel Tandakar, Rovan Selk) and the only address is advocate@example.com.
// Nothing in this file changes the product: a fault the file prints that the gate does not read is a red test, and the
// fault is fixed in the code rather than excused here.
import { describe, expect, it } from 'vitest';
import { ALL_DEFINITIONS } from './doctypes';
import type { DocTypeDefinition } from './doctype';
import { buildCaseDocument } from './buildDocument';
import { resolveSlots } from './doctypeRegistry';
import { buildPart } from './parts';
import { listsAnnexures, buildIndexPlan } from './indexPlan';
import { suggestedAnnexuresFor } from './doctypes/appeals';
import { resolveExportRefs } from './exportRefs';
import { COURT_TEMPLATE_DATA } from './templateData';
import { exportGate } from './exportGate';
import { printedTexts } from './printedTexts';
import { dateFieldsView } from './dateFields';
import { encryptBackup, decryptBackup } from './backup';
import { UI_CATALOGUE } from './i18n';
import type { CaseDocument, DocBlock } from './document';
import type { CourtTemplateV1 } from './courtFormat';
import type { MatterBodyV1, SectionDraft, SectionId } from './matter';
import type { ExportGateInput, PartValues } from './export';
import type { BackupPayload } from './types';

const AT = '2099-01-01T10:00:00.000Z';
const TEMPLATE = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const VALUES: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null };

// The four things a field must never carry into a file without the gate seeing them.
const MARKER = '{{unsettled marker}}';
const CITATION = 'See (2031) 4 ZQX 912 on this.';
const TOKEN = '[[PARTY_987]] wrote this.';
const PLACEHOLDER = '[citation removed] and then more words.';
const HOSTILE: readonly { name: string; text: string }[] = [
  { name: 'a left marker', text: MARKER },
  { name: 'a citation', text: CITATION },
  { name: 'a party token', text: TOKEN },
  { name: 'a left placeholder', text: PLACEHOLDER },
];

const LANGUAGES = [
  { lang: 'en', numerals: 'latin', word: 'invented' },
  { lang: 'hi', numerals: 'devanagari', word: 'काल्पनिक' },
] as const;
type Lang = (typeof LANGUAGES)[number];

// The text of one section in the draft's own language. Never a real sentence and never a citation.
const textOf = (l: Lang, key: string): string => (l.lang === 'hi' ? `काल्पनिक पाठ ${key} है।` : `Invented text of ${key}.`);

const draft = (sectionId: SectionId, paragraphs: { id: string; text: string; basis: 'records' | null }[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: paragraphs.map((p) => ({ id: p.id, text: p.text, factIds: [], basis: p.basis })) }],
});

/** A matter of one definition, holding text in every field the file could print, in one language and script. */
const matterFor = (d: DocTypeDefinition, l: Lang, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const sections: Partial<Record<SectionId, SectionDraft>> = {};
  for (const section of d.sections) {
    sections[section.key] = draft(section.key, [{ id: `${section.key}-p1`, text: textOf(l, section.key), basis: 'records' }]);
  }
  const dateValues: Record<string, string> = {};
  for (const field of d.dateFields) dateValues[field.key] = '2026-02-02';
  return {
    kind: 'matter', version: 1, entryMode: 'full_form',
    impugnedOrder: { text: textOf(l, 'impugned order'), date: '2026-01-01', authority: 'Made-up Authority', reference: 'MADE-UP-1' },
    bareFacts: textOf(l, 'bare facts'), reliefSought: textOf(l, 'relief'),
    stay: { sought: true, interimRelief: textOf(l, 'interim relief') },
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Zed'], description: 'the moving side' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: 'the other side' },
      { id: 'r2', role: 'proforma_respondent', order: 2, name: 'Rovan Selk', aliases: [], description: '' },
      { id: 'd1', role: 'deponent', order: 3, name: 'Rovan Selk', aliases: [], description: '' },
    ],
    facts: [{ id: 'f1', text: textOf(l, 'fact'), source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
    chronology: [{ id: 'c1', date: '2026-01-01', dateText: textOf(l, 'date text'), event: textOf(l, 'event'),
      factIds: [], annexureId: 'a1', quote: null, status: 'confirmed' }],
    annexures: [{ id: 'a1', label: textOf(l, 'annexure label'), description: textOf(l, 'annexure description'),
      date: null, attached: true, scanned: false }],
    interview: [
      { key: 'earlier_proceedings', answer: textOf(l, 'earlier proceedings answer'), notApplicable: false, answeredAt: AT },
      { key: 'maintainability_alternative_remedy', answer: textOf(l, 'alternative remedy answer'),
        notApplicable: false, answeredAt: AT },
    ],
    sections, questions: [],
    earlierProceedingRefs: [textOf(l, 'earlier proceeding reference')],
    authorities: [], confirmations: [],
    caseDetails: { court: 'Made-up Court', bench: 'Made-up Bench', caseNumber: 'MADE-UP/1/2026',
      advocateName: 'Made-up Counsel', advocateEnrolment: 'MADE-UP-0', counselFor: 'the moving side',
      deponent: '', place: 'Made-up Place', date: '2026-02-02' },
    docTypeId: d.id, dateValues, draftLanguage: l.lang, draftNumerals: l.numerals,
    ...over,
  };
};

/** The texts the built file really prints, run for run and cell for cell. */
const builtText = (doc: CaseDocument): string => {
  const runs = (b: DocBlock): string[] => {
    if (b.kind === 'pageBreak') return [];
    if (b.kind === 'table') return b.rows.flatMap((row) => row.cells.flatMap((cell) =>
      ('text' in cell.value ? [cell.value.text] : [])));
    return b.runs.map((run) => run.text);
  };
  return doc.sections.flatMap((section) => section.blocks.flatMap(runs)).join('\n');
};

const buildOf = (m: MatterBodyV1, document: string): CaseDocument => {
  let n = 0;
  return buildCaseDocument({
    matter: m, document, template: TEMPLATE(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented draft', labels: new Map(), values: VALUES, now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
};

const gateOf = (m: MatterBodyV1, document: string, template: CourtTemplateV1 | null = TEMPLATE()) => exportGate({
  matter: m, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: document,
} as ExportGateInput);

const GATE_READS: readonly string[] = ['citations', 'token_unknown', 'placeholder_left'];

// ---- every registered type, in both languages and both numeral scripts ---------------------------------
describe.each(ALL_DEFINITIONS.map((d) => [d.id, d] as const))('the text of a %s', (id, definition) => {
  const modelKeys = definition.sections.filter((s) => s.source === 'model').map((s) => s.key);

  describe.each(LANGUAGES.map((l) => [l.lang, l] as const))('in %s', (_lang, l) => {
    // The fields a person can type into, one planter for each: the value the field holds is the whole hostile text.
    const planters: readonly { name: string; plant: (m: MatterBodyV1, text: string) => MatterBodyV1 }[] = [
      ...definition.sections.map((s) => ({
        name: `section ${s.key}`,
        plant: (m: MatterBodyV1, text: string): MatterBodyV1 => ({ ...m, sections: { ...m.sections,
          [s.key]: draft(s.key, [{ id: `${s.key}-p1`, text, basis: 'records' as const }]) } }),
      })),
      ...(['court', 'bench', 'caseNumber', 'advocateName', 'advocateEnrolment', 'counselFor', 'deponent', 'place', 'date'] as const)
        .map((field) => ({
          name: `case detail ${field}`,
          plant: (m: MatterBodyV1, text: string): MatterBodyV1 => ({ ...m,
            caseDetails: { ...m.caseDetails, [field]: text } }),
        })),
      { name: 'a party name', plant: (m, text) => ({ ...m,
        parties: m.parties.map((party) => (party.role === 'petitioner' ? { ...party, name: text } : party)) }) },
      { name: 'a party alias', plant: (m, text) => ({ ...m,
        parties: m.parties.map((party) => (party.role === 'petitioner' ? { ...party, aliases: [text] } : party)) }) },
      { name: 'a list of dates row', plant: (m, text) => ({ ...m,
        chronology: m.chronology.map((c) => ({ ...c, dateText: text, event: text })) }) },
      { name: 'an earlier proceeding reference', plant: (m, text) => ({ ...m, earlierProceedingRefs: [text] }) },
      { name: 'the earlier proceedings answer', plant: (m, text) => ({ ...m,
        interview: m.interview.map((i) => (i.key === 'earlier_proceedings' ? { ...i, answer: text } : i)) }) },
      { name: 'the alternative remedy answer', plant: (m, text) => ({ ...m,
        interview: m.interview.map((i) => (i.key === 'maintainability_alternative_remedy' ? { ...i, answer: text } : i)) }) },
      { name: 'the interim relief', plant: (m, text) => ({ ...m, stay: { ...m.stay, interimRelief: text } }) },
      { name: 'the bare facts', plant: (m, text) => ({ ...m, bareFacts: text }) },
      { name: 'the impugned order', plant: (m, text) => ({ ...m,
        impugnedOrder: { text, date: null, authority: text, reference: text } }) },
    ];

    it('is either not printed or read by the download gate, whichever field holds it', () => {
      // A fault is a text the file prints that the gate does not block on: the file then carries a marker, a citation,
      // a token or a placeholder the advocate never wrote.
      const faults: string[] = [];
      for (const { name, plant } of planters) {
        for (const hostile of HOSTILE) {
          const m = plant(matterFor(definition, l), hostile.text);
          const prints = builtText(buildOf(m, id)).includes(hostile.text);
          if (!prints) continue;
          const seen = printedTexts(m, id, TEMPLATE()).some((printed) => printed.text.includes(hostile.text));
          if (!seen) { faults.push(`${name}: ${hostile.name} is printed but the gate does not read that field`); continue; }
          const gate = gateOf(m, id);
          const blocks = gate.blockedBy.some((item) => GATE_READS.includes(item));
          if (!blocks) faults.push(`${name}: ${hostile.name} is printed and read, yet the gate allows it`);
        }
      }
      expect(faults).toEqual([]);
    });

    it('prints no text of another document type', () => {
      const faults: string[] = [];
      const mine = new Set(definition.sections.map((s) => s.key));
      for (const other of ALL_DEFINITIONS) {
        if (other.id === definition.id) continue;
        for (const section of other.sections) {
          if (mine.has(section.key)) continue;
          const mark = `Text of ${other.id}.${section.key}`;
          const m = matterFor(definition, l, { sections: { ...matterFor(definition, l).sections,
            [section.key]: draft(section.key, [{ id: `${section.key}-p1`, text: mark, basis: 'records' }]) } });
          if (builtText(buildOf(m, id)).includes(mark)) faults.push(`${other.id}.${section.key} is printed by ${id}`);
        }
      }
      expect(faults).toEqual([]);
    });

    it('gives the same document when nothing changed and it is built twice', () => {
      const m = matterFor(definition, l);
      expect(buildOf(m, id)).toEqual(buildOf(m, id));
    });

    it('carries 300 paragraphs of one section without losing the last one or the gate', () => {
      const key = modelKeys[0];
      if (key === undefined) return;
      const paragraphs = Array.from({ length: 300 }, (_at, at) => ({ id: `${key}-p${String(at + 1)}`,
        text: `Paragraph ${String(at + 1)} ${textOf(l, key)} ${at === 299 ? CITATION : ''}`, basis: 'records' as const }));
      const m = { ...matterFor(definition, l), sections: { ...matterFor(definition, l).sections, [key]: draft(key, paragraphs) } };
      const doc = buildOf(m, id);
      const text = builtText(doc);
      expect(text).toContain(`Paragraph 300 `);
      expect(text).toContain(paragraphs[299]?.text.slice(0, 40) ?? 'never');
      const gate = gateOf(m, id);
      expect(gate.items.find((item) => item.id === 'citations')?.status).toBe('block');
    });
  });

  it('names a sworn section that swears without a basis, and stays quiet when the type has none', () => {
    const sworn = definition.sections.filter((s) => s.sworn).map((s) => s.key);
    const base = matterFor(definition, LANGUAGES[0]);
    const unsworn: Partial<Record<SectionId, SectionDraft>> = {};
    for (const key of sworn) unsworn[key] = draft(key, [{ id: `${key}-p1`, text: 'Invented sworn text.', basis: null }]);
    const gate = gateOf({ ...base, sections: { ...base.sections, ...unsworn } }, definition.id);
    const item = gate.items.find((entry) => entry.id === 'sworn_basis');
    if (sworn.length === 0) expect(item?.status).toBe('pass');
    else {
      expect(item?.status).toBe('block');
      for (const key of sworn) expect(item?.detail).toContain(definition.sections.find((s) => s.key === key)?.title);
    }
  });

  it('names every date field that is missing, not a date or after today, in both languages', () => {
    if (definition.dateFields.length === 0) return;
    const today = '2026-06-01';
    const values: Record<string, string> = {};
    definition.dateFields.forEach((field, at) => {
      values[field.key] = at === 0 ? '' : at === 1 ? 'nine of never' : '2027-01-01';
    });
    const view = dateFieldsView(definition.dateFields, values, today, definition.limitationCheck);
    const required = definition.dateFields.filter((f) => f.required);
    for (const field of required) {
      const row = view.rows.find((r) => r.key === field.key);
      const empty = values[field.key] === '';
      const notADate = values[field.key] === 'nine of never';
      if (empty) expect(row?.status).toBe('empty');
      if (notADate) expect(row?.status).toBe('not_a_date');
      if (empty || notADate) expect(view.missingRequired).toContain(field.key);
    }
    for (const row of view.rows) if (row.value === '2027-01-01') expect(row.status).toBe('after_today');
    // Every status the panel can show is worded in English and in Hindi.
    for (const key of ['date.required', 'date.not_a_date', 'date.after_today']) {
      const entry = UI_CATALOGUE[key];
      expect(entry?.en ?? '', key).not.toBe('');
      expect(entry?.hi ?? '', key).not.toBe('');
    }
    expect(view.showLimitationNotice).toBe(definition.limitationCheck);
  });
});

// ---- backup, restore, parse and save --------------------------------------------------------------------
const payloadOf = (d: DocTypeDefinition): BackupPayload => ({
  schemaVersion: 1, exportedAt: AT,
  drafts: [{ schemaVersion: 1,
    meta: { id: 'd1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
      orderNote: '', paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { 'device-test-1': 1 }, revision: 1,
      deleted: false, docType: d.id, court: 'Made-up Court' },
    body: matterFor(d, LANGUAGES[1], { laterField: 'saved by a later build' } as unknown as Partial<MatterBodyV1>) }],
} as BackupPayload);

it('carries every document type through backup and restore unchanged, later fields included', async () => {
  for (const definition of ALL_DEFINITIONS) {
    const payload = payloadOf(definition);
    // A low count keeps the test quick; the key derivation is the one the app uses.
    const file = await encryptBackup(payload, 'invented-password', { iterations: 1 });
    const back = await decryptBackup(file, 'invented-password');
    expect(back).toEqual(payload);
    const body = back.drafts[0]?.body as Record<string, unknown>;
    expect(body.docTypeId).toBe(definition.id);
    expect((body as { laterField?: string }).laterField).toBe('saved by a later build');
    expect(body.draftNumerals).toBe('devanagari');
  }
});

// ---- the index page: printed only where the type's filing order holds an index part --------------------------
// The index used to be printed for every type, although the filing order of an application, a notice or a pleading
// holds no index part, and printedTexts did not read its annexure rows: a citation in an annexure description reached
// the file and the download still said Pass. The file and the gate now take one answer (printsIndex, buildDocument.ts),
// so a type with no index part prints no annexure row at all, and a type that does hold one prints the rows the gate
// reads. Both halves are proved here.
const holdsIndex = (definition: DocTypeDefinition): boolean =>
  resolveSlots(definition).some((slot) => slot.kind === 'part' && slot.part === 'index');
// The stay's own index lists no annexure: they belong to the writ (listsAnnexures, indexPlan.ts).
const printsAnnexures = (d: DocTypeDefinition): boolean => holdsIndex(d) && listsAnnexures(d.id);
const WITH_INDEX = ALL_DEFINITIONS.filter(printsAnnexures);
const WITHOUT_INDEX = ALL_DEFINITIONS.filter((d) => !printsAnnexures(d));
// The same matter with a citation written into the annexure description, the field the index page prints.
const citedAnnexure = (definition: DocTypeDefinition): MatterBodyV1 => {
  const m = matterFor(definition, LANGUAGES[0]);
  // An appeal lists only its impugned order or decree (review r21): its annexure is described as one so the index
  // prints it, and a document of any other kind keeps the citation as the whole description.
  const suggested = suggestedAnnexuresFor(definition.id)[0]?.description;
  const description = suggested === undefined ? CITATION : `${suggested}, ${CITATION}`;
  return { ...m, annexures: m.annexures.map((annexure) => ({ ...annexure, description })) };
};
it.each(WITHOUT_INDEX.map((d) => [d.id, d] as const))(
  'prints no annexure row of a %s, whose index lists none or which holds no index', (id, definition) => {
    const m = citedAnnexure(definition);
    // The index page is where an annexure description reached the paper. With no index part in the filing order the
    // page is not printed, so the citation never gets into the file and the gate has nothing to block on.
    expect(builtText(buildOf(m, id))).not.toContain(CITATION);
    expect(gateOf(m, id).items.find((item) => item.id === 'citations')?.status).toBe('pass');
  });
it.each(WITH_INDEX.map((d) => [d.id, d] as const))(
  'prints the annexure rows of a %s, which holds an index, and the gate reads them', (id, definition) => {
    const m = citedAnnexure(definition);
    expect(builtText(buildOf(m, id))).toContain(CITATION);
    expect(gateOf(m, id).items.find((item) => item.id === 'citations')?.status).toBe('block');
  });

// ---- a heading above every model section, including the sections a type after version 1 added ---------------
// The printed heading comes from the court template by contract, and the shipped template names titles for the nine
// version 1 keys only. A section of a later type therefore printed its paragraphs with no heading above them, so the
// advocate could not see where one section ended. The template's title still wins; a section the template names no
// title for prints the title from its own definition (buildDocument.ts, headingTitle).
it('prints a heading above every model section of a type after version 1', () => {
  const naked: string[] = [];
  for (const definition of ALL_DEFINITIONS) {
    // A notice prints LEGAL NOTICE at the top, its subject as one unnumbered line and its body with no heading
    // (187a831c, noticePaperHeadings): its two model sections are headingless by design.
    if (definition.family === 'notice') continue;
    const doc = buildOf(matterFor(definition, LANGUAGES[0]), definition.id);
    for (const slot of resolveSlots(definition)) {
      if (slot.kind !== 'model') continue;
      const section = doc.sections.find((entry) => entry.sectionId === slot.section);
      if (section === undefined) continue;
      if (section.blocks[0]?.kind !== 'heading') naked.push(`${definition.id}.${slot.section}`);
    }
  }
  expect(naked).toEqual([]);
});
