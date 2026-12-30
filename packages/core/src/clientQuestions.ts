// The client question list: the draft's open questions as one short message the advocate copies and sends himself.
// No model call and nothing stored. The words of a question are never changed, only the white space between them.
import type { Question } from './matter'
import { hasVisibleText } from './visibleText'
import { INVISIBLE_CLASS, MARK_SPAN, markDigits, normaliseMarks } from './markText'

export interface ClientQuestion { id: string; text: string
  /** Ticked at first: a question about the facts, which the client can answer. */
  suggested: boolean }

// The same rule as the question groups on screen, copied here because core cannot import from the web app: the same
// words after lower case, spacing and the final question mark or full stop. Every other mark stays in place.
// The app's own notes about what it read (grounding.ts and runExtract.ts). They carry the origin of a question from the
// reading and are for the advocate. EXTRACT_NOTICES holds the two notices of runExtract.ts word for word.
const CONFIRM_NOTE = /^The extracted (?:fact|entry) ".*" (?:is not in the pasted text|gives the date .+, which its quote does not state)\. Please confirm it or leave it out\.$/u
export const EXTRACT_NOTICES = {
  leftOut: 'A fact or date was left out because it named a person who is not in your list of parties. Is everyone in the order listed as a party?',
  cutOff: 'The answer stopped before its end, so facts or dates may be missing. Does the last part of the order hold anything that is not listed here?',
} as const
const APP_NOTICES: readonly string[] = Object.values(EXTRACT_NOTICES)
// A stand-in for a hidden name means nothing to the client. Any PARTY in capitals, with optional spaces and an
// underscore and a stand-in suffix (PARTY_1, PARTY_ 1, PARTY _1, PARTY_A, PARTY1, PARTY 3, PARTY_3A, PARTY_X, PARTY_,
// PARTY_ONE, PARTY A, PARTY ONE), or any PARTY form in brackets ([[PARTY]], [PARTY 3], [[Party 3]], [[Party_3]],
// [Party 5]), or a numbered form in any spelling (party_3, Party-3, Party3, party3), not inside a longer word
// such as THIRDPARTY_2 or third-party-2. Capital words after PARTY that are ordinary words (WHICH PARTY PAID THE
// FEE?, THIRD PARTY INSURANCE, PARTY WISE, PARTY NAME, PARTY LIST), lowercase PARTY_WISE and party wise, partywise,
// "party 3 days before", "Party 3 days before", "third party 3", "opposite party 2" and "Party 1 or party 2" are
// not stand-ins. PARTY in capitals with a number is always a stand-in, even at the start of a sentence.
const STAND_IN = /(?<![A-Za-z0-9-])(?:\[{1,2}(?!PARTY[ \t\u00A0]*_[ \t\u00A0]*WISE(?![A-Za-z0-9]))(?:PARTY(?:[ \t\u00A0]*_[ \t\u00A0]*[A-Z0-9_]*|[ \t\u00A0]+[A-Z0-9_]+|\d+[A-Z]*)?|[Pp][Aa][Rr][Tt][Yy](?:[ \t\u00A0]*_[ \t\u00A0]*[A-Za-z0-9]*|[ \t\u00A0]*\d+[A-Za-z]?))\]{0,2}|(?!PARTY[ \t\u00A0]*_[ \t\u00A0]*WISE(?![A-Za-z0-9]))(?:PARTY(?:[ \t\u00A0]*_[ \t\u00A0]*[A-Z0-9_]*|[ \t\u00A0]*\d+[A-Z]*|[ \t\u00A0]+[A-Z](?![A-Z0-9])|[ \t\u00A0]+(?:ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN)(?![A-Z0-9]))|[Pp][Aa][Rr][Tt][Yy](?:_|[\u2010-\u2015-])?\d+[A-Za-z]?))(?![A-Za-z0-9])/u;
/** True when the words still hold a stand-in for a hidden name, which the client cannot read. Invisible format
 * characters (U+200B, U+200D, U+2060, U+FEFF and the rest of Cf) are left out before the test. */
