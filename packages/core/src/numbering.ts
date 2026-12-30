// Paragraph numbering and cross-reference resolution. Numbers are computed here, never by the model, and paragraph
// text stays the unnumbered, unresolved source text ({{para:<id>}} references kept) until display or export.
// Ids never change when sections are reordered or renumbered, so a confirmation never lapses from numbering alone.
import { BLANK_DETAIL } from './parts'

export interface ParagraphInput { id: string; text: string }
export interface SectionInput { sectionId: string; paragraphs: ParagraphInput[] }
// text stays the unnumbered, unresolved source text ({{para:<id>}} references kept); paragraph numbers and resolved
// references are put in only at display and export.
export interface NumberedParagraph { id: string; sectionId: string; number: number; text: string }

// A reference token in source text. Malformed forms (a blank id, a missing brace) are left in place, not guessed at.
const PARA_REF_SOURCE = '\\{\\{para:([A-Za-z0-9_-]+)\\}\\}'

/**
 * Rewrites every well-formed reference in `text` through `render`, and reports each id it met in order of
 * appearance. One pass, so a paragraph id that looks like source text is never re-read as a new reference.
 */
const replaceParaRefs = (text: string, render: (id: string) => string): { text: string; ids: string[] } => {
  const ids: string[] = []
  const replaced = text.replace(new RegExp(PARA_REF_SOURCE, 'g'), (_match, id: string) => {
    ids.push(id)
    return render(id)
  })
  return { text: replaced, ids }
}

/**
 * Numbers the paragraphs of one continuous run: the sections are read in order and the count goes on from one
 * section to the next. Several runs in one document (see numberGroups) each restart at one.
 */
export const numberParagraphs = (sections: SectionInput[]): NumberedParagraph[] => {
  const numbered: NumberedParagraph[] = []
  let number = 0
  for (const section of sections) {
    for (const paragraph of section.paragraphs) {
      number += 1
      numbered.push({ id: paragraph.id, sectionId: section.sectionId, number, text: paragraph.text })
    }
  }
  return numbered
}

/**
 * Puts paragraph numbers into source text in place of its references. A reference to a paragraph that does not
 * exist would point the reader at the wrong place, so it throws instead of substituting a guess.
 */
export const resolveCrossRefs = (text: string, numbers: ReadonlyMap<string, number>): string =>
  replaceParaRefs(text, (id) => {
    const number = numbers.get(id)
    if (number === undefined) throw new Error(`unknown paragraph: ${id}`)
    return String(number)
  }).text

// Formatter capabilities, not section defaults. Style selection belongs only to template data.
export type NumberStyle = string

// Support arabic, upper_alpha, lower_alpha and lower_roman. Unknown style or n < 1 throws; 27 upper_alpha → AA.
const UPPER_A = 65
const LOWER_A = 97

/**
 * Alphabetic labels are bijective: A..Z, then AA, AB, and so on, so every count has a label and none is skipped
 * (this is how courts label grounds). The same walk serves both cases through the first code point.
 */
const alphaLabel = (n: number, firstCodePoint: number): string => {
  let value = n
  let label = ''
  while (value > 0) {
    const digit = (value - 1) % 26
    label = String.fromCharCode(firstCodePoint + digit) + label
    value = Math.floor((value - 1) / 26)
  }
  return label
}

const ROMAN_VALUES: readonly (readonly [number, string])[] = [
  [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'],
  [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
]

/** Subtractive lower-case roman, in the order the values are written. Counts past 3999 repeat m rather than fail. */
const romanLabel = (n: number): string => {
  let rest = n
  let label = ''
  for (const [value, glyph] of ROMAN_VALUES) {
    while (rest >= value) {
      label += glyph
      rest -= value
    }
  }
  return label
}

/**
 * Formats one paragraph number in the given style. A count is a whole number of paragraphs, so fractions, zero and
 * negatives are refused, as is a style this formatter does not have.
 */
export const formatNumber = (n: number, style: NumberStyle): string => {
  if (!Number.isInteger(n) || n < 1) throw new Error(`invalid paragraph number: ${String(n)}`)
  switch (style) {
    case 'arabic': return String(n)
    case 'upper_alpha': return alphaLabel(n, UPPER_A)
    case 'lower_alpha': return alphaLabel(n, LOWER_A)
    case 'lower_roman': return romanLabel(n)
    default: throw new Error(`unknown number style: ${String(style)}`)
  }
}

export interface NumberingGroup { groupId: string; style: NumberStyle; sections: SectionInput[] }   // numbering restarts in each group
export interface LabelledParagraph extends NumberedParagraph { groupId: string; label: string }

/**
 * Numbers several groups in one pass. Each group restarts at one and labels its own run, so a section reordered into
 * another group changes its numbers and labels only; the paragraph ids it keeps are what references point to.
 */
export const numberGroups = (groups: NumberingGroup[]): LabelledParagraph[] => {
  const numbered: LabelledParagraph[] = []
  for (const group of groups) {
    let number = 0
    for (const section of group.sections) {
      for (const paragraph of section.paragraphs) {
        number += 1
        numbered.push({
          id: paragraph.id, sectionId: section.sectionId, number, text: paragraph.text,
          groupId: group.groupId, label: formatNumber(number, group.style),
        })
      }
    }
  }
  return numbered
}

/**
 * Puts display labels into source text, reporting references it could not resolve. A missing label shows as [?] so
 * the advocate sees the hole in the draft instead of a wrong number, and the caller can list what is missing. An id
 * in `blankIds` is a paragraph the paper prints without a number (the unnumbered verification clause): it prints the
 * blank the paper and the hearing sheet print, never [?], so the screen shows what the paper will show.
 */
export const resolveCrossRefLabels = (text: string, labels: ReadonlyMap<string, string>,
  blankIds: ReadonlySet<string> = new Set<string>()): { text: string; missing: string[] } => {
  const missing: string[] = []
  const replaced = replaceParaRefs(text, (id) => {
    const label = labels.get(id)
    if (label !== undefined) return label
    if (!missing.includes(id)) missing.push(id)
    return blankIds.has(id) ? BLANK_DETAIL : '[?]'
  })
  return { text: replaced.text, missing }
}
