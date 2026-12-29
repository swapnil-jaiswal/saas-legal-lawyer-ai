// The civil courts a suit is filed in, and the heading a suit's first page prints: BEFORE THE COURT OF in English,
// the court and number between the Hindi court heading words, and the court number when there is one. A chosen court
// is stored as a marked answer (`suit-court:<id>|<number>`); a plain stored string is an older typed court line, read
// for a known court name and otherwise printed under the same heading words, never as the bare line alone.
export const SUIT_COURT_MARKER = 'suit-court:'

export interface CivilCourt {
  id: string
  en: string
  hi: string
}

export const CIVIL_COURTS: readonly CivilCourt[] = [
  { id: 'civil_judge_senior_division', en: 'Civil Judge (Senior Division)',
    hi: 'सिविल जज (सीनियर डिवीजन)' }, // translator: check
  { id: 'civil_judge_junior_division', en: 'Civil Judge (Junior Division)',
    hi: 'सिविल जज (जूनियर डिवीजन)' }, // translator: check
  { id: 'additional_district_judge', en: 'Additional District Judge',
    hi: 'अपर जिला जज' }, // translator: check
  { id: 'district_judge', en: 'District Judge',
    hi: 'जिला जज' }, // translator: check
]

/** The court of a stored answer: a chosen civil court name and the court number typed after it, if any. Only a
 * marked answer is a choice; any plain stored string is a legacy typed line and returns null. */
export const parseSuitCourtAnswer = (answer: string): { court: CivilCourt; number: string } | null => {
  const text = answer.trim()
  if (!text.startsWith(SUIT_COURT_MARKER)) return null
  const rest = text.slice(SUIT_COURT_MARKER.length)
  const separator = rest.indexOf('|')
  const id = separator === -1 ? rest : rest.slice(0, separator)
  const number = separator === -1 ? '' : rest.slice(separator + 1).trim()
  const found = CIVIL_COURTS.find((court) => court.id === id)
  if (found === undefined) return null
  return { court: found, number }
}

/** A plain stored court name that is exactly one of the four civil courts, matched to that court and no number;
 * null for any other plain line, so an older typed line that names no listed court stays as typed. */
export const plainSuitCourtName = (answer: string): { court: CivilCourt; number: string } | null => {
  const text = answer.trim()
  const found = CIVIL_COURTS.find((court) => text === court.en || text === court.hi)
  return found === undefined ? null : { court: found, number: '' }
}

/** The stored answer for a chosen civil court and its court number when there is one. */
export const formatSuitCourtAnswer = (courtId: string, number: string): string => {
  const found = CIVIL_COURTS.find((court) => court.id === courtId || court.en === courtId)
  if (found === undefined) return ''
  const n = number.trim()
  return `${SUIT_COURT_MARKER}${found.id}${n === '' ? '' : `|${n}`}`
}

/** The words of a stored court answer: a chosen court's English name and number, else the typed line unchanged. */
export const suitCourtAnswerText = (answer: string): string => {
  const parsed = parseSuitCourtAnswer(answer)
  if (parsed === null) return answer
  return parsed.number === '' ? parsed.court.en : `${parsed.court.en}, Court No. ${parsed.number}`
}

const headingOf = (court: CivilCourt, rest: string, number: string, language: 'en' | 'hi'): string => {
  const name = language === 'hi' ? court.hi : court.en
  const tail = rest === '' ? '' : `, ${rest}`
  if (number === '') {
    return language === 'hi'
      ? `${name}${tail} के न्यायालय के समक्ष` // translator: check
      : `BEFORE THE COURT OF ${name}${tail}`
  }
  return language === 'hi'
    ? `${name}${tail}, कोर्ट नंबर ${number} के न्यायालय के समक्ष` // translator: check
    : `BEFORE THE COURT OF ${name}${tail}, Court No. ${number}`
}

// A typed line that starts with one of the four civil courts, with an optional court number or further words (a
// district or place) after it. Only the heading reads this; parseSuitCourtAnswer still reads marked choices alone.
const legacyCourt = (text: string): { court: CivilCourt; rest: string; number: string } | null => {
  for (const court of CIVIL_COURTS) {
    for (const name of [court.en, court.hi]) {
      if (text !== name && !text.startsWith(`${name},`)) continue
      const rest = text.slice(name.length).replace(/^,\s*/, '').trim()
      const numbered = /^(?:court\s+no\.?\s*|कोर्ट\s+नंबर\s*)(.+)$/iu.exec(rest)
      return numbered === null
        ? { court, rest, number: '' }
        : { court, rest: '', number: (numbered[1] ?? '').trim() }
    }
  }
  return null
}

const ALREADY_HEADING = /^(?:in\s+(?:the\s+)?court\s+of|before\s+the\s+court\s+of|court\s+of)\b/i
const ALREADY_HINDI_HEADING = /न्यायालय\s+के\s+समक्ष\s*$/

/**
 * The heading a suit's first page prints for a court answer. A chosen court prints its own heading in the draft's
 * language; a typed line that names one of the four courts gets the same heading, and any other line is printed under
 * the heading words rather than as the bare line alone. An empty answer returns null.
 */
export const suitCourtHeading = (answer: string, language: 'en' | 'hi'): string | null => {
  const parsed = parseSuitCourtAnswer(answer)
  if (parsed !== null) return headingOf(parsed.court, '', parsed.number, language)
  const text = answer.trim()
  if (text === '') return null
  if (ALREADY_HEADING.test(text) || ALREADY_HINDI_HEADING.test(text)) return text
  const legacy = legacyCourt(text)
  if (legacy !== null) return headingOf(legacy.court, legacy.rest, legacy.number, language)
  return language === 'hi'
    ? `${text} के न्यायालय के समक्ष` // translator: check
    : `BEFORE THE COURT OF ${text}`
}
