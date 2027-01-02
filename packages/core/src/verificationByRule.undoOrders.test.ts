// fx294: the undo snapshot keeps the stamp the change wrote. Undo puts the former stamp back only while that stamp
// is still in force and the words in force are those the change left; otherwise, in doubt, the stop stays.
// Invented data only.
import { describe, expect, it } from 'vitest'
import { definitionFor, verificationRuleNeedsReview, verificationRulePromptVersion } from './buildDocument'
import { editParagraph, setParagraphBasis, undoEdit, type ParagraphSnapshot } from './paragraphEdit'
import { revisionInForce } from './sections'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const AT2 = '2030-01-10T11:00:00.000Z'
const CLAUSE = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 of the facts and '
  + 'paragraph 1 of the affidavit are true to my personal knowledge.'
const WORDS = CLAUSE.split(' ')
const PART1 = WORDS.slice(0, Math.ceil(WORDS.length / 2)).join(' ')
const PART2 = WORDS.slice(Math.ceil(WORDS.length / 2)).join(' ')

const definition = definitionFor('petition')!

const sec = (sectionId: SectionId, paras: [string, string, Basis | null][], promptVersion: string | null = null):
  SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion,
    paragraphs: paras.map(([id, text, basis]): Paragraph => ({ id, text, factIds: [], basis })) }],
})

const matter = (sections: Record<string, SectionDraft>): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2, impugnedOrder: null, bareFacts: '',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10' },
  sections,
})

const stamped = (): MatterBodyV1 => {
  const base = matter({
    facts: sec('facts', [
      ['f1', 'Invented fact one.', 'personal_knowledge'],
      ['f2', 'Invented fact two.', 'personal_knowledge'],
    ]),
    affidavit: sec('affidavit', [['a1', 'Invented first paragraph.', 'personal_knowledge']]),
  })
  return {
    ...base,
    sections: { ...base.sections,
      verification: sec('verification', [['v1', CLAUSE, null]], verificationRulePromptVersion(base, definition)) },
  }
}

const stopped = (m: MatterBodyV1): boolean => verificationRuleNeedsReview(m, definition)
const texts = (m: MatterBodyV1): string[] =>
  (revisionInForce(m.sections.verification)?.paragraphs ?? []).map((p) => p.text)

const edit = (m: MatterBodyV1, sectionId: SectionId, paragraphId: string, text: string, at = AT) => {
  const outcome = editParagraph(m, { sectionId, paragraphId, text, at })
  if (!outcome.ok) throw new Error(outcome.refused)
  return outcome
}

// The clause split by hand into two paragraphs (a blank line), without changing its words.
const splitClause = (m: MatterBodyV1) => edit(m, 'verification', 'v1', `${PART1}\n\n${PART2}`, AT2)

// The second part a split made: its id is derived from the split words.
const part2Id = (m: MatterBodyV1): string => (revisionInForce(m.sections.verification)?.paragraphs[1]
  ?? (() => { throw new Error('no second part') })()).id

// Opus's input: split; Facts paragraph 1 changed to records (stop); a word added to part 1, then to part 2.
const opusStart = () => {
  const split = splitClause(stamped())
  const blocked = setParagraphBasis(split.matter, 'facts', 'f1', 'records')
  const first = edit(blocked, 'verification', 'v1', `${PART1} further`)
  const secondId = part2Id(first.matter)
  const second = edit(first.matter, 'verification', secondId, `${PART2} again`)
  return { split, blocked, first, second, secondId }
}

const chooseBasisForBothParts = (m: MatterBodyV1): MatterBodyV1 =>
  setParagraphBasis(setParagraphBasis(m, 'verification', 'v1', 'personal_knowledge'),
    'verification', part2Id(m), 'personal_knowledge')

