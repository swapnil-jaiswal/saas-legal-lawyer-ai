// The civil courts a suit is filed in, and the heading a suit's first page prints: BEFORE THE COURT OF in English,
// the court, its place or district and court number between the Hindi court heading words, and the court number when
// there is one. A chosen court is stored as a marked answer (`suit-court:<id>|<number>|<place>`), so every plain
// stored string is an older typed court line, read for a known court name and otherwise printed under the same
// heading words, never as the bare line alone.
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

/** A plain stored court name that is exactly one of the four civil courts, matched to that court and no number;
 * null for any other plain line, so an older typed line that names no listed court stays as typed. */
export const plainSuitCourtName = (answer: string): { court: CivilCourt; number: string; place: string } | null => {
  const text = answer.trim()
  const found = CIVIL_COURTS.find((court) => text === court.en || text === court.hi)
  return found === undefined ? null : { court: found, number: '', place: '' }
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
      const numbered = /^(?:(.*?),\s*)?(?:court\s+no\.?\s*|कोर्ट\s+नंबर\s*)(.+)$/iu.exec(rest)
      return numbered === null
        ? { court, rest, number: '' }
        : { court, rest: (numbered[1] ?? '').trim(), number: (numbered[2] ?? '').trim() }
    }
  }
  return null
}

// A typed line that already begins with a heading word, or holds the word court (in any case) or न्यायालय anywhere,
// is printed as typed: the
// heading words are never put before a line that names a court already.
const HEADING_START = /^(?:in\s+the\b|before\b|court\b|न्यायालय)/iu
const COURT_WORD = /(?:^|[^A-Za-z])court(?![A-Za-z])|न्यायालय/iu

/**
 * The heading a suit's first page prints for a court answer. A chosen court prints its own heading in the draft's
 * language, with its place or district beside it; a typed line that names one of the four courts gets the same
 * heading, and any other line is printed under the heading words rather than as the bare line alone. An empty answer
 * returns null.
 */
export const suitCourtHeading = (answer: string, language: 'en' | 'hi', newLayout = false): string | null => {
  const parsed = parseSuitCourtAnswer(answer)
  if (parsed !== null) return headingOf(parsed.court, parsed.place.trim(), parsed.number.trim(), language)
  const text = answer.trim()
  if (text === '') return null
  // An old draft prints a typed line exactly as typed, as on 50aecd18; heading words are put before a typed court only
  // in a new draft, and only when the line carries no heading word or COURT / न्यायालय of its own.
  if (!newLayout) return text
  // A leftover placeholder token ({{ court }}) is not a typed line naming a court: the heading words still go
  // before it, so the check reads the placeholder in the heading the builder prints.
  const typed = text.replace(/\{\{[^{}]*\}\}/g, ' ')
  if (HEADING_START.test(typed)) return text
  const legacy = legacyCourt(text)
  // A listed court name typed with a court number ("District Judge, Court No. 3") holds the word COURT in its
  // number label, not in a court name of its own: it still takes the heading words and the cleaned number.
  if (legacy !== null && (legacy.number !== '' || !COURT_WORD.test(typed))) {
    return headingOf(legacy.court, legacy.rest, legacy.number, language)
  }
  if (COURT_WORD.test(typed)) return text
  if (legacy !== null) return headingOf(legacy.court, legacy.rest, legacy.number, language)
  return language === 'hi'
    ? `${text} के न्यायालय के समक्ष` // translator: check
    : `BEFORE THE COURT OF ${text}`
}
