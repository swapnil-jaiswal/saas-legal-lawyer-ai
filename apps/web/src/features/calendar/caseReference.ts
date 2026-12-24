// What a calendar file may carry by default from the case number and the court.
//
// A calendar file sits on a phone and shows its summary on a lock screen, so the default reference must name no
// party. The advocate may type or paste a whole cause title into Case number, or a court string may carry a cause
// title pasted with it. Here a case number is kept only when its kind, number and year can be told apart safely:
// anything else falls back to the neutral text of the calendar feature. A court that carries a cause title or a
// party name is left out rather than partly cleaned.

const ENGLISH_KIND_WORDS = new Set([
  'writ', 'petition', 'criminal', 'civil', 'miscellaneous', 'misc', 'bail', 'anticipatory', 'application', 'appeal',
  'revision', 'review', 'suit', 'case', 'original', 'execution', 'caveat', 'letters', 'administration', 'contempt',
  'reference', 'company', 'tax', 'income', 'gst', 'consumer', 'complaint', 'election', 'motor', 'accident',
  'claims', 'tribunal', 'transfer', 'maintenance', 'guardianship', 'succession', 'insolvency', 'arbitration',
  'interlocutory', 'trial', 'session', 'sessions', 'magistrate', 'preliminary', 'inquiry', 'enquiry', 'probate',
  'divorce', 'matrimonial', 'family', 'rent', 'revenue', 'labour', 'industrial', 'service', 'habeas', 'corpus',
  'mandamus', 'certiorari', 'quo', 'warranto', 'prohibition', 'public', 'interest', 'litigation', 'pil', 'first',
  'appellate', 'additional', 'district', 'senior', 'special', 'leave', 'regular', 'second', 'side', 'matter',
  'bench', 'division', 'full', 'single', 'judge', 'small', 'causes', 'cause', 'summary', 'suit', 'insolvency',
  'commercial', 'commercial', 'company', 'petition', 'complaint', 'appeal', 'revision', 'review', 'reference',
])

const HINDI_KIND_WORDS = new Set([
  'रिट', 'याचिका', 'दीवानी', 'फौजदारी', 'आपराधिक', 'सिविल', 'क्रिमिनल', 'दावा', 'वाद', 'मुकदमा', 'मुकदमे', 'मामला',
  'मामले', 'अपील', 'पुनरीक्षण', 'समीक्षा', 'अर्जी', 'प्रार्थना', 'प्रार्थनापत्र', 'पत्र', 'बंदी', 'जमानत', 'स्थगन',
  'निष्पादन', 'न्यायिक', 'राजस्व', 'कर', 'श्रम', 'पारिवारिक', 'विवाह', 'भरण', 'पोषण', 'अभिभावक', 'संरक्षकता',
  'उत्तराधिकार', 'दिवालिया', 'मध्यस्थता', 'कंपनी', 'चुनाव', 'मोटर', 'दुर्घटना', 'उपभोक्ता', 'शिकायत', 'संदर्भ',
  'अवमानना', 'स्थानांतरण', 'परिवार', 'दंड', 'प्रक्रिया', 'संहिता', 'अधिनियम', 'न्यायालय', 'फौजदारी',
  'प्रत्यक्षीकरण', 'उत्प्रेषण', 'परमादेश', 'निषेधाज्ञा', 'अधिकारपृच्छा', 'कॉर्पस', 'प्रतिकर', 'मुआवजा', 'औद्योगिक',
  'सेवा', 'तलाक', 'पोषण', 'संरक्षक', 'राजस्व', 'न्याय', 'सत्र', 'दीवानी', 'अपराध', 'दोष', 'जमानती', 'अग्रिम',
])

// Common abbreviations of Indian case kinds, in Latin letters without their dots, and the single letters that
// stand in a Hindi abbreviation. A dotted abbreviation is accepted only when each part is known, so initials of a
// party's name before the number are not taken for a kind.
const ABBREVIATIONS = new Set([
  'WP', 'WPC', 'WPPIL', 'CWP', 'CWJC', 'CWJCD', 'SLP', 'SLPCRL', 'CRL', 'CRLM', 'CRLA', 'CRLR', 'CRRC', 'CRP',
  'CRA', 'CA', 'CAA', 'CS', 'CSCOMM', 'CSOS', 'OS', 'OSM', 'RFA', 'RSA', 'FAO', 'FAOS', 'RSOS', 'LPA', 'MP',
  'MCC', 'CMP', 'IA', 'MA', 'CCP', 'CP', 'EP', 'TS', 'RCS', 'SCC', 'AS', 'OA', 'WA', 'PIL', 'CC', 'CBI', 'ED',
  'PC', 'IT', 'GST', 'VAT', 'ST', 'CST', 'HC', 'SC', 'LAB', 'ID', 'IC', 'LCA', 'MACT', 'DMC', 'DRC', 'DRAT',
  'NCLT', 'NCLAT', 'CAT', 'SAT', 'HCR', 'RC', 'TR', 'CR', 'COMM', 'COML', 'PAT', 'IPR', 'ARB', 'APP', 'MAT', 'EX',
  'W', 'C', 'S', 'B', 'A', 'P', 'M', 'R', 'L', 'D',
  'CRLMC', 'CRAV', 'MISC', 'CIVIL', 'CRIMINAL', 'APPEAL', 'REV', 'REVN', 'REVISION', 'SUIT', 'CASE', 'WRIT',
  'PETITION', 'APPLICATION', 'BAIL', 'COMPLAINT', 'MACT', 'CWP', 'WP', 'WPC',
])

