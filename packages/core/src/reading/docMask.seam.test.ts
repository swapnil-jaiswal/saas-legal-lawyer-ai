// S1-FIX: a name cut by the end of a page, and the surnames that stand alone. The real masker, the real planner. Each
// case is a thing a court paper really does: a page break inside a name, a hyphen at the page end, a page number or a
// running title between the halves, a blank page between them, an end of a paragraph in a Word file, a name of three
// words, a Devanagari name, and two parts of one long document. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap } from '../masking'
import type { MaskMap } from '../masking'
import type { ReadDocument, ReadPage } from './contract'
import { maskDocument, planParts, surnameWords } from './docMask'

const NAME = 'Harbans Tolwalkar'
const GIVEN = 'Harbans'
const SURNAME = 'Tolwalkar'
const map: MaskMap = buildMaskMap([NAME])

const page = (n: number, text: string): ReadPage => ({ ref: { kind: 'page', n }, status: 'read', text })
const para = (n: number, text: string): ReadPage => ({ ref: { kind: 'para', n }, status: 'read', text })
const docOf = (...pages: ReadPage[]): ReadDocument => ({ name: 'judgment.pdf', source: 'pdf', pages })

const textOfAll = (masked: ReturnType<typeof maskDocument>): string => masked.pages.map((one) => one.text).join('\n')

/** No half of the name is left in any page, and each page that held a half holds the party's own token there. */
const expectHidden = (masked: ReturnType<typeof maskDocument>): void => {
  const all = textOfAll(masked)
  expect(all).not.toContain(GIVEN)
  expect(all).not.toContain(SURNAME)
  expect(masked.unmaskedHits).toEqual([])
}

describe('a name split over the end of a page', () => {
  it('hides both halves with the party token and keeps going', () => {
    const masked = maskDocument(docOf(
      page(1, 'Notice was issued to Harbans'),
      page(2, 'Tolwalkar of Chandpur, who filed the written statement in the suit for rent.'),
    ), map, [])
    expectHidden(masked)
    expect(masked.pages[0]?.text).toBe('Notice was issued to [[PARTY_1]]')
    expect(masked.pages[1]?.text).toBe('[[PARTY_1]] of Chandpur, who filed the written statement in the suit for rent.')
  })

  it('reads the same name cut by a hyphen at the page end', () => {
    const masked = maskDocument(docOf(
      page(1, 'Notice was issued to Harbans-'),
      page(2, 'Tolwalkar of Chandpur in the year 2018.'),
    ), map, [])
    expectHidden(masked)
  })

  it('reads the name across a footer on the first page and a page number on the next', () => {
    const masked = maskDocument(docOf(
      page(1, 'Notice was issued to Harbans\nPage 1 of 12'),
      page(2, '- 2 -\nTolwalkar of Chandpur in the year 2018.'),
    ), map, [])
    expectHidden(masked)
  })

  it('reads the name across a running title at the head of the next page', () => {
    const masked = maskDocument(docOf(
      page(1, 'The tenant was served\nIN THE HIGH COURT AT LUCKNOW\nHarbans'),
      page(2, 'IN THE HIGH COURT AT LUCKNOW\nTolwalkar of Chandpur in the year 2018.'),
    ), map, [])
    expectHidden(masked)
    // The running title is not a name and stays as typed.
    expect(masked.pages[1]?.text).toContain('IN THE HIGH COURT AT LUCKNOW')
  })

  it('reads the name across a blank page that stands between the halves', () => {
    const masked = maskDocument(docOf(
      page(1, 'Notice was issued to Harbans'),
      page(2, ''),
      page(3, 'Tolwalkar of Chandpur in the year 2018.'),
    ), map, [])
    expectHidden(masked)
    expect(masked.pages[1]?.text).toBe('')
  })

  it('reads a name of three words cut after its first or its second word', () => {
    const three = buildMaskMap(['Harbans Kumar Tolwalkar'])
    const first = maskDocument(docOf(
      page(1, 'Notice was issued to Harbans'),
      page(2, 'Kumar Tolwalkar of Chandpur in the year 2018.'),
    ), three, [])
    expect(textOfAll(first)).not.toContain('Harbans')
    expect(textOfAll(first)).not.toContain('Tolwalkar')
    expect(first.unmaskedHits).toEqual([])
    const second = maskDocument(docOf(
      page(1, 'Notice was issued to Harbans Kumar'),
      page(2, 'Tolwalkar of Chandpur in the year 2018.'),
    ), three, [])
    expect(textOfAll(second)).not.toContain('Kumar')
    expect(textOfAll(second)).not.toContain('Tolwalkar')
    expect(second.unmaskedHits).toEqual([])
  })

  it('reads the same split at the end of a paragraph of a Word or text file', () => {
    const doc: ReadDocument = {
      name: 'reply.docx', source: 'docx',
      pages: [para(3, 'The notice was served on Harbans'), para(4, 'Tolwalkar at his house in Chandpur.')],
    }
    const masked = maskDocument(doc, map, [])
    expectHidden(masked)
    expect(masked.pages[0]?.ref).toEqual({ kind: 'para', n: 3 })
  })

  it('reads a Devanagari name cut by the page end', () => {
    const hindi = buildMaskMap(['हरबंस टोलवालकर'])
    const masked = maskDocument(docOf(
      page(1, 'सूचना जारी की गई हरबंस'),
      page(2, 'टोलवालकर को, जिन्होंने लिखित कथन दिया।'),
    ), hindi, [])
    const all = textOfAll(masked)
    expect(all).not.toContain('हरबंस')
    expect(all).not.toContain('टोलवालकर')
    expect(masked.unmaskedHits).toEqual([])
  })

  it('hides both halves before the document is cut into parts, so no part carries a half', () => {
    const masked = maskDocument(docOf(
      page(1, 'Notice was served on Harbans'),
      page(2, 'Tolwalkar of Chandpur.'),
    ), map, [])
    const plan = planParts(masked.pages, 40)
    if (!plan.ok) throw new Error('the document was not planned')
    expect(plan.parts).toHaveLength(2)
    const parts = plan.parts.map((part) => part.map((one) => one.text).join('\n')).join('\n')
    expect(parts).not.toContain(GIVEN)
    expect(parts).not.toContain(SURNAME)
  })

  it('reports the name instead of hiding it when the halves cannot be reached', () => {
    // A line of print with words in it stands between the halves: the masker cannot splice the two halves there, so
    // the document is refused rather than sent as a name the model is able to join.
    const masked = maskDocument(docOf(
      page(1, 'Notice was issued to Harbans'),
      page(2, 'Printed at the Government Press, Allahabad\nTolwalkar of Chandpur in the year 2018.'),
    ), map, [])
    expect(masked.unmaskedHits).toContain(NAME)
  })

  it('leaves the original document exactly as it was, so a quotation is still found on its own page', () => {
    const doc = docOf(
      page(1, 'Notice was issued to Harbans'),
      page(2, 'Tolwalkar of Chandpur, who filed the written statement in the suit for rent.'),
    )
    const before = JSON.stringify(doc)
    maskDocument(doc, map, [])
    expect(JSON.stringify(doc)).toBe(before)
  })
})

