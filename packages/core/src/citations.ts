export { compareQuotation } from './quotation';
import type { IsoDate, IsoDateTime } from './types';
// Four separate checks, never folded into one status. A service error is lookup_failed, never not_found.
// not_checked: the look-up has not run for this citation yet. It is never shown as found.
export type IdentityCheck = 'found' | 'details_differ' | 'not_found' | 'lookup_failed' | 'not_checked';
export type QuotationCheck = 'exact' | 'differs' | 'not_checked' | 'not_applicable';   // not_applicable: no quotation
export type SupportCheck = 'supported' | 'unsupported' | 'unclear' | 'not_checked';
export type LaterTreatmentCheck = 'not_checked';   // the app never checks later treatment
export interface CitationChecks { identity: IdentityCheck; quotation: QuotationCheck; support: SupportCheck; laterTreatment: LaterTreatmentCheck }
export interface Authority { id: string; ikDocId: string; title: string; citation: string; court: string; date: IsoDate | null; fetchedAt: IsoDateTime }
// A citation pattern found in text. It does not say which authority it is; resolveAuthorities does that.
export interface CitationMatch { text: string; start: number; end: number }
export interface ResolvedCitation { match: CitationMatch; authorityId: string | null }   // null: not on the list
// The advocate's confirmation of one proposition and passage pair in one paragraph. It holds no citation text. It
// lapses when paragraphHash, propositionHash or passageHash no longer equals the stored one, or when ikDocId no longer
// equals the ikDocId of the authority with that authorityId. Hashes are SHA-256, hex, of NFC text with runs of whitespace made one
// space and trimmed. paragraphHash is taken over the paragraph text before paragraph numbers are put in (the
// unnumbered source text, as given to numberParagraphs); propositionHash is taken over the same unnumbered source
// form. In the paragraph and in the proposition a cross-reference is
// hashed by the stable id of the paragraph it points to, never by its displayed number or that paragraph's text.
// So renumbering alone never lapses a confirmation, and pointing a reference at another paragraph does.
// propositionHash: the sentence or span stating the proposition; passageHash: the matched passage of the authority.
export interface CitationConfirmation { key: string; passageId: string; paragraphId: string; authorityId: string; ikDocId: string; confirmedAt: IsoDateTime;
  paragraphHash: string; propositionHash: string; passageHash: string }

// ---- private scanning helpers -------------------------------------------------
// A span of the source text. Offsets index into the string that was searched.
interface RawSpan { start: number; end: number }

// Spaces inside one citation: a space, a tab, a no-break space, or any other space a word processor writes (an en
// space, a thin space, a narrow no-break space, an ideographic space). Never a line break, so a run broken across
// two lines is prose, not a citation, and no source can match across a paragraph break.
const SPACE = '[ \\t\\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000]'

// A dash an advocate or a word processor writes where a hyphen belongs: a neutral citation's bench part is joined by
// one, and normalizeCitation reads all of these as a plain hyphen.
const DASH = '[\\-\\u2010-\\u2015\\u2212\\u2043]'

const YEAR_TOKEN = '(?:19|20)\\d{2}'

// The digits of one part of a citation: a volume, a page or an online number. An online report's number may run past
// four digits, and six are common, so the cap is six; a part is a whole number, never the start of a longer one.
const PART_NUMBER = '\\d{1,6}'

// A reporter abbreviation or a court token. It must start with a capital, which is what keeps prose words out.
const REPORTER_ABB = '[A-Z][A-Za-z.&]{0,11}'

// A gap inside a reporter's name: a full stop, a run of spaces, a full stop and spaces, or nothing at all. An advocate
// types 'एस.सी.', 'एस. सी.', 'एस सी' and 'एससी' for one report and reads them alike. A line break is never a gap, so a
// name broken across two lines is prose.
const HINDI_NAME_GAP = '(?:[.]' + SPACE + '*|' + SPACE + '+)?'
const hindiName = (...letters: string[]): string => letters.join(HINDI_NAME_GAP)

// A reporter's name as Hindi types it and the report it names. The list runs longest name first, so 'एस.सी.सी.' is
// never read as 'एस.सी.' and a stray 'सी.'. The key is the name with its dots and spaces taken out, the key a Latin
// token gets too, so 'ए.आई.आर.', 'ए आई आर' and 'एआईआर' are one name.
const HINDI_REPORTERS: readonly (readonly [string, string, string])[] = [
  ['सीआरआईएलजे', 'Cri LJ', hindiName('सी', 'आर', 'आई', 'एल', 'जे')],
  ['एससीसी', 'SCC', hindiName('एस', 'सी', 'सी')],
  ['एससीआर', 'SCR', hindiName('एस', 'सी', 'आर')],
  ['एआईआर', 'AIR', hindiName('ए', 'आई', 'आर')],
  ['आईएलआर', 'ILR', hindiName('आई', 'एल', 'आर')],
  ['एससी', 'SC', hindiName('एस', 'सी')],
]
// The trailing stop is optional too: 'एस.सी.सी. 912' ends its name with a dot that belongs to the name, not to prose.
const HINDI_REPORTER_ABB = '(?:' + HINDI_REPORTERS.map(([, , pattern]) => pattern).join('|') + ')\\.?'

// A bracketed part inside a citation: (Cri), (L&S), (Civ) or (3). Short, letters, digits or one ampersand only,
// so a parenthetical phrase of prose is never swallowed into a citation.
const BRACKET_PART = '\\(' + SPACE + '*[A-Za-z0-9&]{1,4}' + SPACE + '*\\)'

// A year, bare or in round or square brackets, with or without a space inside them or after them. A bare year may
// not be the leading digits of a longer number, and it may not stand before another year: "Civil Appeal No. 5 of 2031
// (2031) 4 ..." holds the year of a case number and then a citation of its own.
const YEAR_PART = '(?:[\\[(]' + SPACE + '*' + YEAR_TOKEN + SPACE + '*[\\])]|' + YEAR_TOKEN + '(?![\\d])(?!' + SPACE + '*[\\[(]?'
  + SPACE + '*' + YEAR_TOKEN + '(?![\\d])))'

// An optional volume: a bare number or a bracketed one, with or without a space after the closing bracket of the
// year, as in a year in round brackets written straight against its volume.
const VOLUME_PART = '(?:' + SPACE + '*\\(' + SPACE + '*' + PART_NUMBER + SPACE + '*\\)|' + SPACE + '*' + PART_NUMBER + '(?![\\d]))?'

// A run of reporter tokens and bracketed parts, at least one, so a bare year is never a citation. It is not greedy:
// it stops at the shortest form that puts a page after the run, so a capitalised word after the citation is never
// swallowed into it. A reporter's name may be Latin or Devanagari, so a citation whose parts stand in either script
// is read as one run and one span.
const REPORTER_RUN = '(?:(?:' + SPACE + '+' + REPORTER_ABB + ')|(?:' + SPACE + '*' + BRACKET_PART + ')|(?:'
  + SPACE + '+' + HINDI_REPORTER_ABB + ')){1,5}?'

// The page, with an optional trailing lettered part such as a short capitalised abbreviation in brackets. A numeric
// part may not follow the page, so the year of the next citation is never swallowed into this one.
// The page is a whole number: never the start of a lettered part ("3B") or an ordinal ("45th").
const PAGE_PART = SPACE + '+' + PART_NUMBER + '(?![\\dA-Za-z])' + '(?:' + SPACE + '*\\(' + SPACE + '*[A-Za-z&]{1,4}' + SPACE + '*\\))?'

