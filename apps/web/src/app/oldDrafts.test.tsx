// Old saved drafts (shapes written by origin/main) opened, saved and loaded again through the app's own path, then
// checked by the parser, the export gate and the document builder. Made-up names, dates and facts only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument, DocBlock } from '@arzi/core/document';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { ExportGateInput } from '@arzi/core/export';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { bumpVersion, mergeDrafts, validateMeta } from '@arzi/core/drafts';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import { restoreBackup } from './restoreBackup';
import { causeTitle, labelAnnexures, listOfDates, parseMatterBody } from '@arzi/core/matterOps';
import { buildCaseDocument, definitionFor } from '@arzi/core/buildDocument';
import { exportGate } from '@arzi/core/exportGate';
import { checkAnnexures } from '@arzi/core/annexures';
import { buildIndexPlan, listedAnnexures } from '@arzi/core/indexPlan';
import { messageFor } from '@arzi/core/messages';
import { buildPart } from '@arzi/core/parts';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { paragraphLabels } from '@arzi/core/paragraphLabels';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import { applyPageValues } from '@arzi/core/pageSettings';
import { applyMarginOverride, defaultMarginInches, marginRoomProblem, marginsForDocument,
  readMarginOverride, storedMarginsOutOfRange } from '@arzi/core/margins';
import { paperChoicesOf, paperTemplate } from '@arzi/core/paperChoices';
import { applyStayTitleOverride } from '@arzi/core/stayTitle';
import { defaultFilingSettings, parseFilingSettings, planApplicationOutputs, planFiling,
  readFilingSettings } from '@arzi/core/pdfJoinPlan';
import { applicationIdsFor, effectiveApplication, storedApplicationFor } from '@arzi/core/filingApplications';
import { formatNumber } from '@arzi/core/numbering';
import { openDraftStore } from '../storage/draftStore';
import { readMatter, bodyOf, sameBody, sortedJson } from './matterBody';
import { MatterWorkspace } from './MatterWorkspace';
import fixturesJson from './oldDrafts.fixtures.json';
import mainTextJson from './oldDrafts.mainText.json';

const fixtures = fixturesJson as unknown as DraftRecord[];
const mainText = mainTextJson as unknown as Record<string, { lines: string[]; warnings: unknown[] }>;
const byId = (id: string): DraftRecord => {
  const found = fixtures.find((one) => one.meta.id === id);
  if (found === undefined) throw new Error(`missing fixture ${id}`);
  return structuredClone(found);
};
const NOW = '2026-12-21T10:00:00.000Z';
let account = 0;
const freshKey = (): string => `old-drafts-${Date.now()}-${account++}`;

const templateFor = (paperSize: 'A4' | 'legal', choices = {}): CourtTemplateV1 => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
  const resolved = resolveTemplate(undefined, catalogue, DEFAULT_COURT_TEMPLATE_ID);
  if (resolved === null) throw new Error('the shipped template is missing');
  const laid = applyPageValues(resolved.template, {}, paperSize);
  return applyStayTitleOverride(paperTemplate(laid.template, choices), null);
};

const blockLines = (block: DocBlock): string[] => {
  if (block.kind === 'pageBreak') return [];
  if (block.kind === 'table') {
    return block.rows.flatMap((row) => row.cells.flatMap((cell) => ('text' in cell.value ? [cell.value.text] : [])));
  }
  return [[block.label ?? '', ...block.runs.map((run) => run.text)].filter((text) => text !== '').join(' ')];
};

const printedLines = (doc: CaseDocument): string[] => doc.sections.flatMap((section) =>
  section.blocks.flatMap((block) => blockLines(block).map((line) =>
    `${String(section.sectionId ?? section.part ?? '')}|${block.kind}|${line}`)));

