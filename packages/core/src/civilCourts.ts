// The civil courts a suit is filed in, and the heading a suit's first page prints: BEFORE THE COURT OF, the court,
// and the court number when there is one. Stored as the English court name, with an optional ', Court No. <n>' after
// it; any other typed court line (a draft made before this) is left to the cause title builder as it stands.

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

const COURT_NUMBER = /^(.+?),\s*court\s+no\.?\s*(.+)$/i

/** The court of a stored answer: a chosen civil court name and the court number typed after it, if any. */
export const parseSuitCourtAnswer = (answer: string): { court: CivilCourt; number: string } | null => {
  const text = answer.trim()
  if (text === '') return null
  const numbered = COURT_NUMBER.exec(text)
  const name = (numbered === null ? text : numbered[1] ?? '').trim()
  const found = CIVIL_COURTS.find((court) => court.id === name || court.en === name)
  if (found === undefined) return null
  return { court: found, number: numbered === null ? '' : (numbered[2] ?? '').trim() }
}

/** The stored answer for a chosen civil court and its court number when there is one. */
export const formatSuitCourtAnswer = (courtId: string, number: string): string => {
  const found = CIVIL_COURTS.find((court) => court.id === courtId || court.en === courtId)
  if (found === undefined) return ''
  const n = number.trim()
  return n === '' ? found.en : `${found.en}, Court No. ${n}`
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
