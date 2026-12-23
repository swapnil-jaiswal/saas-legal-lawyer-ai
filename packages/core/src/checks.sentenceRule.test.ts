// A confirmation saved before the sentence rule changed keeps a hash of the shorter sentence. The paragraph and the
// passage are the same words, so it is still current; a changed paragraph or passage still lapses it. Invented text.
import { expect, it } from 'vitest'
import { citeOccurrences, confirmationState, contextText, propositionFor, sha256Hex } from './checks'
import { plainCitationOccurrences, selfCheckFingerprint, selfCheckState } from './selfCheck'
import type { SelfCheckRecord } from './selfCheck'

const TEXT = 'The order was passed by learned APP. Rovan on 12 April 2031. {{cite:a1#p1}}'
const hash = (text: string) => sha256Hex(contextText(text))

const current = async (text: string, passage = 'invented passage') => {
  const [occurrence] = citeOccurrences([{ id: 'g1', text, factIds: [], basis: [] } as never])
  if (occurrence === undefined) throw new Error('no marker')
  return { key: occurrence.key, passageId: 'p1', paragraphId: 'g1', authorityId: 'a1', ikDocId: '101',
    paragraphHash: await hash(text), propositionHash: await hash(propositionFor(text, occurrence.start)),
    passageHash: await hash(passage) }
}

it('keeps a confirmation whose sentence was cut by the older rule, on the same paragraph and passage', async () => {
  const now = await current(TEXT)
  const stored = { ...now, propositionHash: await hash('Rovan on 12 April 2031.'), confirmedAt: '2031-04-13T10:00:00.000Z' }
  expect(stored.propositionHash).not.toBe(now.propositionHash)
  expect(confirmationState(stored as never, now)).toBe('current')
  expect(confirmationState(stored as never, await current(TEXT.replace('passed', 'recalled')))).toBe('lapsed')
  expect(confirmationState(stored as never, await current(TEXT, 'another passage'))).toBe('lapsed')
})

it('keeps the advocate\'s own check in the same way', async () => {
  const text = ['The order was passed by learned APP. Rovan and follows ', '(2031) 1 ', 'SCC 1', ' in full.'].join('')
  const [plain] = plainCitationOccurrences([{ id: 'g1', text }], [])
  if (plain === undefined) throw new Error('no citation')
  const print = (words: string) => selfCheckFingerprint({ key: plain.key, paragraphId: 'g1', citation: plain.text,
    start: words.indexOf(plain.text), end: words.indexOf(plain.text) + plain.text.length }, words)
  const now = await print(text)
  const record: SelfCheckRecord = { key: now.key, paragraphId: 'g1', citationHash: now.citationHash,
    paragraphHash: now.paragraphHash, propositionHash: await hash('Rovan and follows in full.'), where: 'book',
    reference: 'invented', checkedOn: '2031-04-13' as never, affirmed: true, recordedAt: '2031-04-13T10:00:00.000Z' as never }
  expect(record.propositionHash).not.toBe(now.propositionHash)
  expect(selfCheckState(record, now)).toBe('current')
  expect(selfCheckState(record, await print(text.replace('passed', 'recalled')))).toBe('lapsed')
})
