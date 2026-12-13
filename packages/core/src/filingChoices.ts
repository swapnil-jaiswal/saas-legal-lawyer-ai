// Two readings of the matter that more than one reader needs, kept in one place so the writer, the parts and the
// download gate cannot read them differently. Pure: no I/O, no clock, no DOM.
import type { CaseDetails, EarlierPetitionChoice, MatterBodyV1, Party } from './matter';

// Register order, as every reader uses it (printedTexts.byRegisterOrder). Written out here so printedTexts can import
// this file without a cycle.
const byRegisterOrder = (a: Party, b: Party): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// The advocate's choice on an earlier petition. Only the two exact values count; anything else stored, blank or
// absent, is no choice at all, so nothing is declared for them.
export const earlierPetitionChoice = (m: MatterBodyV1): EarlierPetitionChoice | null => {
  const stored: CaseDetails['earlierPetition'] = m.caseDetails?.earlierPetition;
  return stored === 'none_filed' || stored === 'filed' ? stored : null;
};

// The party the register names as the deponent: the first with that role in register order, whatever order the stored
// list is in. The export prints this name when none was typed, and the download gate reads the same one.
export const deponentOnRegister = (m: Pick<MatterBodyV1, 'parties'>): Party | null =>
  m.parties.filter((p) => p.role === 'deponent').sort(byRegisterOrder)[0] ?? null;

// The register entry of the deponent the file names: the party whose name, trimmed, is the printed name. A party with
// the role 'deponent' is preferred, then register order. No match, or no name, means no entry: the particulars then
// print as the blank, never another party's.
export const deponentEntry = (m: MatterBodyV1, printedName: string | null | undefined): Party | null => {
  if (typeof printedName !== 'string' || printedName.trim() === '') return null;
  const wanted = printedName.trim();
  const matches = m.parties.filter((p) => p.name.trim() === wanted).slice().sort(byRegisterOrder);
  return matches.find((p) => p.role === 'deponent') ?? matches[0] ?? null;
};

// What the file states about an earlier petition. The choice has to agree with the record: the record either names an
// earlier case or holds a written answer about one. The writer prints exactly this and the download gate reads exactly
// this, so no word of the declaration reaches the page without a check.
export type EarlierPetitionStatement = 'unset' | 'conflict' | EarlierPetitionChoice;
export const earlierPetitionStatement = (m: MatterBodyV1): EarlierPetitionStatement => {
  const choice = earlierPetitionChoice(m);
  if (choice === null) return 'unset';
  const answered = m.interview.some((given) => given.key === 'earlier_proceedings' && !given.notApplicable && given.answer.trim() !== '');
  const recorded = (m.earlierProceedingRefs ?? []).some((ref) => ref.trim() !== '') || answered;
  return (choice === 'filed') === recorded ? choice : 'conflict';
};
