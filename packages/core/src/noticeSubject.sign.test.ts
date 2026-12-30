// The subject line drops a dash only when the advocate typed Subject: / विषय: into the box and the dash is followed
// by a space; "-₹5,000" and every other typed line stay as typed. Invented amounts only.
import { describe, expect, it } from 'vitest'
import { noticeSubjectTextFor } from './buildDocument'

describe('a notice subject line in a new draft', () => {
  it('keeps the minus sign of a typed amount with no label', () => {
    expect(noticeSubjectTextFor('-₹5,000 (tenant credit balance)', true)).toBe('-₹5,000 (tenant credit balance)')
    expect(noticeSubjectTextFor('- ₹5,000', true)).toBe('- ₹5,000')
    expect(noticeSubjectTextFor('– Invented heading', true)).toBe('– Invented heading')
  })

  it('drops a dash followed by a space only when the label was typed', () => {
    expect(noticeSubjectTextFor('Subject: -₹5,000 (tenant credit balance)', true)).toBe('-₹5,000 (tenant credit balance)')
    expect(noticeSubjectTextFor('Subject: - Invented words', true)).toBe('Invented words')
    expect(noticeSubjectTextFor('विषय: – Invented words', true)).toBe('Invented words')
    expect(noticeSubjectTextFor('Subject: Invented words', true)).toBe('Invented words')
    expect(noticeSubjectTextFor('विषयः — Invented words', true)).toBe('Invented words')
    // An old draft keeps the visarga line as 50aecd18 printed it.
    expect(noticeSubjectTextFor('विषयः Invented words', false)).toBe('विषयः Invented words')
  })

  it('keeps the minus when an amount or a number follows the typed label dash', () => {
    expect(noticeSubjectTextFor('विषयः - ₹५,००० की प्रविष्टि में सुधार', true)).toBe('- ₹५,००० की प्रविष्टि में सुधार')
    expect(noticeSubjectTextFor('Subject: - Rs. 5,000 for the repair', true)).toBe('- Rs. 5,000 for the repair')
    expect(noticeSubjectTextFor('Subject: - 5,000 for the repair', true)).toBe('- 5,000 for the repair')
    expect(noticeSubjectTextFor('विषयः — बिना पूर्वाग्रह', true)).toBe('बिना पूर्वाग्रह')
  })

  it('still drops a typed label in both layouts and keeps the words', () => {
    expect(noticeSubjectTextFor('Subject: Invented words', false)).toBe('Invented words')
    expect(noticeSubjectTextFor('-₹5,000', false)).toBe('-₹5,000')
  })
})