describe('the surname that stands alone in the preview', () => {
  it('names a surname behind an initial, spelled as the document spells it', () => {
    const masked = maskDocument(docOf(page(1, 'Notice was issued to H. Tolwalkar of Chandpur.')), map, [])
    expect(surnameWords(masked.pages, masked.map)).toEqual(['H. Tolwalkar'])
  })

  it('names a surname standing alone, and through a token it does not become a name again', () => {
    const masked = maskDocument(docOf(page(1, 'Harbans Tolwalkar sued. Tolwalkar replied in the written statement.')), map, [])
    expect(surnameWords(masked.pages, masked.map)).toEqual(['Tolwalkar'])
  })

  it('names each spelling once, in the order it stands in the document', () => {
    const masked = maskDocument(docOf(
      page(1, 'Harbans and H. TOLWALKAR came. Then Tolwalkar left. Then H. TOLWALKAR came back.'),
    ), map, [])
    // The given name stands alone here too, and the preview lists it beside the surname: a shortened name of any kind
    // points to the person it names.
    expect(surnameWords(masked.pages, masked.map)).toEqual(['Harbans', 'H. TOLWALKAR', 'Tolwalkar'])
  })

  it('offers nothing when the only mention is the whole name, which is masked', () => {
    const masked = maskDocument(docOf(page(1, 'Notice was issued to Harbans Tolwalkar of Chandpur.')), map, [])
    expect(surnameWords(masked.pages, masked.map)).toEqual([])
  })

  it('never offers an ordinary word of a register entry as a name standing alone', () => {
    const ordinary = buildMaskMap(['Ramesh State'])
    const masked = maskDocument(docOf(page(1, 'The State was served, as Ramesh was told.')), ordinary, [])
    // The surname-shaped ordinary word is never offered; the given name that really stands alone is.
    expect(surnameWords(masked.pages, masked.map)).toEqual(['Ramesh'])
  })

  it('names nothing for a name of one word, which the masker hides whole wherever it stands', () => {
    const one = buildMaskMap(['Tolwalkar'])
    const masked = maskDocument(docOf(page(1, 'Tolwalkar replied, and Tolwalkar signed.')), one, [])
    expect(surnameWords(masked.pages, masked.map)).toEqual([])
  })
})
