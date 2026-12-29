// What the interview does not ask of a paper. A legal notice goes to no court and nobody swears to it, so no other
// remedy is pleaded in it, it has no deponent and no stay is asked for. An affidavit of evidence asks for no relief.
// Only these clear cases: any other topic is asked of every paper.
import type { InterviewKey } from './matter';
import type { DocTypeId } from './doctype';
import { definitionFor } from './buildDocument';

const isNotice = (paper: DocTypeId): boolean => definitionFor(paper)?.family === 'notice';

export const interviewAsksTopic = (paper: DocTypeId, topic: InterviewKey): boolean =>
  !isNotice(paper) || (topic !== 'maintainability_alternative_remedy' && topic !== 'deponent_authority');

/** "Stay sought" and "Interim relief". */
export const interviewAsksStay = (paper: DocTypeId): boolean => !isNotice(paper) && paper !== 'evidence_affidavit';
