// A stand-in left in the saved words of an OLD draft was written with the earlier numbers, so the hearing sheet must
// keep reading it with them, also when two parties share a word. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildMaskMapFromParties, unmask } from './masking'
import type { Party } from './matter'
import { restoreNames } from './hearingSheet'

const party = (id: string, role: Party['role'], order: number, name: string, aliases: string[] = []): Party =>
  ({ id, role, order, name, aliases, description: '' })

describe('a stand-in saved in an old draft', () => {
  it.each([
    ['English', 'Zorvan Quillfeather', 'Tandakar', 'Mirel Tandakar w/o Rovan Selk', 'Rovan Selk'],
    ['Hindi', 'ज़ोरवन क्विलफ़ेदर', 'तंडकर', 'मीरेल तंडकर w/o रोवन सेल्क', 'रोवन सेल्क'],
  ])('%s: the relative comes back, never the shared surname', (_lang, one, word, two, relative) => {
    const parties = [party('a', 'petitioner', 1, one, [word]), party('b', 'respondent', 2, two)]
    const earlier = buildMaskMapFromParties(parties)
    const mark = earlier.entries.find((entry) => entry.original === relative)?.token ?? ''
    expect(mark).not.toBe('')
    expect(unmask(mark, buildMaskMapFromParties(parties, { sharedWordOwnToken: true }))).not.toBe(relative)
    expect(restoreNames(mark, parties)).toBe(relative)
  })
})
