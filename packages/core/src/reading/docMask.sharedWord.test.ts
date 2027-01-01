// A reading in two documents: the map masked for the first document is the one the second uses, so a word two
// parties share keeps the same token on both papers and comes back as written. Invented names only.
import { describe, expect, it } from 'vitest'
import type { Party } from '../matter'
import { buildMaskMapFromParties, unmask } from '../masking'
import { maskDocument } from './docMask'
import type { ReadDocument } from './contract'

const pat = (id: string, order: number, name: string, aliases: string[] = []): Party =>
  ({ id, role: 'petitioner', order, name, aliases, description: '' })
const docOf = (text: string): ReadDocument => ({ name: 'order.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text }] })

describe('a shared word across two documents of one reading', () => {
  it('keeps the same own token in the second document and brings the word back as written', () => {
    const parties = [pat('a', 1, 'Zorvan Tandakar', ['Tandakar']), pat('b', 2, 'Mirel Tandakar')]
    const map = buildMaskMapFromParties(parties, { sharedWordOwnToken: true })
    const first = maskDocument(docOf('Tandakar signed the notice.'), map, [])
    expect(first.pages[0]?.text).toBe('[[PARTY_3]] signed the notice.')
    const second = maskDocument(docOf('Mirel Tandakar says Tandakar signed.'), first.map, [])
    expect(second.pages[0]?.text).toBe('[[PARTY_2]] says [[PARTY_3]] signed.')
    expect(unmask(second.pages[0]?.text ?? '', second.map)).toBe('Mirel Tandakar says Tandakar signed.')
    expect(unmask(first.pages[0]?.text ?? '', first.map)).toBe('Tandakar signed the notice.')
  })
})
