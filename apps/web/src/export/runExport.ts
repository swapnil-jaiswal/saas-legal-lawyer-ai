// P4-WEB-RUNEXPORT: one export, every step injected. Gate first, then build, clean the text, parts and write in
// memory, and only then save. Failures leave as reason codes; the messages that explain them live in messages.ts.
import { scrubExportText } from '@arzi/core/exportRefs';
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

export const runExport: RunExport = async (i, d) => {
  const gate = d.gate(i.gateInput);
  if (!gate.canExport) return { ok: false, reason: 'gate_blocked', blockedBy: gate.blockedBy };

  let doc: CaseDocument;
  try {
    doc = d.buildDocument(i.build);
  } catch {
    return failed('build_failed');
  }

  let parts: DocxParts;
  let removed: number;
  try {
    const clean = documentClean(doc);
    const templated = templateClean(i.build.template);
    removed = clean.pieces + templated.pieces;
    parts = d.parts(clean.doc, templated.template);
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