const buildOld = (record: DraftRecord, document: string) => {
  const read = readMatter(record.body);
  if (!read.ok) throw new Error(`unreadable old draft: ${read.errors.join('; ')}`);
  const matter = read.matter;
  const paperSize = (record.meta.paperSize as 'A4' | 'legal' | undefined) ?? 'A4';
  const template = templateFor(paperSize, paperChoicesOf(matter));
  const labels = paragraphLabels(matter, document, template.numbering);
  const details = matter.caseDetails ?? {};
  let n = 0;
  return buildCaseDocument({
    matter, document, template, usedFallback: false, unconfirmed: [], paperSize,
    title: record.meta.title, labels,
    values: {
      advocateName: details.advocateName ?? null, advocateEnrolment: details.advocateEnrolment ?? null,
      place: details.place ?? null, date: null, caseNumber: details.caseNumber ?? null,
      deponent: details.deponent ?? null,
    },
    now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
};

const gateOf = (record: DraftRecord, document: string) => {
  const read = readMatter(record.body);
  if (!read.ok) throw new Error(`unreadable old draft: ${read.errors.join('; ')}`);
  const matter = read.matter;
  const paperSize = (record.meta.paperSize as 'A4' | 'legal' | undefined) ?? 'A4';
  const template = templateFor(paperSize, paperChoicesOf(matter));
  const report = checkAnnexures(matter, template, formatNumber);
  return exportGate({
    matter, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: report, importPending: false, defects: [], documentId: document,
  } as ExportGateInput);
};
const gateItem = (gate: ReturnType<typeof exportGate>, id: string) => gate.items.find((item) => item.id === id);

describe('old saved drafts: load, save and load again', () => {
  it.each(fixtures.map((record) => [record.meta.id, record] as const))(
    '%s keeps every field through the scan and workspace path', async (id, record) => {
      const store = await openDraftStore(freshKey());
      const original = structuredClone(record);
      await store.put(original);

      // The same readers the drafts list and workspace use: readMatter parses and migrates, bodyOf writes back.
      const first = await store.get(id);
      expect(first).not.toBeNull();
      const read = readMatter(first?.body);
      expect(read.ok, id).toBe(true);
      if (!read.ok) return;

      const saved: DraftRecord = {
        ...first!, meta: bumpVersion(first!.meta, 'device-new', NOW), body: bodyOf(read.matter),
      };
      const { versions: _v1, revision: _r1, updatedAt: _u1, ...oldMeta } = original.meta;
      const { versions: _v2, revision: _r2, updatedAt: _u2, ...newMeta } = saved.meta;
      expect(newMeta, id).toEqual(oldMeta);
      const written = await store.replaceIf(id, first!.meta.versions, saved);
      expect(written).toBe(true);
      const second = await store.get(id);
      const again = readMatter(second?.body);
      expect(again.ok, id).toBe(true);
      if (!again.ok) return;

      // Deep comparison: every field of the old draft is still there, and the delivered body has the same JSON.
      expect(again.matter, id).toEqual(read.matter);
      expect(sortedJson(bodyOf(again.matter)), id).toBe(sortedJson(original.body));
      expect(sameBody(bodyOf(again.matter), original.body), id).toBe(true);
      expect(again.matter).toEqual(original.body);
    },
  );

  it('keeps section texts, revisions, approvals, basis choices, chronology, annexure order and labels', () => {
    for (const record of fixtures) {
      const read = readMatter(record.body);
      expect(read.ok, record.meta.id).toBe(true);
      if (!read.ok) continue;
      const old = record.body as unknown as MatterBodyV1;
      expect(read.matter.sections, record.meta.id).toEqual(old.sections);
      expect(read.matter.chronology, record.meta.id).toEqual(old.chronology);
      expect(read.matter.annexures.map((a) => a.id), record.meta.id).toEqual(old.annexures.map((a) => a.id));
      expect(read.matter.annexures.map((a) => a.label), record.meta.id).toEqual(old.annexures.map((a) => a.label));
      for (const [key, section] of Object.entries(old.sections)) {
        const kept = read.matter.sections[key as keyof typeof read.matter.sections];
        expect(kept?.status, `${record.meta.id}.${key}`).toBe(section?.status);
        expect(kept?.revisions.map((r) => r.rev), `${record.meta.id}.${key}`).toEqual(section?.revisions.map((r) => r.rev));
        expect(kept?.revisions.flatMap((r) => r.paragraphs.map((p) => p.basis)),
          `${record.meta.id}.${key}`).toEqual(section?.revisions.flatMap((r) => r.paragraphs.map((p) => p.basis)));
      }
    }
  });

  it('reports no fields deliberately added by the parser on these old bodies', () => {
    for (const record of fixtures) {
      const read = readMatter(record.body);
      expect(read.ok, record.meta.id).toBe(true);
      if (!read.ok) continue;
      const oldKeys = Object.keys(record.body).sort();
      const newKeys = Object.keys(bodyOf(read.matter)).sort();
      expect(newKeys, record.meta.id).toEqual(oldKeys);
    }
  });
});

describe('older variants the code knows', () => {
  it('opens a draft with no document type id as the version 1 petition', () => {
    const record = byId('old-petition');
    expect(record.meta).not.toHaveProperty('docType');
    expect(record.body).not.toHaveProperty('docTypeId');
    const read = readMatter(record.body);
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.matter).not.toHaveProperty('docTypeId');
      expect(definitionFor(read.matter.docTypeId ?? 'petition')?.id).toBe('petition');
    }
  });

  it('keeps the paper size of a draft that has one and leaves one with none on A4', () => {
    const stay = byId('old-stay');
    const petition = byId('old-petition');
    expect(stay.meta.paperSize).toBe('legal');
    expect(petition.meta).not.toHaveProperty('paperSize');
    // The workspace reads initial.meta.paperSize ?? 'A4'; the shipped new-draft default is legal, so the fallback matters.
    expect(DEFAULT_TEMPLATE.defaultPaperSize).toBe('legal');
    expect((petition.meta.paperSize as string | undefined) ?? 'A4').toBe('A4');
  });

  it('carries valid margins over and reads a draft with no margins as the court default', () => {
    const stay = byId('old-stay');
    const petition = byId('old-petition');
    const valid = { topIn: 1.25, bottomIn: 1, leftIn: 1.5, rightIn: 0.75 };
    expect(stay.meta.margins).toEqual(valid);
    expect(marginsForDocument(stay.meta, 'stay')).toEqual(valid);
    expect(marginsForDocument(stay.meta, 'petition')).toEqual(valid);
    expect(petition.meta).not.toHaveProperty('margins');
    expect(marginsForDocument(petition.meta, 'petition')).toBeNull();
    const template = templateFor('A4');
    expect(defaultMarginInches(template)).toEqual({ topIn: 1.5, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 });
    expect(marginRoomProblem(template, valid, 'A4')).toBeNull();
    // A valid override is laid over the template, never written to the stored meta by reading it.
    expect(applyMarginOverride(template, readMarginOverride(stay.meta.margins)).margins.leftMm).toBe(38.1);
  });

  it('validates old meta for every variant except the draft with no paper size', () => {
    for (const record of fixtures.filter((one) => one.meta.id !== 'old-petition')) {
      expect(validateMeta(record.meta), record.meta.id).toEqual([]);
    }
  });

  it('falls back to the court default for stored margins outside 0.25 to 3 inches and names each side', () => {
    const notice = byId('old-notice');
    const old = { topIn: 0, bottomIn: 3.15, leftIn: 0.1, rightIn: 3.1 };
    expect(notice.meta.margins).toEqual(old);
    expect(readMarginOverride(notice.meta.margins)).toBeNull();
    expect(marginsForDocument(notice.meta, 'notice_tpa_106')).toBeNull();
    expect(storedMarginsOutOfRange(notice.meta, 'notice_tpa_106').map((side) => [side.key, side.inches])).toEqual([
      ['topIn', 0], ['bottomIn', 3.15], ['leftIn', 0.1], ['rightIn', 3.1],
    ]);
    // The old-storage range (0 to 3.15) still validates, so the draft opens and the settings can name the sides.
    expect(validateMeta(notice.meta)).toEqual([]);
    // The file prints with the court's own margins, untouched, when the stored override is not accepted.
    const template = templateFor('A4');
    expect(applyMarginOverride(template, marginsForDocument(notice.meta, 'notice_tpa_106')).margins)
      .toEqual(template.margins);
  });

  it('reads old filing settings without the newer fields and files old annexures without an application', () => {
    const stay = byId('old-stay');
    const oldStored = (stay.body as Record<string, unknown>)['pdf-filing'] as Record<string, unknown>;
    expect(oldStored).not.toHaveProperty('onePerApplication');
    expect(oldStored).not.toHaveProperty('mainApplication');
    const parsed = parseFilingSettings(oldStored);
    expect(parsed.dropped).toBe(0);
    expect(parsed.settings.onePerApplication).toBe(false);
    expect(parsed.settings).not.toHaveProperty('mainApplication');
    expect(parsed.settings.order).toEqual(['an-2', 'an-1', 'an-3']);
    expect(parsed.settings.oneFile).toBe(true);
    expect(parsed.settings.numberStart).toBe(3);
    expect(parsed.settings.numberPlace).toBe('bottom_right');
    expect(parsed.settings.sizeLimitMb).toBe(25);
    const defaults = defaultFilingSettings();
    expect(parsed.settings.kind).toBe(defaults.kind);
    expect(parsed.settings.version).toBe(defaults.version);

    const read = readMatter(stay.body);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.matter).toHaveProperty('pdf-filing', oldStored);
    const settings = readFilingSettings(read.matter);
    expect(settings).toEqual(parsed.settings);
    for (const annexure of read.matter.annexures) {
      expect(annexure).not.toHaveProperty('application');
      expect(storedApplicationFor(annexure.application, 'stay')).toBeUndefined();
      expect(effectiveApplication(annexure.application, 'stay')).toBe('stay');
      expect(applicationIdsFor('stay')).toContain('main');
    }
    const rows = [
      { key: 'main', kind: 'main' as const, label: null, title: 'Invented stay application', annexureId: null,
        pages: 2, bytes: 1000 },
      ...read.matter.annexures.slice(0, 2).map((annexure, at) => ({
        key: annexure.id, kind: 'annexure' as const, label: annexure.label, title: annexure.description,
        annexureId: annexure.id, pages: 1, bytes: 500 + at,
      })),
    ];
    const plan = planFiling(rows, read.matter.annexures, settings!);
    expect(plan.rows.map((row) => row.key)).toEqual(['main', 'an-2', 'an-1']);
    expect(plan.missing.map((part) => part.annexureId)).toEqual(['an-3']);
    expect(plan.settings.onePerApplication).toBe(false);
    expect(plan.settings).not.toHaveProperty('mainApplication');
    expect(planApplicationOutputs(plan)).toHaveLength(1);
  });

  it('shows no filed under, court fee or impugned tick on an old draft as missing with its proper message', () => {
    expect(messageFor('filed_under_missing')).toBe(
      'The provision this document is filed under is not filled in. Enter it in Filed under, then export again.');
    expect(messageFor('appeal_particulars')).toBe(
      'The court fee on the memo of appeal is not stated. Enter it before the export.');
    expect(messageFor('impugned_order_missing')).toBe(
      'Add an annexure first if the list is empty: the suggested one is "Impugned order". Tick it as the impugned order or decree with Attached, then export again.');

    const notice = gateOf(byId('old-notice'), 'notice_tpa_106');
    expect(gateItem(notice, 'filed_under_missing')).toMatchObject({ status: 'block', detail: ['Filed under'] });
    expect(notice.canExport).toBe(false);

    const appealTicked = gateOf(byId('old-appeal-ticked'), 'first_appeal');
    expect(gateItem(appealTicked, 'filed_under_missing')).toMatchObject({ status: 'block', detail: ['Filed under'] });
    expect(gateItem(appealTicked, 'appeal_particulars')).toMatchObject({
      status: 'block', detail: ['Court fee paid on the memo of appeal'],
    });
    expect(gateItem(appealTicked, 'impugned_order_missing')?.status).toBe('pass');
    expect(appealTicked.canExport).toBe(false);

    const appealUnticked = gateOf(byId('old-appeal-unticked'), 'first_appeal');
    expect(gateItem(appealUnticked, 'impugned_order_missing')).toMatchObject({
      status: 'block', detail: ['Impugned order or decree'],
    });
    expect(gateItem(appealUnticked, 'filed_under_missing')).toMatchObject({ status: 'block', detail: ['Filed under'] });
    expect(gateItem(appealUnticked, 'appeal_particulars')?.status).toBe('block');

    // The stay application's Filed under is optional (lawyer, 21 Dec): an old stay has none and does not block on it.
    const stay = gateOf(byId('old-stay'), 'stay');
    expect(gateItem(stay, 'filed_under_missing')?.status).toBe('pass');
    expect(gateItem(stay, 'impugned_order_missing')?.status).toBe('pass');
    expect(stay.canExport).toBe(true);
  });

  it('keeps the impugned tick on the appeal saved with it and leaves the older appeal unticked', () => {
    const ticked = readMatter(byId('old-appeal-ticked').body);
    const unticked = readMatter(byId('old-appeal-unticked').body);
    expect(ticked.ok).toBe(true);
    expect(unticked.ok).toBe(true);
    if (!ticked.ok || !unticked.ok) return;
    expect(ticked.matter.annexures.filter((annexure) => annexure.impugned === true).map((a) => a.id))
      .toEqual(['an-a1']);
    expect(unticked.matter.annexures.some((annexure) => 'impugned' in annexure)).toBe(false);
    expect(listedAnnexures('first_appeal', ticked.matter.annexures).map((a) => a.id))
      .toEqual(['an-a1', 'an-a2']);
    expect(listedAnnexures('first_appeal', unticked.matter.annexures).map((a) => a.id))
      .toEqual(['an-a1', 'an-a2']);
  });
});