const HINDI_ABBREVIATIONS = new Set([
  'सी', 'आर', 'पी', 'एम', 'डब्ल्यू', 'एस', 'एल', 'आई', 'ए', 'बी', 'डी', 'जी', 'टी', 'एन', 'ओ', 'यू', 'के',
  'एच', 'सीआर', 'डब्ल्यूपी',
])

const LABEL_WORDS = /^(?:no\.?|nos\.?|number|संख्या|क्रमांक|नंबर|सं\.?|नं\.?)$/iu

const unwrapToken = (raw: string): string => {
  const token = raw.replace(/[,;:]+$/u, '')
  if (token.startsWith('(') && token.endsWith(')')) return token.slice(1, -1)
  if (token.startsWith('[') && token.endsWith(']')) return token.slice(1, -1)
  if (token.startsWith('(') && !token.includes(')')) return token.slice(1)
  if (token.endsWith(')') && !token.includes('(')) return token.slice(0, -1)
  return token
}

const simplePartOk = (raw: string): boolean => {
  const part = raw.trim()
  if (part === '') return false
  if (LABEL_WORDS.test(part)) return false
  if (HINDI_KIND_WORDS.has(part) || HINDI_ABBREVIATIONS.has(part)) return true
  if (/[0-9\u0966-\u096F]/u.test(part)) return false
  const lower = part.toLowerCase().replace(/\.+$/u, '')
  if (ENGLISH_KIND_WORDS.has(lower)) return true
  if (!/^[A-Za-z.-]+$/u.test(part)) {
    // A dotted Hindi abbreviation such as सी.आर.पी. is read part by part.
    const segs = part.replace(/[.।]+$/u, '').split(/[.-]/u).filter(Boolean)
    return segs.length > 0 && segs.every((seg) => HINDI_KIND_WORDS.has(seg) || HINDI_ABBREVIATIONS.has(seg))
  }
  const joined = part.replace(/[.-]/gu, '').toUpperCase()
  if (ABBREVIATIONS.has(joined)) return true
  const segs = part.replace(/[.-]+$/u, '').split(/[.-]/u).filter(Boolean)
  return segs.length > 1 && segs.every((seg) =>
    ABBREVIATIONS.has(seg.toUpperCase()) || ENGLISH_KIND_WORDS.has(seg.toLowerCase()))
}

const kindTokenOk = (raw: string): boolean => {
  const token = unwrapToken(raw)
  if (token === '') return false
  if (LABEL_WORDS.test(token)) return false
  // Peel any bracketed qualifiers from the right: W.P.(C), SLP(Crl.), Crl.(Misc)
  let base = token
  const quals: string[] = []
  for (;;) {
    const match = /^(.*?)\(([^()]+)\)$/u.exec(base)
    if (match === null) break
    base = match[1] ?? ''
    quals.push(match[2] ?? '')
  }
  if (base === '' || /[()]/u.test(base)) return false
  if (!simplePartOk(base)) return false
  return quals.every((qual) => simplePartOk(qual))
}

const toLatinDigits = (value: string): string =>
  value.replace(/[\u0966-\u096F]/gu, (char) => String(char.codePointAt(0)! - 0x0966))

const numberStartOk = (text: string, at: number): boolean => {
  if (at === 0) return true
  const prev = text[at - 1] ?? ''
  return !/[0-9\u0966-\u096F/\\\-–—]/u.test(prev)
}

const numberEndOk = (text: string, at: number): boolean => {
  if (at >= text.length) return true
  const next = text[at] ?? ''
  if (/[\p{L}\p{N}/\\-–—]/u.test(next)) return false
  return true
}

