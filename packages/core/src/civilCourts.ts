// The civil courts a suit is filed in, and the heading a suit's first page prints: BEFORE THE COURT OF, the court,
// its place or district and the court number when there is one. A chosen court is stored as a marked answer
// (`suit-court:<id>|<number>|<place>`), so every plain stored string is a court line typed before the choice and is
// printed exactly as typed.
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
  { id: 'judge_small_causes_court', en: 'Judge, Small Causes Court',
    hi: 'जज, लघुवाद न्यायालय' }, // translator: check
  { id: 'family_court', en: 'Family Court',
    hi: 'परिवार न्यायालय' }, // translator: check
]

/** The court of a stored answer: a chosen civil court name, the court number and the place or district typed after
 * it, if any. Only a marked answer is a choice; any plain stored string is a legacy typed line and returns null. */
export const parseSuitCourtAnswer = (answer: string): { court: CivilCourt; number: string; place: string } | null => {
  if (!answer.startsWith(SUIT_COURT_MARKER)) return null
  const rest = answer.slice(SUIT_COURT_MARKER.length)
  const parts = rest.split('|')
  const id = parts[0] ?? ''
  const number = parts[1] ?? ''
  const place = parts.slice(2).join('|')
  const found = CIVIL_COURTS.find((court) => court.id === id)
  if (found === undefined) return null
  return { court: found, number, place }
}

/** The stored answer for a chosen civil court, its court number and its place or district when there is one. The
 * number and place are stored exactly as typed; they are trimmed only when printed. */
export const formatSuitCourtAnswer = (courtId: string, number: string, place = ''): string => {
  const found = CIVIL_COURTS.find((court) => court.id === courtId || court.en === courtId)
  if (found === undefined) return ''
  const tail = place === '' ? (number === '' ? '' : `|${number}`) : `|${number}|${place}`
  return `${SUIT_COURT_MARKER}${found.id}${tail}`
}

/** The words of a stored court answer: a chosen court's English name, place and number, else the typed line
 * unchanged. */
export const suitCourtAnswerText = (answer: string): string => {
  const parsed = parseSuitCourtAnswer(answer)
  if (parsed === null) return answer
  const place = parsed.place.trim()
  const number = parsed.number.trim()
  const withPlace = place === '' ? parsed.court.en : `${parsed.court.en}, ${place}`
  return number === '' ? withPlace : `${withPlace}, Court No. ${number}`
}

/**
 * The heading a suit's first page prints for a court answer, or null when the answer is not one of the listed
 * courts (a typed court line from an older draft stays as typed).
 */
export const suitCourtHeading = (answer: string, language: 'en' | 'hi'): string | null => {
  const parsed = parseSuitCourtAnswer(answer)
  if (parsed === null) return null
  const court = language === 'hi' ? parsed.court.hi : parsed.court.en
  const place = parsed.place.trim()
  const number = parsed.number.trim()
  const placed = place === '' ? court : `${court}, ${place}`
  if (number === '') {
    return language === 'hi'
      ? `${placed} के न्यायालय के समक्ष` // translator: check
      : `BEFORE THE COURT OF ${placed}`
  }
  return language === 'hi'
    ? `${placed}, कोर्ट नंबर ${number} के न्यायालय के समक्ष` // translator: check
    : `BEFORE THE COURT OF ${placed}, Court No. ${number}`
}
