// Whether a paper prints the deponent's age, parentage and address in its affidavit opening line: the document type
// has a section that carries the opening line, that section has text in this draft, and the template's own opening
// block holds at least one of the three placeholders. Read as the gate and the notes read it (exportGate.ts,
// notesBeforeDownload.ts). A template without the part's data stays conservative, as for the cause-title details.
import type { CourtTemplateV1 } from './courtFormat';
import type { DocumentId, MatterBodyV1 } from './matter';
import { sectionHasText } from './buildDocument';
import { AFFIDAVIT_OPENING_SECTIONS, holdsPlaceholder, sectionsOf } from './printedTexts';

const PLACEHOLDERS = ['deponent_age', 'deponent_parentage', 'deponent_address'] as const;

export const printsDeponentParticulars = (matter: MatterBodyV1, document: DocumentId,
  template: CourtTemplateV1 | null): boolean => {
  const printsOpening = sectionsOf(document).some((id) => AFFIDAVIT_OPENING_SECTIONS.includes(id)
    && sectionHasText(matter, id));
  if (!printsOpening) return false;
  const block = template?.parts?.affidavitOpening;
  if (block === undefined) return template?.parts === undefined;
  return PLACEHOLDERS.some((name) => holdsPlaceholder(block, name));
};
