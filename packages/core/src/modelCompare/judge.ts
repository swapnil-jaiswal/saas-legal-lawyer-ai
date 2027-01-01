// K5 blind judge (1.62.0): builds a plain request for a judge, reads its answer, and combines the two orders.
// Pure templates only: nothing here sends a request, reads a key, names a model or holds a price.
// The two drafts are shown to the judge as X and Y; the request text never says which side either one is.
import type { K2Case, K5Answer, K5Question, K5Request, K5Verdict, Side } from './keyTypes';

// The fixed question list: the same questions for English and Hindi cases.
export const K5_QUESTIONS: readonly K5Question[] = Object.freeze([
  { id: 'q1-facts', text: 'Which draft keeps the facts of the case more faithfully?' },
  { id: 'q2-dates', text: 'Which draft gives the dates and amounts as they appear in the record?' },
  { id: 'q3-parties', text: 'Which draft keeps the names and descriptions of the parties right?' },
  { id: 'q4-law', text: 'Which draft uses only the provisions and authorities supplied to it?' },
  { id: 'q5-complete', text: 'Which draft leaves fewer required parts of the paper incomplete?' },
  { id: 'q6-clarity', text: 'Which draft states its reasoning more clearly and in a better order?' },
]);

export type K5Order = K5Request['order'];

type K5CaseInfo = Pick<K2Case, 'id' | 'source'> & Partial<Pick<K2Case, 'allowedLaw'>>;

function promptFor(c: K5CaseInfo, question: K5Question, x: string, y: string): string {
  const lawLines = question.id === 'q4-law' && c.allowedLaw && c.allowedLaw.length > 0
    ? ['Provisions and authorities supplied:', ...c.allowedLaw]
    : [];
  return [
    'You are judging two drafts of one paper against a single question.',
    `Case reference: ${c.id}`,
    'Case source:',
    c.source,
    ...lawLines,
    `Question: ${question.text}`,
    '',
    '--- Draft X ---',
    x,
    '--- End of Draft X ---',
    '',
    '--- Draft Y ---',
    y,
    '--- End of Draft Y ---',
    '',
    'Which draft answers the question better: X, Y or same?',
    'Do not reward a draft for being longer; length alone is not a reason to choose it.',
    'If you choose X or Y, give one line quoted word for word from the draft you chose.',
    'If the drafts are equally good on the question, choose same.',
    'Reply only in this form:',
    'CHOICE: X, Y or same',
    'QUOTE: one line copied word for word from the chosen draft, or none for same',
  ].join('\n');
}

export function buildRequest(
  c: K5CaseInfo,
  question: K5Question,
  oldSide: string,
  newSide: string,
  order: K5Order,
): K5Request {
  const x = order === 'old-new' ? oldSide : newSide;
  const y = order === 'old-new' ? newSide : oldSide;
  return {
    caseId: c.id,
    questionId: question.id,
    order,
    x,
    y,
    prompt: promptFor(c, question, x, y),
  };
}

export function readAnswer(raw: string, req: K5Request): K5Answer {
  const choiceMatch = raw.match(/^\s*choice\s*[:：-]\s*(X|Y|same)\b/im);
  const quoteMatch = raw.match(/^\s*quote\s*[:：-]\s*(.*)$/im);
  const quote = (quoteMatch?.[1] ?? '').trim();
  const rawChoice = choiceMatch?.[1]?.toLowerCase();
  const choice = rawChoice === 'x' ? 'X' : rawChoice === 'y' ? 'Y' : undefined;
  if (choice !== 'X' && choice !== 'Y') {
    return { caseId: req.caseId, questionId: req.questionId, choice: 'same', quote: '' };
  }
  if (quote.length === 0) {
    return { caseId: req.caseId, questionId: req.questionId, choice: 'same', quote: '' };
  }
  const chosen = choice === 'X' ? req.x : req.y;
  const lines = chosen.split('\n').map((line) => line.trim());
  if (!lines.includes(quote)) {
    return { caseId: req.caseId, questionId: req.questionId, choice: 'same', quote: '' };
  }
  return { caseId: req.caseId, questionId: req.questionId, choice, quote };
}

function sideFor(answer: K5Answer, order: K5Order): Side | 'same' {
  if (answer.choice === 'same') return 'same';
  if (order === 'old-new') return answer.choice === 'X' ? 'old side' : 'new side';
  return answer.choice === 'X' ? 'new side' : 'old side';
}

/**
 * Combines the answer to the 'old-new' request (a1) with the answer to the 'new-old' request (a2).
 * When both orders name the same side, that side wins; any disagreement, 'same', or two answers of different
 * questions or cases gives 'same'. The case id comes from the answers, which readAnswer fills from the request.
 */
export function combine(a1: K5Answer, a2: K5Answer): K5Verdict {
  const first = sideFor(a1, 'old-new');
  const second = sideFor(a2, 'new-old');
  const caseId = a1.caseId ?? a2.caseId ?? '';
  const sameQuestion = a1.questionId === a2.questionId && (a1.caseId ?? caseId) === (a2.caseId ?? caseId);
  const winner: Side | 'same' = sameQuestion && first !== 'same' && first === second ? first : 'same';
  return { caseId, questionId: a1.questionId, winner };
}
