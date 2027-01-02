// K7 verdict (1.62.0): per function, by the rule saved before the run. Cases are counted once each; both drafts of
// a side are summed for K4 errors; the judge per case is the majority of its votes with a tie as 'same'; English and
// Hindi are shown separately; a wrong fact or citation left after grounding in both drafts is a veto. Pure functions
// only; nothing is sent, no key is read, no model is named and no price is held.

import type { K4Result, K5SelfTest, K5Verdict, K7FunctionVerdict, K7Outcome, K7Rule, Side } from './keyTypes'
import {
  assertRuleBeforeRun,
  chanceLevelCount,
  k4ErrorCount,
  majorityWinner,
  neededLead,
  neededWorseLead,
  questionBelongsToFunction,
} from './rule'

const isHindi = (caseId: string): boolean => /-hi$/i.test(caseId)

interface ScopeResult {
  outcome: K7Outcome
  wonMinusLost: number
  vetoes: string[]
  lengthShown?: number
}

const caseIdsForQuestion = (k5: K5Verdict[], questionId: string): string[] => {
  const seen: string[] = []
  for (const v of k5) {
    if (v.questionId === questionId && !seen.includes(v.caseId)) seen.push(v.caseId)
  }
  return seen
}

const winnerForCase = (k5: K5Verdict[], caseId: string, questionId: string): Side | 'same' =>
  majorityWinner(k5.filter((v) => v.caseId === caseId && v.questionId === questionId).map((v) => v.winner))

const otherQuestionBlocks = (
  fn: string,
  decidingQuestionId: string,
  k5: K5Verdict[],
  scopeCases: Set<string>,
): boolean => {
  const otherQuestions: string[] = []
  for (const v of k5) {
    if (v.questionId !== decidingQuestionId
      && questionBelongsToFunction(fn, decidingQuestionId, v.questionId)
      && !otherQuestions.includes(v.questionId)) {
      otherQuestions.push(v.questionId)
    }
  }
  for (const questionId of otherQuestions) {
    const cases = caseIdsForQuestion(k5, questionId).filter((id) => scopeCases.has(id))
    let newWins = 0
    let oldWins = 0
    for (const caseId of cases) {
      const winner = winnerForCase(k5, caseId, questionId)
      if (winner === 'new side') newWins += 1
      else if (winner === 'old side') oldWins += 1
    }
    if (oldWins > newWins) return true
  }
  return false
}

function evaluateScope(
  rule: K7Rule,
  fn: string,
  k4: K4Result[],
  k5: K5Verdict[],
  selfTest: K5SelfTest,
  inScope: (caseId: string) => boolean,
): ScopeResult {
  const decidingQuestionId = rule.decidingQuestion[fn] ?? ''
  const cases = decidingQuestionId === ''
    ? []
    : caseIdsForQuestion(k5, decidingQuestionId).filter(inScope)

  let won = 0
  let lost = 0
  for (const caseId of cases) {
    const winner = winnerForCase(k5, caseId, decidingQuestionId)
    if (winner === 'new side') won += 1
    else if (winner === 'old side') lost += 1
  }
  const wonMinusLost = won - lost

  let outcome: K7Outcome
  if (lost - won >= neededWorseLead()) outcome = 'worse'
  else if (wonMinusLost >= neededLead(rule, selfTest) && wonMinusLost > chanceLevelCount(selfTest)) {
    outcome = 'clearly better'
  } else {
    outcome = 'no clear difference'
  }

  if (outcome === 'clearly better' && otherQuestionBlocks(fn, decidingQuestionId, k5, new Set(cases))) {
    outcome = 'no clear difference'
  }

  const caseSet = new Set(cases)
  const scopeK4 = k4.filter((r) => caseSet.has(r.caseId))
  let newErrors = 0
  let oldErrors = 0
  let newRows = 0
  let oldRows = 0
  for (const r of scopeK4) {
    if (r.side === 'new side') {
      newRows += 1
      newErrors += k4ErrorCount(r.after)
    } else {
      oldRows += 1
      oldErrors += k4ErrorCount(r.after)
    }
  }
  if (outcome === 'clearly better' && k4.length > 0
    && (newRows === 0 || oldRows === 0 || !(newErrors < oldErrors))) {
    outcome = 'no clear difference'
  }

  const vetoes: string[] = []
  const caseOrder = Array.from(new Set(scopeK4.map((r) => r.caseId)))
  for (const caseId of caseOrder) {
    const newDrafts = scopeK4.filter((r) => r.side === 'new side' && r.caseId === caseId)
    const hasBoth = newDrafts.some((r) => r.draftNo === 1) && newDrafts.some((r) => r.draftNo === 2)
    if (!hasBoth) continue
    const wrongFactBoth = newDrafts.every((r) => r.after.byKind.fact.wrong > 0)
    const citationBoth = newDrafts.every((r) => r.after.citationsNotSupplied > 0)
    if (wrongFactBoth) vetoes.push(`wrong fact left after grounding: ${caseId}`)
    if (citationBoth) vetoes.push(`citation not supplied left after grounding: ${caseId}`)
  }
  if (outcome === 'clearly better' && vetoes.length > 0) outcome = 'no clear difference'

  if (!selfTest.passed) {
    outcome = 'no clear difference'
    if (!vetoes.includes('self-test not passed')) vetoes.push('self-test not passed')
  }

  const lengthShown = scopeK4.length > 0 ? scopeK4.reduce((sum, r) => sum + r.after.length, 0) : undefined
  return lengthShown === undefined
    ? { outcome, wonMinusLost, vetoes }
    : { outcome, wonMinusLost, vetoes, lengthShown }
}