describe('nothing throws in the parser, workspace helpers, export checks or document builder', () => {
  it.each(fixtures.map((record) => [record.meta.id, record] as const))(
    '%s: parser, helpers, gate and builder return without throwing', (id, record) => {
      const read = readMatter(record.body);
      expect(read.ok, id).toBe(true);
      if (!read.ok) return;
      const matter = read.matter;
      const docType = (record.meta.docType as string | undefined) ?? matter.docTypeId ?? 'petition';
      expect(() => {
        parseMatterBody(record.body);
        causeTitle(matter);
        listOfDates(matter);
        labelAnnexures(matter.annexures, DEFAULT_TEMPLATE, formatNumber);
        paragraphLabels(matter, docType, templateFor('A4').numbering);
        marginsForDocument(record.meta, docType);
        storedMarginsOutOfRange(record.meta, docType);
        readFilingSettings(matter);
      }, id).not.toThrow();
      expect(() => gateOf(record, docType), id).not.toThrow();
      expect(() => buildOld(record, docType === 'stay' ? 'stay' : docType), id).not.toThrow();
    },
  );
});

describe('the document built from an old draft prints what origin/main printed, plus the release differences', () => {
  it('petition: prints the same text as origin/main', () => {
    const doc = buildOld(byId('old-petition'), 'petition');
    expect(printedLines(doc)).toEqual(mainText['old-petition']!.lines);
  });

  it('stay: same text, plus the closing verification added by 3d89076b', () => {
    const doc = buildOld(byId('old-stay'), 'stay');
    const lines = printedLines(doc);
    const verification = lines.filter((line) => line.startsWith('verification_block|'));
    expect(verification.length).toBeGreaterThan(0);
    // 3d89076b gives the stay layout a closing verification, so the index gains its row too.
    const indexRow = ['index|table|3', 'index|table|VERIFICATION', 'index|table|'];
    const withoutVerification = lines.filter((line) => !line.startsWith('verification_block|'));
    const rowAt = withoutVerification.findIndex((line, at) => line === indexRow[0]
      && withoutVerification[at + 1] === indexRow[1] && withoutVerification[at + 2] === indexRow[2]);
    expect(rowAt).toBeGreaterThan(0);
    withoutVerification.splice(rowAt, 3);
    expect(withoutVerification).toEqual(mainText['old-stay']!.lines);
    const texts = verification.map((line) => line.split('|').slice(2).join('|'));
    expect(texts[0]).toBe('VERIFICATION');
    expect(texts[1]).toBe('I, the deponent above named, do hereby verify that the contents of paragraph 1 are '
      + 'true to my personal knowledge and that the contents of paragraph 2 are true as per records.');
    expect(texts).toContain('Place: Invented Town');
    expect(texts).toContain('Date: 5 January 2099');
    expect(texts).toContain('DEPONENT');
    // The warning that the old layout printed no verification is gone.
    expect(doc.warnings.some((warning) => warning.code === 'verification_empty')).toBe(false);
  });

  it('notice: same text, plus the empty UNDER line and the printed notice date line', () => {
    const doc = buildOld(byId('old-notice'), 'notice_tpa_106');
    const lines = printedLines(doc);
    const under = lines.filter((line) => line.endsWith('|UNDER __________'));
    expect(under).toHaveLength(1);
    const withoutUnder = lines.filter((line) => !line.endsWith('|UNDER __________'));
    expect(withoutUnder).toEqual(mainText['old-notice']!.lines);
    // It is printed directly below the opening heading, centred.
    const at = lines.indexOf(under[0]!);
    expect(lines[at - 1]).toBe('|heading|LEGAL NOTICE');
    expect(doc.warnings).toContainEqual({ code: 'placeholder_missing', detail: 'filed_under' });
  });

  it('notice: a cleared sender label falls back to Sender and prints the same text', () => {
    const record = byId('old-notice');
    const body = record.body as Record<string, unknown>;
    const cleared = structuredClone(record);
    (cleared.body as Record<string, unknown>).docAnswers = { sender_label: '' };
    expect(printedLines(buildOld(cleared, 'notice_tpa_106'))).toEqual(printedLines(buildOld(record, 'notice_tpa_106')));
    // The fixture itself has no docAnswers, so an old draft opens unchanged.
    expect(Object.hasOwn(body, 'docAnswers')).toBe(false);
  });

  it('evidence affidavit: continuous numbering and a closing verification added in d29c978b and 3d89076b', () => {
    const doc = buildOld(byId('old-evidence'), 'evidence_affidavit');
    const lines = printedLines(doc);
    const verification = lines.filter((line) => line.startsWith('verification_block|'));
    expect(verification.length).toBeGreaterThan(0);
    const opening = 'deponent_particulars|paragraph|I, Rovan Selk, aged about __________ years, __________, '
      + 'resident of __________, the deponent, do hereby solemnly affirm and state as under:';
    // 3d89076b gives the deponent particulars section its affidavit opening line.
    expect(lines).toContain(opening);
    // Strip the leading paragraph number, the opening line and the new verification block: the wording and order of
    // the four old sections are unchanged.
    const strip = (list: string[]) => list
      .filter((line) => !line.startsWith('verification_block|') && line !== opening)
      .map((line) => line.replace(/\|paragraph\|\d+ /, '|paragraph|'));
    expect(strip(lines)).toEqual(strip(mainText['old-evidence']!.lines));
    // d29c978b puts the four sworn sections in one numbering run 1..5 instead of restarting at 1 in each section.
    const numbered = lines.filter((line) => /\|paragraph\|\d+ /.test(line));
    expect(numbered.map((line) => line.split('|')[2]?.split(' ')[0])).toEqual(['1', '2', '3', '4', '5']);
    const texts = verification.map((line) => line.split('|').slice(2).join('|'));
    expect(texts[0]).toBe('VERIFICATION');
    expect(texts[1]).toBe('I, the deponent above named, do hereby verify that the contents of paragraph 1 and '
      + 'paragraph 5 are true to my personal knowledge and that the contents of paragraphs 2 to 4 are true as per '
      + 'records.');
    expect(texts).toContain('Place: Invented Town');
    expect(texts).toContain('Date: 5 January 2099');
    expect(texts).toContain('DEPONENT');
  });
});