// The words of a name that say nothing on their own: an article, a title, a joining word. Every other word of a
// registered party's name is a word the calendar file must never show, even when the court word list allows it.
const NAME_CONNECTORS = new Set([
  'the', 'of', 'and', 'or', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'by', 'with', 'from', 'as', 'vs', 'versus', 'v',
  'banam', 'm/s', 'messrs', 'shri', 'smt', 'sri', 'shree', 'shrimati', 'srimati', 'mr', 'mrs', 'ms', 'km', 'kumari',
  'dr', 'prof', 'late', 'बनाम', 'श्री', 'श्रीमती', 'के', 'की', 'का', 'में', 'पर', 'और', 'एवं', 'तथा', 'से', 'को',
  'द्वारा', 'स्व',
])

const nameWords = (text: string): string[] =>
  text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => word.length >= 2 && !NAME_CONNECTORS.has(word))

const containsAnyName = (text: string, names: readonly string[] | undefined): boolean => {
  if (names === undefined || names.length === 0) return false
  const words = new Set<string>()
  for (const name of names) for (const word of nameWords(name)) words.add(word)
  if (words.size === 0) return false
  return nameWords(text).some((word) => words.has(word))
}

/**
 * The case number part of text typed into Case number: its kind, number and year, with no party name. Null when no
 * clear case number can be told apart, or when more than one stands in the text, so the caller uses neutral words.
 */
