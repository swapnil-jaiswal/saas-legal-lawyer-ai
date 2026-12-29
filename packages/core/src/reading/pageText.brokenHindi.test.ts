import { describe, expect, it } from 'vitest'
import { pageStatus } from './pageText'

// As pdf.js returns a Hindi page whose font carries a broken character map: control characters where matras stood.
const broken = 'उच्च न्यायालया\u0007 इल\u0007हाबा\u0007द\nया\u0007चिचकाकार्ता का ओर से चिद\u000eन\u001aका'
const sound = 'उच्च न्यायालय इलाहाबाद\nयाचिकाकर्ता की ओर से विद्वान अधिवक्ता का कथन है।'

describe('a Hindi PDF with a broken character map', () => {
  it('is reported as not read, not handed on with wrong words', () => {
    expect(pageStatus(broken)).toBe('unreadable')
  })
  it('leaves sound Hindi, a stray control character and English alone', () => {
    expect(pageStatus(sound)).toBe('read')
    expect(pageStatus(`${sound}\u0007`)).toBe('read')
    // Page and line breaks of the file, on lines of their own.
    expect(pageStatus(`${sound} \u000c \u000c \u000b\n\u000c\n\u000c ${sound}`)).toBe('read')
    expect(pageStatus('The petition is disposed of\u0007\u0007\u0007\u0007\u0007 with no order as to costs.')).toBe('read')
  })
})
