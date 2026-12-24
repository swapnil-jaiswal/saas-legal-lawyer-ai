// C1: which papers make a case.
import { openCaseId } from './caseHostOps'
import { describe, expect, it } from 'vitest'
import { linkOf, matterOf, paperOf, versionOf } from './caseFixtures'
import { caseIdOfPaper, caseOfCopy, joinRefusal, linkPaper, paperStateOf, papersOfCase, rootOfPaper, saysInCase, standsInCase, takeOutPaper, undoTakeOut, withoutCase, withOriginals, withPaperState } from './caseMembership'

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

describe('the copy kept of a paper', () => {
  const IN = { caseRegister: { version: 1, state: 'in', links: [] } }
  const copyOf = (id: string, of: string, extra: Record<string, unknown> = {}) => {
    const one = paperOf(id, matterOf(extra), { title: `Invented paper ${of} (conflict copy)` })
    return { ...one, meta: { ...one.meta, conflictOf: of } }
  }
  const gone = (one: ReturnType<typeof paperOf>) => ({ ...one, meta: { ...one.meta, deleted: true } })

  it.each([['with the state in', IN], ['with no words of its case', {}]])(
    'takes the place of the deleted first paper of the case (%s)', (_what, extra) => {
      const copy = copyOf('c1', 'd1', extra)
      const all = [gone(paperOf('d1', matterOf(extra))), child('d2'), copy]
      expect(ids(papersOfCase('d1', all))).toEqual(['d2', 'c1'])
      expect(joinRefusal(copy, all)).toBe('caseRegister' in extra ? 'in_a_case' : 'has_papers')
      expect(caseOfCopy(copy, all)).toBeNull()
    })
  it('takes the place of a deleted linked paper, also when the link came after the copy was typed', () => {
    const link = { caseLink: { root: 'd1', sourceDraftId: 'd1' } }
    expect(caseIdOfPaper(copyOf('c1', 'd2', link), [paperOf('d1'), gone(child('d2')), copyOf('c1', 'd2', link)])).toBe('d1')
    const plain = copyOf('c1', 'd2')
    expect(joinRefusal(plain, [paperOf('d1'), gone(child('d2')), plain])).toBe('in_a_case')
    expect(caseIdOfPaper(plain, [paperOf('d1'), gone(child('d2')), plain])).toBe('d1')
  })
  it('is in no case while the paper is there, but its case is known', () => {
    const copy = copyOf('c1', 'd1')
    const all = [paperOf('d1'), child('d2'), copy]
    expect(joinRefusal(copy, all)).toBe('conflict_copy')
    expect(caseOfCopy(copy, all)).toBe('d1')
    const old = paperOf('c2', matterOf(), { title: 'Invented paper d1 (conflict copy)' })
    expect(caseOfCopy(old, [paperOf('d1'), child('d2'), old])).toBe('d1')
  })
  it('of a paper that stands alone stays free, deleted or not, also beside a second copy', () => {
    const [one, two] = [copyOf('c1', 'x'), copyOf('c2', 'x')]
    const left = [gone(paperOf('x')), one, two]
    expect(joinRefusal(one, left)).toBeNull()
    expect(caseOfCopy(one, left)).toBeNull()
    expect(caseOfCopy(one, [paperOf('x'), one])).toBeNull()
  })
  it('of a copy goes by the first draft, and records that name each other end', () => {
    const second = copyOf('c2', 'c1', IN)
    const all = [gone(paperOf('d1', matterOf(IN))), gone(copyOf('c1', 'd1', IN)), child('d2'), second]
    expect(caseIdOfPaper(second, all)).toBe('d1')
    expect(joinRefusal(second, [paperOf('d1', matterOf(IN)), gone(copyOf('c1', 'd1', IN)), second])).toBe('conflict_copy')
    const [a, b] = [gone(copyOf('a', 'b')), gone(copyOf('b', 'a'))]
    expect(() => [rootOfPaper(a, [a, b]), joinRefusal({ ...a, meta: { ...a.meta, deleted: false } }, [a, b]), caseOfCopy(a, [a, b])]).not.toThrow()
  })
  it('gives the papers made from it its own case', () => {
    const copy = copyOf('c1', 'd1', IN)
    const all = [gone(paperOf('d1', matterOf(IN))), copy, child('d5', 'c1')]
    expect(ids(papersOfCase('d1', all))).toEqual(['c1', 'd5'])
  })
  it('of a paper that was taken out stays out', () => {
    const out = { caseRegister: { version: 1, state: 'taken_out', links: [] } }
    const copy = copyOf('c1', 'd1')
    expect(caseIdOfPaper(copy, [gone(paperOf('d1', matterOf(out))), child('d2'), copy])).toBeNull()
  })
  it('keeps the papers made from it in one case, whatever happens to the copy or its draft', () => {
    const link = { caseLink: { root: 'd1', sourceDraftId: 'd1' } }
    const made = child('p1', 'c1')
    const first = paperOf('d1', matterOf())
    const out = { caseRegister: { version: 1, state: 'taken_out', links: [] } }
    for (const d1 of [first, gone(first)]) {
      for (const extra of [{}, IN, link, { ...link, ...out }, out, { caseLink: { root: 'x', sourceDraftId: 'x' }, ...IN }]) {
        expect(caseIdOfPaper(made, [d1, copyOf('c1', 'd1', extra), made])).toBe('d1')
      }
    }
  })
  it('that started a case stays in it when its draft is restored, and the draft is in it too', () => {
    const copy = copyOf('c1', 'd1', { caseLink: { root: 'd1', sourceDraftId: 'd1' }, ...IN })
    const all = [paperOf('d1'), copy]
    expect(ids(papersOfCase('d1', all))).toEqual(['d1', 'c1'])
    expect([joinRefusal(copy, all), joinRefusal(all[0]!, all)]).toEqual(['in_a_case', 'has_papers'])
    expect(joinRefusal(copy, [paperOf('d1', matterOf(IN)), copy])).toBe('conflict_copy')
  })
  it('is counted the same over the papers of its case as over every draft', () => {
    const copy = copyOf('c1', 'd9', { caseLink: { root: 'x', sourceDraftId: 'x' }, ...IN })
    const all = [gone(paperOf('d9')), paperOf('x', matterOf(IN)), copy, paperOf('other')]
    const part = withOriginals(all.filter((one) => rootOfPaper(one, all) === 'x'), all)
    expect(ids(part)).toEqual(['d9', 'x', 'c1'])
    expect(ids(papersOfCase('x', part))).toEqual(ids(papersOfCase('x', all)))
  })
  it('says that it is in a case only when its draft says so, not when papers were merely made from that draft', () => {
    const copy = copyOf('c1', 'd1')
    expect(saysInCase(copy, [paperOf('d1', matterOf(IN)), copy])).toBe(true)
    expect(saysInCase(copy, [gone(paperOf('d1', matterOf(IN))), copy])).toBe(true)
    expect(saysInCase(copy, [paperOf('d1'), child('d2'), copy])).toBe(false)
    expect(saysInCase(copy, [paperOf('d1'), copy])).toBe(false)
  })
  it('of a copy holds the words of the first draft too', () => {
    const [first, one, two] = [paperOf('d1', matterOf(IN)), copyOf('c1', 'd1'), copyOf('c2', 'c1')]
    expect([caseOfCopy(two, [first, one, two]), saysInCase(two, [first, one, two])]).toEqual(['d1', true])
    expect(caseOfCopy(two, [paperOf('d1'), child('d2'), one, two])).toBe('d1')
  })
  it('known only by its title is told from its case in the same way', () => {
    const old = paperOf('c2', matterOf(), { title: 'Invented paper d1 (conflict copy)' })
    const all = [paperOf('d1'), child('d2', 'd1', IN), old]
    expect([caseOfCopy(old, all), saysInCase(old, all)]).toEqual(['d1', true])
    const joined = paperOf('c3', matterOf({ caseLink: { root: 'x', sourceDraftId: 'x' }, ...IN }), { title: 'Invented paper d1 (conflict copy)' })
    const mixed = [paperOf('d1'), paperOf('x', matterOf(IN)), joined]
    expect(ids(papersOfCase('x', withOriginals([mixed[1]!, joined], mixed)))).toEqual(ids(papersOfCase('x', mixed)))
  })
  it('in a case tells it for the draft that says nothing', () => {
    const [first, copy] = [paperOf('d1'), copyOf('c1', 'd1', IN)]
    expect(saysInCase(first, [first, copy])).toBe(true)
  })
})

