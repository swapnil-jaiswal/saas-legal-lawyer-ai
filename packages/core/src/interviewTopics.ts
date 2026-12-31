// What the interview does not ask of a paper. A legal notice goes to no court and nobody swears to it, so no other
// remedy is pleaded in it, it has no deponent and no stay is asked for. An affidavit of evidence asks for no relief.
// Only these clear cases: any other topic is asked of every paper.
import type { InterviewKey } from './matter';
import type { DocTypeId } from './doctype';
import { definitionFor } from './buildDocument';

const isNotice = (paper: DocTypeId): boolean => definitionFor(paper)?.family === 'notice';

// A notice asks nothing of the court's jurisdiction, earlier proceedings, necessary parties, urgency or delay: it is
// sent to the other side, files nothing and is no petition. A counter affidavit replies to a petition already before
// the court, so it asks nothing of urgency either.
const NOTICE_SKIPS: readonly InterviewKey[] = ['territorial_jurisdiction', 'maintainability_alternative_remedy',
  'earlier_proceedings', 'necessary_parties', 'urgency', 'deponent_authority', 'delay'];

// A reply (replication, rejoinder or rejoinder affidavit) answers a paper in a case already before the court, so the
// same questions of a new case are not asked. A rejoinder carries an affidavit, so it still asks the deponent's
// authority; a replication has no affidavit, so it does not.
const REPLY_PAPERS: readonly DocTypeId[] = ['replication', 'rejoinder', 'writ_rejoinder_affidavit'];
const REPLY_SKIPS: readonly InterviewKey[] = ['territorial_jurisdiction', 'maintainability_alternative_remedy',
  'earlier_proceedings', 'necessary_parties', 'urgency'];
const isReplyPaper = (paper: DocTypeId): boolean => REPLY_PAPERS.includes(paper);

export const interviewAsksTopic = (paper: DocTypeId, topic: InterviewKey): boolean => {
  if (isNotice(paper)) return !NOTICE_SKIPS.includes(topic);
  if (isReplyPaper(paper)) {
    if (paper === 'replication' && topic === 'deponent_authority') return false;
    return !REPLY_SKIPS.includes(topic);
  }
  if (paper === 'counter_affidavit' && topic === 'urgency') return false;
  // The stay vacation asks its own harm question in its question panel (doctypes/caseApplications.ts), so the
  // interview topic of the same name is not asked of it: one question has one answer place.
  if (paper === 'interim_order_application' && topic === 'urgency') return false;
  return true;
};

/** "Stay sought" and "Interim relief". */
export const interviewAsksStay = (paper: DocTypeId): boolean =>
  !isNotice(paper) && paper !== 'evidence_affidavit' && !isReplyPaper(paper);