// The fixed court codes that do not end in HC. The Delhi code DHC and the Kerala code KER are confirmed forms; the
// Rajasthan codes RJ-JD and RJ-JP are unverified: their spelling stays on this list until a source confirms it.
const NEUTRAL_EXTRA_CODES: readonly string[] = ['DHC', 'KER', 'RJ-JD', 'RJ-JP']
const NEUTRAL_COURT_CODES = '(?:INSC|[A-Z]{1,6}HC|' + NEUTRAL_EXTRA_CODES.join('|') + ')'

// Year first: a year in round or square brackets or bare, an optional volume, reporter tokens with any bracketed part,
// then a page. This covers a reporter with no volume, a dotted reporter, a Supp form and an online reporter.
// A year that ends a case number (123/2031) or a date (12.03.2031) starts no citation; one after an opening bracket may,
// because a whole citation is often set in brackets.
const YEAR_FIRST_SOURCE = ['(?<![\\w/])(?<!\\d[.-])', YEAR_PART, VOLUME_PART, REPORTER_RUN, PAGE_PART].join('')

// Reporter first: AIR (also its online series) and ILR, plain or dotted (A.I.R., A. I. R.; never bare letters, which a plan or a table may hold), each with a year, an optional volume, reporter tokens and a page, so an ILR report
// with a volume and a court abbreviation is taken whole.
const REPORTER_FIRST_SOURCE = ['(?<![\\w/])(?:(?:AIR|A\\.' + SPACE + '?I\\.' + SPACE + '?R\\.?)(?:' + SPACE + '?ONLINE)?|ILR|I\\.' + SPACE + '?L\\.' + SPACE + '?R\\.?)(?![A-Za-z])', SPACE + '*-*', YEAR_PART, VOLUME_PART, REPORTER_RUN, PAGE_PART].join('')

// A Manupatra id: the word MANU followed by three or four slash-separated parts.
// The name of a report is no part of the id: with a slash before it, it begins the next citation, as an opening bracket does.
const MANU_NEXT = '\\/' + SPACE + '*(?:[(\\[]|(?:AIR|ILR|SCC|SCR|ACJ|ADJ|ARC|AWC|RD|MANU)(?![A-Za-z0-9])|[AI]\\.)'
const MANU_SOURCE = '(?<![\\w/])MANU\\/[A-Za-z]{1,8}(?:(?!' + MANU_NEXT + ')\\/[A-Za-z0-9]{1,8}){1,4}(?:(?![\\w/])|(?=' + MANU_NEXT + '))'

// ---- Hindi -------------------------------------------------------------------------------------------------------
// A Devanagari letter is not a word character, so `\b` finds no edge beside one: the edges of a Hindi citation are
// stated with the Devanagari block and the word class instead. A slash counts as part of the word, as it does for a
// Latin citation, so 'FIR/(2031) 4 एस.सी.सी. 912' starts no citation.
const HINDI_EDGE_BEFORE = '(?<![\\w/\\u0900-\\u097F])'

// Year first in Hindi: (2031) 4 एस.सी.सी. 912, and the same with Devanagari digits, which are read as Arabic digits
// before this runs.
const HINDI_YEAR_FIRST_SOURCE = [HINDI_EDGE_BEFORE, '(?<!\\d[.-])', YEAR_PART, VOLUME_PART, REPORTER_RUN,
  PAGE_PART].join('')

// Reporter first in Hindi: ए.आई.आर. 1987 एस.सी. 123, where the court is named in Hindi too, and आई.एल.आर. with a
// court abbreviation after its year. The opener is the same name the list holds, so its letters may be spaced and
// dotted as they may anywhere else.
const hindiReporterName = (latin: string): string => HINDI_REPORTERS.find(([, name]) => name === latin)?.[2] ?? ''
const HINDI_REPORTER_FIRST_SOURCE = [HINDI_EDGE_BEFORE,
  '(?:' + hindiReporterName('AIR') + '|' + hindiReporterName('ILR') + ')\\.?', SPACE + '*-*',
  YEAR_PART, VOLUME_PART, REPORTER_RUN, PAGE_PART].join('')

// A neutral citation: a known court code and a number, separated by a colon or a slash, with an optional bench part.
// The code is INSC, a High Court code such as AHC or BHC written as letters ending in HC, or one of the fixed codes
// below that do not end in HC. White space of any kind may stand around a separator or the hyphen of a bench part,
// because a word processor puts it there ("2031 : DHC : 1234"), and the bench part may be joined by a colon or a slash
// instead of a hyphen ("2031:AHC:LKO:1234", "2031/DHC/1234"). A file number such as 2098:GST:42 carries no court code
// and a date such as 2031/12/05 has digits where the code belongs, so both stay where they are.
const NEUTRAL_GAP = SPACE + '*'
const NEUTRAL_SEP = '[:/]'
// A bench code such as DB, LKO or DB2 carries at least one letter. A bare number after the case number is prose
// (such as a dash and five weeks), never a bench part.
const BENCH_CODE = '(?=[A-Z0-9]{0,5}[A-Z])[A-Z0-9]{1,6}'
const NEUTRAL_BENCH = NEUTRAL_GAP + '(?:' + DASH + '|' + NEUTRAL_SEP + ')' + NEUTRAL_GAP + BENCH_CODE
// A bench part may also follow the number (the Allahabad High Court writes its neutral citations so). It is a
// whole token, never the start of a longer word.
// The name of a law report there begins the next citation.
const NEUTRAL_TRAILING_BENCH = NEUTRAL_GAP + '(?:' + DASH + '|' + NEUTRAL_SEP + ')' + NEUTRAL_GAP
  + '(?!(?:AIR|ILR|SCC|SCR|ACJ|ADJ|ARC|AWC|RD|MANU)(?![A-Za-z0-9])|[AI]\\.)' + BENCH_CODE + '(?![A-Za-z0-9])'
// A slash directly before the year may belong to the citation's own separator chain (a date, a letter number, a
// URL path), so a slash-form neutral citation is refused after a slash, as a date such as 2033/12/05 is refused.
// A colon-form neutral citation cannot be part of such a chain, so one written straight after a slash
// ("2033:DHC:1234/2034:BHC:5678", "AIR/2033:DHC:12") is still found.
const NEUTRAL_START = '(?:(?<![\\w:])(?=' + YEAR_TOKEN + NEUTRAL_GAP + ':)|(?<![\\w:/])(?=' + YEAR_TOKEN + NEUTRAL_GAP + '/))'
const NEUTRAL_SOURCE = NEUTRAL_START + YEAR_TOKEN + NEUTRAL_GAP + NEUTRAL_SEP + NEUTRAL_GAP
  + NEUTRAL_COURT_CODES + '(?:' + NEUTRAL_BENCH + ')?' + NEUTRAL_GAP + NEUTRAL_SEP + NEUTRAL_GAP + '\\d{1,8}(?![\\d])'
  + '(?:' + NEUTRAL_TRAILING_BENCH + ')?'
// The same neutral citation in one canonical spelling: no spaces round the separators, a hyphen before a bench part,
// and capital letters in the court and bench codes.
const NEUTRAL_CANONICAL = new RegExp(
  NEUTRAL_START + '(' + YEAR_TOKEN + ')' + NEUTRAL_GAP + NEUTRAL_SEP + NEUTRAL_GAP
  + '(' + NEUTRAL_COURT_CODES + ')'
  + '(?:' + NEUTRAL_GAP + '(' + DASH + '|' + NEUTRAL_SEP + ')' + NEUTRAL_GAP + '(' + BENCH_CODE + '))?'
  + NEUTRAL_GAP + NEUTRAL_SEP + NEUTRAL_GAP + '(\\d{1,8})'
  + '(?:' + NEUTRAL_GAP + '(' + DASH + '|' + NEUTRAL_SEP + ')' + NEUTRAL_GAP + '(' + BENCH_CODE + '))?'
  + '(?![\\d])', 'gi')