export const caseNumberOf = (raw: string | null | undefined, partyNames?: readonly string[]): string | null => {
  if (typeof raw !== 'string') return null
  const text = raw.replace(/\s+/gu, ' ').trim()
  if (text === '') return null
  const NUM = '[0-9\\u0966-\\u096F]+'
  const YEAR = '[0-9\\u0966-\\u096F]{4}'
  const pattern = new RegExp(
    `(${NUM})(?:\\s*[/\\\\\\-–—]\\s*|\\s+(?:of|वर्ष|के\\s+वर्ष)\\s+)(${YEAR})`, 'giu')
  const found: string[] = []
  for (const match of text.matchAll(pattern)) {
    const numStart = match.index ?? 0
    const yearEnd = numStart + match[0].length
    if (!numberStartOk(text, numStart) || !numberEndOk(text, yearEnd)) continue
    const numberText = match[1] ?? ''
    const yearText = match[2] ?? ''
    if (numberText.length > 8) continue
    const year = Number(toLatinDigits(yearText))
    if (!Number.isFinite(year) || year < 1800 || year > 2999) continue

    const before = text.slice(0, numStart)
    const trimmedEnd = before.replace(/[\s([{]+$/u, '')
    const label = /(^|[\s,;:—–([.])((?:no\.?|nos\.?|number|संख्या|क्रमांक|नंबर|सं\.?|नं\.?))[\s:]*$/iu.exec(trimmedEnd)
    const kindPart = label !== null
      ? trimmedEnd.slice(0, label.index + (label[1]?.length ?? 0)).replace(/[\s,;:—–([]+$/u, '')
      : trimmedEnd.replace(/[\s,;:—–]+$/u, '')
    if (kindPart === '') continue
    const tokens = [...kindPart.matchAll(/\S+/gu)].map((token) => ({
      text: token[0],
      start: token.index ?? 0,
    }))
    let kindStart = kindPart.length
    let used = 0
    for (let i = tokens.length - 1; i >= 0; i -= 1) {
      const token = tokens[i]
      if (token === undefined || !kindTokenOk(token.text)) break
      kindStart = token.start
      used += 1
    }
    if (used === 0 || kindStart >= kindPart.length) continue

    let part = text.slice(kindStart, yearEnd).trim()
    part = part.replace(/^[([{]\s*/u, '')
    part = part.replace(/\s*\(\s*(?=[0-9\u0966-\u096F])/u, ' ')
    part = part.replace(/\s+/gu, ' ').trim()
    if (part === '' || containsAnyName(part, partyNames)) continue
    if (/(?:^|\s)(?:versus|vs\.?|v\.?)(?:\s|$)|बनाम/iu.test(part)) continue
    found.push(part)
  }
  const unique = [...new Set(found)]
  return unique.length === 1 ? unique[0]! : null
}

const CAUSE_CONNECTOR = /(?:\s|^)(?:versus|vs\.?|v\.?)(?:\s|$)|बनाम/iu

const namesFromTitle = (title: string | undefined): string[] => {
  if (title === undefined || title.trim() === '') return []
  const sides = title.split(/\s+(?:versus|vs\.?|v\.?)\s+|\s+बनाम\s+/iu)
  if (sides.length < 2) return []
  return sides.flatMap((side) => nameWords(side))
}

export interface CourtOptions {
  partyNames?: readonly string[]
  title?: string
}

/** True when a reference carries a cause title or a party's name and so must not be written by default. */
export const unsafeDefaultText = (text: string, partyNames: readonly string[] = []): boolean =>
  CAUSE_CONNECTOR.test(text) || containsAnyName(text, partyNames)

// The words a court name is built from. The default calendar file prints a court only when the text, or the part
// before a dash, comma or bracket, is built from these words and nothing else: a name or a note pasted into the court
// field carries words that are not here and is left out whole.
const ENGLISH_COURT_WORDS = new Set([
  // the court itself and its parts
  'high', 'supreme', 'district', 'districts', 'court', 'courts', 'sessions', 'session', 'tribunal', 'tribunals',
  'commission', 'commissions', 'bench', 'benches', 'judicature', 'judge', 'judges', 'justice', 'chief', 'principal',
  'additional', 'senior', 'special', 'designated', 'permanent', 'temporary', 'subordinate', 'appellate', 'judicial',
  'magistrate', 'magistrates', 'munsif', 'collector', 'commissioner', 'controller', 'lok', 'adalat', 'gram', 'nyaya',
  'nyayalaya', 'forum', 'forums', 'redressal', 'disputes', 'recovery', 'debts', 'debt', 'claims', 'accident',
  'accidents', 'motor', 'industrial', 'labour', 'labor', 'revenue', 'family', 'consumer', 'civil', 'criminal',
  'company', 'companies', 'law', 'laws', 'tax', 'taxation', 'income', 'customs', 'excise', 'service', 'services',
  'armed', 'forces', 'human', 'rights', 'information', 'women', 'child', 'children', 'juvenile', 'rent',
  'electricity', 'regulatory', 'national', 'central', 'regional', 'zonal', 'state', 'states', 'union', 'india',
  'indian', 'government', 'govt', 'of', 'the', 'and', 'at', 'in', 'for', 'on', 'to', 'by', 'under', 'before',
  'north', 'south', 'east', 'west', 'green', 'division', 'junior', 'fast', 'track', 'gauhati', 'nainital', 'bilaspur',
  'securities', 'telecom', 'settlement', 'dispute', 'advance', 'ruling',
  // the abbreviations of the tribunals and commissions an advocate writes
  'nclt', 'nclat', 'itat', 'cestat', 'drt', 'drat', 'cat', 'sat', 'tdsat', 'ngt', 'mact', 'aft', 'cic', 'sic',
  'nhrc', 'shrc', 'rera', 'perda',
  // the states and union territories
  'andhra', 'pradesh', 'arunachal', 'assam', 'bihar', 'chhattisgarh', 'goa', 'gujarat', 'haryana', 'himachal',
  'jharkhand', 'karnataka', 'kerala', 'madhya', 'maharashtra', 'manipur', 'meghalaya', 'mizoram', 'nagaland',
  'odisha', 'orissa', 'punjab', 'rajasthan', 'sikkim', 'tamil', 'telangana', 'tripura', 'uttar', 'uttarakhand',
  'bengal', 'delhi', 'chandigarh', 'jammu', 'kashmir', 'ladakh', 'lakshadweep', 'puducherry', 'pondicherry',
  'andaman', 'nicobar', 'dadra', 'nagar', 'haveli', 'daman', 'diu', 'islands',
  // the big cities
  'new', 'mumbai', 'bombay', 'kolkata', 'calcutta', 'chennai', 'madras', 'bengaluru', 'bangalore', 'hyderabad',
  'ahmedabad', 'pune', 'surat', 'jaipur', 'lucknow', 'kanpur', 'nagpur', 'indore', 'thane', 'bhopal',
  'visakhapatnam', 'patna', 'vadodara', 'ghaziabad', 'ludhiana', 'agra', 'nashik', 'faridabad', 'meerut', 'rajkot',
  'varanasi', 'srinagar', 'amritsar', 'prayagraj', 'allahabad', 'ranchi', 'coimbatore', 'jabalpur', 'gwalior',
  'vijayawada', 'jodhpur', 'madurai', 'raipur', 'kota', 'guwahati', 'solapur', 'bareilly', 'noida', 'gurugram',
  'gurgaon', 'aurangabad', 'mysuru', 'mysore', 'thiruvananthapuram', 'kochi', 'cochin', 'ernakulam', 'greater',
  'dehradun', 'shimla', 'panaji', 'imphal', 'shillong', 'aizawl', 'kohima', 'gangtok', 'agartala', 'itanagar',
  'dispur', 'bhubaneswar', 'cuttack', 'port', 'blair', 'kavaratti',
])

const HINDI_COURT_WORDS = new Set([
  'उच्च', 'न्यायालय', 'न्यायालयों', 'सर्वोच्च', 'जिला', 'जिले', 'सत्र', 'सत्रों', 'अदालत', 'अदालतें', 'न्यायपीठ',
  'पीठ', 'पीठों', 'अधिकरण', 'अधिकरणों', 'आयोग', 'आयोगों', 'न्यायाधिकरण', 'न्यायिक', 'मजिस्ट्रेट', 'मुख्य',
  'अतिरिक्त', 'प्रधान', 'विशेष', 'स्थायी', 'अस्थायी', 'अधीनस्थ', 'अपीलीय', 'सिविल', 'दीवानी', 'फौजदारी',
  'आपराधिक', 'क्रिमिनल', 'परिवार', 'पारिवारिक', 'उपभोक्ता', 'श्रम', 'औद्योगिक', 'राजस्व', 'कंपनी', 'विधि', 'कर',
  'आयकर', 'सीमा', 'शुल्क', 'सेवा', 'सेवाएं', 'सशस्त्र', 'बल', 'मानव', 'अधिकार', 'सूचना', 'महिला', 'बाल',
  'किशोर', 'मोटर', 'दुर्घटना', 'दावा', 'दावे', 'किराया', 'नियंत्रक', 'राष्ट्रीय', 'राज्य', 'राज्यों', 'केंद्रीय',
  'क्षेत्रीय', 'संघ', 'भारत', 'भारतीय', 'लोक', 'ग्राम', 'न्याय', 'मुंसिफ', 'कलेक्टर', 'जज', 'न्यायाधीश', 'बेंच',
  'के', 'की', 'का', 'में', 'पर', 'और', 'एवं', 'तथा', 'से', 'को', 'द्वारा', 'हेतु', 'स्थित', 'फोरम', 'डिवीजन', 'फास्ट', 'ट्रैक',
  // the states and union territories
  'आंध्र', 'अरुणाचल', 'असम', 'बिहार', 'छत्तीसगढ़', 'गोवा', 'गुजरात', 'हरियाणा', 'हिमाचल', 'झारखंड', 'कर्नाटक',
  'केरल', 'मध्य', 'महाराष्ट्र', 'मणिपुर', 'मेघालय', 'मिजोरम', 'नागालैंड', 'ओडिशा', 'ओडीसा', 'पंजाब', 'राजस्थान',
  'सिक्किम', 'तमिल', 'तमिलनाडु', 'नाडु', 'तेलंगाना', 'त्रिपुरा', 'उत्तर', 'उत्तराखंड', 'पश्चिम', 'बंगाल', 'दिल्ली',
  'चंडीगढ़', 'जम्मू', 'कश्मीर', 'लद्दाख', 'पुदुचेरी', 'पांडिचेरी', 'दमन', 'दीव', 'दादरा', 'नगर', 'हवेली',
  'अंडमान', 'निकोबार', 'लक्षद्वीप', 'प्रदेश', 'द्वीप',
  // the big cities
  'नई', 'मुंबई', 'बॉम्बे', 'कोलकाता', 'कलकत्ता', 'चेन्नई', 'मद्रास', 'बेंगलुरु', 'बैंगलोर', 'हैदराबाद',
  'अहमदाबाद', 'पुणे', 'सूरत', 'जयपुर', 'लखनऊ', 'कानपुर', 'नागपुर', 'इंदौर', 'भोपाल', 'विशाखापत्तनम', 'पटना',
  'वडोदरा', 'गाजियाबाद', 'लुधियाना', 'आगरा', 'नाशिक', 'फरीदाबाद', 'मेरठ', 'राजकोट', 'वाराणसी', 'श्रीनगर',
  'अमृतसर', 'प्रयागराज', 'इलाहाबाद', 'रांची', 'कोयंबटूर', 'जबलपुर', 'ग्वालियर', 'विजयवाड़ा', 'जोधपुर', 'मदुरै',
  'रायपुर', 'कोटा', 'गुवाहाटी', 'गुरुग्राम', 'गुड़गांव', 'नोएडा', 'औरंगाबाद', 'मैसूर', 'मैसूरु', 'कोच्चि', 'कोचीन',
  'एर्नाकुलम', 'तिरुवनंतपुरम', 'देहरादून', 'शिमला', 'पणजी', 'इंफाल', 'शिलांग', 'आइजोल', 'कोहिमा', 'गंगटोक',
  'अगरतला', 'ईटानगर', 'दिसपुर', 'भुवनेश्वर', 'कटक', 'नैनीताल', 'बिलासपुर',
])

// A court name must name a court: the words alone of a place or a direction ('West', 'New Delhi') are no court.
const COURT_KEYWORDS = new Set([
  'court', 'courts', 'tribunal', 'tribunals', 'commission', 'commissions', 'bench', 'benches', 'judicature', 'judge',
  'judges', 'justice', 'magistrate', 'magistrates', 'munsif', 'collector', 'commissioner', 'controller', 'adalat',
  'forum', 'forums', 'nyayalaya', 'nyaya',
  'nclt', 'nclat', 'itat', 'cestat', 'drt', 'drat', 'cat', 'sat', 'tdsat', 'ngt', 'mact', 'aft', 'cic', 'sic', 'nhrc',
  'shrc', 'rera', 'perda',
  'न्यायालय', 'न्यायालयों', 'अदालत', 'अदालतें', 'न्यायपीठ', 'पीठ', 'पीठों', 'अधिकरण', 'अधिकरणों', 'आयोग', 'आयोगों',
  'न्यायाधिकरण', 'फोरम', 'न्याय',
])

const BENCH_WORDS = new Set(['bench', 'benches', 'बेंच'])

const courtTokenOk = (raw: string): boolean => {
  if (raw === '&') return true
  const token = raw.replace(/^[("'“”‘’]+/u, '').replace(/[)"'“”‘’.,;:]+$/u, '')
  if (token === '' || token.includes('.')) return false
  return ENGLISH_COURT_WORDS.has(token.toLowerCase()) || HINDI_COURT_WORDS.has(token)
}

const courtFormOk = (text: string): boolean => {
  const tokens = text.split(/[\s\-\u2013\u2014]+/u).filter((token) => token !== '')
  return tokens.length > 0 && tokens.every(courtTokenOk)
}

// A court form built from known words that also names a court: 'West' and 'New Delhi' are rejected.
const validCourtForm = (text: string): boolean => {
  if (!courtFormOk(text)) return false
  return text.split(/[\s\-\u2013\u2014]+/u).some((raw) => {
    const token = raw.replace(/^[("'“”‘’]+/u, '').replace(/[)"'“”‘’.,;:]+$/u, '')
    return COURT_KEYWORDS.has(token.toLowerCase()) || COURT_KEYWORDS.has(token)
  })
}

// The seats of each High Court and the districts a court name may end with. A court form is kept only when its
// core is a known court and any words after a dash or comma name a bench or seat of that court or a place on this
// fixed list, so a word from a party's name that the court word list happens to allow ('West', 'Green') is left out.
const HIGH_COURT_SEATS: Readonly<Record<string, readonly string[]>> = {
  allahabad: ['lucknow'], andhra: [], arunachal: [], assam: [], bihar: [],
  bombay: ['nagpur', 'aurangabad', 'panaji', 'kolhapur', 'solapur', 'goa'],
  calcutta: ['port', 'blair', 'jalpaiguri'], chhattisgarh: ['bilaspur', 'jagdalpur'], delhi: [],
  gauhati: ['agartala', 'aizawl', 'diphu', 'dimapur', 'itanagar', 'kohima', 'shillong'],
  gujarat: [], himachal: [], jammu: ['srinagar', 'jammu'], kashmir: ['srinagar', 'jammu'],
  ladakh: ['srinagar', 'jammu'], jharkhand: [], karnataka: ['dharwad', 'kalaburagi', 'gulbarga'],
  kerala: [], madhya: ['gwalior', 'indore', 'jabalpur'], madras: ['madurai'], manipur: [], meghalaya: [],
  mizoram: [], nagaland: [], odisha: [], orissa: [], patna: [], punjab: ['chandigarh'],
  rajasthan: ['jaipur', 'jodhpur'], sikkim: [], telangana: [], tripura: [], uttarakhand: [], uttar: [],
  bengal: [],
}

const COURT_PLACES = new Set([
  'andhra', 'pradesh', 'arunachal', 'assam', 'bihar', 'chhattisgarh', 'goa', 'gujarat', 'haryana', 'himachal',
  'jharkhand', 'karnataka', 'kerala', 'madhya', 'maharashtra', 'manipur', 'meghalaya', 'mizoram', 'nagaland',
  'odisha', 'orissa', 'punjab', 'rajasthan', 'sikkim', 'tamil', 'telangana', 'tripura', 'uttar', 'uttarakhand',
  'bengal', 'delhi', 'chandigarh', 'jammu', 'kashmir', 'ladakh', 'lakshadweep', 'puducherry', 'pondicherry',
  'andaman', 'nicobar', 'dadra', 'nagar', 'haveli', 'daman', 'diu', 'islands', 'new', 'mumbai', 'bombay',
  'kolkata', 'calcutta', 'chennai', 'madras', 'bengaluru', 'bangalore', 'hyderabad', 'ahmedabad', 'pune',
  'surat', 'jaipur', 'lucknow', 'kanpur', 'nagpur', 'indore', 'thane', 'bhopal', 'visakhapatnam', 'patna',
  'vadodara', 'ghaziabad', 'ludhiana', 'agra', 'nashik', 'faridabad', 'meerut', 'rajkot', 'varanasi', 'srinagar',
  'amritsar', 'prayagraj', 'allahabad', 'ranchi', 'coimbatore', 'jabalpur', 'gwalior', 'vijayawada', 'jodhpur',
  'madurai', 'raipur', 'kota', 'guwahati', 'solapur', 'bareilly', 'noida', 'gurugram', 'gurgaon', 'aurangabad',
  'mysuru', 'mysore', 'thiruvananthapuram', 'kochi', 'cochin', 'ernakulam', 'greater', 'dehradun', 'shimla',
  'panaji', 'imphal', 'shillong', 'aizawl', 'kohima', 'gangtok', 'agartala', 'itanagar', 'dispur', 'bhubaneswar',
  'cuttack', 'port', 'blair', 'kavaratti', 'bilaspur', 'jagdalpur', 'dharwad', 'kalaburagi', 'gulbarga',
  'amaravati', 'jalpaiguri', 'diphu', 'dimapur', 'nainital',
])

const HINDI_PLACES = new Set([
  'आंध्र', 'अरुणाचल', 'असम', 'बिहार', 'छत्तीसगढ़', 'गोवा', 'गुजरात', 'हरियाणा', 'हिमाचल', 'झारखंड', 'कर्नाटक',
  'केरल', 'मध्य', 'महाराष्ट्र', 'मणिपुर', 'मेघालय', 'मिजोरम', 'नागालैंड', 'ओडिशा', 'ओडीसा', 'पंजाब', 'राजस्थान',
  'सिक्किम', 'तमिल', 'तमिलनाडु', 'नाडु', 'तेलंगाना', 'त्रिपुरा', 'उत्तर', 'उत्तराखंड', 'बंगाल', 'दिल्ली',
  'चंडीगढ़', 'जम्मू', 'कश्मीर', 'लद्दाख', 'पुदुचेरी', 'पांडिचेरी', 'दमन', 'दीव', 'दादरा', 'नगर', 'हवेली',
  'अंडमान', 'निकोबार', 'लक्षद्वीप', 'प्रदेश', 'द्वीप', 'भारत', 'नई', 'मुंबई', 'बॉम्बे', 'कोलकाता', 'कलकत्ता',
  'चेन्नई', 'मद्रास', 'बेंगलुरु', 'बैंगलोर', 'हैदराबाद', 'अहमदाबाद', 'पुणे', 'सूरत', 'जयपुर', 'लखनऊ', 'कानपुर',
  'नागपुर', 'इंदौर', 'भोपाल', 'विशाखापत्तनम', 'पटना', 'वडोदरा', 'गाजियाबाद', 'लुधियाना', 'आगरा', 'नाशिक',
  'फरीदाबाद', 'मेरठ', 'राजकोट', 'वाराणसी', 'श्रीनगर', 'अमृतसर', 'प्रयागराज', 'इलाहाबाद', 'रांची', 'कोयंबटूर',
  'जबलपुर', 'ग्वालियर', 'विजयवाड़ा', 'जोधपुर', 'मदुरै', 'रायपुर', 'कोटा', 'गुवाहाटी', 'गुरुग्राम', 'गुड़गांव',
  'नोएडा', 'औरंगाबाद', 'मैसूर', 'मैसूरु', 'कोच्चि', 'कोचीन', 'एर्नाकुलम', 'तिरुवनंतपुरम', 'देहरादून', 'शिमला',
  'पणजी', 'इंफाल', 'शिलांग', 'आइजोल', 'कोहिमा', 'गंगटोक', 'अगरतला', 'ईटानगर', 'दिसपुर', 'भुवनेश्वर', 'कटक',
])

const TAIL_FILLER = new Set(['bench', 'benches', 'at', 'seat', 'principal', 'permanent', 'division', 'बेंच'])
const DIRECTIONS = new Set(['north', 'south', 'east', 'west'])

const headTokensOf = (text: string): string[] =>
  text.split(/[\s\-–—,]+/u).map((raw) => raw.replace(/^[("'“”‘’]+/u, '').replace(/[)"'“”‘’.,;:]+$/u, ''))
    .filter((token) => token !== '').map((token) => token.toLowerCase())

// The core of a court name must itself name a known court: a High Court of a known State, a district or lower
// court, a tribunal or a commission. A High Court built only from allowlisted words ('West High Court') is no court.
// A direction word in the head ('Delhi West High Court') is as likely a surname as a place, so a head that holds
// one is kept only when the whole head names a known High Court or one of its seats.
const COURT_HEAD_FILLER = new Set(['high', 'court', 'of', 'the', 'and', '&', 'bench', 'at', 'seat'])
const knownCourtHead = (head: string): boolean => {
  if (!validCourtForm(head)) return false
  const tokens = headTokensOf(head)
  if (tokens.some((token) => DIRECTIONS.has(token))) {
    if (!tokens.includes('high') || !tokens.includes('court')) return false
    const known = new Set<string>(Object.keys(HIGH_COURT_SEATS))
    for (const seats of Object.values(HIGH_COURT_SEATS)) for (const seat of seats) known.add(seat)
    const core = tokens.filter((token) => !COURT_HEAD_FILLER.has(token))
    return core.length > 0 && core.every((token) => known.has(token))
  }
  if (tokens.includes('high') && tokens.includes('court')) {
    return tokens.some((token) => Object.hasOwn(HIGH_COURT_SEATS, token))
  }
  return true
}

// True when `tail` names a recognised seat, bench or district for the court in `head`.
const recognisedCourtTail = (head: string, tail: string): boolean => {
  const tailTokens = tail.split(/[\s\-–—,.()]+/u)
    .map((raw) => raw.replace(/^[("'“”‘’]+/u, '').replace(/[)"'“”‘’.,;:]+$/u, ''))
    .filter((token) => token !== '').map((token) => token.toLowerCase())
  if (tailTokens.length === 0) return false
  const headTokens = headTokensOf(head)
  const highCourtKey = headTokens.find((token) => Object.hasOwn(HIGH_COURT_SEATS, token))
  if (highCourtKey !== undefined) {
    const seats = new Set(HIGH_COURT_SEATS[highCourtKey] ?? [])
    const core = tailTokens.filter((token) => !TAIL_FILLER.has(token))
    return core.length > 0 && core.every((token) => seats.has(token))
  }
  if (head.includes('उच्च न्यायालय')) {
    const core = tailTokens.filter((token) => !TAIL_FILLER.has(token))
    return core.length > 0 && core.every((token) => HINDI_PLACES.has(token))
  }
  if (headTokens.includes('supreme') || head.includes('सर्वोच्च')) {
    return tailTokens.every((token) => token === 'india' || token === 'भारत')
  }
  return tailTokens.every((token) => (COURT_PLACES.has(token) || HINDI_PLACES.has(token)) && !DIRECTIONS.has(token))
}

/** The court form of a court field (the text, or the part before a dash, comma or bracket), or null. */
const knownCourtForm = (clean: string): string | null => {
  // A dash in the court field carries a note or a cause title: 'Delhi High Court — West' is Delhi High Court,
  // unless the dash names a bench seat of the court ('Allahabad High Court — Lucknow Bench').
  const dash = /[—–]|\s+-\s+/u.exec(clean)
  if (dash !== null && dash.index > 0) {
    const head = clean.slice(0, dash.index).trim()
    const tailText = clean.slice(dash.index)
    const tail = tailText.split(/[^\p{L}\p{M}\p{N}]+/u).map((word) => word.toLowerCase())
    if (knownCourtHead(head) && tail.some((word) => BENCH_WORDS.has(word))
      && recognisedCourtTail(head, tailText)) return clean
    if (knownCourtHead(head)) return head
  }
  // Words after a comma are kept only when they name a recognised seat, bench or district of this court.
  const segments = clean.split(',').map((segment) => segment.trim()).filter((segment) => segment !== '')
  if (segments.length > 1) {
    const head = segments[0] ?? ''
    if (!knownCourtHead(head)) return null
    const kept = [head]
    for (const segment of segments.slice(1)) {
      if (!recognisedCourtTail(head, segment)) break
      kept.push(segment)
    }
    return kept.join(', ')
  }
  if (knownCourtHead(clean)) return clean
  const at = clean.search(/[—–,\-([{]/u)
  if (at <= 0) return null
  const head = clean.slice(0, at).trim()
  return head !== '' && knownCourtHead(head) ? head : null
}

/** A court name safe for a calendar file, or null when it is not a known court form or names a party. */
export const safeCourtName = (court: string | null | undefined, options: CourtOptions = {}): string | null => {
  const clean = (court ?? '').replace(/\s+/gu, ' ').trim()
  if (clean === '') return null
  if (/[0-9\u0966-\u096F]+\s*[/\\\-–—]\s*[0-9\u0966-\u096F]{4}/u.test(clean)) return null
  const kept = knownCourtForm(clean)
  if (kept === null) return null
  if (CAUSE_CONNECTOR.test(kept)) return null
  const names = [...(options.partyNames ?? []), ...namesFromTitle(options.title)]
  if (containsAnyName(kept, names)) return null
  return kept
}
