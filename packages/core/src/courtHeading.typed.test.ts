// The words BEFORE THE COURT OF / के न्यायालय के समक्ष are put before a typed court only in a new draft, and never
// before a line that already names a court or begins with a heading word. An old draft prints the typed line as
// 50aecd18 did. Invented courts only.
import { describe, expect, it } from 'vitest'
import { suitCourtHeading } from './civilCourts'

describe('a typed court line in the suit cause title', () => {
  it('is printed as typed in an old draft, in both languages', () => {
    expect(suitCourtHeading('Invented Court, Fablepur', 'en')).toBe('Invented Court, Fablepur')
    expect(suitCourtHeading('Invented Answer', 'en')).toBe('Invented Answer')
    expect(suitCourtHeading('कल्पनापुर के जिला न्यायालय में', 'hi')).toBe('कल्पनापुर के जिला न्यायालय में')
    expect(suitCourtHeading('Invented Answer', 'hi')).toBe('Invented Answer')
  })

  it('takes the heading words in a new draft when the line names no court of its own', () => {
    expect(suitCourtHeading('Invented Answer', 'en', true)).toBe('BEFORE THE COURT OF Invented Answer')
    expect(suitCourtHeading('Invented Answer', 'hi', true)).toBe('Invented Answer के न्यायालय के समक्ष')
    expect(suitCourtHeading('Civil Judge (Senior Division), Fablepur', 'en', true))
      .toBe('BEFORE THE COURT OF Civil Judge (Senior Division), Fablepur')
  })

  it('keeps a line that begins with IN THE, BEFORE, COURT or न्यायालय as typed in a new draft', () => {
    for (const line of ['IN THE DISTRICT COURT OF FABLEPUR', 'In the Court of Invented Judge', 'BEFORE THE COURT OF Fablepur',
      'BEFORE THE JUDGE, Fablepur', 'COURT OF INVENTED JUDGE', 'Court of the Invented District', 'न्यायालय के समक्ष', 'न्यायालय'])
      expect(suitCourtHeading(line, 'en', true)).toBe(line.trim())
  })

  it('keeps a line holding the word COURT or न्यायालय anywhere as typed in a new draft', () => {
    for (const line of ['Invented District Court, Fablepur', 'Court of Invented Judge', 'कल्पनापुर न्यायालय',
      'कल्पनापुर के जिला न्यायालय में'])
      expect(suitCourtHeading(line, 'en', true)).toBe(line)
    expect(suitCourtHeading('Family Court', 'en', true)).toBe('Family Court')
  })
})
