// The registry-defect checklist loads as data. The list may be empty; nobody invents an entry.
import type { ParseDefectChecklistFn } from './signatures45';
import type { DefectCheck, DefectChecklistV1, ProvenanceEntry, TemplateOrigin } from './courtFormat';

const ORIGINS: readonly TemplateOrigin[] = ['court_rules', 'court_direction', 'e_filing_instructions', 'lawyer', 'plan',
  'reported', 'provisional'];

// A fault reports its path only: an entry may hold a person's name or a real question, which must never reach a log
// or a screen.
function fail(path: string): never { throw new Error(`invalid checklist: ${path}`); }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredText(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim() === '') fail(path);
  return value;
}

function optionalText(value: unknown, path: string): string | null {
  if (value === null || value === undefined) return null;
  return requiredText(value, path);
}

function parseProvenance(value: unknown, path: string): ProvenanceEntry | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) fail(path);
  const origin = value.origin;
  if (typeof origin !== 'string' || !ORIGINS.includes(origin as TemplateOrigin)) fail(`${path}.origin`);
  if (typeof value.confirmed !== 'boolean') fail(`${path}.confirmed`);
  return {
    origin: origin as TemplateOrigin,
    source: optionalText(value.source, `${path}.source`),
    checkedOn: optionalText(value.checkedOn, `${path}.checkedOn`),
    confirmed: value.confirmed,
    note: optionalText(value.note, `${path}.note`),
  };
}

export const parseDefectChecklist: ParseDefectChecklistFn = (raw: unknown): DefectChecklistV1 => {
  if (!isRecord(raw)) fail('$');
  if (raw.kind !== 'registry-defects') fail('kind');
  if (raw.version !== 1) fail('version');
  const templateId = requiredText(raw.templateId, 'templateId');
  const revision = raw.revision;
  if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 1) fail('revision');
  const rawChecks = raw.checks;
  if (!Array.isArray(rawChecks)) fail('checks');
  const seen = new Set<string>();
  const checks: DefectCheck[] = [];
  rawChecks.forEach((entry: unknown, index: number) => {
    const path = `checks[${index}]`;
    if (!isRecord(entry)) fail(path);
    const id = requiredText(entry.id, `${path}.id`);
    if (seen.has(id)) fail(`${path}.id`);
    seen.add(id);
    const question = requiredText(entry.question, `${path}.question`);
    const lookAt = requiredText(entry.lookAt, `${path}.lookAt`);
    const severity = entry.severity;
    if (severity !== 'stop' && severity !== 'fix') fail(`${path}.severity`);
    checks.push({ id, question, lookAt, severity });
  });
  return { kind: 'registry-defects', version: 1, templateId, revision, checks,
    provenance: parseProvenance(raw.provenance, 'provenance') };
};
