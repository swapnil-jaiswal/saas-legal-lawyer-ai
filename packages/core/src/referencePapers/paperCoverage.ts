// P2-2 COVERAGE. Contract: ./contract.ts.
import type {
  CoverageOfFn, CoverageTotals, CoverageTotalsFn, DraftBlock, DraftBlocksFn, PaperCoverage, UnitDecision,
} from './contract'

const coverageOfPaper = (paper: Parameters<CoverageOfFn>[0]): PaperCoverage => {
  const unread = new Set(paper.unread.map((one) => one.n))
  const decisions = new Map<number, UnitDecision>()
  for (const decision of paper.decisions) {
    if (!decisions.has(decision.n)) decisions.set(decision.n, decision)
  }
  const fromFile: number[] = []
  const typed: number[] = []
  const notRead: number[] = []
  const notNeeded: number[] = []
  const leftOut: number[] = []
  for (let n = 1; n <= paper.unitCount; n++) {
    const decision = decisions.get(n)
    if (unread.has(n)) {
      if (decision?.kind === 'typed') typed.push(n)
      else if (decision?.kind === 'not_needed') notNeeded.push(n)
      else notRead.push(n)
    } else if (decision?.kind === 'left_out') leftOut.push(n)
    else fromFile.push(n)
  }
  return {
    key: paper.id,
    name: paper.name,
    unitKind: paper.unitKind,
    total: paper.unitCount,
    fromFile,
    typed,
    notRead,
    notNeeded,
    leftOut,
    sentCount: fromFile.length + typed.length,
    setAside: paper.setAside.length,
  }
}

export const coverageOf: CoverageOfFn = (paper) => coverageOfPaper(paper)

export const coverageTotals: CoverageTotalsFn = (entries) => {
  const page: CoverageTotals = { papers: 0, total: 0, sent: 0, notRead: 0 }
  const para: CoverageTotals = { papers: 0, total: 0, sent: 0, notRead: 0 }
  let hasPage = false
  let hasPara = false
  for (const entry of entries) {
    if (entry.kind !== 'paper') continue
    const found = coverageOfPaper(entry.paper)
    const into = found.unitKind === 'page' ? page : para
    if (found.unitKind === 'page') hasPage = true
    else hasPara = true
    into.papers += 1
    into.total += found.total
    into.sent += found.sentCount
    into.notRead += found.notRead.length
  }
  return { page: hasPage ? page : null, para: hasPara ? para : null }
}

export const draftBlocks: DraftBlocksFn = ({ entries, loaded, reading }) => {
  const blocks: DraftBlock[] = []
  if (reading > 0) blocks.push({ kind: 'still_reading' })
  for (const entry of entries) {
    if (entry.kind === 'held') {
      blocks.push({ kind: 'held', key: entry.key, name: entry.name, reason: entry.reason })
      continue
    }
    const found = coverageOfPaper(entry.paper)
    if (found.notRead.length > 0) {
      blocks.push({
        kind: 'not_read', key: entry.key, name: found.name, unitKind: found.unitKind, units: found.notRead,
      })
    }
    if (found.setAside > 0) {
      blocks.push({ kind: 'set_aside', key: entry.key, name: found.name, count: found.setAside })
    }
    if (found.fromFile.length > 0 && !loaded.has(entry.key)) {
      blocks.push({ kind: 'file_needed', key: entry.key, name: found.name })
    }
  }
  return blocks
}
