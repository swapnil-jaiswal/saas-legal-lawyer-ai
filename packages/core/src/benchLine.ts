// The writer's own rule for a template title line that is a bare bench placeholder. One rule shared by the writer
// (parts.ts) and the gate: a standalone {{bench}} line prints in a new draft only for a High Court or tribunal type
// with the bench filled in; an old draft and an unknown type print it as before.
import { ALL_DEFINITIONS } from './doctypes';
import { isNewPaperLayout } from './paperLayout';
import { hasVisibleText } from './visibleText';
import type { DocumentId, MatterBodyV1 } from './matter';

export const BENCH_LINE = /^\{\{\s*bench\s*\}\}$/i;

export const dropsBenchLine = (raw: string, matter: MatterBodyV1, document: DocumentId | undefined): boolean => {
  if (!BENCH_LINE.test(raw.trim())) return false;
  if (!isNewPaperLayout(matter)) return false;
  const definition = ALL_DEFINITIONS.find((d) => d.id === (document ?? matter.docTypeId));
  if (definition === undefined) return false;
  const benches = definition.forum === 'high_court' || definition.forum === 'tribunal';
  return !(benches && hasVisibleText(matter.caseDetails?.bench));
};
