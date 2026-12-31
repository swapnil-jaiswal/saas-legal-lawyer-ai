import { describe, expect, it } from 'vitest'
import { pageReadOf, pageStatus } from './pageText'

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
  it('keeps the readable English part of a page half broken Hindi and half English, and names the Hindi part left out', () => {
    const english = 'The petition came up for hearing before the court and the learned counsel for both sides were '
      + 'heard at length on the question of maintainability of the appeal and the record was called for.'
    expect(pageStatus(`${broken}\n${english}`)).toBe('read')
    const read = pageReadOf(`${broken}\n${english}`)
    expect(read.status).toBe('read')
    expect(read.leftOut).toBe('hindi')
    expect(read.text).toContain('The petition came up for hearing before the court')
    expect(read.text).not.toMatch(/[\p{Cc}\u0900-\u097F]/u)
  })
  it('a page of broken Hindi alone stays not read', () => {
    expect(pageReadOf(broken)).toMatchObject({ status: 'unreadable', text: '' })
  })
  it('keeps the English of a page with a broken Hindi letterhead, and keeps a page with too little English left not read', () => {
    const english = [
      'The petition came up for hearing before the court.',
      'The learned counsel for both sides were heard at length.',
      'The order is upheld and the interim application is disposed of.',
      'The interim order is confirmed and the application is dismissed.',
    ].join('\n');
    const short = 'The petition came up for hearing before the court.';
    for (const part of [english, short]) {
      const read = pageReadOf(`${broken}\n${part}`);
      expect(read.status).toBe('read');
      expect(read.leftOut).toBe('hindi');
      expect(read.text).toContain(part);
      expect(read.text.split('\n').every((line) => !/[\p{Cc}\u0900-\u097F]/u.test(line))).toBe(true);
    }
    expect(pageReadOf(`${broken}\nThe order stands.`)).toMatchObject({ status: 'unreadable', text: '' });
  })
  it('leaves a sound Hindi and English page read', () => {
    const english = 'The petition came up for hearing before the court and the learned counsel for both sides were '
      + 'heard at length on the question of maintainability of the appeal and the record was called for.'
    expect(pageStatus(`${sound}\n${english}`)).toBe('read')
  })
})
