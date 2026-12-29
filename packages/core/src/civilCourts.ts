// The civil courts a suit is filed in, and the heading a suit's first page prints: BEFORE THE COURT OF, the court,
// and the court number when there is one. A chosen court is stored as a marked answer (`suit-court:<id>|<number>`),
// so every plain stored string is a court line typed before the choice and is printed exactly as typed.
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

/**
 * The heading a suit's first page prints for a court answer, or null when the answer is not one of the four civil
 * courts (a typed court line from an older draft stays as typed).
 */
export const suitCourtHeading = (answer: string, language: 'en' | 'hi'): string | null => {
  const parsed = parseSuitCourtAnswer(answer)
  if (parsed === null) return null
  const court = language === 'hi' ? parsed.court.hi : parsed.court.en
  if (parsed.number === '') {
    return language === 'hi'
      ? `${court} के न्यायालय के समक्ष` // translator: check
      : `BEFORE THE COURT OF ${court}`
  }
  return language === 'hi'
    ? `${court}, कोर्ट नंबर ${parsed.number} के न्यायालय के समक्ष` // translator: check
    : `BEFORE THE COURT OF ${court}, Court No. ${parsed.number}`
}