function computeFunction(
  rule: K7Rule,
  fn: string,
  k4: K4Result[],
  k5: K5Verdict[],
  selfTest: K5SelfTest,
): K7FunctionVerdict {
  const all = evaluateScope(rule, fn, k4, k5, selfTest, () => true)
  const en = evaluateScope(rule, fn, k4, k5, selfTest, (id) => !isHindi(id))
  const hi = evaluateScope(rule, fn, k4, k5, selfTest, (id) => isHindi(id))

  let outcome = all.outcome
  if (!selfTest.passed) outcome = 'no clear difference'
  if (outcome === 'clearly better' && (en.outcome === 'worse' || hi.outcome === 'worse')) {
    outcome = 'no clear difference'
  }
  const result: K7FunctionVerdict = {
    fn,
    outcome,
    en: en.outcome,
    hi: hi.outcome,
    wonMinusLost: all.wonMinusLost,
    vetoes: all.vetoes,
  }
  if (all.lengthShown !== undefined) result.lengthShown = all.lengthShown
  return result
}

const isSectionsGroup = (fn: string): boolean => fn.toLowerCase() === 'sections'

function combineGroup(
  fn: string,
  members: K7FunctionVerdict[],
  selfTest: K5SelfTest,
): K7FunctionVerdict {
  const find = (name: string): K7FunctionVerdict | undefined =>
    members.find((m) => m.fn.toLowerCase() === name.toLowerCase())
  const grounds = find('Grounds')
  const facts = find('Facts')
  const prayer = find('Prayer')

  const groupOutcome = (pick: (m: K7FunctionVerdict) => K7Outcome): K7Outcome => {
    if (!grounds || !facts || !prayer) return 'no clear difference'
    return pick(grounds) === 'clearly better' && pick(facts) !== 'worse' && pick(prayer) !== 'worse'
      ? 'clearly better'
      : 'no clear difference'
  }

  const vetoes: string[] = []
  for (const member of [grounds, facts, prayer]) {
    if (member) for (const v of member.vetoes) if (!vetoes.includes(v)) vetoes.push(v)
  }
  if (!selfTest.passed && !vetoes.includes('self-test not passed')) vetoes.push('self-test not passed')

  const picked = [grounds, facts, prayer].filter((m): m is K7FunctionVerdict => m !== undefined)
  const lengthShown = picked.some((m) => m.lengthShown !== undefined)
    ? picked.reduce((sum, m) => sum + (m.lengthShown ?? 0), 0)
    : undefined
  const wonMinusLost = picked.reduce((sum, m) => sum + m.wonMinusLost, 0)

  const result: K7FunctionVerdict = {
    fn,
    outcome: selfTest.passed ? groupOutcome((m) => m.outcome) : 'no clear difference',
    en: groupOutcome((m) => m.en),
    hi: groupOutcome((m) => m.hi),
    wonMinusLost,
    vetoes,
  }
  if (lengthShown !== undefined) result.lengthShown = lengthShown
  return result
}

/**
 * The verdict per function, by the rule saved before the run. Functions are the keys of rule.decidingQuestion in
 * order. Cases are counted once each; both drafts of a side count together. The 'sections' group moves only if
 * Grounds is clearly better and Facts and Prayer are not worse.
 */
export function verdict(
  rule: K7Rule,
  k4: K4Result[],
  k5: K5Verdict[],
  selfTest: K5SelfTest,
): K7FunctionVerdict[] {
  assertRuleBeforeRun(rule)
  const functions = Object.keys(rule.decidingQuestion)
  const plain = new Map<string, K7FunctionVerdict>()
  for (const fn of functions) {
    if (isSectionsGroup(fn)) continue
    plain.set(fn, computeFunction(rule, fn, k4, k5, selfTest))
  }
  const results: K7FunctionVerdict[] = []
  for (const fn of functions) {
    if (isSectionsGroup(fn)) {
      results.push(combineGroup(fn, Array.from(plain.values()), selfTest))
    } else {
      results.push(plain.get(fn)!)
    }
  }
  return results
}