const FORMAT_CHARS = /\p{Cf}/gu
// A RESPONDENT mark for a hidden name is read by the one shared mark reader (markText.ts): a mark that reader accepts,
// whose word is RESPONDENT, in any spacing, digit form or invisible sign it reads. Ordinary words about a respondent
// ("RESPONDENT_NAME", "[Respondent_A]", "MY_RESPONDENT_1") are not marks and stay ordinary.
const MARKS_INVISIBLE = new RegExp(`[${INVISIBLE_CLASS}]`, 'gu')
const isRespondentMark = (text: string): boolean => {
  for (const match of text.matchAll(MARK_SPAN)) {
    if (markDigits(match[0]) === null) continue
    // Inside brackets normaliseMarks already drops invisible signs; a bare mark has no bracket span, so drop them here.
    if (/^\[*RESPONDENT/i.test(normaliseMarks(match[0]).replace(MARKS_INVISIBLE, ''))) return true
  }
  return false
}
export const holdsStandIn = (text: string): boolean => {
  const plain = text.replace(FORMAT_CHARS, '')
  return STAND_IN.test(plain) || isRespondentMark(text)
}
const forAdvocate = (text: string): boolean => CONFIRM_NOTE.test(text) || APP_NOTICES.includes(text) || holdsStandIn(text)

const questionKey = (text: string): string =>
  text.toLocaleLowerCase().replace(/\s+/gu, ' ').trim().replace(/[?.।]$/u, '').trim()

/** The open questions, each wording once, in the order asked. A wording already answered in the draft is not offered. */
export const clientQuestions = (questions: readonly Question[]): ClientQuestion[] => {
  if (!Array.isArray(questions)) return []
  const answered = new Set<string>()
  for (const question of questions) {
    try {
      if (typeof question !== 'object' || question === null) continue
      if (question.status !== 'answered') continue
      const text = typeof question.text === 'string' ? question.text.replace(/[^\S\p{Cf}]+/gu, ' ').trim() : ''
      if (!hasVisibleText(text)) continue
      answered.add(questionKey(text))
    } catch {
      // A damaged item is ignored here as it is below.
    }
  }
  const found = new Map<string, ClientQuestion>()
  for (const question of questions) {
    try {
      if (typeof question !== 'object' || question === null) continue
      if (typeof question.id !== 'string' || question.status !== 'open') continue
      const text = typeof question.text === 'string' ? question.text.replace(/[^\S\p{Cf}]+/gu, ' ').trim() : ''
      if (!hasVisibleText(text)) continue
      // A question the model or the extraction asked about a fact is suggested, unless the draft left it out.
      // The app's own notes and a question that still holds a stand-in for a name are not.
      const fact = (question.origin === 'model' || question.origin === 'extraction') && !question.leftOutReason && !forAdvocate(text)
      const key = questionKey(text)
      if (answered.has(key)) continue
      const one = found.get(key)
      if (one === undefined) {
        found.set(key, { id: question.id, text, suggested: fact })
      } else if (fact && !forAdvocate(one.text)) {
        one.suggested = true
      }
    } catch {
      // A damaged item is left out and the rest of the list is still shown.
    }
  }
  return [...found.values()]
}

/** The opening line, then the chosen questions numbered from 1, one a line. '' when none is chosen.
 * A question that still holds a stand-in for a name is left out: the client could not answer it. */
export const clientQuestionText = (questions: readonly ClientQuestion[], chosen: readonly string[], opening: string): string => {
  const picked = new Set(chosen)
  const lines = questions.filter((one) => picked.has(one.id) && !holdsStandIn(one.text))
    .map((one, index) => `${index + 1}. ${one.text}`)
  if (lines.length === 0) return ''
  const first = typeof opening === 'string' ? opening.trim() : ''
  return first === '' ? lines.join('\n') : `${first}\n\n${lines.join('\n')}`
}