// ---- punctuated spellings ------------------------------------------------------
// Spellings lawyers type with a comma or a colon inside a citation. They are read only in one closed shape, for the
// reports below, so ordinary text with the same signs is left alone. Every part and every gap is captured in turn, so
// that citationKey can take the signs out and leave the rest as it was written.
const PUNCT = SPACE + '*[,:]' + SPACE + '*'
const EDGE = '(?<![\\w/\\u0900-\\u097F])(?<!\\d[.-])'
// The year of an SCC or SCR stands in brackets here: with a bare one, "in 2019, 12 SCC 5" is no citation.
const BRACKET_YEAR = '([\\[(]' + SPACE + '*' + YEAR_TOKEN + SPACE + '*[\\])])'
const BARE_YEAR = '(' + YEAR_TOKEN + '(?!\\d))'
const PUNCT_REPORT = '((?:SCC|SCR|S\\.' + SPACE + '?C\\.' + SPACE + '?[CR]\\.?|' + hindiName('एस', 'सी', 'सी') + '\\.?|'
  + hindiName('एस', 'सी', 'आर') + '\\.?)(?![A-Za-z\\u0900-\\u097F])(?:' + SPACE + '*' + BRACKET_PART + ')?)'
// Before the page: spaces, a comma, or "p." or "page" in small letters (with a capital it is read as a report word
// already). After a comma alone, a number before a capital letter is the next citation's volume, or a date.
const PUNCT_PAGE_GAP = '((?:' + SPACE + '*,)?' + SPACE + '*(?:pp?\\.|p(?=' + SPACE + ')|page(?![a-z]))' + SPACE + '*|'
  + SPACE + '*,' + SPACE + '*(?!\\d+' + SPACE + '*[A-Z\\[(])|' + SPACE + '+)'
// Never the day of a date, nor a number that a comma carries on: "1,145" may be page 1145, or page 1 with the page the
// quotation stands on, and an amount has commas too.
const PUNCT_PAGE = '(?!\\d{1,2}[./-]\\d{1,2}[./-]\\d)(' + PART_NUMBER + '(?![\\dA-Za-z])(?!,\\d))'
// "SCC 12 of 2030" and "SCC 12/2030" number a Small Cause Court case, not a page.
const NOT_A_CASE_NUMBER = '(?!' + SPACE + '*(?:/|of' + SPACE + '+)' + YEAR_TOKEN + ')'
// Court letters after the page ("(SC)") stay outside, so that the key stays that of the plain citation.
// Groups: year, gap, volume, gap, report, gap, page.
const PUNCT_YEAR_FIRST_SOURCE = EDGE + BRACKET_YEAR + '(?:(' + PUNCT + '|' + SPACE + '*)(\\(' + SPACE + '*\\d{1,3}' + SPACE
  + '*\\)|\\d{1,3}(?!\\d)))?(' + PUNCT + '|' + SPACE + '+)' + PUNCT_REPORT + PUNCT_PAGE_GAP + PUNCT_PAGE + NOT_A_CASE_NUMBER

// AIR with its year and a court. Without the court, "AIR, 1987" is a radio station or an airline.
const PUNCT_AIR = '((?:AIR|A\\.' + SPACE + '?I\\.' + SPACE + '?R\\.?|' + hindiReporterName('AIR') + '\\.?)(?![A-Za-z\\u0900-\\u097F]))'
const PUNCT_COURT = '((?:SC|S\\.' + SPACE + '?C\\.?|All|Bom|Cal|Mad|Del|' + hindiReporterName('SC') + '\\.?)(?![A-Za-z\\u0900-\\u097F]))'
// Groups: AIR, gap, year, gap, court, gap, page.
const AIR_GAP = '(' + SPACE + '*,' + SPACE + '*|' + SPACE + '+)'
const PUNCT_AIR_SOURCE = EDGE + PUNCT_AIR + AIR_GAP + BARE_YEAR + AIR_GAP
  + PUNCT_COURT + PUNCT_PAGE_GAP + PUNCT_PAGE + NOT_A_CASE_NUMBER

const SIGN = /[,:p]/
// Text without the start of any of these reports holds no such spelling: most lines are done with after this look.
const MAY_BE_PUNCTUATED = /S\.?\s?C|A\.?\s?I|[\u0900-\u097F]/
// A comma before the page needs the volume too: a list of counts has commas as well.
const acceptsYearFirst = (match: RegExpExecArray): boolean => {
  const [, , , volume, , , pageGap = ''] = match
  return volume !== undefined || !pageGap.includes(',') || pageGap.includes('p')
}
// "On AIR, 2019 All 5 stations": straight after AIR a comma is read only before the Supreme Court.
const acceptsAir = (match: RegExpExecArray): boolean => {
  const [, , gap = '', , , court = ''] = match
  return !gap.includes(',') || !/^(?:All|Bom|Cal|Mad|Del)$/.test(court)
}

// The plain spelling of every punctuated citation in the text.
const unpunctuated = (text: string): string => !MAY_BE_PUNCTUATED.test(text) || !SIGN.test(text) ? text : [PUNCT_YEAR_FIRST_SOURCE, PUNCT_AIR_SOURCE].reduce((out, source) =>
  out.replace(new RegExp(source, 'g'), (...args: unknown[]) => {
    const match = args.slice(0, -2) as string[]
    // Parts stand at odd places and gaps at even ones.
    return match.slice(1).map((part = '', i) => {
      return i % 2 === 1 && SIGN.test(part) ? ' ' : part
    }).join('')
  }), text)

// A source whose match must still carry a known reporter token, and one that is a citation by its own shape alone.
// `punctuated` marks a shape that must also pass its own test, and never cuts into a citation the others found.
interface CitationSource { source: string; needsKnownReporter: boolean; punctuated?: (match: RegExpExecArray) => boolean }
const CITATION_SOURCES: readonly CitationSource[] = [
  { source: YEAR_FIRST_SOURCE, needsKnownReporter: true },
  { source: REPORTER_FIRST_SOURCE, needsKnownReporter: true },
  { source: HINDI_YEAR_FIRST_SOURCE, needsKnownReporter: true },
  { source: HINDI_REPORTER_FIRST_SOURCE, needsKnownReporter: true },
  { source: MANU_SOURCE, needsKnownReporter: false },
  { source: NEUTRAL_SOURCE, needsKnownReporter: false },
  { source: PUNCT_YEAR_FIRST_SOURCE, needsKnownReporter: false, punctuated: acceptsYearFirst },
  { source: PUNCT_AIR_SOURCE, needsKnownReporter: false, punctuated: acceptsAir },
]
// Compiled once, for this is asked of every line of a draft: `anywhere` looks through a text, `at` at one place in it.
// Each reader sets lastIndex before its first look.
const CITATION_KINDS = CITATION_SOURCES.map((kind) => ({ ...kind, anywhere: new RegExp(kind.source, 'g'), at: new RegExp(kind.source, 'y') }))

// The reporters and court codes a citation may carry, in three classes.
// CERTAIN: an abbreviation or court code that is never an ordinary word, so it counts beside a bare, a round- or a
// square-bracketed year.
const CERTAIN_TOKENS: readonly string[] = [
  'SCC', 'SCC OnLine', 'SCR', 'AIR', 'AIRONLINE', 'ILR', 'INSC', 'Cri LJ', 'CrLJ', 'AWC', 'UPLBEC', 'ALL LR', 'LBESR',
  'ACJ', 'LiveLaw',
]

