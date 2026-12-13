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

// The register entry of the deponent the file names: the party whose name, trimmed, is the printed name. A party with
// the role 'deponent' is preferred, then register order. No match, or no name, means no entry: the particulars then
// print as the blank, never another party's.
export const deponentEntry = (m: MatterBodyV1, printedName: string | null | undefined): Party | null => {
  if (typeof printedName !== 'string' || printedName.trim() === '') return null;
  const wanted = printedName.trim();
  const matches = m.parties.filter((p) => p.name.trim() === wanted).slice().sort(byRegisterOrder);
  return matches.find((p) => p.role === 'deponent') ?? matches[0] ?? null;
};
