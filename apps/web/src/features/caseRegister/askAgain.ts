// Taking back a Leave: the word's left sentences in one paper are cleared, so the word is asked again there.
import { emptyNameChoices, readNameChoices } from '@arzi/core/nameChoices';
import type { CaseNameChoices } from '@arzi/core/nameChoices';

export const withoutLeaves = (
  item: CaseNameChoices | null | undefined,
  caseId: string,
  paperId: string,
  word: string,
): CaseNameChoices => {
  const base = readNameChoices(item) ?? emptyNameChoices(caseId);
  const papers = base.papers;
  const paper = papers?.[paperId];
  if (papers === undefined || paper === undefined || !Object.hasOwn(paper, word)) return base;
  const rest = { ...paper };
  delete rest[word];
  const nextPapers = { ...papers };
  if (Object.keys(rest).length === 0) delete nextPapers[paperId];
  else nextPapers[paperId] = rest;
  if (Object.keys(nextPapers).length === 0) {
    const { papers: _none, ...without } = base;
    return without;
  }
  return { ...base, papers: nextPapers };
};