// AMBIGUOUS: an abbreviation an advocate also uses for an ordinary thing (ADJ the Additional District Judge, ITR an
// income tax return, GSTR a goods and services tax return, RD a revenue deposit, CTC a certified true copy). It counts
// only where the text is shaped like a citation: a round- or square-bracketed year directly before it, or a volume in
// round brackets after a bare year. Never after a bare year alone ("2019 ADJ Court No. 3").
const AMBIGUOUS_TOKENS: readonly string[] = [
  'JT', 'SCALE', 'ADJ', 'ALJ', 'LCD', 'RD', 'ITR', 'GSTR', 'STC', 'ELT', 'LLJ', 'LLR', 'FLR', 'SLR', 'SCT', 'RCR',
  'MLJ', 'KLT', 'BomCR', 'DLT', 'CLT', 'GLR', 'PLR', 'Lab IC', 'CompCas', 'ESC', 'JIC', 'UPTC', 'PLJR', 'BLJR', 'DRJ',
  'KarLJ', 'MPLJ', 'MhLJ', 'CTC', 'ALD', 'ALT', 'SCJ', 'SCW', 'ACC', 'ACR', 'ARC',
]

// Supp counts only beside another token on one of the two lists ("Supp forms with one of these"), so a lone "Supp" is
// left alone. FIR, PW, DW, CW, SLP, GST, CBI, PIL, IPC, BNS, CrPC, CS, OS, WP, UP, PS and "No." are on neither list
// and never will be.
export const REPORTER_TOKENS: readonly string[] = [...CERTAIN_TOKENS, ...AMBIGUOUS_TOKENS, 'Supp']

// A token with its dots and spaces taken out, in capitals: "S.C.R." and "S. C. R." are both SCR, and "SCC OnLine",
// "SCC ONLINE" are one key. Supp is deliberately absent: it is accepted only beside another token.
const tokenKey = (words: string): string => words.replace(/[.\s]/g, '').toUpperCase()
const keysOf = (tokens: readonly string[]): ReadonlySet<string> => new Set(tokens.map(tokenKey))
const CERTAIN_KEYS: ReadonlySet<string> = keysOf(CERTAIN_TOKENS)
const AMBIGUOUS_KEYS: ReadonlySet<string> = keysOf(AMBIGUOUS_TOKENS)
const TOKEN_KEYS: ReadonlySet<string> = new Set([...CERTAIN_KEYS, ...AMBIGUOUS_KEYS])

// A report named in Hindi is the same report, so its Hindi name is read as its Latin one whenever two citations are
// compared. The lookarounds keep a name from being folded out of the middle of a longer Hindi word.
const HINDI_FOLDS: readonly (readonly [RegExp, string])[] = HINDI_REPORTERS.map(([, latin, pattern]) =>
  [new RegExp(`(?<![\\u0900-\\u097F])${pattern}\\.?(?![\\u0900-\\u097F])`, 'g'), latin] as const)

const foldHindiReporters = (text: string): string =>
  HINDI_FOLDS.reduce((out, [pattern, latin]) => out.replace(pattern, latin), text)

