// P4-WEB-RUNEXPORT: one export, every step injected. Gate first, then build, clean the text, parts and write in
// memory, and only then save. Failures leave as reason codes; the messages that explain them live in messages.ts.
import { scrubExportText } from '@arzi/core/exportRefs';
import { findPrintedTokens } from '@arzi/core/masking';
import { languageSettingsFor } from '@arzi/core/draftLanguage';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { DOCX_MIME } from '../contract45';
import type { DocxParts, ExportOutcome, RunExport } from '../contract45';
import type { CaseDocument, DocBlock, DocRun, DocSection } from '@arzi/core/document';

const failed = (reason: 'build_failed' | 'write_failed' | 'save_failed'): ExportOutcome =>
  ({ ok: false, reason, blockedBy: [] });

// The last guard before the file exists: no {{placeholder}} and no [[marker]] of any kind may reach a part, including
// a half one. The guard works on the document model and on the template's own lines, while they are still text, and
// the parts are then written once from clean text. Nothing here edits XML, so no tag or attribute can be changed.
interface Tally { pieces: number }
const cleaned = (text: string, t: Tally): string => {
  const swept = scrubExportText(text);
  t.pieces += swept.removed.length;
  return swept.text;
};

const blockClean = (block: DocBlock, t: Tally): DocBlock => {
  switch (block.kind) {
    case 'pageBreak':
      return block;
    case 'paragraph':
    case 'heading':
      return { ...block,
        label: block.label === null ? null : cleaned(block.label, t),
        runs: runsClean(block.runs, t) };
    case 'table':
      return { ...block,
        columns: block.columns.map((column) => ({ ...column, label: cleaned(column.label, t) })),
        rows: block.rows.map((row) => ({ ...row,
          cells: row.cells.map((cell) => ('text' in cell.value
            ? { ...cell, value: { text: cleaned(cell.value.text, t) } }
            : cell)) })) };
  }
};

// Runs are cleaned one by one. A marker can also be split across two runs ("{{" ending one, "}}" opening the next),
// which no single run can settle: cleaning them apart would leave "__________court" behind. So both readings are
// made, and when they disagree the paragraph is cleaned as one text and kept in its first run, so its words stay
// exactly as typed and no delimiter is left.
const runsClean = (runs: readonly DocRun[], t: Tally): DocRun[] => {
  const local: Tally = { pieces: 0 };
  const perRun = runs.map((run) => ({ ...run, text: cleaned(run.text, local) }));
  const whole = scrubExportText(runs.map((run) => run.text).join(''));
  if (whole.text === perRun.map((run) => run.text).join('')) {
    t.pieces += local.pieces;
    return perRun;
  }
  t.pieces += whole.removed.length;
  const first: DocRun = perRun[0] ?? { text: '', use: null, bold: false, italic: false };
  return [{ ...first, text: whole.text }, ...perRun.slice(1).map((run) => ({ ...run, text: '' }))];
};

const sectionClean = (section: DocSection, t: Tally): DocSection =>
  ({ ...section, blocks: section.blocks.map((block) => blockClean(block, t)) });

const documentClean = (doc: CaseDocument): { doc: CaseDocument; pieces: number } => {
  const t: Tally = { pieces: 0 };
  const sections = doc.sections.map((section) => sectionClean(section, t));
  return { doc: t.pieces === 0 ? doc : { ...doc, sections }, pieces: t.pieces };
};

// The only template text that reaches a part besides the document model: the header and footer lines.
interface Lines { lines?: unknown }
const linesClean = (block: unknown, t: Tally): unknown => {
  if (block === null || typeof block !== 'object') return block;
  const lines = (block as Lines).lines;
  if (!Array.isArray(lines)) return block;
  return { ...(block as object), lines: lines.map((line) => (typeof line === 'string' ? cleaned(line, t) : line)) };
};

const templateClean = (template: CourtTemplateV1): { template: CourtTemplateV1; pieces: number } => {
  const t: Tally = { pieces: 0 };
  const header = linesClean(template.header, t);
  const footer = linesClean(template.footer, t);
  return { template: t.pieces === 0 ? template : { ...template, header, footer } as CourtTemplateV1, pieces: t.pieces };
};

// A token the gate did not stop is never printed as its number. The sweep would take the brackets out and leave
// "PARTY_1" on the page, which names nobody, so the export stops instead with the item that would have stopped it.
const textsOf = (doc: CaseDocument): string[] => doc.sections.flatMap((section) => section.blocks.flatMap((block) => {
  if (block.kind === 'pageBreak') return [];
  if (block.kind === 'table') {
    return [...block.columns.map((column) => column.label),
      ...block.rows.flatMap((row) => row.cells.flatMap((cell) => ('text' in cell.value ? [cell.value.text] : [])))];
  }
  return [block.label ?? '', ...block.runs.map((run) => run.text)];
}));

// The template's own header and footer lines reach a part too, so they are held to the same rule.
const templateLinesOf = (template: CourtTemplateV1): string[] => {
  const lines = (block: unknown): string[] => {
    const held = (block as { lines?: unknown } | null)?.lines;
    return Array.isArray(held) ? held.filter((line): line is string => typeof line === 'string') : [];
  };
  return [...lines(template.header), ...lines(template.footer)];
};

const printsAToken = (doc: CaseDocument, template: CourtTemplateV1): boolean =>
  [...textsOf(doc), ...templateLinesOf(template)].some((text) => findPrintedTokens(text).length > 0);

export const runExport: RunExport = async (i, d) => {
  const gate = d.gate(i.gateInput);
  if (!gate.canExport) return { ok: false, reason: 'gate_blocked', blockedBy: gate.blockedBy };

  let doc: CaseDocument;
  try {
    doc = d.buildDocument(i.build);
  } catch {
    return failed('build_failed');
  }

  // Before anything is cleaned: a token that survived the gate is reported as the blocked item it is, never written.
  if (printsAToken(doc, i.build.template)) return { ok: false, reason: 'gate_blocked', blockedBy: ['token_unknown'] };

  let parts: DocxParts;
  let removed: number;
  try {
    const clean = documentClean(doc);
    const templated = templateClean(i.build.template);
    removed = clean.pieces + templated.pieces;
    // The draft's own language settings reach the writer, so a Hindi draft's file carries the Hindi language tag and
    // the Devanagari font it names. An English draft, or one with no choice stored, hands in none and its parts are
    // exactly what they were.
    parts = d.parts(clean.doc, templated.template, languageSettingsFor(i.build.matter));
  } catch {
    return failed('build_failed');
  }

  let bytes: Uint8Array;
  try {
    bytes = d.write(parts);
  } catch {
    return failed('write_failed');
  }
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) return failed('write_failed');

  try {
    d.save({ bytes, fileName: i.fileName, mime: DOCX_MIME });
  } catch {
    return failed('save_failed');
  }

  // A token taken out of the text is said before download, once, as a reference that pointed at nothing. The codes
  // already named for it (a broken paragraph reference, a missing placeholder) come with the document's own warnings.
  const warnings = removed === 0 ? doc.warnings : [...doc.warnings, { code: 'ref_missing' as const, detail: null }];
  return { ok: true, fileName: i.fileName, byteLength: bytes.length, warnings };
};
