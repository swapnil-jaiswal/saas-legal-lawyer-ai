// C1: which papers make a case.
import { describe, expect, it } from 'vitest'
import { linkOf, matterOf, paperOf, versionOf } from './caseFixtures'
import { caseIdOfPaper, joinRefusal, linkPaper, paperStateOf, papersOfCase, takeOutPaper, undoTakeOut, withoutCase, withPaperState } from './caseMembership'

const child = (id: string, root = 'd1', extra: Record<string, unknown> = {}) =>
  paperOf(id, matterOf({ caseLink: { root, sourceDraftId: root }, ...extra }))
const ids = (all: ReturnType<typeof papersOfCase>) => all.map((one) => one.meta.id)

describe('papers of a case', () => {
  it('are the first paper and every paper that names it as root', () => {
    expect(ids(papersOfCase('d1', [paperOf('d1'), child('d2'), child('d3'), paperOf('x')]))).toEqual(['d1', 'd2', 'd3'])
  })
  it('leave out a conflict copy, new or old, and a deleted draft', () => {
    const marked = { ...child('c1') , meta: { ...child('c1').meta, conflictOf: 'd2' } }
    const old = paperOf('c2', child('d2').body, { title: 'Invented paper d2 (conflict copy)' })
    const gone = paperOf('d4', child('d4').body, { deleted: true })
    const all = [paperOf('d1'), child('d2'), marked, old, gone]
    expect(ids(papersOfCase('d1', all))).toEqual(['d1', 'd2'])
    expect(caseIdOfPaper(marked, all)).toBeNull()
  })
  it('lets the first paper be taken out and put back to the same body', () => {
    const first = withPaperState(matterOf(), { version: 1, state: 'in', links: [linkOf('f1', 'e1', versionOf('v1'))] })
    const out = takeOutPaper(first)
    expect(ids(papersOfCase('d1', [paperOf('d1', out), child('d2')]))).toEqual(['d2'])
    expect(paperStateOf(out)?.links).toHaveLength(1)
    expect(undoTakeOut(out)).toEqual(first)
  })
  it('keeps the F1 link of a paper taken out', () => {
    const matter = matterOf({ caseLink: { root: 'd1', sourceDraftId: 'd7' } })
    expect(takeOutPaper(linkPaper(matter, 'd2', 'd1'))).toMatchObject({ caseLink: { root: 'd1', sourceDraftId: 'd7' }, caseRegister: { state: 'taken_out' } })
  })
})

describe('joining', () => {
  it('writes a caseLink on a joined draft and none on the first paper', () => {
    expect(linkPaper(matterOf(), 'x', 'd1')).toMatchObject({ caseLink: { root: 'd1', sourceDraftId: 'd1' }, caseRegister: { version: 1, state: 'in', links: [] } })
    expect(linkPaper(matterOf(), 'd1', 'd1')).not.toHaveProperty('caseLink')
  })
  it('refuses a paper of another case, one that others root in, a copy and a deleted draft', () => {
    const all = [paperOf('d1'), child('d2'), paperOf('x')]
    expect(joinRefusal(paperOf('x'), all)).toBeNull()
    expect(joinRefusal(child('d2'), all)).toBe('in_a_case')
    expect(joinRefusal(paperOf('d1'), all)).toBe('has_papers')
    expect(joinRefusal(paperOf('x', {}, { deleted: true }), all)).toBe('deleted')
    expect(joinRefusal(paperOf('c', {}, { title: 'Invented paper x (conflict copy)' }), all)).toBe('conflict_copy')
  })
  it('removes both keys when the case is deleted and changes nothing it was given', () => {
    const matter = linkPaper(matterOf(), 'x', 'd1')
    const before = structuredClone(matter)
    expect(withoutCase(matter)).toEqual(matterOf())
    expect(matter).toEqual(before)
  })
  it('reads a damaged state without throwing', () => {
    expect(paperStateOf({ caseRegister: 'broken' })).toBeNull()
    expect(paperStateOf({ caseRegister: { version: 1, state: 'in', links: [{ itemId: 4 }] } })).toEqual({ version: 1, state: 'in', links: [] })
  })
})