// True when the run holds a token from the given set in any dotted or spaced spelling. Only a window that carries a
// capital is read, so a lower-case word of prose never counts. Windows run to five words, which covers a fully dotted
// "S.C.C. OnLine".
const hasTokenIn = (run: string, keys: ReadonlySet<string>): boolean => {
  if (typeof run !== 'string' || run.length === 0) return false
  const words = run.split(/(?=[(])|[ \t\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]+/).filter((word) => word.length > 0)
  for (let i = 0; i < words.length; i += 1) {
    let joined = ''
    let raw = ''
    for (let n = 0; n < 5 && i + n < words.length; n += 1) {
      const word = words[i + n] as string
      joined += tokenKey(word)
      raw += word
      // A capital proves a Latin token; a Devanagari letter proves a Hindi name, which carries no capital.
      if (/[A-Z]|\p{Script=Devanagari}/u.test(raw) && keys.has(joined)) return true
    }
  }
  return false
}

// True when the run holds a known reporter or court token in any dotted or spaced spelling.
export const hasReporterToken = (run: string): boolean => hasTokenIn(run, TOKEN_KEYS)
// A report named in Hindi counts beside a year, the way a certain Latin token does, except a name Hindi also uses
// for an ordinary thing: एससी is the Scheduled Caste, as SC is in English. That one is no token at all, so it counts
// only where the English SC counts, inside a citation opened by a certain report. The Hindi names are kept out of
// REPORTER_TOKENS, which names the reporters as a Latin draft writes them.
const HINDI_ORDINARY_KEYS: ReadonlySet<string> = keysOf(['एससी'])
const HINDI_TOKEN_KEYS: ReadonlySet<string> =
  keysOf(HINDI_REPORTERS.map(([key]) => key).filter((key) => !HINDI_ORDINARY_KEYS.has(key)))
const hasCertainToken = (run: string): boolean => hasTokenIn(run, CERTAIN_KEYS) || hasTokenIn(run, HINDI_TOKEN_KEYS)
const hasAmbiguousToken = (run: string): boolean => hasTokenIn(run, AMBIGUOUS_KEYS)

// The run opened with a round- or a square-bracketed year.
const BRACKETED_YEAR_OPENER = /^[([]/
const bracketedYear = (run: string): boolean => BRACKETED_YEAR_OPENER.test(run)
// A volume in round brackets straight after the year, as the journal form writes it.
const bracketedVolumeAfterYear = (run: string): boolean => {
  const year = new RegExp('^' + YEAR_PART).exec(run)
  if (year === null) return false
  return new RegExp('^' + SPACE + '*\\(\\s*' + PART_NUMBER + '\\s*\\)').test(run.slice(year[0].length))
}

// The classic shape without a listed token: a round-bracketed year, a volume, and reporter words that are all in
// capitals of two to eight letters, dots allowed. A capitalised ordinary word ("(2024) 12 Form 10 applications") is
// not a reporter, and neither is a filing word in capitals.
const CAPS_REPORTER = '[A-Z][A-Z.]{1,7}'
const CLASSIC_SHAPE = new RegExp('^\\(' + SPACE + '*' + YEAR_TOKEN + SPACE + '*\\)' + SPACE + '*'
  + '(?:\\(' + SPACE + '*' + PART_NUMBER + SPACE + '*\\)|' + PART_NUMBER + ')'
  + '((' + SPACE + '+' + CAPS_REPORTER + '){1,5})' + PAGE_PART)
const FILING_WORDS: ReadonlySet<string> = new Set(['FIR', 'PW', 'DW', 'CW', 'SLP', 'GST', 'CBI', 'PIL', 'IPC', 'BNS', 'BNSS',
  'CRPC', 'CPC', 'CS', 'OS', 'WP', 'CA', 'UP', 'PS', 'NO', 'RS', 'AM', 'PM', 'SDM', 'DM', 'CRL', 'CC', 'ST', 'SC', 'HC',
  'FORM', 'RULE', 'SEC', 'SECT', 'ANN', 'ANX', 'EXH', 'MEMO', 'DIR', 'SR', 'VOL', 'PART', 'TDS', 'CGST', 'SGST', 'IGST',
  'NDPS', 'POCSO', 'MACT', 'RTI', 'NIA'])

const isClassicCapsShape = (run: string): boolean => {
  const words = CLASSIC_SHAPE.exec(run)?.[1]
  if (words === undefined) return false
  return words.split(/[ \t\u00A0]+/).filter((word) => word !== '').every((word) => !FILING_WORDS.has(tokenKey(word)))
}

// The volume that opens a run, captured: the number between the year and the reporter, bare or in round brackets.
const VOLUME_BODY = '(' + SPACE + '*\\(' + SPACE + '*' + PART_NUMBER + SPACE + '*\\)|' + SPACE + '*' + PART_NUMBER + '(?![\\d]))'

// The opening of a run, read the way the pattern reads it: the year, then the volume if there is one, then the
// reporter words. Nothing here decides anything; it only lets a rule ask what the run itself says.
const RUN_OPENING = new RegExp('^' + YEAR_PART + '(?:' + VOLUME_BODY + ')?'
  + '((?:' + SPACE + '*' + BRACKET_PART + '|' + SPACE + '+' + REPORTER_ABB + ')*)')

/** The volume and the reporter words a run opens with, as the pattern split them. */
const openingOf = (run: string): { volume: string | null; reporter: string } => {
  const opening = RUN_OPENING.exec(run)
  return opening === null ? { volume: null, reporter: '' } : { volume: opening[1] ?? null, reporter: opening[2] ?? '' }
}

// "For the assessment year (2025) ITR 3 was filed" names a tax return, so a run with no volume that ends in one of
// the numbers a return form carries is no citation, whether its own words say ITR ("ITR 2", "ITR 7") or the words
// before it call the year a tax year. A report names its volume, and a volume silences those words ("(2025) 3 ITR 2").
// The words before may decide that a bare year is a tax year; they never decide that a reporter with a number after
// it is not a citation, so "For the assessment year (2031) ITR 777" is still the report it looks like.
const TAX_YEAR_BEFORE = /(?:\b(?:assessment|financial|accounting|previous|tax)\s+years?|\b[AF]\.?\s?Y\.?)\s*[:,-]?\s*$/iu
const ITR_KEYS: ReadonlySet<string> = keysOf(['ITR'])
const RETURN_FORM = new RegExp(SPACE + '[1-7]$')

// ए आई आर typed as three words, with dots or without, is also the radio: "2026 ए आई आर 10 से 12 बजे तक" is a broadcast. With a bare year before it,
// no volume and only a number after it, it is no citation.
const RADIO_HOUR = new RegExp('^' + YEAR_TOKEN + SPACE + '+ए[.]?' + SPACE + '+आई[.]?' + SPACE + '+आर[.]?' + SPACE + '+' + PART_NUMBER + '$')

const isCitationRun = (run: string, before: string): boolean => {
  if (RADIO_HOUR.test(run.trim())) return false
  if (hasCertainToken(run)) return true
  if (hasAmbiguousToken(run)) {
    const opening = openingOf(run)
    if (opening.volume === null) {
      // A run that ends in a number a return form carries is that form when its own words say ITR or the words before
      // call the year a tax year. Any other number is a report that lost its volume, so it is still named to the
      // advocate: the words before never hide a reporter.
      const formNumber = RETURN_FORM.test(run)
      if (formNumber && (hasTokenIn(opening.reporter, ITR_KEYS) || TAX_YEAR_BEFORE.test(before.slice(-40)))) return false
    }
    return bracketedYear(run) || bracketedVolumeAfterYear(run)
  }
  return isClassicCapsShape(run)
}


const overlapsAny = (span: RawSpan, others: RawSpan[]): boolean =>
  others.some((other) => span.start < other.end && other.start < span.end)

// The next index after the character at index, moving over a whole code point so a surrogate pair is never split.
const nextChar = (text: string, index: number): number =>
  (text.codePointAt(index) ?? 0) > 0xFFFF ? index + 2 : index + 1

// Where a marker stops: at its closing braces, at a lone closing brace, or at anything that cannot be in one.
// Stopping at a lone brace keeps a damaged marker from swallowing the sound marker that follows it.
const markerEnd = (text: string, from: number): number => {
  for (let i = from; i < text.length; i = nextChar(text, i)) {
    const char = text.charAt(i)
    if (char === '{') return i
    if (char === '}') return text.charAt(i + 1) === '}' ? i + 2 : i + 1
    if (char === '\n' || char === '\r') return i
  }
  return text.length
}

// Every {{cite:...}} region, well formed or not, so that a marker is never read as prose.
const markerSpans = (text: string): RawSpan[] => {
  const spans: RawSpan[] = []
  const opener = /\{\{\s*cite\s*:/gi
  let match: RegExpExecArray | null = opener.exec(text)
  while (match !== null) {
    const end = markerEnd(text, match.index + match[0].length)
    spans.push({ start: match.index, end })
    opener.lastIndex = Math.max(end, match.index + match[0].length)
    match = opener.exec(text)
  }
  return spans
}

const mergeSpans = (spans: RawSpan[]): RawSpan[] => {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end)
  const merged: RawSpan[] = []
  for (const span of sorted) {
    const last = merged[merged.length - 1]
    if (last !== undefined && span.start < last.end) {
      if (span.end > last.end) last.end = span.end
      continue
    }
    merged.push({ start: span.start, end: span.end })
  }
  return merged
}

const isSpan = (value: unknown): value is RawSpan =>
  typeof value === 'object' && value !== null &&
  Number.isInteger((value as RawSpan).start) && Number.isInteger((value as RawSpan).end) &&
  (value as RawSpan).start >= 0 && (value as RawSpan).end >= (value as RawSpan).start

const isAuthority = (value: unknown): value is Authority => {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<Authority>
  return typeof candidate.id === 'string' && typeof candidate.citation === 'string'
}

const authorityList = (list: Authority[]): Authority[] => (Array.isArray(list) ? list.filter(isAuthority) : [])

const wholeWordAt = (haystack: string, needle: string): boolean => {
  if (needle.length === 0) return false
  let from = haystack.indexOf(needle)
  while (from !== -1) {
    const before = from === 0 ? '' : haystack.charAt(from - 1)
    const after = haystack.charAt(from + needle.length)
    const boundedBefore = before === '' || !/[A-Za-z0-9]/.test(before)
    const boundedAfter = after === '' || !/[A-Za-z0-9]/.test(after)
    if (boundedBefore && boundedAfter) return true
    from = haystack.indexOf(needle, nextChar(haystack, from))
  }
  return false
}

// ---- findCitations -----------------------------------------------------------

// The same text with every full-width sign and every Devanagari digit as its plain form. One character stands for one
// character, so a place found in the plain text is the same place in the text itself.
const plainDigits = (text: string): string => text
  .replace(/[\uFF01-\uFF5E]/g, (sign) => String.fromCharCode(sign.charCodeAt(0) - 0xFEE0))
  .replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))

// A slash before a report belongs to a file number or a path, so no citation starts there by itself. The one exception
// is a slash straight after a citation, where lawyers write the next report of the same judgment ("citation/AIR ..."),
// and so on from report to report. The text after that slash is read on its own, as if it stood at the start of a line.
// The citation before the slash may stand in brackets.
const PARALLEL_SLASH = new RegExp(NEUTRAL_GAP + '[)\\]]?' + NEUTRAL_GAP + '/' + NEUTRAL_GAP, 'y')
/** No citation is longer than this, so only so much of the text after a slash is read. */
const PARALLEL_MAX = 200
const withParallels = (text: string, found: readonly RawSpan[], skip: readonly RawSpan[]): RawSpan[] => {
  const all = mergeSpans([...found])
  const known = new Set(all.map((span) => span.start))
  // Each new span is looked behind too, so a chain of reports is read to its end.
  for (let i = 0; i < all.length; i += 1) {
    PARALLEL_SLASH.lastIndex = all[i]!.end
    const slash = PARALLEL_SLASH.exec(text)
    if (slash === null) continue
    const start = all[i]!.end + slash[0].length
    if (known.has(start)) continue
    known.add(start)
    const rest = text.slice(start, start + PARALLEL_MAX)
    let end = 0
    for (const kind of CITATION_KINDS) {
      kind.at.lastIndex = 0
      const match = kind.at.exec(rest)
      // A match that runs into the end of the window may be cut short, so it is not trusted.
      if (match !== null && match[0].length < PARALLEL_MAX && (!kind.needsKnownReporter || isCitationRun(match[0], ''))
        && (kind.punctuated?.(match) ?? true)) end = Math.max(end, match[0].length)
    }
    const span = { start, end: start + end }
    if (end > 0 && !overlapsAny(span, [...skip])) all.push(span)
  }
  return all
}

// Signs nobody sees, which pasting from a web page, a PDF or Word leaves inside words: the soft hyphen, the zero width
// space and joiners, the direction marks and the word joiner. A citation holding one still reads and prints as a citation,
// so it is read without them.
const UNSEEN = /[\uFE00-\uFE0F\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g
const isUnseen = (sign: string): boolean => sign !== '' && sign.replace(UNSEEN, '') === ''

// Whether a citation read without the signs stands in place of the shorter one read with them. A sign straight before or
// after the shorter one may be all that parts it from the next word, so only a page number that goes on is joined to it,
// and never over a zero width space, which is where a web page breaks a line.
const standsFor = (source: string, whole: RawSpan, part: RawSpan): boolean => {
  if (whole.start > part.start || whole.end < part.end) return false
  if (whole.start < part.start && source.charAt(part.start - 1) === '\u200B') return false
  if (whole.end === part.end || !isUnseen(source.charAt(part.end))) return true
  let next = part.end
  let breaks = false
  for (; isUnseen(source.charAt(next)); next += 1) breaks ||= source.charAt(next) === '\u200B'
  return !breaks && /[0-9]/.test(plainDigits(source.charAt(next)))
}

export const findCitations = (source: string): CitationMatch[] => {
  if (typeof source !== 'string' || source.length === 0) return []
  const seen = source.replace(UNSEEN, '')
  const asWritten = findInSeen(source)
  if (seen.length === source.length) return asWritten
  // places[i] is where the i-th seen character stands in the source.
  const places: number[] = []
  for (let at = 0; at < source.length; at += 1) if (!isUnseen(source.charAt(at))) places.push(at)
  // Both readings count: a sign inside a citation hides it from the first and a sign in place of a space from the second.
  const replaced = new Set<CitationMatch>()
  const added: CitationMatch[] = []
  let from = 0
  for (const found of findInSeen(seen)) {
    const start = places[found.start]!
    let end = places[found.end - 1]! + 1
    // Letters after a number that only a sign parts from it are the next word, not the end of the citation.
    const nextWord = new RegExp(`(?<=[0-9])(?:${UNSEEN.source})+[A-Za-z]+$`).exec(plainDigits(source.slice(start, end)))
    if (nextWord !== null) end = start + nextWord.index
    while (from < asWritten.length && asWritten[from]!.end <= start) from += 1
    const touched: CitationMatch[] = []
    for (let i = from; i < asWritten.length && asWritten[i]!.start < end; i += 1) touched.push(asWritten[i]!)
    if (touched.length > 1 || touched.some((part) => !standsFor(source, { start, end }, part))) continue
    for (const part of touched) replaced.add(part)
    added.push({ text: source.slice(start, end), start, end })
  }
  return [...asWritten.filter((match) => !replaced.has(match)), ...added].sort((a, b) => a.start - b.start)
}

const findInSeen = (source: string): CitationMatch[] => {
  const text = plainDigits(source)
  const skip = markerSpans(text)
  const found: RawSpan[] = []
  const mayBePunctuated = MAY_BE_PUNCTUATED.test(text)
  for (const kind of CITATION_KINDS) {
    if (kind.punctuated !== undefined && !mayBePunctuated) continue
    const pattern = kind.anywhere
    pattern.lastIndex = 0
    // What the kinds before found, in order, for a punctuated shape to keep out of.
    const before = kind.punctuated === undefined ? [] : mergeSpans([...found])
    let at = 0
    let match: RegExpExecArray | null = pattern.exec(text)
    while (match !== null) {
      if (match[0].length === 0) {
        pattern.lastIndex = nextChar(text, match.index)
      } else {
        const span: RawSpan = { start: match.index, end: match.index + match[0].length }
        while (at < before.length && before[at]!.end <= span.start) at += 1
        const other = before[at]
        const cuts = other !== undefined && other.start < span.end && (other.start !== span.start || other.end > span.end)
        if (!overlapsAny(span, skip) && !cuts && (kind.punctuated?.(match) ?? true)
          && (!kind.needsKnownReporter || isCitationRun(match[0], text.slice(0, match.index)))) found.push(span)
        // A run that is no citation may still hold the start of one, so the search goes on inside it.
        else pattern.lastIndex = nextChar(text, match.index)
      }
      match = pattern.exec(text)
    }
  }
  return mergeSpans(withParallels(text, found, skip)).map((span) => ({ text: source.slice(span.start, span.end), start: span.start, end: span.end }))
}

// ---- resolveAuthorities -------------------------------------------------------

export const resolveAuthorities = (matches: CitationMatch[], list: Authority[]): ResolvedCitation[] => {
  if (!Array.isArray(matches)) return []
  const byCitation = new Map<string, string>()
  for (const authority of authorityList(list)) {
    const key = citationKey(authority.citation)
    if (key !== '' && !byCitation.has(key)) byCitation.set(key, authority.id)
  }
  // A field may carry parallel citations of one judgment ("X; Y"): each one the field names stands for that
  // authority too, so a citation of any one of them resolves to it. A whole-field key always comes first.
  let byParallel: Map<string, string> | null = null   // built only when a citation is not a whole field
  const parallelIndex = (): Map<string, string> => {
    if (byParallel !== null) return byParallel
    const index = new Map<string, string>()
    for (const authority of authorityList(list)) {
      for (const span of findCitations(authority.citation)) {
        const spanKey = citationKey(span.text)
        if (spanKey !== '' && !byCitation.has(spanKey) && !index.has(spanKey)) index.set(spanKey, authority.id)
      }
    }
    byParallel = index
    return index
  }
  return matches.map((match) => {
    if (!isSpan(match)) return { match, authorityId: null }
    const key = citationKey(match.text)
    if (key === '') return { match, authorityId: null }
    const exact = byCitation.get(key)
    if (exact !== undefined) return { match, authorityId: exact }
    const parallel = parallelIndex().get(key)
    if (parallel !== undefined) return { match, authorityId: parallel }
    // A draft may cite the short form of an entry that carries a longer reported citation.
    for (const [listed, id] of byCitation) {
      if (listed.length > key.length && wholeWordAt(listed, key)) return { match, authorityId: id }
    }
    return { match, authorityId: null }
  })
}

// ---- blockUnlisted ------------------------------------------------------------

export const blockUnlisted = (text: string, list: Authority[]): { blocked: CitationMatch[] } => {
  const resolved = resolveAuthorities(findCitations(text), list)
  return { blocked: resolved.filter((entry) => entry.authorityId === null).map((entry) => entry.match) }
}

// ---- parseIndianKanoonUrl -----------------------------------------------------

const IK_HOST_SUFFIX = 'indiankanoon.org'
const IK_PATH = /^\/(?:doc|docfragment)\/(\d{1,12})\/?$/i

// A pasted link without a scheme is still a link the advocate meant.
const toUrl = (raw: string): URL | null => {
  try {
    return new URL(raw)
  } catch {
    // Fall through to the scheme-less form.
  }
  try {
    return new URL(`https://${raw.replace(/^\/+/, '')}`)
  } catch {
    return null
  }
}

export const parseIndianKanoonUrl = (url: string): { docId: string } | null => {
  if (typeof url !== 'string') return null
  const raw = url.trim()
  if (raw === '') return null
  const parsed = toUrl(raw)
  if (parsed === null) return null
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (host !== IK_HOST_SUFFIX && !host.endsWith(`.${IK_HOST_SUFFIX}`)) return null
  const path = IK_PATH.exec(parsed.pathname)
  if (path === null) return null
  const docId = path[1]
  return docId === undefined ? null : { docId }
}

export type CitationStatus = 'found' | 'found_details_differ' | 'found_passage_unsupported' | 'found_passage_unclear' | 'not_found' | 'lookup_failed' | 'not_checked';
export const CITE_MARKER_SOURCE = '\\{\\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\\}\\}';
export interface AuthorityPassage { id: string; start: number; end: number; sha256: string }   // offsets into IkDocResponse.text; no text stored
// The advocate's own confirmation of a judgment that is not on Indian Kanoon: the paragraph number, the https source
// link and a digest of the passage the advocate read. The passage itself is never stored in the draft.
export interface ManualConfirmationRecord { authorityId: string; paragraphNumber: string; sourceUrl: string;
  passageHash: string; affirmed: true; confirmedAt: IsoDateTime }
// Persist metadata and offsets only, never judgment text. A failed lookup does not erase a past confirmation.
export interface AuthorityEntry { authority: Authority; source: 'search' | 'link' | 'manual'; addedAt: IsoDateTime;
  identity: IdentityCheck | 'pending'; passages: AuthorityPassage[]; manualConfirmation?: ManualConfirmationRecord }
export interface CiteOccurrence { key: string; paragraphId: string; authorityId: string; passageId: string; start: number; end: number }
  // key = `${paragraphId}:${authorityId}#${passageId}:${n}`; n is zero-based within the paragraph, not a display number.
// Session only. Support is advisory. Later treatment is always not_checked.
export interface CitationCheck extends CitationChecks {
  occurrence: CiteOccurrence; proposition: string;
  differingFields: ('title' | 'citation' | 'court' | 'date')[];
  firstDifferenceAt: number | null; supportReason: string | null;
  supportOutcome: 'supports' | 'does_not_support' | 'unclear' | 'not_run' | 'lookup_failed';
  passageStatus: 'available' | 'not_found' | 'lookup_failed' | 'changed';
}
// legacyPropositionHash: the hash of the sentence as the rule before release 1.19.0 cut it, given only when it differs.
// A confirmation saved then holds that hash and still reads as current. Never stored.
export type ConfirmationFingerprint = Omit<CitationConfirmation, 'confirmedAt'> & { legacyPropositionHash?: string };
export type ConfirmationState = 'current' | 'lapsed' | 'missing';
// unlisted counts every citation that still blocks the download: the ones removed from the text and the listed ones
// that stand in plain text without a confirmed marker. A listed citation left as plain text is kept in the draft, so
// it blocks until the advocate replaces it with a confirmed marker or removes it.
// A support check that did not pass on a citation the advocate confirmed: the download is open on the advocate's word,
// and the app's check says the passage does not support the point, only partly supports it, or could not be checked.
export type SupportGapKind = 'does_not_support' | 'unclear' | 'not_checked'
// One kind of support gap: what the check said, how many citations it covers, and their keys (`keys.length === count`).
export interface SupportGapGroup { kind: SupportGapKind; count: number; keys: readonly string[] }
export interface DownloadGate { allowed: boolean; blocking: { key: string; reason: 'missing' | 'lapsed' | 'not_found' | 'lookup_failed' }[]; unlisted: number; supportGaps?: readonly SupportGapGroup[] }
// Exempt only explicit earlier proceeding references. Replace other unlisted spans with [citation removed].

const REMOVED = '[citation removed]'

// One canonical spelling, so that a citation written in two ways compares equal. `rewriteReports` is off only for the
// older rule (legacyNormalizeCitation), kept so that a self-check saved under it still reads as current.
const normalizeWith = (c: string, rewriteReports: boolean): string => {
  if (typeof c !== 'string') return ''
  let text = c.normalize('NFC')
  text = foldHindiReporters(text)
  text = text.replace(/[\u00A0\u2007\u2009\u202F\u2028\u2029]/g, ' ')
  text = text.replace(/[\u2010-\u2015\u2212\u2043]/g, '-')
  text = text.replace(/[\u2018\u2019\u201B]/g, "'").replace(/[\u201C\u201D]/g, '"')
  text = text.replace(/\s+/g, ' ').trim()
  if (rewriteReports) text = text.replace(/\blivelaw\b/gi, 'LiveLaw')
  if (rewriteReports) text = text.replace(NEUTRAL_CANONICAL, (_all, year: string, court: string, _sep1: string | undefined,
    bench1: string | undefined, number: string, _sep2: string | undefined, bench2: string | undefined) =>
    `${year}:${court.toUpperCase()}${bench1 === undefined ? '' : `-${bench1.toUpperCase()}`}:${number}`
    + `${bench2 === undefined ? '' : `-${bench2.toUpperCase()}`}`)
  text = text.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')')
  text = text.replace(/([^\s(])\s*\(/g, '$1 (')
  text = text.replace(/\)\s*(?=[^\s)])/g, ') ')
  // A square-bracketed year is spaced the same way, so the same report written with or without a space after the
  // closing bracket is one citation.
  text = text.replace(/\[\s+/g, '[').replace(/(\s)\s*\[/g, '$1[')
  text = text.replace(/\]\s*(?=[^\s\]])/g, '] ')
  text = text.replace(/[\s,;:]+$/g, '')
  // A reporter abbreviation typed in lower case is the same reporter.
  text = text.replace(/(^|[\s(])([a-z]{2,6})(?=$|[\s),;:])/g, (_all, before: string, word: string) => `${before}${word.toUpperCase()}`)
  return text
}

export const normalizeCitation = (c: string): string => normalizeWith(c, true)

/** The spelling rule before lower-case LiveLaw and spaced or lower-case neutral citations were rewritten. */
export const legacyNormalizeCitation = (c: string): string => normalizeWith(c, false)

// For comparing only: neither capitals nor the dots of an abbreviation make another citation, so SCC OnLine and SCC
// ONLINE are one reporter and so are A.I.R., A. I. R. and AIR, or All. and All. Letters are joined across a space only
// where every one of them stands apart, so M.P. D.B. stays two words.
//
// THE key every reader compares citations with: stripUnlisted and resolveAuthorities here, the export gate, and the
// workspace hook that matches a plain citation to the advocate's list and groups the citations it hands the gate. It
// is exported so those readers cannot drift into two keys again (a self-check once covered a citation Indian Kanoon
// had not found under its other spelling).
const DOTTED_LETTERS = /(?<![A-Z.])(?:(?:[A-Z]\.){1,6}[A-Z]|(?:[A-Z]\.\s){1,6}[A-Z])(?![A-Z])\.?/g
export const citationKey = (c: string): string => normalizeCitation(unpunctuated(plainDigits(typeof c === 'string' ? c.replace(UNSEEN, '') : ''))).replace(/[a-z]/g, (letter) => letter.toUpperCase())
  .replace(DOTTED_LETTERS, (letters) => letters.replace(/[.\s]/g, '')).replace(/(?<=[A-Z])\./g, '')

// The report a citation names, so the advocate can group or order citations by report. Null when the text names no
// report this list knows. A report is read from the canonical key, so a dotted, spaced, lower-case or Hindi spelling
// of the same report gives the same name.
export type CitationReport = 'SCC' | 'SCC OnLine' | 'AIR' | 'ACJ' | 'RD' | 'ARC' | 'LiveLaw' | 'ADJ' | 'neutral'
export type ReportName = CitationReport
// The neutral shape the scanner reads, with its case and edge rules kept, and the older colon-separated and spaced
// INSC shapes the report has always read in any case. The report names a neutral citation only where the scanner
// finds the same citation (or one of the older colon or spaced spellings), so the two never disagree on a slash form
// the scanner cannot see.
const REPORT_NEUTRAL_SHAPE = new RegExp(NEUTRAL_SOURCE)
const REPORT_NEUTRAL_COLON_ANY_CASE = new RegExp('\\b' + YEAR_TOKEN + '\\s*:\\s*' + NEUTRAL_COURT_CODES
  + '(?:\\s*[-:]\\s*[A-Z0-9]{1,6})?\\s*:\\s*\\d{1,8}(?!\\d)', 'i')
const REPORT_NEUTRAL_SPACED = /\b(?:19|20)\d{2}\s+INSC\s+\d{1,8}\b/
const BRACKETED_YEAR_ANY = /[([]\s*(?:19|20)\d{2}\s*[)\]]/
const BARE_YEAR_BRACKETED_VOLUME = /\b(?:19|20)\d{2}\s*\(\s*\d{1,6}\s*\)/
// An ambiguous token (RD, ARC, ADJ) counts only in a citation shape: a round- or a square-bracketed year before it,
// or a volume in round brackets after a bare year. A bare year alone or ordinary prose is never enough. The shape is
// looked for in the same clause as the token, cut at a sentence stop.
const shapedAmbiguousToken = (key: string, token: string): boolean => {
  const pattern = new RegExp('\\b' + token + '\\b', 'g')
  let match: RegExpExecArray | null = pattern.exec(key)
  while (match !== null) {
    const before = key.slice(0, match.index)
    const clause = before.slice(Math.max(before.lastIndexOf('.'), before.lastIndexOf(';'), before.lastIndexOf('!'), before.lastIndexOf('?')) + 1)
    if (BRACKETED_YEAR_ANY.test(clause) || BARE_YEAR_BRACKETED_VOLUME.test(clause)) return true
    match = pattern.exec(key)
  }
  return false
}
const reportOfOtherKey = (key: string): CitationReport | null => {
  if (key === '') return null
  if (/\bSCC\s*ONLINE\b/.test(key)) return 'SCC OnLine'
  if (/\bLIVELAW\b/.test(key)) return 'LiveLaw'
  if (/\bAIR(?:ONLINE)?\b/.test(key)) return 'AIR'
  if (/\bACJ\b/.test(key)) return 'ACJ'
  if (shapedAmbiguousToken(key, 'RD')) return 'RD'
  if (shapedAmbiguousToken(key, 'ARC')) return 'ARC'
  if (shapedAmbiguousToken(key, 'ADJ')) return 'ADJ'
  if (/\bSCC\b/.test(key)) return 'SCC'
  return null
}
const reportOfKey = (key: string): CitationReport | null => {
  if (key === '') return null
  if (REPORT_NEUTRAL_SHAPE.test(key) || REPORT_NEUTRAL_SPACED.test(key)) return 'neutral'
  return reportOfOtherKey(key)
}
// True when the text names a neutral citation the report knows: the scanner's own shape on the text as written, or
// one of the older colon-separated or spaced INSC spellings, whatever its case.
const namesNeutral = (citation: string, key: string): boolean => {
  const plain = plainDigits(citation.replace(UNSEEN, ''))
  return REPORT_NEUTRAL_SHAPE.test(plain) || REPORT_NEUTRAL_COLON_ANY_CASE.test(plain)
    || REPORT_NEUTRAL_SPACED.test(key)
}
export const citationReport = (citation: string): CitationReport | null => {
  if (typeof citation !== 'string') return null
  const key = citationKey(citation).trim()
  if (key === '') return null
  // A field that carries parallel citations is classified by the first citation it names whose report this list
  // knows, reading left to right, so an unknown first reporter does not hide a later known report.
  const found = findCitations(citation)
  if (found.length >= 2) {
    for (const span of found) {
      const report = reportOfKey(citationKey(span.text).trim())
      if (report !== null) return report
    }
  }
  if (namesNeutral(citation, key)) return 'neutral'
  return reportOfOtherKey(key)
}
export const reportName = citationReport
export const reportOfCitation = citationReport

// removed: unlisted citations replaced by [citation removed]. unmarked: listed citations left standing in plain text,
// which no confirmation can cover. blocking = removed + unmarked, and that total is what downloadGate takes as
// unlistedRemaining. An allow entry (an earlier proceeding reference) is neither removed nor counted.
export const stripUnlisted = (text: string, list: Authority[], allow: string[]): {
  text: string; removed: CitationMatch[]; unmarked: CitationMatch[]; blocking: number
} => {
  const source = typeof text === 'string' ? text : ''
  const found = findCitations(source)
  // No citation stands in the text: nothing can be removed, unmarked or exempted, and the authority list is not read.
  if (found.length === 0) return { text: source, removed: [], unmarked: [], blocking: 0 }
  const exempt = new Set((Array.isArray(allow) ? allow : []).map((entry) => citationKey(entry)))
  const resolved = resolveAuthorities(found, list)
  const spans: RawSpan[] = []
  const unmarked: CitationMatch[] = []
  for (const entry of resolved) {
    if (exempt.has(citationKey(entry.match.text))) continue
    if (entry.authorityId === null) {
      spans.push({ start: entry.match.start, end: entry.match.end })
    } else {
      unmarked.push(entry.match)
    }
  }
  const merged = mergeSpans(spans)
  let out = ''
  let cursor = 0
  for (const span of merged) {
    out += source.slice(cursor, span.start) + REMOVED
    cursor = span.end
  }
  out += source.slice(cursor)
  return {
    text: out,
    removed: merged.map((span) => ({ text: source.slice(span.start, span.end), start: span.start, end: span.end })),
    unmarked,
    blocking: merged.length + unmarked.length,
  }
}

// A marker is kept only when it is exactly the contract form and both ids are known.
const STRICT_MARKER = /^\{\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\}\}$/
const LOOSE_MARKER = /^\{\{\s*cite\s*:\s*([A-Za-z0-9_-]+)\s*#\s*([A-Za-z0-9_-]+)\s*\}\}$/

export const validateCiteMarkers = (text: string, list: AuthorityEntry[]): { text: string; removed: string[] } => {
  const source = typeof text === 'string' ? text : ''
  const known = new Map<string, Set<string>>()
  for (const entry of Array.isArray(list) ? list : []) {
    if (typeof entry !== 'object' || entry === null) continue
    const authority = entry.authority
    if (typeof authority !== 'object' || authority === null || typeof authority.id !== 'string') continue
    const passages = Array.isArray(entry.passages) ? entry.passages : []
    known.set(authority.id, new Set(passages.map((passage) => (typeof passage?.id === 'string' ? passage.id : ''))))
  }
  const removed: string[] = []
  let out = ''
  let cursor = 0
  for (const span of markerSpans(source)) {
    const raw = source.slice(span.start, span.end)
    const loose = LOOSE_MARKER.exec(raw)
    const strict = STRICT_MARKER.test(raw)
    const authorityId = loose?.[1]
    const passageId = loose?.[2]
    const knownAuthority = authorityId === undefined ? undefined : known.get(authorityId)
    const keep = strict && loose !== null && knownAuthority !== undefined && passageId !== undefined && knownAuthority.has(passageId)
    if (keep) continue
    out += source.slice(cursor, span.start)
    cursor = span.end
    removed.push(raw)
  }
  out += source.slice(cursor)
  return { text: out, removed }
}
