import { describe, expect, it } from 'vitest'
import { citesForScreen } from './screenCites'
import type { AuthorityEntry } from './citations'

const entry = (id: string, title: string, citation: string): AuthorityEntry => ({
  authority: { id, ikDocId: '1', title, citation, court: 'Invented High Court', date: null, fetchedAt: '2031-01-01T00:00:00.000Z' },
  passages: [],
}) as unknown as AuthorityEntry

describe('citesForScreen', () => {
  const list = [entry('a1', 'Invented Board v. Invented Clerk', '(2001) 1 INV 1'), entry('a2', 'Only A Title $& v. X', '')]
  it('writes the case in place of the code', () => {
    expect(citesForScreen('The order is void. {{cite:a1#p1}}', list, 'unknown')).toBe('The order is void. [Invented Board v. Invented Clerk, (2001) 1 INV 1]')
  })
  it('writes every marker, and a title with a dollar sign as it is', () => {
    expect(citesForScreen('{{cite:a2#p}} and {{cite:a1#q}}', list, 'unknown')).toBe('[Only A Title $& v. X] and [Invented Board v. Invented Clerk, (2001) 1 INV 1]')
  })
  it('says so when the authority is no longer on the list, and shows no code', () => {
    expect(citesForScreen('Void {{cite:gone#p}}.', list, 'citation not on the list')).toBe('Void [citation not on the list].')
  })
  it('leaves a text with no marker as it is', () => {
    expect(citesForScreen('Paragraph {{para:x}} stays.', list, 'u')).toBe('Paragraph {{para:x}} stays.')
  })
})