describe('fx294: undo of a rule clause change keeps the stamp the change wrote', () => {
  it('row 1: Opus input, Undo part 1 then part 2, a basis chosen for both: still stopped', () => {
    const { blocked, first, second, secondId } = opusStart()
    expect(stopped(blocked), 'the source change stops the download').toBe(true)
    const undoneFirst = undoEdit(second.matter, 'verification', 'v1', first.before)
    const undoneSecond = undoEdit(undoneFirst, 'verification', secondId, second.before)
    expect(texts(undoneSecond)).toEqual([PART1, PART2])
    expect(stopped(chooseBasisForBothParts(undoneSecond))).toBe(true)
  })

  it('row 2: the same with Undo part 2 first, then part 1: still stopped', () => {
    const { first, second, secondId } = opusStart()
    const undoneSecond = undoEdit(second.matter, 'verification', secondId, second.before)
    const undoneFirst = undoEdit(undoneSecond, 'verification', 'v1', first.before)
    expect(texts(undoneFirst)).toEqual([PART1, PART2])
    expect(stopped(chooseBasisForBothParts(undoneFirst))).toBe(true)
  })

  it('row 3: the same, and the section approved between the two Undos: still stopped', () => {
    const { first, second, secondId } = opusStart()
    const undoneFirst = undoEdit(second.matter, 'verification', 'v1', first.before)
    const approved: MatterBodyV1 = { ...undoneFirst, sections: { ...undoneFirst.sections,
      verification: { ...undoneFirst.sections.verification!, status: 'approved', staleBecause: null } } }
    const undoneSecond = undoEdit(approved, 'verification', secondId, second.before)
    expect(stopped(chooseBasisForBothParts(undoneSecond))).toBe(true)
  })

  it('row 4: one change and one Undo: no stop with the source unchanged, stop comes back with the source changed', () => {
    const plain = stamped()
    const changed = edit(plain, 'verification', 'v1', `${CLAUSE} Changed by hand.`)
    const back = undoEdit(changed.matter, 'verification', 'v1', changed.before)
    expect(texts(back)).toEqual([CLAUSE])
    expect(stopped(back)).toBe(false)

    const blocked = setParagraphBasis(stamped(), 'facts', 'f1', 'records')
    const edited = edit(blocked, 'verification', 'v1', `${CLAUSE} Changed by hand.`)
    const undone = undoEdit(edited.matter, 'verification', 'v1', edited.before)
    expect(texts(undone)).toEqual([CLAUSE])
    expect(stopped(undone)).toBe(true)
  })

  it('row 5: three changes of one paragraph and three Undos: after each, the stop is as before that change', () => {
    let m = setParagraphBasis(stamped(), 'facts', 'f1', 'records')
    const beforeStops: boolean[] = [stopped(m)]
    const changes = []
    for (const [index, word] of ['one', 'two', 'three'].entries()) {
      const out = edit(m, 'verification', 'v1', `${texts(m)[0]} ${word}`, `2030-01-10T12:0${index}:00.000Z`)
      changes.push(out)
      m = out.matter
      beforeStops.push(stopped(m))
    }
    expect(beforeStops).toEqual([true, false, false, false])
    for (let index = changes.length - 1; index >= 0; index -= 1) {
      const change = changes[index]!
      m = undoEdit(m, 'verification', 'v1', change.before)
      expect(stopped(m), `after undo ${index + 1}`).toBe(beforeStops[index])
    }
    expect(texts(m)).toEqual([CLAUSE])
  })

  it('row 6: Undo of the split itself is as today', () => {
    const plain = stamped()
    const split = splitClause(plain)
    const back = undoEdit(split.matter, 'verification', 'v1', split.before)
    expect(texts(back)).toEqual([CLAUSE])
    expect(stopped(back)).toBe(false)

    const blocked = setParagraphBasis(stamped(), 'facts', 'f1', 'records')
    const splitBlocked = splitClause(blocked)
    expect(stopped(splitBlocked.matter)).toBe(true)
    const backBlocked = undoEdit(splitBlocked.matter, 'verification', 'v1', splitBlocked.before)
    expect(texts(backBlocked)).toEqual([CLAUSE])
    expect(stopped(backBlocked)).toBe(true)
  })

  it('row 7: every order of two changes and two Undos, source changed before, between or after: never free wrongly', () => {
    const permutations = <T,>(items: T[]): T[][] => items.length <= 1 ? [items]
      : items.flatMap((item, index) => permutations(items.filter((_, j) => j !== index))
        .map((rest) => [item, ...rest]))
    const orders = permutations(['C1', 'C2', 'U1', 'U2'])
      .filter((order) => order.indexOf('C1') < order.indexOf('U1') && order.indexOf('C2') < order.indexOf('U2'))
    expect(orders).toHaveLength(6)
    let checked = 0
    for (const order of orders) {
      for (let slot = 0; slot <= 4; slot += 1) {
        const events = [...order.slice(0, slot), 'S', ...order.slice(slot)]
        const start = splitClause(stamped()).matter
        const ids: Record<string, string> = { C1: 'v1', C2: part2Id(start) }
        let m = start
        const snapshots: Record<string, ParagraphSnapshot> = {}
        const appliedAt: Record<string, number> = {}
        const undone = new Set<string>()
        let sourceAt = -1
        events.forEach((event, index) => {
          const step = index + 1
          if (event === 'S') {
            m = setParagraphBasis(m, 'facts', 'f1', 'records')
            sourceAt = step
          } else if (event === 'C1' || event === 'C2') {
            const id = ids[event]!
            const position = event === 'C1' ? 0 : 1
            const out = edit(m, 'verification', id, `${texts(m)[position]} ${event}`)
            snapshots[event] = out.before
            m = out.matter
            appliedAt[event] = step
          } else {
            const change = event === 'U1' ? 'C1' : 'C2'
            m = undoEdit(m, 'verification', ids[change]!, snapshots[change]!)
            undone.add(change)
          }
          const free = !stopped(m)
          const clauseWords = texts(m).join(' ')
          const namesPersonal = clauseWords.includes('personal') && clauseWords.includes('knowledge')
          const draftRecords = revisionInForce(m.sections.facts)?.paragraphs
            .find((p) => p.id === 'f1')?.basis === 'records'
          const handChangeAfterSource = ['C1', 'C2'].some((change) => appliedAt[change] !== undefined
            && !undone.has(change) && appliedAt[change]! > sourceAt)
          const label = `${events.join(' ')} at step ${step} (${event})`
          if (sourceAt >= 0 && namesPersonal && draftRecords && !handChangeAfterSource) {
            expect(free, label).toBe(false)
          }
          checked += 1
        })
      }
    }
    expect(checked).toBe(30 * 5)
  })

  it('sentence 2: Undo that leaves words not those of the last hand change keeps the stop', () => {
    const blocked = setParagraphBasis(stamped(), 'facts', 'f1', 'records')
    const split = splitClause(blocked)
    const first = edit(split.matter, 'verification', 'v1', `${PART1} further`)
    const secondId = part2Id(first.matter)
    const second = edit(first.matter, 'verification', secondId, `${PART2} again`)
    expect(stopped(second.matter)).toBe(false)
    // The source goes back to what it was: the stamp the second change wrote no longer matches the sources.
    const reverted = setParagraphBasis(second.matter, 'facts', 'f1', 'personal_knowledge')
    expect(stopped(reverted)).toBe(true)
    const undoneFirst = undoEdit(reverted, 'verification', 'v1', first.before)
    expect(texts(undoneFirst)).not.toEqual([`${PART1} further`, `${PART2} again`])
    expect(stopped(undoneFirst)).toBe(true)
    const undoneSecond = undoEdit(undoneFirst, 'verification', secondId, second.before)
    expect(stopped(undoneSecond)).toBe(true)

    // A snapshot without the new field is in doubt too, so the stop stays.
    const legacy: ParagraphSnapshot = { ...first.before }
    delete legacy.promptVersionWrote
    expect(stopped(undoEdit(reverted, 'verification', 'v1', legacy))).toBe(true)
  })

  it('row 8: snapshots saved without the new field: Undo works as before for everything but the rule clause', () => {
    const plain = stamped()
    const factEdit = edit(plain, 'facts', 'f1', 'Invented fact one changed.')
    const factSnapshot: ParagraphSnapshot = { ...factEdit.before }
    delete factSnapshot.promptVersionWrote
    expect(undoEdit(factEdit.matter, 'facts', 'f1', factSnapshot))
      .toEqual(undoEdit(factEdit.matter, 'facts', 'f1', factEdit.before))

    const blocked = setParagraphBasis(plain, 'facts', 'f1', 'records')
    const clauseEdit = edit(blocked, 'verification', 'v1', `${CLAUSE} Changed by hand.`)
    const oldSnapshot: ParagraphSnapshot = { ...clauseEdit.before }
    delete oldSnapshot.promptVersionWrote
    const undone = undoEdit(clauseEdit.matter, 'verification', 'v1', oldSnapshot)
    expect(texts(undone)).toEqual([CLAUSE])
    expect(revisionInForce(undone.sections.verification)?.promptVersion)
      .toBe(revisionInForce(blocked.sections.verification)?.promptVersion)
    expect(stopped(undone)).toBe(true)
  })
})
