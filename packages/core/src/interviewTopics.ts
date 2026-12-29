// What the interview does not ask of a paper. A legal notice goes to no court and nobody swears to it, so no other
// remedy is pleaded in it, it has no deponent and no stay is asked for. An affidavit of evidence asks for no relief.
// Only these clear cases: any other topic is asked of every paper.
import type { InterviewKey } from './matter';
import type { DocTypeId } from './doctype';
import { definitionFor } from './buildDocument';

const isNotice = (paper: DocTypeId): boolean => definitionFor(paper)?.family === 'notice';

// A notice asks nothing of the court's jurisdiction, earlier proceedings, necessary parties, urgency, delay or the
// deponent's authority: it is sent to the other side and files nothing. A counter affidavit replies to a petition
// already before the court, so it asks nothing of urgency either.
const NOTICE_SKIPS: readonly InterviewKey[] = ['territorial_jurisdiction', 'maintainability_alternative_remedy',
  'delay', 'earlier_proceedings', 'necessary_parties', 'urgency', 'deponent_authority'];

export const interviewAsksTopic = (paper: DocTypeId, topic: InterviewKey): boolean => {
  if (isNotice(paper)) return !NOTICE_SKIPS.includes(topic);
  if (paper === 'counter_affidavit' && topic === 'urgency') return false;
  return true;
};

/** "Stay sought" and "Interim relief". */
export const interviewAsksStay = (paper: DocTypeId): boolean => !isNotice(paper) && paper !== 'evidence_affidavit';