// Pins for the new printing, kept beside the old ones: the same fixtures marked paperLayout 2 print the new paper.
describe('the same fixtures marked with paperLayout 2 print the new paper', () => {
  const marked = (id: string): DraftRecord => {
    const record = byId(id);
    (record.body as Record<string, unknown>).paperLayout = 2;
    return record;
  };
  it('notice: prints the fixed opening block, one date line and the sender-side counsel label', () => {
    const lines = printedLines(buildOld(marked('old-notice'), 'notice_tpa_106'));
    expect(lines).toContain('|paragraph|Dated: 1 March 2099');
    expect(lines).toContain('|paragraph|To,');
    expect(lines).toContain('|paragraph|Sir/Madam,');
    expect(lines.filter((line) => /(?:^|\|)(?:Dated|Date|दिनांक)\s*:/.test(line))).toEqual(['|paragraph|Dated: 1 March 2099']);
  });
  it('evidence affidavit: prints the heading and the suit side names Plaintiff and Defendant', () => {
    const lines = printedLines(buildOld(marked('old-evidence'), 'evidence_affidavit'));
    expect(lines).toContain('|heading|EVIDENCE AFFIDAVIT');
    expect(lines).toContain('cause_title|paragraph|Plaintiff');
    expect(lines).toContain('cause_title|paragraph|Defendant');
  });
});

