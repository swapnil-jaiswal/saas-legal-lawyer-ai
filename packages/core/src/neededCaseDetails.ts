// Which case details a document type needs in its file, in one place for every reader: the download gate, the
// Brief's Court and counsel step, and the case-details form. Today every type needs all of DETAIL_LABELS, except a
// type whose own cause-title questions ask the Court and the Suit number (definition.causeTitleQuestions): its file
// takes the court, the bench and the case number from those answers, so those three are not asked again as details. A
// detail the type's file has no place for (the court on a notice, the deponent on an appeal) is not needed either.
// A type this build does not know keeps every detail, as the gate has always reported it.
import type { DocumentId, MatterBodyV1 } from './matter';
import { DETAIL_LABELS } from './printedTexts';
import { definitionFor, printsBenchLine, printsCauseTitle, printsDeponentName, printsDeponentNameInOldDrafts } from './buildDocument';
import { isNewPaperLayout } from './paperLayout';

export type CaseDetailField = keyof NonNullable<MatterBodyV1['caseDetails']>;
export interface CaseDetailLabel { readonly field: CaseDetailField; readonly label: string }

// The three details a document type's own cause-title questions replace: the court line, the bench and the number.
export const CAUSE_TITLE_DETAIL_FIELDS: readonly CaseDetailField[] = ['court', 'bench', 'caseNumber'];

/** The details this type's file has no place for: the form still offers them, under words that say so. */
export const unprintedCaseDetailsFor = (document: DocumentId | undefined,
  matter?: { paperLayout?: unknown }): ReadonlySet<CaseDetailField> => {
  const definition = definitionFor(document ?? 'petition');
  if (definition === null) return new Set();
  const newLayout = matter === undefined || isNewPaperLayout(matter);
  return new Set([
    ...(definition.causeTitleQuestions !== undefined || printsCauseTitle(definition) ? [] : CAUSE_TITLE_DETAIL_FIELDS),
    // A bench is a High Court seat: no other paper prints a bench line in a new draft, so its bench is never asked
    // or named. An old draft (no paperLayout 2) kept its bench line in every paper, as before.
    ...(definition.causeTitleQuestions !== undefined
      || (printsCauseTitle(definition) && (printsBenchLine(definition) || !newLayout))
      ? [] : ['bench' as const]),
    ...((matter !== undefined && !isNewPaperLayout(matter) ? printsDeponentNameInOldDrafts(definition) : printsDeponentName(definition))
      ? [] : ['deponent' as const]),
  ]);
};

/** The case details one document type needs in its file, in the order the Entry form asks for them. A new notice
 *  prints its own date at the head and needs no date box; an old draft (no paperLayout 2) kept the date box, and its
 *  gate names a missing date, as on 50aecd18. No matter given reads as a new draft. */
export const neededCaseDetailsFor = (document: DocumentId | undefined,
  matter?: { paperLayout?: unknown }): readonly CaseDetailLabel[] => {
  const definition = definitionFor(document ?? 'petition');
  if (definition === null) return DETAIL_LABELS;
  const unprinted = unprintedCaseDetailsFor(document, matter);
  const newLayout = matter === undefined || isNewPaperLayout(matter);
  return DETAIL_LABELS.filter(({ field }) => !unprinted.has(field)
    && !(definition.family === 'notice' && field === 'date' && newLayout)
    && (definition.causeTitleQuestions === undefined || !CAUSE_TITLE_DETAIL_FIELDS.includes(field)));
};
