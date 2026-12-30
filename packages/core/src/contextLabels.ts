// The printed labels a context paragraph's references read as: the same labels the screen and the file print.
import type { DocumentId, MatterBodyV1 } from './matter';
import { paragraphLabels } from './paragraphLabels';
import { COURT_TEMPLATES, DEFAULT_TEMPLATE, type CourtTemplate } from './template';

/** The template a matter is written with, read from its own id and the shipped templates. */
export const templateFor = (m: MatterBodyV1): CourtTemplate =>
  COURT_TEMPLATES.find((t) => t.id === (m.templateId ?? DEFAULT_TEMPLATE.id)) ?? DEFAULT_TEMPLATE;

/** The printed labels of a document: a version 1 type reads its template, another type its definition's rule. */
export const docLabels = (m: MatterBodyV1, document: DocumentId): ReadonlyMap<string, string> => {
  if (document === 'petition' || document === 'stay') {
    const numbering = templateFor(m).numbering;
    const labels = new Map<string, string>();
    for (const doc of ['petition', 'stay'] as const) {
      for (const [id, label] of paragraphLabels(m, doc, numbering)) labels.set(id, label);
    }
    return labels;
  }
  return paragraphLabels(m, document, templateFor(m).numbering);
};