describe('workspace opens old drafts: paper size, margins and no unreadable state', () => {
  vi.setConfig({ testTimeout: 20000 });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  const stableFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
  const mount = async (record: DraftRecord) => {
    const store = await openDraftStore(freshKey());
    await store.put(structuredClone(record));
    const view = render(
      <MatterWorkspace
        draftId={record.meta.id}
        store={store}
        deviceId="device-test"
        templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com"
        getIdToken={() => 'fake-id-token'}
        accountKey="sub-old-drafts"
        fetchImpl={stableFetch}
        now={() => NOW}
        newId={() => 'id-next'}
        onRelayCall={() => undefined}
        onClose={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.queryByText('Opening draft…')).toBeNull());
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    return view;
  };
  const openExport = async () => {
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  };

  it('keeps an old petition without a paper size on A4 and shows the court margins', async () => {
    await mount(byId('old-petition'));
    expect(screen.queryByText('This draft could not be read. Try again.')).toBeNull();
    await openExport();
    const paper = screen.getByLabelText('Paper size') as HTMLSelectElement;
    expect(paper.value).toBe('A4');
    const top = screen.getAllByLabelText('Top').find((node) => node.tagName === 'INPUT') as HTMLInputElement;
    expect(top.value).toBe('1.5');
  });

  it('keeps the legal paper and the stored margins of an old stay', async () => {
    await mount(byId('old-stay'));
    expect(screen.queryByText('This draft could not be read. Try again.')).toBeNull();
    await openExport();
    expect((screen.getByLabelText('Paper size') as HTMLSelectElement).value).toBe('legal');
    const valueOf = (label: string) =>
      (screen.getAllByLabelText(label).find((node) => node.tagName === 'INPUT') as HTMLInputElement).value;
    expect(valueOf('Top')).toBe('1.25');
    expect(valueOf('Bottom')).toBe('1');
    expect(valueOf('Left')).toBe('1.5');
    expect(valueOf('Right')).toBe('0.75');
  });

  it.each(['old-notice', 'old-petition-old-margins'].map((id) => [id] as const))(
    'names stored out-of-range margins on %s and uses the court default', async (id) => {
      await mount(byId(id));
      expect(screen.queryByText('This draft could not be read. Try again.')).toBeNull();
      await openExport();
      for (const value of ['0', '3.15', '0.1', '3.1']) {
        expect(screen.getAllByText(
          `A saved margin of ${value} in was outside 0.25 to 3 in, so the court default is used.`,
        ).length).toBeGreaterThan(0);
      }
      const top = screen.getAllByLabelText('Top').find((node) => node.tagName === 'INPUT') as HTMLInputElement;
      expect(top.value).toBe('1.5');
    },
  );

  it.each(['old-appeal-ticked', 'old-appeal-unticked', 'old-evidence'].map((id) => [id] as const))(
    '%s opens in the workspace with no unreadable state', async (id) => {
      await mount(byId(id));
      expect(screen.queryByText('This draft could not be read. Try again.')).toBeNull();
      expect(screen.queryByText('Opening draft…')).toBeNull();
      expect(screen.getByRole('tab', { name: 'Check and download' })).toBeTruthy();
    },
  );
});