describe('any store', () => {
  const next = (seed: number) => () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  const make = (random: () => number, copies: boolean) => {
    const out: ReturnType<typeof paperOf>[] = []
    const count = 2 + Math.floor(random() * 5)
    for (let index = 0; index < count; index += 1) {
      const before = index === 0 ? null : out[Math.floor(random() * index)]!.meta.id
      const body: Record<string, unknown> = {}
      if (before !== null && random() < 0.3) body.caseLink = { root: before, sourceDraftId: before }
      const state = random()
      if (state < 0.4) body.caseRegister = { version: 1, state: state < 0.3 ? 'in' : 'taken_out', links: [] }
      const one = paperOf(`d${index}`, matterOf(body), { deleted: random() < 0.3 })
      out.push(copies && before !== null && random() < 0.5 ? { ...one, meta: { ...one.meta, conflictOf: before } } : one)
    }
    return out
  }
  it('keeps every wordless paper and copy of a case that somebody started with that case', () => {
    const random = next(7)
    let looked = 0
    for (let run = 0; run < 4000; run += 1) {
      const all = make(random, true)
      for (const one of all) {
        if (one.meta.deleted === true || standsInCase(one.body) || paperStateOf(one.body) !== null) continue
        // With every other paper of the case deleted or taken out, a paper that never joined it stands alone again.
        const root = rootOfPaper(one, all)
        if (!saysInCase(one, all) || !all.some((other) => other !== one && caseIdOfPaper(other, all) === root && standsInCase(other.body))) continue
        looked += 1
        expect(openCaseId(one, all) ?? caseOfCopy(one, all), `${one.meta.id} in ${JSON.stringify(all.map((x) => [x.meta, x.body.caseLink, x.body.caseRegister]))}`).not.toBeNull()
      }
      for (const id of new Set(all.map((one) => rootOfPaper(one, all)))) {
        const part = withOriginals(all.filter((one) => rootOfPaper(one, all) === id), all)
        expect(ids(papersOfCase(id, part)), JSON.stringify(all)).toEqual(ids(papersOfCase(id, all)))
      }
    }
    expect(looked).toBeGreaterThan(500)
  })
  it('without copies goes by the link alone', () => {
    const random = next(11)
    for (let run = 0; run < 2000; run += 1) {
      const all = make(random, false)
      for (const one of all) {
        const link = (one.body as { caseLink?: { root: string } }).caseLink
        const free = one.meta.deleted === true || paperStateOf(one.body)?.state === 'taken_out'
        expect(caseIdOfPaper(one, all)).toBe(free ? null : link?.root ?? one.meta.id)
      }
    }
  })
})
