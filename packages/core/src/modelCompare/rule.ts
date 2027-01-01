// K7 rule helpers (1.62.0): the saved rule is checked before the run, the needed lead comes from 4 of the 6 cases
// and the measured chance level, K4 error counts are summed, a case majority has a tie as 'same', and a question
// belongs to a function by its deciding question id or its name prefix. Pure functions only; nothing is sent.

import type { K4Count, K5SelfTest, K7Rule, Side } from './keyTypes'

/** The rule must have been saved before the run; an unreadable time or a later time throws. */
export function assertRuleBeforeRun(rule: K7Rule, now: number = Date.now()): void {
  const saved = Date.parse(rule.savedAt)
  if (!Number.isFinite(saved)) throw new Error('rule saved time is not readable')
  if (saved > now) throw new Error('rule was saved after the run')
}

/** The chance level the self-test measured, as a count of the 6 cases. */
export function chanceLevelCount(selfTest: K5SelfTest): number {
  return selfTest.chanceRate * 6
}

/** The lead needed to move: 4 of the 6 cases, the saved floor, and above the self-test chance level. */
export function neededLead(rule: K7Rule, selfTest: K5SelfTest): number {
  return Math.max(4, rule.minWonMinusLost, Math.ceil(chanceLevelCount(selfTest)))
}

/** The lead needed to call the new side worse. */
export function neededWorseLead(rule: K7Rule): number {
  return Math.max(4, rule.minWonMinusLost)
}

/** Every K4 error in a count; notCheckable and length are shown only and decide nothing. */
export function k4ErrorCount(count: K4Count): number {
  let total = count.openDatesFilled + count.citationsNotSupplied + count.droppedParagraphs + count.brokenFormat
    + (count.cutOff ? 1 : 0)
  for (const kind of Object.keys(count.byKind) as Array<keyof K4Count['byKind']>) {
    const k = count.byKind[kind]
    total += k.wrong + k.invented + k.missing
  }
  return total
}

/** The majority of the given votes: a side if it has more votes, else 'same'. Same entries vote for neither. */
export function majorityWinner(votes: Array<Side | 'same'>): Side | 'same' {
  let newVotes = 0
  let oldVotes = 0
  for (const vote of votes) {
    if (vote === 'new side') newVotes += 1
    else if (vote === 'old side') oldVotes += 1
  }
  if (newVotes > oldVotes) return 'new side'
  if (oldVotes > newVotes) return 'old side'
  return 'same'
}

/** A question belongs to a function when it is the deciding question or a sibling named with it. */
export function questionBelongsToFunction(fn: string, decidingQuestionId: string, questionId: string): boolean {
  if (questionId === decidingQuestionId) return true
  if (decidingQuestionId !== '' && questionId.startsWith(decidingQuestionId)) {
    const rest = questionId.slice(decidingQuestionId.length)
    if (/^[.:/-]/.test(rest)) return true
  }
  const lowerQuestion = questionId.toLowerCase()
  const lowerFn = fn.toLowerCase()
  if (lowerFn !== '' && lowerQuestion.startsWith(lowerFn)) {
    const rest = lowerQuestion.slice(lowerFn.length)
    if (/^[.:/-]/.test(rest)) return true
  }
  return false
}