describe('restoring an old draft record with no paper size', () => {
  const PASSWORD = 'correct ' + 'horse 1';
  const backupFile = (drafts: DraftRecord[]) =>
    encryptBackup({ schemaVersion: 1, exportedAt: NOW, drafts }, PASSWORD, { iterations: 1000 });
  const restoreFrom = async (
    drafts: DraftRecord[],
    store: Awaited<ReturnType<typeof openDraftStore>>,
    file?: Awaited<ReturnType<typeof backupFile>>,
  ) => {
    let n = 0;
    const payload = await decryptBackup(file ?? await backupFile(drafts), PASSWORD);
    const outcome = await restoreBackup(payload.drafts, {
      store,
      merge: mergeDrafts,
      now: () => NOW,
      newId: () => `copy-${(n += 1)}`,
      deviceId: 'device-restore',
      isCurrent: () => true,
    });
    return { payload, outcome };
  };

  it('restores the old petition with A4, leaves validateMeta strict and does not mutate the input', async () => {
    const record = byId('old-petition');
    expect(record.meta).not.toHaveProperty('paperSize');
    // Saving and sync still refuse a bare meta with no paper size; only the restore boundary fills it in.
    expect(validateMeta(record.meta)).toEqual(['paperSize is not a known size']);
    const original = structuredClone(record);
    const store = await openDraftStore(freshKey());

    const { payload, outcome } = await restoreFrom([record], store);

    expect(payload.drafts[0]?.meta.paperSize).toBe('A4');
    expect(outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    expect(outcome.defaultPaperTitles).toEqual(['Invented old petition']);
    const stored = await store.get('old-petition');
    expect(stored?.meta.paperSize).toBe('A4');
    expect(validateMeta(stored!.meta)).toEqual([]);
    expect(stored?.meta.title).toBe(original.meta.title);
    expect(stored?.body).toEqual(original.body);
    // The record handed in is untouched, and still has no paperSize.
    expect(record).toEqual(original);
    expect(record.meta).not.toHaveProperty('paperSize');
  });

  it('restores a mixed file: the paperless draft gets A4 and every other draft is unchanged', async () => {
    const petition = byId('old-petition');
    const stay = byId('old-stay');
    const notice = byId('old-notice');
    const store = await openDraftStore(freshKey());

    await restoreFrom([petition, stay, notice], store);

    const oldPetition = await store.get('old-petition');
    const oldStay = await store.get('old-stay');
    const oldNotice = await store.get('old-notice');
    expect(oldPetition?.meta.paperSize).toBe('A4');
    // A draft brought back where the device had none carries the local-only restore mark (bug 21); every other
    // field is the file's own.
    expect(oldStay?.meta).toEqual({ ...stay.meta, restoredAt: expect.any(String) });
    expect(oldStay?.meta.paperSize).toBe('legal');
    expect(oldNotice?.meta).toEqual({ ...notice.meta, restoredAt: expect.any(String) });
    expect(oldPetition?.body).toEqual(petition.body);
    expect(oldStay?.body).toEqual(stay.body);
    expect(oldNotice?.body).toEqual(notice.body);
  });

  it('restores two paperless drafts in one file, both on A4', async () => {
    const first = byId('old-petition');
    const second = structuredClone(first);
    second.meta = { ...second.meta, id: 'old-petition-2', title: 'Invented second old petition' };
    const store = await openDraftStore(freshKey());

    const { payload, outcome } = await restoreFrom([first, second], store);

    expect(payload.drafts.map((d) => d.meta.paperSize)).toEqual(['A4', 'A4']);
    expect(outcome.imported).toBe(2);
    expect(outcome.defaultPaperTitles).toEqual([
      'Invented old petition', 'Invented second old petition',
    ]);
    expect((await store.get('old-petition'))?.meta.paperSize).toBe('A4');
    expect((await store.get('old-petition-2'))?.meta.paperSize).toBe('A4');
  });

  it('restores a deleted draft with no paper size on A4 and keeps its tombstone', async () => {
    const gone = byId('old-petition');
    gone.meta = { ...gone.meta, deleted: true };
    const store = await openDraftStore(freshKey());

    const { outcome } = await restoreFrom([gone], store);

    // A tombstone is written but not counted as imported, since nothing on screen shows it.
    expect(outcome.imported).toBe(0);
    const stored = await store.get('old-petition');
    expect(stored?.meta.paperSize).toBe('A4');
    expect(stored?.meta.deleted).toBe(true);
  });

  it('restores the same file twice without a second write or a copy', async () => {
    const record = byId('old-petition');
    const store = await openDraftStore(freshKey());
    const file = await backupFile([record]);

    const first = await restoreFrom([record], store, file);
    const second = await restoreFrom([record], store, file);

    expect(first.outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    expect(second.outcome).toMatchObject({ imported: 0, conflictCopies: 0, failed: 0 });
    expect(second.outcome.defaultPaperTitles ?? []).toEqual([]);
    expect(await store.all()).toHaveLength(1);
    expect((await store.get('old-petition'))?.meta.paperSize).toBe('A4');
  });

  it('leaves an existing newer draft alone when an older paperless backup is restored over it', async () => {
    const backup = byId('old-petition');
    const newer: DraftRecord = structuredClone(backup);
    newer.meta = {
      ...newer.meta,
      title: 'Invented newer local petition',
      paperSize: 'legal',
      versions: { 'dev-old': 2 },
      revision: 2,
      updatedAt: '2026-12-20T10:00:00.000Z',
    };
    newer.body = { ...newer.body, note: 'invented newer local text' };
    const store = await openDraftStore(freshKey());
    await store.put(newer);

    const { outcome } = await restoreFrom([backup], store);

    expect(outcome).toMatchObject({ imported: 0, conflictCopies: 0, failed: 0 });
    expect(outcome.defaultPaperTitles ?? []).toEqual([]);
    const stored = await store.get('old-petition');
    expect(stored?.meta.title).toBe('Invented newer local petition');
    expect(stored?.meta.paperSize).toBe('legal');
    expect(stored?.meta.versions).toEqual({ 'dev-old': 2 });
    expect(stored?.body).toEqual(newer.body);
    expect(await store.all()).toHaveLength(1);
  });
});

describe('a backup file whose draft has the schema version written as text', () => {
  vi.setConfig({ testTimeout: 20000 });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  const PASSWORD = 'correct ' + 'horse 1';
  const stableFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
  let copies = 0;
  const deps = (store: Awaited<ReturnType<typeof openDraftStore>>) => ({
    store, merge: mergeDrafts, now: () => NOW, newId: () => `copy-${(copies += 1)}`,
    deviceId: 'device-restore', isCurrent: () => true,
  });
  const openInWorkspace = async (store: Awaited<ReturnType<typeof openDraftStore>>, id: string) => {
    render(
      <MatterWorkspace
        draftId={id}
        store={store}
        deviceId="device-test"
        templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com"
        getIdToken={() => 'fake-id-token'}
        accountKey="sub-old-text"
        fetchImpl={stableFetch}
        now={() => NOW}
        newId={() => 'id-next'}
        onRelayCall={() => undefined}
        onClose={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.queryByText('Opening draft…')).toBeNull());
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  };

  it('restores, opens, edits, saves, reopens, backs up and restores again with its words kept', async () => {
    const source = byId('old-petition');
    const asText = { ...source, schemaVersion: '1' } as unknown as DraftRecord;
    const store = await openDraftStore(freshKey());

    const file = await encryptBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [asText] }, PASSWORD, { iterations: 1000 });
    const payload = await decryptBackup(file, PASSWORD);
    expect(payload.drafts[0]?.schemaVersion).toBe(1);
    const outcome = await restoreBackup(payload.drafts, deps(store));
    expect(outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });

    const stored = await store.get('old-petition');
    expect(stored?.schemaVersion).toBe(1);
    expect(stored?.body).toEqual(source.body);

    // Open in the workspace, type a change and save it through the workspace's own path.
    await openInWorkspace(store, 'old-petition');
    expect(screen.queryByText('This draft could not be read. Try again.')).toBeNull();
    const typed = 'Invented facts typed after restoring the old file.';
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: typed } });
    fireEvent.blur(screen.getAllByRole('tab')[0]!);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
    const edited = await store.get('old-petition');
    expect(edited?.schemaVersion).toBe(1);
    const editedBody = readMatter(edited?.body);
    expect(editedBody.ok).toBe(true);
    if (!editedBody.ok) return;
    expect(editedBody.matter.bareFacts).toBe(typed);

    // Close and reopen the workspace: the saved words come back.
    cleanup();
    await openInWorkspace(store, 'old-petition');
    expect((screen.getByLabelText('Bare facts') as HTMLTextAreaElement).value).toBe(typed);
    cleanup();

    // Back up the saved draft and restore it into an empty store: version 1 and the same words.
    const backupAgain = await encryptBackup(
      { schemaVersion: 1, exportedAt: NOW, drafts: [edited!] }, PASSWORD, { iterations: 1000 },
    );
    const second = await decryptBackup(backupAgain, PASSWORD);
    const fresh = await openDraftStore(freshKey());
    expect(await restoreBackup(second.drafts, deps(fresh))).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    const final = await fresh.get('old-petition');
    expect(final?.schemaVersion).toBe(1);
    expect(final?.body).toEqual(edited?.body);
    const finalBody = readMatter(final?.body);
    expect(finalBody.ok).toBe(true);
    if (!finalBody.ok) return;
    expect(finalBody.matter.bareFacts).toBe(typed);
    // The earlier words that were not edited are still there.
    const original = readMatter(source.body);
    expect(original.ok).toBe(true);
    if (!original.ok) return;
    expect(finalBody.matter.caseDetails).toEqual(original.matter.caseDetails);
  });
});
