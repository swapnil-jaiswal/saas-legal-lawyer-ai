// P2-1 DECISIONS. Contract: ./contract.ts. The plan is docs/REFERENCE_PAPERS.md.
import type { DecideFn, DecisionOutcome, DecisionRefusal, DeleteSetAsideFn, ReferencePaper, UndecideFn, UnitDecision, UseSetAsideFn } from './contract'

/** A unit is numbered from 1 to unitCount, as a whole number. */
const isUnit = (paper: ReferencePaper, n: number): boolean =>
  Number.isInteger(n) && n >= 1 && n <= paper.unitCount

/** A unit is read when the stored list does not name it as unread. */
const wasRead = (paper: ReferencePaper, n: number): boolean =>
  !paper.unread.some((one) => one.n === n)

/** The checks before already_decided, in the order the contract gives them. */
const refusalOf = (paper: ReferencePaper, decision: UnitDecision): DecisionRefusal | null => {
  if (!isUnit(paper, decision.n)) return 'unknown_unit'
  const read = wasRead(paper, decision.n)
  if (decision.kind === 'left_out') {
    if (!read) return 'unit_not_read'
  } else if (decision.kind === 'typed' || decision.kind === 'not_needed') {
    if (read) return 'unit_was_read'
  } else {
    return 'unknown_unit'
  }
  // The text is kept exactly as typed. Only a box with nothing but space in it is refused here.
  if (decision.kind === 'typed' && decision.text.trim() === '') return 'empty_text'
  return null
}

/** Typed over typed is an edit. Every other second decision is refused, so typed text is never lost. */
const alreadyDecided = (paper: ReferencePaper, decision: UnitDecision): boolean => {
  const found = paper.decisions.find((one) => one.n === decision.n)
  if (found === undefined) return false
  return !(found.kind === 'typed' && decision.kind === 'typed')
}

export const decide: DecideFn = (paper, decision) => {
  const refusal = refusalOf(paper, decision)
  if (refusal !== null) return { ok: false, reason: refusal }
  if (alreadyDecided(paper, decision)) return { ok: false, reason: 'already_decided' }
  const copy: UnitDecision = { ...decision }
  const decisions = [...paper.decisions.filter((one) => one.n !== decision.n), copy]
    .sort((a, b) => a.n - b.n)
  return { ok: true, paper: { ...paper, decisions } }
}

export const undecide: UndecideFn = (paper, n) => {
  if (!paper.decisions.some((one) => one.n === n)) return paper
  return { ...paper, decisions: paper.decisions.filter((one) => one.n !== n) }
}

export const applySetAside: UseSetAsideFn = (paper, index) => {
  if (!Number.isInteger(index) || index < 0 || index >= paper.setAside.length) {
    return { ok: false, reason: 'unknown_unit' }
  }
  const decision = paper.setAside[index]
  if (decision === undefined) return { ok: false, reason: 'unknown_unit' }
  const outcome: DecisionOutcome = decide(paper, decision)
  if (!outcome.ok) return outcome
  const setAside = paper.setAside.filter((_, at) => at !== index)
  return { ok: true, paper: { ...outcome.paper, setAside } }
}

export const deleteSetAside: DeleteSetAsideFn = (paper, index) => {
  if (!Number.isInteger(index) || index < 0 || index >= paper.setAside.length) return paper
  return { ...paper, setAside: paper.setAside.filter((_, at) => at !== index) }
}
