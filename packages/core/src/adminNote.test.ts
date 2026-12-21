import { describe, expect, it } from 'vitest'
import { NOTE_MAX_CHARS, noteText } from './adminNote'

describe('noteText', () => {
  it('trims and keeps one plain line; empty stays empty', () => {
    expect(noteText('  Delhi High Court, Court 32 ')).toBe('Delhi High Court, Court 32')
    expect(noteText('   ')).toBe('')
  })
  it('counts code points: the longest passes, one more is refused', () => {
    expect(noteText('\u{20000}'.repeat(NOTE_MAX_CHARS))).not.toBeNull()
    expect(noteText('a'.repeat(NOTE_MAX_CHARS))).toHaveLength(NOTE_MAX_CHARS)
    expect(noteText('a'.repeat(NOTE_MAX_CHARS + 1))).toBeNull()
  })
  it('refuses a second line, markup and links', () => {
    for (const bad of ['one\ntwo', '<b>x</b>', 'https://example.com', 'www.example.com']) expect(noteText(bad)).toBeNull()
  })
})
