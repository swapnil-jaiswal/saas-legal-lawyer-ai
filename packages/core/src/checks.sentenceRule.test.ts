// A confirmation saved before the sentence rule changed holds a hash of the sentence as that rule cut it, and is still
// current on the same words. A citation moved to another sentence lapses it, also when only a line break moved.
import { expect, it } from 'vitest'
import { citeOccurrences, confirmationState, contextText, propositionFor, sha256Hex } from './checks'
import { legacyPropositionFor } from './legacyProposition'
import { legacySelfCheckProposition } from './legacySelfCheckProposition'
import { plainCitationOccurrences, selfCheckFingerprint, selfCheckState } from './selfCheck'
import type { SelfCheckRecord } from './selfCheck'

const MARK = '{{cite:a1#p1}}'
const TEXT = `The order was passed by learned APP. Rovan on 12 April 2031. ${MARK}`
const hash = (text: string) => sha256Hex(contextText(text))

const print = async (text: string, passage = 'invented passage') => {
  const [occurrence] = citeOccurrences([{ id: 'g1', text, factIds: [], basis: [] } as never])
  if (occurrence === undefined) throw new Error('no marker')
  return { key: occurrence.key, passageId: 'p1', paragraphId: 'g1', authorityId: 'a1', ikDocId: '101',
    paragraphHash: await hash(text), propositionHash: await hash(propositionFor(text, occurrence.start)),
    legacyPropositionHash: await hash(legacyPropositionFor(text, occurrence.start)), passageHash: await hash(passage) }
}
const savedBefore = async (text: string) => {
  const { legacyPropositionHash, ...now } = await print(text)
  return { ...now, propositionHash: legacyPropositionHash, confirmedAt: '2031-04-13T10:00:00.000Z' } as never
}
const savedNow = async (text: string) => ({ ...(await print(text)), confirmedAt: '2031-04-13T10:00:00.000Z' }) as never

it('keeps a confirmation whose sentence was cut by the older rule, on the same paragraph and passage', async () => {
  const now = await print(TEXT)
  expect(legacyPropositionFor(TEXT, TEXT.indexOf(MARK))).toBe('Rovan on 12 April 2031.')
  expect(now.legacyPropositionHash).not.toBe(now.propositionHash)
  const stored = await savedBefore(TEXT)
  expect(confirmationState(stored, now)).toBe('current')
  expect(confirmationState(stored, await print(TEXT.replace('passed', 'recalled')))).toBe('lapsed')
  expect(confirmationState(stored, await print(TEXT, 'another passage'))).toBe('lapsed')
})

it.each([
  [`Rent was paid on time.\n${MARK} The lease was never ended.`, `Rent was paid on time. ${MARK}\nThe lease was never ended.`],
  [`Rent was paid on time. ${MARK} The lease was never ended.`, `Rent was paid on time.\n${MARK} The lease was never ended.`],
  [`Rent was paid on time.\u00a0${MARK} The lease was never ended.`, `Rent was paid on time. ${MARK} The lease was never ended.`],
])('lapses when only a space or a line break moved the citation to another sentence', async (before, after) => {
  expect(await hash(before)).toBe(await hash(after))
  for (const stored of [await savedBefore(before), await savedNow(before)]) {
    expect(confirmationState(stored, await print(before))).toBe('current')
    expect(confirmationState(stored, await print(after))).toBe('lapsed')
  }
})

it('keeps the advocate\'s own check in the same way', async () => {
  const text = ['The order was passed by learned APP. Rovan and follows ', '(2031) 1 ', 'SCC 1', ' in full.'].join('')
  const [plain] = plainCitationOccurrences([{ id: 'g1', text }], [])
  if (plain === undefined) throw new Error('no citation')
  const own = (words: string) => selfCheckFingerprint({ key: plain.key, paragraphId: 'g1', citation: plain.text,
    start: words.indexOf(plain.text), end: words.indexOf(plain.text) + plain.text.length }, words)
  const now = await own(text)
  const record: SelfCheckRecord = { key: now.key, paragraphId: 'g1', citationHash: now.citationHash,
    paragraphHash: now.paragraphHash, propositionHash: await sha256Hex(legacySelfCheckProposition(text, plain.start, plain.end)),
    where: 'book', reference: 'invented', checkedOn: '2031-04-13' as never, affirmed: true,
    recordedAt: '2031-04-13T10:00:00.000Z' as never }
  expect(record.propositionHash).not.toBe(now.propositionHash)
  expect(selfCheckState(record, now)).toBe('current')
  expect(selfCheckState({ ...record, propositionHash: 'other' }, now)).toBe('lapsed')
  expect(selfCheckState(record, await own(text.replace('passed', 'recalled')))).toBe('lapsed')
})
