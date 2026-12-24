// C4-2: the one function that writes register words into a paper. Waits for PR 98. No other code may do it.
// Names: every hidden person of the case whose name, alias, surname-only form or Hindi form stands in the words put
// comes along as a hidden word on the paper, with every spelling known of that person, so no paper of the case can
// send a hidden name. masking.ts is imported and never edited; the people list is read through hiddenPeople.
import type { CaseItemLink, CaseMatter, CasePerson, CaseStamp, CaseVersion, EntryContent, EntryKind } from './caseTypes'
import type { ChronologyEntry, Fact, MatterBodyV1, Party } from './matter'
import type { CasePaperState } from './caseTypes'
import { HIDDEN_WORD_DESCRIPTION } from './hiddenWords'
import { buildMaskMapFromParties, compareForm, isCommonWord, visibleNameParts } from './masking'
import { hiddenPeople } from './casePeople'
import { paperStateOf, withPaperState } from './caseMembership'
import { HINDI_COMMON_WORDS, HINDI_FIXED_EXPRESSIONS, isOrdinaryHindiWord, isOrdinaryNameWord, isOrdinaryWordAlsoName } from './hindiOrdinaryWords'
import { isCommonTableName, soundKeysOf, strictSoundKeysOf } from './caseSoundKeys'

export interface WordsToPut {
  entryId: string; version: CaseVersion
  /** date is allowed for an order: a row of dates with the order's date and text. */
  as: 'fact' | 'date' | 'impugned_order'
  /** The item of the paper whose words are replaced, or null to add a new one. */
  replaces: string | null
}
export interface PutResult { matter: CaseMatter; items: { entryId: string; itemId: string }[]; hiddenAdded: string[] }

const aliasesOf = (person: CasePerson): string[] =>
  (Array.isArray(person.aliases) ? person.aliases : []).filter((raw): raw is string => typeof raw === 'string')

const fold = (text: string): string => text.replace(/\s+/gu, ' ').trim()

const partyShapeOf = (person: CasePerson): Party =>
  ({ id: person.id, role: 'other_person', order: 0, name: person.name, aliases: aliasesOf(person), description: '' })

const ownKeysOf = (person: CasePerson): string[] => {
  const keys: string[] = []
  for (const raw of [person.name, ...aliasesOf(person)]) {
    const key = compareForm(typeof raw === 'string' ? raw : '')
    if (key !== '' && !keys.includes(key)) keys.push(key)
  }
  return keys
}

const partyKeys = (parties: readonly Party[]): Set<string> => {
  const keys = new Set<string>()
  for (const party of parties) {
    for (const raw of [party.name, ...(Array.isArray(party.aliases) ? party.aliases : [])]) {
      const key = compareForm(typeof raw === 'string' ? raw : '')
      if (key !== '') keys.add(key)
    }
  }
  return keys
}

// A hidden person's own words are hidden on their own too, even short ones ("Rao", a surname of three letters) that
// visibleNameParts leaves out: a later "Rao appeared" must hide. Two letters at least, and never a stop word or a title,
// so a common word of the drafts is not hidden for nothing.
// Known limit: bare initials ("K. Z. signed") are not hidden as stand-alone words; a name word is hidden only when
// it has two letters or more and is not a stop word, a title or a common word.
// Known limit: a surname shared by two hidden people takes the first person's token ("Rao" with hidden Mira Rao and
// Kiran Rao); unmask restores the exact text.
// Known limit: a hidden person is mentioned and added when only a visible party's close Devanagari spelling stands in
// the texts (visible "मिरा राव", hidden "मीरा राव"); hiding wins there and the visible full name keeps its own token.
const NAME_STOP_WORDS: ReadonlySet<string> = new Set([
  'of', 'and', 'the', 'for', 'at', 'in', 'on', 'to', 'by', 'from', 'with', 'as', 'is', 'was', 'are', 'were', 'be',
  'been', 'being', 'has', 'have', 'had', 'it', 'its', 'this', 'that', 'these', 'those', 'he', 'she', 'they', 'his',
  'her', 'their', 'him', 'them', 'we', 'you', 'i', 'a', 'an', 'or', 'not', 'no', 'but', 'so', 'than', 'then', 'when',
  'where', 'which', 'who', 'whom', 'whose', 'will', 'shall', 'may', 'must', 'can', 'could', 'would', 'should', 'do',
  'does', 'did', 'done', 'if', 'me', 'my', 'us', 'our', 'your', 'up', 'out', 'per', 'via', 'vs', 'mr', 'mrs', 'ms',
  'dr', 'shri', 'shree', 'sri', 'smt', 'prof', 'adv', 'advocate', 'justice', 'late', 'kumari', 'sr', 'jr', 'son',
  'daughter', 'wife', 'husband', 'widow', 'through', ...HINDI_COMMON_WORDS,
].map(compareForm))
const WORD_IN_NAME = /\p{L}[\p{L}\p{M}]*/gu
// Ordinary legal and English words of a body's name are never a standalone hidden alias: "State", "Bank" and
// "India" in "State Bank of India" would otherwise be masked in every later paper of the case.
const COMMON_NAME_WORDS: ReadonlySet<string> = new Set((
  'state states bank banks india indian union government govt company companies limited ltd liability llp co pvt '
  + 'corporation corporations authority authorities commission commissions commissioner board boards council councils '
  + 'ministry ministries department departments directorate bureau insurance assurance insurer university universities '
  + 'institute institutes institution institutions committee committees society societies trust trusts municipal '
  + 'municipality panchayat police tribunal tribunals court courts bench judge judges justice high supreme district '
  + 'sessions act acts code codes rule rules order orders section sections regulation regulations schedule article '
  + 'articles petitioner petitioners respondent respondents applicant applicants opposite party parties plaintiff '
  + 'plaintiffs defendant defendants person persons public private national central general chief principal vice '
  + 'senior junior deputy additional joint assistant head officer officers office offices branch branches division '
  + 'divisions regional zonal secretary director inspector collector tehsildar registrar treasury magistrate nagar '
  + 'village tehsil pargana thana station road street colony '
  + 'enterprise enterprises trader traders industry industries associate associates firm firms partnership '
  + 'एंटरप्राइजेज एंटरप्राइज़ेज एंटरप्राइज़ ट्रेडर्स ट्रेडर इंडस्ट्रीज इंडस्ट्री इण्डस्ट्रीज एसोसिएट्स एसोसिएट '
  + 'कंपनी कम्पनी लिमिटेड प्राइवेट एलएलपी उद्योग व्यापार व्यापारी फर्म कंपनियां'
).trim().split(/\s+/u).map(compareForm))
const letterCount = (word: string): number => {
  let count = 0
  for (const char of word) {
    if (/\p{L}/u.test(char)) count += 1
    else if (/[\u093E-\u094C\u0962\u0963\u0901-\u0903]/u.test(char)) count += 1
  }
  return count
}
const isStandaloneNameWord = (word: string): boolean => {
  const key = compareForm(word)
  return letterCount(word) >= 2 && key !== '' && !NAME_STOP_WORDS.has(key) && !isCommonWord(word)
    && !COMMON_NAME_WORDS.has(key)
}
// A word of a person's own name that is also an ordinary word (दिया, राम, राज, Kumari): never dropped from the
// person's name, hidden where the name stands unless it stands in a listed fixed expression (राम नवमी).
const personNameWords = (person: CasePerson): string[] => {
  const words: string[] = []
  const seen = new Set<string>()
  for (const raw of [person.name, ...aliasesOf(person)]) {
    if (typeof raw !== 'string') continue
    for (const match of raw.matchAll(WORD_IN_NAME)) {
      const word = match[0]
      const key = compareForm(word)
      if (key === '' || seen.has(key) || letterCount(word) < 2) continue
      if (isCommonWord(word) || COMMON_NAME_WORDS.has(key)) continue
      if (NAME_STOP_WORDS.has(key) && !isSoftNameWord(word)) continue
      seen.add(key)
      words.push(word)
    }
  }
  return words
}
const isSoftNameWord = (word: string): boolean => {
  if (typeof word !== 'string' || word === '') return false
  const key = compareForm(word)
  if (key === '') return false
  if (key === 'kumari') return true
  if (isOrdinaryNameWord(word) || isOrdinaryWordAlsoName(word)) return true
  if (LATIN_WORD.test(word)) return devanagariVariantList(word).some((variant) =>
    isOrdinaryNameWord(variant) || isOrdinaryWordAlsoName(variant))
  return false
}

// ---- Where a word of a name that is also an ordinary Hindi word hides --------------------------------------------
// A word of a person's name that is ordinary Hindi too (कमल, सागर, सरकार, दास, राज्य, पाल, दिया, राम ...) is HIDDEN as a
// single word unless its place clearly shows the ordinary meaning: fixed official phrases (राज्य सरकार, भारत सरकार,
// केंद्र सरकार, सरकारी, सरकार द्वारा जारी ...), listed fixed expressions (राम नवमी, राज का मामला) and a short list of
// plain everyday idioms (कमल का फूल, पाल रखा था, दिया गया, दिया है, दिया था, दे दिया, पूजा करना ...). Where the sentence
// leaves it open the word is hidden: leaving a real mention readable is the worse fault.
const TITLE_BEFORE: ReadonlySet<string> = new Set(['श्री', 'श्रीमती', 'सुश्री', 'कुमारी', 'डॉ', 'अधिवक्ता',
  'श्रीमान', 'श्रीयुत', 'प्रोफेसर', 'डॉक्टर', 'मिस्टर', 'मिस', 'मिसेज'].map(compareForm))
const PERSON_WORD_BEFORE: ReadonlySet<string> = new Set(['पुत्र', 'पुत्री', 'पति', 'पत्नी', 'पिता', 'माता', 'भाई',
  'बहन', 'बेटा', 'बेटी', 'दादा', 'दादी', 'चाचा', 'चाची', 'मामा', 'मामी', 'नाना', 'नानी', 'ससुर', 'सास',
  'नामक', 'नाम', 'गवाह', 'अभियुक्त', 'आरोपी', 'वादी', 'प्रतिवादी', 'याची', 'आवेदक', 'निवासी', 'बुलाया',
  'बुलाई', 'बुलाए'].map(compareForm))
const PERSON_WORD_AFTER: ReadonlySet<string> = new Set(['कहा', 'कही', 'कहे', 'बताया', 'बताई', 'बताए', 'बुलाया',
  'बुलाई', 'बुलाए', 'पुत्र', 'पुत्री', 'पति', 'पत्नी', 'पिता', 'माता', 'भाई', 'बहन', 'बेटा', 'बेटी', 'दादा',
  'दादी', 'चाचा', 'चाची', 'मामा', 'मामी', 'नाना', 'नानी', 'ससुर', 'सास', 'पुत्रवधू', 'दामाद', 'वारिस',
  'अभिभावक', 'संरक्षक', 'विधवा', 'गवाह', 'गवाही', 'बयान', 'हलफनामा', 'आवेदन', 'याचिका', 'अपील', 'शिकायत',
  'रिपोर्ट', 'नोटिस', 'सूचना', 'नाम', 'नामक', 'निवासी', 'पेश', 'दाखिल', 'दायर', 'हाजिर', 'उपस्थित', 'गिरफ्तार',
  'स्वीकार', 'इनकार', 'माँगा', 'माँगी', 'दिया', 'दिए', 'लिया', 'किया', 'किए', 'भेजा', 'भेजी', 'भेजे', 'लिखा',
  'लिखी', 'लिखे', 'हस्ताक्षर', 'शपथ'].map(compareForm))
const POSTPOSITION_AFTER: ReadonlySet<string> = new Set(['ने', 'को', 'के', 'की', 'का', 'से', 'द्वारा', 'में', 'पर',
  'तक'].map(compareForm))
const PERSON_VERB_AFTER: ReadonlySet<string> = new Set(['आया', 'आई', 'आए', 'गया', 'गई', 'गए', 'बोला', 'बोली',
  'बोले', 'जी', 'साहब', 'साहिब', 'वाला', 'वाली', 'वाले'].map(compareForm))
const OFFICIAL_BODY_BEFORE: ReadonlySet<string> = new Set(['राज्य', 'भारत', 'केंद्र', 'केन्द्र', 'प्रदेश'].map(compareForm))
const keysOf = (words: readonly string[]): ReadonlySet<string> => new Set(words.map(compareForm))
// Everyday idioms that show the ordinary meaning of a word which is also a name. Kept short: a position outside them
// is read as the name (hiding wins when unsure).
const KAMAL_ORDINARY = keysOf(['फूल', 'फूलों', 'फूलो', 'पत्ती', 'पत्तियों', 'पत्ते', 'जड़', 'डंठल', 'बीज', 'बीजों',
  'तालाब', 'सरोवर', 'जल', 'बाग', 'बगीचे', 'खिला', 'खिली', 'खिले', 'खिलता', 'खिलती', 'खिलते'])
const PAL_VERB_AFTER = keysOf(['रखा', 'रखी', 'रखे', 'रखने', 'रखता', 'रखती', 'रखते', 'रहा', 'रही', 'रहे', 'रहने',
  'पालना', 'पालन', 'पोषण'])
const DIYA_VERB_AFTER = keysOf(['गया', 'गई', 'गए', 'है', 'हैं', 'था', 'थी', 'थे', 'होगा', 'होगी', 'होंगे', 'जाए',
  'जाएगा', 'जाएगी', 'जाएं', 'जाता', 'जाती', 'जाते', 'जाना', 'करता', 'करती', 'करते', 'करना'])
const RAM_AFTER = keysOf(['नवमी', 'लीला', 'रक्षा', 'बाण', 'कहानी'])
const PUJA_VERB_AFTER = keysOf(['करना', 'करता', 'करती', 'करते', 'करने', 'करूँ', 'करें', 'करे', 'करेगा', 'करूँगा',
  'कराया', 'कराते', 'करवाया', 'करवाते', 'पाठ', 'अर्चना'])
const PUJA_AUX_AFTER = keysOf(['गई', 'गया', 'गए', 'जाती', 'जाता', 'जाते', 'है', 'था', 'थी', 'रस्म'])
const PUJA_PLACE_AFTER = keysOf(['होता', 'होती', 'होते', 'लगता', 'लगती', 'लगते', 'समय', 'स्थान', 'शामिल', 'व्यस्त',
  'रत', 'मग्न'])
const SAGAR_PLACE_AFTER = keysOf(['लहरें', 'लहरों', 'लहर', 'पानी', 'जल', 'तट', 'किनारे', 'गहराई', 'मिल', 'मिलता',
  'मिलती', 'मिलते', 'बाढ़'])
const KIRAN_PLACE_AFTER = keysOf(['रोशनी', 'प्रकाश', 'धूप', 'किरण', 'मार', 'चमक'])
const KIRAN_VERB_AFTER = keysOf(['पड़ी', 'पड़', 'पड़ती', 'पड़ता', 'आई', 'गिरी', 'चमकी'])
const CHANDAN_PLACE_AFTER = keysOf(['लकड़ी', 'लकड़ियाँ', 'खुशबू', 'इत्र', 'तेल', 'पाउडर', 'लेप', 'पेड़', 'वृक्ष', 'टुकड़ा'])
const PAWAN_VERB_AFTER = keysOf(['चल', 'चलती', 'चलता', 'चले', 'चलने', 'बह', 'बहती', 'बहता', 'बहे', 'धीरे', 'तेज़', 'जोर'])
const PAWAN_PLACE_AFTER = keysOf(['पर्दा', 'पत्ते', 'पत्तियाँ', 'झूला', 'कंपन', 'ठंडक', 'हवा'])
const STATE_AFTER = keysOf(['सरकार', 'सरकारी', 'सरकारें', 'सरकारों', 'में', 'के', 'की', 'का', 'को', 'से', 'द्वारा',
  'पर', 'अंतर्गत', 'स्तर', 'सूची'])
const NOTICE_AFTER = keysOf(['जारी', 'अधिसूचित', 'घोषित', 'प्रकाशित', 'निकाला'])
const PLACE_OF = keysOf(['का', 'के', 'की'])
const isClearlyOrdinary = (tokens: readonly string[], at: number,
  sentenceFinal?: (at: number) => boolean): boolean => {
  const token = compareForm(tokens[at] ?? '')
  if (token === '') return false
  if (token.startsWith(compareForm('सरकारी'))) return true
  const prev = at > 0 ? compareForm(tokens[at - 1] as string) : ''
  const next = at + 1 < tokens.length ? compareForm(tokens[at + 1] as string) : ''
  const next2 = at + 2 < tokens.length ? compareForm(tokens[at + 2] as string) : ''
  if (token === compareForm('सरकार')) {
    if (OFFICIAL_BODY_BEFORE.has(prev)) return true
    if (next === compareForm('द्वारा') && NOTICE_AFTER.has(next2)) return true
  }
  if (OFFICIAL_BODY_BEFORE.has(token) && next === compareForm('सरकार')) return true
  if (token === compareForm('राज्य') && STATE_AFTER.has(next)) return true
  if (token === compareForm('कमल')) {
    if (KAMAL_ORDINARY.has(next)) return true
    if (PLACE_OF.has(next) && KAMAL_ORDINARY.has(next2)) return true
  }
  if (token === compareForm('पाल')) {
    if (PAL_VERB_AFTER.has(next)) return true
    if ((next === compareForm('के') || next === compareForm('पर')) && keysOf(['किनारे', 'किनारा', 'किनारों']).has(next2)) return true
  }
  if (token === compareForm('दिया')) {
    if (prev === compareForm('दे')) return true
    if (DIYA_VERB_AFTER.has(next)) return true
    if (next === '' || (sentenceFinal !== undefined && sentenceFinal(at))) return true
  }
  if (token === compareForm('राम') && RAM_AFTER.has(next)) return true
  if (token === compareForm('पूजा')) {
    if (PUJA_VERB_AFTER.has(next)) return true
    if ((next === compareForm('की') || next === compareForm('किए')) && PUJA_AUX_AFTER.has(next2)) return true
    if (next === compareForm('में') && PUJA_PLACE_AFTER.has(next2)) return true
  }
  if (token === compareForm('सागर')) {
    if (PLACE_OF.has(next) && SAGAR_PLACE_AFTER.has(next2)) return true
    if (next === compareForm('में') && SAGAR_PLACE_AFTER.has(next2)) return true
  }
  if (token === compareForm('किरण')) {
    if (PLACE_OF.has(next) && KIRAN_PLACE_AFTER.has(next2)) return true
    if (KIRAN_VERB_AFTER.has(next)) return true
  }
  if (token === compareForm('चंदन') && PLACE_OF.has(next) && CHANDAN_PLACE_AFTER.has(next2)) return true
  if (token === compareForm('पवन')) {
    if (PAWAN_VERB_AFTER.has(next)) return true
    if (next === compareForm('से') && PAWAN_PLACE_AFTER.has(next2)) return true
  }
  return false
}
interface OrdinaryPlace { lo: number; hi: number; bare: boolean }
const ordinaryPlaceIn = (tokens: readonly string[], at: number, nameParts: readonly string[],
  fixed: boolean, sentenceFinal?: (at: number) => boolean): OrdinaryPlace | null => {
  if (fixed) return null
  const token = tokens[at]
  if (typeof token !== 'string' || token === '') return null
  if (isClearlyOrdinary(tokens, at, sentenceFinal)) return null
  if (!DEVANAGARI.test(token)) return { lo: at, hi: at, bare: true }
  const prev = at > 0 ? tokens[at - 1] as string : undefined
  const next = at + 1 < tokens.length ? tokens[at + 1] as string : undefined
  const next2 = at + 2 < tokens.length ? tokens[at + 2] as string : undefined
  const prevDev = prev !== undefined && DEVANAGARI.test(prev)
  const nextDev = next !== undefined && DEVANAGARI.test(next)
  // A lone Devanagari name token in a Latin sentence keeps the older hiding: the sentence leaves it open.
  if (!prevDev && !nextDev) return { lo: at, hi: at, bare: true }
  const tokenKey = compareForm(token)
  const others = nameParts.filter((part) => compareForm(part) !== tokenKey
    && !(DEVANAGARI.test(part) && DEVANAGARI.test(token) && sameDevanagari(part, token))
    && !formsMatch(part, token))
  const isOtherName = (candidate: string | undefined): boolean => candidate !== undefined
    && others.some((part) => formsMatch(part, candidate)
      || (DEVANAGARI.test(part) && DEVANAGARI.test(candidate) && sameDevanagari(part, candidate)))
  let lo = at
  let hi = at
  let cue = false
  if (prev !== undefined && (TITLE_BEFORE.has(compareForm(prev)) || PERSON_WORD_BEFORE.has(compareForm(prev))
    || isOtherName(prev))) { lo = at - 1; cue = true }
  if (next !== undefined) {
    const nextKey = compareForm(next)
    if (PERSON_VERB_AFTER.has(nextKey) || isOtherName(next)) {
      hi = at + 1; cue = true
    } else if (nextKey === compareForm('ने')) {
      hi = at + 1; cue = true
    } else if (POSTPOSITION_AFTER.has(nextKey)) {
      if (next2 !== undefined && (PERSON_WORD_AFTER.has(compareForm(next2)) || isOtherName(next2))) {
        hi = at + 2; cue = true
      }
    }
  }
  if (cue) return { lo, hi, bare: false }
  // No cue word: hide the word with the words of its own sentence beside it, so a clear ordinary use of the same
  // word elsewhere in the paper (कमल का फूल) stays readable while this mention hides.
  const endsBefore = (index: number): boolean => sentenceFinal !== undefined && sentenceFinal(index)
  if (prevDev && prev !== undefined && !endsBefore(at - 1)) lo = at - 1
  if (nextDev && next !== undefined && !endsBefore(at)) {
    hi = at + 1
    if (next2 !== undefined && DEVANAGARI.test(next2) && !endsBefore(at + 1)) hi = at + 2
  }
  return { lo, hi, bare: false }
}

// A Hindi postposition written together with a name word (closed list): the rest after the name part must be exactly
// one of these, so a longer word such as "राजस्थान" or "रामायण" is never cut.
const JOINED_POSTPOSITIONS: readonly string[] = ['ने', 'को', 'का', 'की', 'के', 'से', 'में', 'पर', 'तक', 'द्वारा',
  'वाला', 'वाले', 'वाली', 'जी']

// ---- Devanagari spellings of a hidden person's Latin word --------------------------------------------------------
const LATIN_WORD = /^[A-Za-z]+$/u
const DEVANAGARI = /[\u0900-\u097F]/u
const HALANT = '\u094D'
// A Latin word and a Devanagari word of one rough sound read as one name word (Vikram/विक्रम, Singh/सिंह through the
// common-name table); two spellings of one common name in the same script match through their table key.
const soundMatches = (one: string, two: string): boolean => {
  if (typeof one !== 'string' || typeof two !== 'string' || one === '' || two === '') return false
  if (compareForm(one) === compareForm(two)) return true
  const cross = DEVANAGARI.test(one) !== DEVANAGARI.test(two)
  const keys = strictSoundKeysOf(two)
  if (keys.length === 0) return false
  for (const key of strictSoundKeysOf(one)) {
    if (!keys.includes(key)) continue
    if (cross || key.startsWith('t:')) return true
  }
  return false
}
// A Persian or Urdu sound may be written plain, with a nukta or with the precomposed nukta letter: z is
// ज, ज़ or ज़, and likewise for f, q, kh and gh.
const nuktaForms = (plain: string, precomposed: string): readonly string[] =>
  [plain, `${plain}\u093C`, precomposed]
const ROMAN_CONSONANT: Readonly<Record<string, readonly string[]>> = {
  chh: ['\u091B'], ksh: ['\u0915\u094D\u0937'], gy: ['\u091C\u094D\u091E'],
  kh: nuktaForms('\u0916', '\u0959'), gh: nuktaForms('\u0918', '\u095A'),
  ch: ['\u091A'], jh: ['\u091D'], th: ['\u0925', '\u0920'], dh: ['\u0927'], ph: ['\u092B'], bh: ['\u092D'],
  sh: ['\u0936', '\u0937'], k: ['\u0915'], g: ['\u0917'], c: ['\u091A'], j: ['\u091C'],
  z: nuktaForms('\u091C', '\u095B'),
  t: ['\u091F', '\u0924'], d: ['\u0921', '\u0926'], n: ['\u0928', '\u0923'], p: ['\u092A'], b: ['\u092C'],
  m: ['\u092E'], y: ['\u092F'], r: ['\u0930'], l: ['\u0932'], v: ['\u0935'], w: ['\u0935'], s: ['\u0938'],
  h: ['\u0939'], f: nuktaForms('\u092B', '\u095E'), q: nuktaForms('\u0915', '\u0958'), x: ['\u0915\u094D\u0938'],
}
const ROMAN_VOWEL_SIGN: Readonly<Record<string, readonly string[]>> = {
  a: ['', '\u093E'], aa: ['\u093E'], i: ['\u093F', '\u0940'], ee: ['\u0940'], ii: ['\u0940'], u: ['\u0941', '\u0942'],
  oo: ['\u0942'], uu: ['\u0942'], e: ['\u0947', ''], ai: ['\u0948'], o: ['\u094B', '\u094C'], au: ['\u094C'],
}
const ROMAN_VOWEL_FREE: Readonly<Record<string, readonly string[]>> = {
  a: ['\u0905', '\u0906'], aa: ['\u0906'], i: ['\u0907', '\u0908'], ee: ['\u0908'], ii: ['\u0908'],
  u: ['\u0909', '\u090A'], oo: ['\u090A'], uu: ['\u090A'], e: ['\u090F'], ai: ['\u0910'],
  o: ['\u0913', '\u0914'], au: ['\u0914'],
}
interface RomanToken { kind: 'consonant' | 'vowel' | 'other'; roman: string }
const tokenAt = (word: string, index: number): RomanToken | undefined => {
  for (let length = 4; length > 0; length -= 1) {
    const part = word.slice(index, index + length)
    if (part.length !== length) continue
    if (ROMAN_CONSONANT[part] !== undefined) return { kind: 'consonant', roman: part }
    if (ROMAN_VOWEL_SIGN[part] !== undefined) return { kind: 'vowel', roman: part }
  }
  return index < word.length ? { kind: 'other', roman: word.charAt(index) } : undefined
}
const romanTokens = (word: string): RomanToken[] => {
  const tokens: RomanToken[] = []
  let index = 0
  while (index < word.length) {
    const token = tokenAt(word, index)
    if (token === undefined) break
    tokens.push(token)
    index += token.roman.length
  }
  return tokens
}
const MAX_DEV_VARIANTS = 128
// Every likely Devanagari reading of one Latin word: ambiguous sounds (t/d/n, short or long a) give the variants a
// name may be written with, so "Tandakar" also hides "टंडाकर" and "Rao" hides "राव".
const variantListCache = new Map<string, string[]>()
const devanagariVariantList = (word: string): string[] => {
  const cached = variantListCache.get(word)
  if (cached !== undefined) return cached
  const lower = word.toLowerCase()
  const variants = new Set<string>()
  const render = (tokens: readonly RomanToken[]): string[] => {
    let out: string[] = ['']
    tokens.forEach((token, index) => {
      const next = tokens[index + 1]
      const previous = tokens[index - 1]
      let options: readonly string[]
      if (token.kind === 'consonant') {
        const letters = ROMAN_CONSONANT[token.roman] ?? [token.roman]
        if (next !== undefined && next.kind === 'consonant') {
          const joined = letters.map((letter) => letter + HALANT)
          const bare = letters
          options = (token.roman === 'n' || token.roman === 'm') && index > 0
            ? ['\u0902', ...joined, ...bare] : [...joined, ...bare]
        } else {
          options = letters
        }
      } else if (token.kind === 'vowel') {
        options = previous !== undefined && previous.kind === 'consonant'
          ? (ROMAN_VOWEL_SIGN[token.roman] ?? [token.roman])
          : (ROMAN_VOWEL_FREE[token.roman] ?? [token.roman])
      } else {
        options = [token.roman]
      }
      const grown: string[] = []
      for (const base of out) {
        for (const option of options) {
          if (grown.length >= MAX_DEV_VARIANTS) break
          grown.push(base + option)
        }
      }
      out = grown
    })
    return out
  }
  if (lower.endsWith('ao') && lower.length > 2) {
    for (const stem of render(romanTokens(lower.slice(0, -2)))) variants.add(stem + '\u093E\u0935')
  }
  for (const reading of render(romanTokens(lower))) variants.add(reading)
  const out = [...variants]
  variantListCache.set(word, out)
  return out
}
const readingsCache = new Map<string, string[][][]>()
// One Devanagari reading of a Latin word is a list of token options, matched position by position against a
// Devanagari word: no cross product of all readings, so a long name such as "Chandratandakar" is never cut off.
const devanagariReadings = (word: string): string[][][] => {
  const cached = readingsCache.get(word)
  if (cached !== undefined) return cached
  const out = devanagariReadingsCompute(word)
  readingsCache.set(word, out)
  return out
}
const devanagariReadingsCompute = (word: string): string[][][] => {
  if (!LATIN_WORD.test(word)) return []
  const lower = word.toLowerCase()
  const tokens = romanTokens(lower)
  if (tokens.length === 0) return []
  const readingOf = (list: readonly RomanToken[]): string[][] => list.map((token, index) => {
    const next = list[index + 1]
    const previous = list[index - 1]
    if (token.kind === 'consonant') {
      const letters = ROMAN_CONSONANT[token.roman] ?? [token.roman]
      if (next !== undefined && next.kind === 'consonant') {
        const joined = letters.map((letter) => letter + HALANT)
        const bare = letters
        return (token.roman === 'n' || token.roman === 'm') && index > 0
          ? ['\u0902', ...joined, ...bare] : [...joined, ...bare]
      }
      return [...letters]
    }
    if (token.kind === 'vowel') {
      return previous !== undefined && previous.kind === 'consonant'
        ? [...(ROMAN_VOWEL_SIGN[token.roman] ?? [token.roman])]
        : [...(ROMAN_VOWEL_FREE[token.roman] ?? [token.roman])]
    }
    return [token.roman]
  })
  const readings = [readingOf(tokens)]
  if (lower.endsWith('ao') && lower.length > 2) {
    const stemTokens = romanTokens(lower.slice(0, -2))
    if (stemTokens.length > 0) readings.push([...readingOf(stemTokens), ['\u093E\u0935']])
  }
  return readings
}
const matchesReading = (candidate: string, reading: readonly (readonly string[])[]): boolean => {
  let positions = new Set<number>([0])
  for (const options of reading) {
    const next = new Set<number>()
    for (const position of positions) {
      for (const option of options) {
        if (candidate.startsWith(option, position)) next.add(position + option.length)
      }
    }
    if (next.size === 0) return false
    positions = next
  }
  return positions.has(candidate.length)
}
// Two Devanagari spellings of one sound also count as close when they differ only in vowel length (ी/ि, ू/ु),
// a nukta or anusvara (canonicalDevanagari), or a doubled consonant written with a halant. A visible party's
// spelling that is close to a hidden person's word is shared, so hiding wins where the word stands on its own.
const closeDevanagariKey = (word: string): string => canonicalDevanagari(
  word.replace(/([\u0900-\u097F])\u094D\1/gu, '$1'))
  .replace(/\u0940/gu, '\u093F').replace(/\u0942/gu, '\u0941')
  .replace(/\u0908/gu, '\u0907').replace(/\u090A/gu, '\u0909')
const devanagariMatches = (candidate: string, latinWord: string): boolean => {
  if (candidate === '' || !LATIN_WORD.test(latinWord)) return false
  if (soundMatches(candidate, latinWord)) return true
  if (devanagariReadings(latinWord).some((reading) => matchesReading(candidate, reading))) return true
  if (!DEVANAGARI.test(candidate)) return false
  const key = closeDevanagariKey(candidate)
  return devanagariVariantList(latinWord).some((variant) => closeDevanagariKey(variant) === key)
}
const TEXT_WORD = /[\p{L}\p{M}\p{N}]+/gu
const spellingCache = new Map<string, string[]>()
const devanagariSpellingsOf = (word: string): string[] => {
  const cached = spellingCache.get(word)
  if (cached !== undefined) return cached
  if (!LATIN_WORD.test(word)) {
    spellingCache.set(word, [])
    return []
  }
  const out = devanagariVariantList(word).filter((dev) => {
    const key = compareForm(dev)
    return key !== '' && isStandaloneNameWord(dev)
  })
  spellingCache.set(word, out)
  return out
}
// ---- Other Devanagari spellings of one Devanagari word ---------------------------------------------------------
// A sound written with or without a nukta or with its precomposed letter (ज, ज़, ज़) is one sound, and an anusvara is
// another way of writing the nasal and halant before a consonant (कं, कम्). Each spelling of a registered Devanagari
// name brings the others along, so a hidden person is hidden whichever way the paper spells the name.
const NUKTA_GROUPS: readonly (readonly string[])[] = [
  ['\u091C', '\u091C\u093C', '\u095B'], ['\u0915', '\u0915\u093C', '\u0958'],
  ['\u0916', '\u0916\u093C', '\u0959'], ['\u0917', '\u0917\u093C', '\u095A'],
  ['\u092B', '\u092B\u093C', '\u095E'], ['\u0921', '\u0921\u093C', '\u095C'],
  ['\u0922', '\u0922\u093C', '\u095D'], ['\u092F', '\u092F\u093C', '\u095F'],
]
const NUKTA_ALTERNATIVES: ReadonlyMap<string, readonly string[]> = new Map(
  NUKTA_GROUPS.flatMap((group) => group.map((form) => [form, group] as const)))
const NASAL_HALANT: readonly string[] = ['\u092E\u094D', '\u0928\u094D', '\u0923\u094D']
const MAX_SCRIPT_VARIANTS = 64
const nuktaVariantList = (word: string): string[] => {
  let out: string[] = ['']
  let at = 0
  while (at < word.length) {
    let piece = word.charAt(at)
    at += 1
    if (at < word.length && word.charAt(at) === '\u093C') { piece += '\u093C'; at += 1 }
    const options = NUKTA_ALTERNATIVES.get(piece) ?? [piece]
    const grown: string[] = []
    for (const base of out) {
      for (const option of options) {
        if (grown.length >= MAX_SCRIPT_VARIANTS) break
        grown.push(base + option)
      }
    }
    out = grown
  }
  return out
}
const anusvaraVariantList = (word: string): string[] => {
  const out = new Set<string>([word])
  const queue = [word]
  while (queue.length > 0 && out.size < MAX_SCRIPT_VARIANTS) {
    const current = queue.shift() as string
    const nexts: string[] = []
    const anusvara = current.indexOf('\u0902')
    if (anusvara >= 0) {
      for (const nasal of NASAL_HALANT) nexts.push(current.slice(0, anusvara) + nasal + current.slice(anusvara + 1))
    }
    for (const nasal of NASAL_HALANT) {
      const at = current.indexOf(nasal)
      if (at > 0) { nexts.push(current.slice(0, at) + '\u0902' + current.slice(at + nasal.length)); break }
    }
    for (const next of nexts) {
      if (out.has(next) || out.size >= MAX_SCRIPT_VARIANTS) continue
      out.add(next)
      queue.push(next)
    }
  }
  return [...out]
}
const scriptVariantCache = new Map<string, string[]>()
const scriptVariantsOf = (word: string): string[] => {
  const held = scriptVariantCache.get(word)
  if (held !== undefined) return held
  const out: string[] = []
  const seen = new Set<string>()
  for (const withNukta of nuktaVariantList(word)) {
    for (const variant of anusvaraVariantList(withNukta)) {
      if (seen.has(variant) || out.length >= MAX_SCRIPT_VARIANTS) continue
      seen.add(variant)
      out.push(variant)
    }
  }
  scriptVariantCache.set(word, out)
  return out
}
// A Devanagari word with its nukta forms reduced to the plain letter and its nasal and halant to the anusvara: two
// words with one key are two spellings of the same sound.
const canonicalDevanagari = (word: string): string => {
  let out = ''
  let at = 0
  while (at < word.length) {
    let piece = word.charAt(at)
    at += 1
    if (at < word.length && word.charAt(at) === '\u093C') { piece += '\u093C'; at += 1 }
    const group = NUKTA_ALTERNATIVES.get(piece)
    out += group !== undefined ? (group[0] as string) : piece
  }
  for (const nasal of NASAL_HALANT) out = out.split(nasal).join('\u0902')
  return out
}
const sameDevanagari = (one: string, two: string): boolean =>
  compareForm(one) === compareForm(two)
  || (DEVANAGARI.test(one) && DEVANAGARI.test(two)
    && (canonicalDevanagari(one) === canonicalDevanagari(two) || closeDevanagariKey(one) === closeDevanagariKey(two)
      || soundMatches(one, two)))
// A spelling that matches only through closeDevanagariKey: not identical and not the same canonical (nukta or
// anusvara) key, only the same sound with a short or long vowel or a doubled consonant.
const isCloseOnlyDevanagari = (token: string, word: string): boolean =>
  DEVANAGARI.test(token) && DEVANAGARI.test(word)
  && compareForm(token) !== compareForm(word)
  && canonicalDevanagari(token) !== canonicalDevanagari(word)
  && closeDevanagariKey(token) === closeDevanagariKey(word)
const isCloseOnlyReading = (token: string, latinWord: string): boolean => {
  if (!DEVANAGARI.test(token) || !LATIN_WORD.test(latinWord)) return false
  if (soundMatches(token, latinWord)) return false
  if (devanagariReadings(latinWord).some((reading) => matchesReading(token, reading))) return false
  const variants = devanagariVariantList(latinWord)
  if (!variants.some((variant) => closeDevanagariKey(variant) === closeDevanagariKey(token))) return false
  return !variants.some((variant) => canonicalDevanagari(variant) === canonicalDevanagari(token))
}
/** Devanagari words of a Latin name or alias, and the other spellings of a name written in that script. */
export const devanagariWordsOfName = (raw: string): string[] => {
  if (typeof raw !== 'string') return []
  const out: string[] = []
  for (const match of raw.matchAll(WORD_IN_NAME)) {
    const word = match[0]
    const candidates = DEVANAGARI.test(word) ? scriptVariantsOf(word) : devanagariSpellingsOf(word)
    for (const candidate of candidates) {
      if (!isStandaloneNameWord(candidate) || out.includes(candidate)) continue
      out.push(candidate)
    }
  }
  return out
}

// ---- Devanagari aliases of a hidden person --------------------------------------------------------------------
// Every Devanagari reading a name can be written with is carried when the person is named in the texts: the readings
// of each word of the name, and a full Hindi phrase reading when a word of the phrase is an ordinary Hindi word and
// so is never a single alias of its own (राम नवमी stays readable, राम प्रसाद hides whole).
const wordReadings = (word: string): string[] => {
  if (LATIN_WORD.test(word)) return devanagariSpellingsOf(word)
  if (DEVANAGARI.test(word)) return scriptVariantsOf(word).filter((variant) => isStandaloneNameWord(variant))
  return []
}
const singleReadings = (word: string): string[] =>
  wordReadings(word).filter((variant) => isStandaloneNameWord(variant) && !isOrdinaryHindiWord(variant))
// A full name's Devanagari phrase readings are a cross product of its words' readings; a long name with many
// ambiguous sounds would otherwise produce thousands of aliases. The first readings of each word are kept.
const MAX_PHRASE_READINGS = 512
const phraseReadingsOf = (fullNames: readonly string[], needsPhrase: (token: string) => boolean): string[] => {
  const out: string[] = []
  for (const raw of fullNames) {
    const tokens = raw.trim().split(/\s+/u).filter((token) => token !== '')
    if (tokens.length < 2) continue
    const options: string[][] = []
    let usable = true
    let needed = false
    for (const token of tokens) {
      const readings = wordReadings(token)
      if (readings.length === 0) { usable = false; break }
      if (needsPhrase(token)) needed = true
      options.push(readings)
    }
    if (!usable || !needed) continue
    let combos = ['']
    for (const readings of options) {
      const grown: string[] = []
      for (const base of combos) {
        for (const reading of readings) {
          if (grown.length >= MAX_PHRASE_READINGS) break
          grown.push(base === '' ? reading : `${base} ${reading}`)
        }
      }
      combos = grown
    }
    out.push(...combos)
  }
  return [...new Set(out)]
}
// The Devanagari phrase readings of a name, one reading per word; a word with no standalone reading (the "O" of
// "O'Rao") is left out, so the phrase is the name as a Hindi paper writes it ("अनिल राव" for "Anil O'Rao").
const phraseReadingsInScript = (raw: string): string[] => {
  if (typeof raw !== 'string') return []
  const options: string[][] = []
  for (const match of raw.matchAll(WORD_IN_NAME)) {
    const readings = wordReadings(match[0])
    if (readings.length > 0) options.push(readings)
  }
  if (options.length < 2) return []
  let combos = ['']
  for (const readings of options) {
    const grown: string[] = []
    for (const base of combos) for (const reading of readings) {
      if (grown.length >= MAX_PHRASE_READINGS) break
      grown.push(base === '' ? reading : `${base} ${reading}`)
    }
    combos = grown
  }
  return combos
}
// One reading of the texts for a whole call: the words of every text, the positions of each word by compared form and
// by Devanagari key, and the phrase runs. Every person looks words up in it instead of reading the texts again.
interface TextPos { text: number; at: number }
interface TextRecord {
  text: string; rawTokens: string[]; normalized: string[]; compact: string; starts: number[]; ends: number[]
  fixed: Set<number>
}
interface TextIndex {
  records: (TextRecord | null)[]
  compacts: string[]
  joinedByStem: Map<string, string[]>
  byFormNorm: Map<string, TextPos[]>
  byCanonNorm: Map<string, TextPos[]>
  byCloseNorm: Map<string, TextPos[]>
  byTokenNorm: Map<string, TextPos[]>
  byKeyNorm: Map<string, string[]>
  byFormRaw: Map<string, TextPos[]>
  byCanonRaw: Map<string, TextPos[]>
  byCloseRaw: Map<string, TextPos[]>
  byTokenRaw: Map<string, TextPos[]>
  byKeyRaw: Map<string, string[]>
  wordPresent: Map<string, boolean>
  matchingNorm: Map<string, TextPos[]>
  matchingRaw: Map<string, TextPos[]>
}
const addTextPos = (map: Map<string, TextPos[]>, key: string, pos: TextPos): void => {
  const held = map.get(key)
  if (held === undefined) map.set(key, [pos])
  else held.push(pos)
}
// Fixed phrases (राम नवमी, राज का मामला) that keep an ordinary-word name word readable.
const FIXED_PHRASES: readonly string[][] = HINDI_FIXED_EXPRESSIONS
  .map((phrase) => phrase.trim().split(/\s+/u).filter((word) => word !== '')).filter((phrase) => phrase.length > 0)
const FIXED_BY_FIRST = new Map<string, string[][]>()
for (const phrase of FIXED_PHRASES) {
  const key = compareForm(phrase[0] as string)
  const held = FIXED_BY_FIRST.get(key)
  if (held === undefined) FIXED_BY_FIRST.set(key, [phrase])
  else held.push(phrase)
}
const FIXED_EXPRESSION_WORDS: ReadonlySet<string> = new Set(
  HINDI_FIXED_EXPRESSIONS.flatMap((phrase) => phrase.trim().split(/\s+/u)).filter((word) => word !== '').map(compareForm))
const fixedPositionsIn = (tokens: readonly string[]): Set<number> => {
  const fixed = new Set<number>()
  for (let at = 0; at < tokens.length; at += 1) {
    const phrases = FIXED_BY_FIRST.get(compareForm(tokens[at] as string))
    if (phrases === undefined) continue
    for (const phrase of phrases) {
      if (at + phrase.length > tokens.length) continue
      let all = true
      for (let k = 1; k < phrase.length; k += 1) {
        const token = tokens[at + k] as string
        const word = phrase[k] as string
        if (compareForm(token) !== compareForm(word) && !sameDevanagari(token, word)) { all = false; break }
      }
      if (!all) continue
      for (let k = 0; k < phrase.length; k += 1) fixed.add(at + k)
    }
  }
  return fixed
}
const keyTokensOf = (tokens: readonly string[]): Map<string, string[]> => {
  const map = new Map<string, string[]>()
  for (const token of tokens) {
    for (const key of soundKeysOf(token)) {
      const held = map.get(key)
      if (held === undefined) map.set(key, [token])
      else if (!held.includes(token)) held.push(token)
    }
  }
  return map
}
const buildTextIndex = (texts: readonly string[]): TextIndex => {
  const index: TextIndex = { records: [], compacts: [], joinedByStem: new Map(), byFormNorm: new Map(),
    byCanonNorm: new Map(), byCloseNorm: new Map(), byTokenNorm: new Map(), byKeyNorm: new Map(),
    byFormRaw: new Map(), byCanonRaw: new Map(), byCloseRaw: new Map(), byTokenRaw: new Map(), byKeyRaw: new Map(),
    wordPresent: new Map(), matchingNorm: new Map(), matchingRaw: new Map() }
  const latinNorm = new Set<string>()
  const devNorm = new Set<string>()
  const latinRaw = new Set<string>()
  const devRaw = new Set<string>()
  texts.forEach((text, at) => {
    if (typeof text !== 'string' || text === '') { index.records.push(null); return }
    const rawMatches = [...text.matchAll(TEXT_WORD)]
    const rawTokens = rawMatches.map((match) => match[0])
    const starts = rawMatches.map((match) => match.index ?? 0)
    const ends = rawMatches.map((match, k) => (match.index ?? 0) + (rawTokens[k] as string).length)
    const normalized = [...text.normalize('NFC').replace(/[\u200c-\u200d\u2060\u00ad]/gu, '').matchAll(TEXT_WORD)]
      .map((match) => match[0])
    const compact = text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
    index.records.push({ text, rawTokens, normalized, compact, starts, ends, fixed: fixedPositionsIn(rawTokens) })
    index.compacts.push(compact)
    normalized.forEach((token, pos) => {
      addTextPos(index.byTokenNorm, token, { text: at, at: pos })
      addTextPos(index.byFormNorm, compareForm(token), { text: at, at: pos })
      if (DEVANAGARI.test(token)) {
        devNorm.add(token)
        addTextPos(index.byCanonNorm, canonicalDevanagari(token), { text: at, at: pos })
        addTextPos(index.byCloseNorm, closeDevanagariKey(token), { text: at, at: pos })
      } else if (LATIN_WORD.test(token)) latinNorm.add(token)
    })
    rawTokens.forEach((token, pos) => {
      if (DEVANAGARI.test(token)) {
        for (const post of JOINED_POSTPOSITIONS) {
          if (!token.endsWith(post) || token.length <= post.length) continue
          const stem = token.slice(0, -post.length)
          const held = index.joinedByStem.get(stem)
          if (held === undefined) index.joinedByStem.set(stem, [token])
          else if (!held.includes(token)) held.push(token)
        }
      }
      addTextPos(index.byTokenRaw, token, { text: at, at: pos })
      addTextPos(index.byFormRaw, compareForm(token), { text: at, at: pos })
      if (DEVANAGARI.test(token)) {
        devRaw.add(token)
        addTextPos(index.byCanonRaw, canonicalDevanagari(token), { text: at, at: pos })
        addTextPos(index.byCloseRaw, closeDevanagariKey(token), { text: at, at: pos })
      } else if (LATIN_WORD.test(token)) latinRaw.add(token)
    })
  })
  index.byKeyNorm = keyTokensOf([...latinNorm, ...devNorm])
  index.byKeyRaw = keyTokensOf([...latinRaw, ...devRaw])
  return index
}
// Every token position a word reads the same as, in text and word order, with the same rules as formsMatch.
const matchingPositions = (index: TextIndex, kind: 'norm' | 'raw', word: string): TextPos[] => {
  const cache = kind === 'norm' ? index.matchingNorm : index.matchingRaw
  const cached = cache.get(word)
  if (cached !== undefined) return cached
  const byForm = kind === 'norm' ? index.byFormNorm : index.byFormRaw
  const byCanon = kind === 'norm' ? index.byCanonNorm : index.byCanonRaw
  const byClose = kind === 'norm' ? index.byCloseNorm : index.byCloseRaw
  const byToken = kind === 'norm' ? index.byTokenNorm : index.byTokenRaw
  const byKey = kind === 'norm' ? index.byKeyNorm : index.byKeyRaw
  const found: TextPos[] = []
  const seen = new Set<string>()
  const pushAll = (list: readonly TextPos[] | undefined): void => {
    if (list === undefined) return
    for (const pos of list) {
      const key = `${pos.text}:${pos.at}`
      if (seen.has(key)) continue
      seen.add(key)
      found.push(pos)
    }
  }
  pushAll(byForm.get(compareForm(word)))
  if (LATIN_WORD.test(word) || DEVANAGARI.test(word)) {
    const wordDev = DEVANAGARI.test(word)
    for (const key of soundKeysOf(word)) {
      const tokens = byKey.get(key)
      if (tokens === undefined) continue
      const tableKey = key.startsWith('t:')
      for (const token of tokens) {
        const tokenDev = DEVANAGARI.test(token)
        if (tokenDev === wordDev) {
          if (!tableKey || !soundMatches(word, token)) continue
        } else if (!devanagariMatches(wordDev ? word : token, wordDev ? token : word)) continue
        pushAll(byToken.get(token))
      }
    }
  }
  if (DEVANAGARI.test(word)) {
    pushAll(byCanon.get(canonicalDevanagari(word)))
    pushAll(byClose.get(closeDevanagariKey(word)))
  }
  found.sort((one, two) => one.text - two.text || one.at - two.at)
  cache.set(word, found)
  return found
}
// Whether a stem (a word of the texts without its joined postposition) reads as one of a hidden person's name words,
// in either script and in any nukta or anusvara spelling.
const joinedStemMatchesWord = (stem: string, word: string): boolean => {
  if (DEVANAGARI.test(word)) return sameDevanagari(stem, word)
  if (LATIN_WORD.test(word)) return devanagariMatches(stem, word)
  return false
}
// The joined words of the texts (a name word of the person with one postposition written together) that belong to
// this person; read from the per-call index, so only words that really stand in the texts of the call come along.
const joinedTokensFor = (index: TextIndex, words: readonly string[]): string[] => {
  const out: string[] = []
  for (const [stem, tokens] of index.joinedByStem) {
    if (!words.some((word) => joinedStemMatchesWord(stem, word))) continue
    for (const token of tokens) if (!out.includes(token)) out.push(token)
  }
  return out
}
// A phrase of a name written in the texts, in the script the text uses, matched word by word with the same rules as
// the masker (Latin compareForm, a Latin word against a Devanagari reading, two Devanagari spellings of one sound).
const phraseRunsIn = (raw: string, index: TextIndex, onlyText?: number): string[] => {
  const words = [...raw.matchAll(TEXT_WORD)].map((match) => match[0])
  if (words.length < 2) return []
  const out: string[] = []
  for (const start of matchingPositions(index, 'raw', words[0] as string)) {
    if (onlyText !== undefined && start.text !== onlyText) continue
    const record = index.records[start.text]
    if (record === null || record === undefined) continue
    const tokens = record.rawTokens
    if (start.at + words.length > tokens.length) continue
    let all = true
    for (let k = 0; k < words.length; k += 1) {
      if (!formsMatch(words[k] as string, tokens[start.at + k] as string)) { all = false; break }
    }
    if (!all) continue
    // The phrase as it stands in the text, gaps included, so a name written "Mirel, Tandakar" hides in that spelling.
    const phrase = fold(record.text.slice(record.starts[start.at] as number, record.ends[start.at + words.length - 1] as number))
    if (!out.includes(phrase)) out.push(phrase)
  }
  return out
}
// The words of the visible parties of the case over the paper are the visible party's own name; hidden people are
// read once into the index.
interface VisibleProtection {
  names: string[]
  hiddenNames: string[]
  visibleNames: { partyId: string; raw: string }[]
  exclusiveKeys: Set<string>
  sharedKeys: Set<string>
  exclusiveLatin: Set<string>
  sharedLatin: Set<string>
  exclusiveDevanagari: Set<string>
  sharedDevanagari: Set<string>
  shieldStates: Map<string, ShieldState>
  coverageByText: Map<string, { tokens: string[]; coveredVisible: boolean[]; coveredHidden: boolean[]; properVisible: boolean[] }>
  writtenWords: Set<string>
  index: TextIndex
}
// Whether a word reads the same in either script when one is Latin and the other its Devanagari reading, or both are
// Devanagari in another nukta or anusvara spelling. This is the strict reading the masker itself uses; the close
// spelling relation (closeDevanagariKey) is used only to decide that a visible spelling is shared with a hidden word.
const formsMatch = (one: string, two: string): boolean => {
  if (compareForm(one) === compareForm(two)) return true
  const strict = (candidate: string, latinWord: string): boolean =>
    candidate !== '' && LATIN_WORD.test(latinWord)
    && (soundMatches(candidate, latinWord) || devanagariReadings(latinWord).some((reading) => matchesReading(candidate, reading)))
  if (LATIN_WORD.test(one) && DEVANAGARI.test(two)) return strict(two, one)
  if (DEVANAGARI.test(one) && LATIN_WORD.test(two)) return strict(one, two)
  if (DEVANAGARI.test(one) && DEVANAGARI.test(two)) return sameDevanagari(one, two)
  return false
}
interface ShieldState { seen: boolean; exposed: boolean; coveredVisible: boolean; coveredHidden: boolean
  properVisible: boolean; literalVisible: boolean; literalHidden: boolean }
// Whether an occurrence of a word is covered by a visible party's full name (it stays readable) or by a hidden
// person's full name (that full name hides it anyway), or stands exposed on its own (it must hide).
// A hidden person's full name covers its own spelled words as they stand, and a Latin word in its Devanagari reading,
// but not another nukta or vowel spelling: that spelling still needs its own hidden entry.
const coversHiddenWord = (nameWord: string, token: string): boolean => {
  if (compareForm(nameWord) === compareForm(token)) return true
  if (LATIN_WORD.test(nameWord) && DEVANAGARI.test(token)) return devanagariMatches(token, nameWord)
  if (DEVANAGARI.test(nameWord) && LATIN_WORD.test(token)) return devanagariMatches(nameWord, token)
  return false
}
type TextCoverage = { tokens: string[]; coveredVisible: boolean[]; coveredHidden: boolean[]; properVisible: boolean[] }
// The words of one text covered by a visible party's name or a hidden person's name, read once for the whole call.
const coverageFor = (protection: VisibleProtection, at: number): TextCoverage => {
  const index = protection.index
  const record = index.records[at] as TextRecord
  const existing = protection.coverageByText.get(record.text)
  if (existing !== undefined) return existing
  const text = record.text
  const tokens = record.rawTokens
  const starts = record.starts
  const ends = record.ends
  const coveredVisible = new Array<boolean>(tokens.length).fill(false)
  const coveredHidden = new Array<boolean>(tokens.length).fill(false)
  const properVisible = new Array<boolean>(tokens.length).fill(false)
  // A name covers its words only where mask() itself reads the gap between them: the same separator the masker
  // joins a name's words with (masking.ts PLAIN_SEPARATOR / DOTTED_SEPARATOR, and an apostrophe inside a word), so
  // a full stop before a space splits the name here as it does there, and "Anil.Rao" or "Anil O'Rao" joins as
  // mask() joins it.
  const APOSTROPHE_RUN = /^['\u2018\u2019\u02bc`\u00b4]+$/u
  const nameWordsOf = (name: string): { words: string[]; gaps: string[] } => {
    const matches = [...name.matchAll(TEXT_WORD)]
    const words = matches.map((match) => match[0])
    const gaps: string[] = []
    for (let k = 1; k < matches.length; k += 1) {
      const prev = matches[k - 1] as RegExpMatchArray
      gaps.push(name.slice((prev.index ?? 0) + prev[0].length, (matches[k] as RegExpMatchArray).index ?? 0))
    }
    return { words, gaps }
  }
  const gapCovered = (nameGap: string, from: number, to: number, dotted: boolean): boolean => {
    if (to <= from) return nameGap === ''
    if (APOSTROPHE_RUN.test(nameGap)) {
      const gap = text.slice(from, to)
      return gap.length === nameGap.length
        && [...gap].every((char) => /^['\u2018\u2019\u02bc`\u00b4]$/u.test(char))
    }
    for (let cursor = from; cursor < to; cursor += 1) {
      const char = text[cursor] as string
      if (/[\s\u00a0_/\-\u200b\ufeff]/u.test(char)) continue
      if (char === '.') {
        if (dotted) continue
        const next = text[cursor + 1] ?? ''
        const prev = text[cursor - 1] ?? ''
        // mask() reads a stop followed by anything but a space, or a stop that follows no letter, digit or mark.
        if (/\s/u.test(next) && /[\p{L}\p{M}\p{N}]/u.test(prev)) return false
        continue
      }
      return false
    }
    return true
  }
  const mark = (names: readonly string[], covered: boolean[], match: (one: string, two: string) => boolean,
    gapped: boolean, proper?: boolean[]): void => {
    for (const name of names) {
      const { words, gaps } = nameWordsOf(name)
      if (words.length === 0) continue
      const dotted = /\./u.test(name)
      for (const start of matchingPositions(index, 'raw', words[0] as string)) {
        if (start.text !== at) continue
        const from = start.at
        if (from + words.length > tokens.length) continue
        let all = true
        let plain = true
        for (let k = 0; k < words.length; k += 1) {
          if (!match(words[k] as string, tokens[from + k] as string)) { all = false; break }
          if (k > 0 && !gapCovered(gaps[k - 1] ?? '', ends[from + k - 1] as number, starts[from + k] as number, dotted)) {
            plain = false
            if (gapped) { all = false; break }
          }
        }
        if (all) for (let k = 0; k < words.length; k += 1) {
          covered[from + k] = true
          if (plain && proper !== undefined) proper[from + k] = true
        }
      }
    }
  }
  // A visible party's own name covers its words as the masker reads them, whatever stands between them;
  // a hidden person's full name covers only a plain gap, so a sentence stop splits it as mask() splits it.
  mark(protection.names, coveredVisible, formsMatch, false, properVisible)
  mark(protection.hiddenNames, coveredHidden, coversHiddenWord, true)
  const coverage: TextCoverage = { tokens, coveredVisible, coveredHidden, properVisible }
  protection.coverageByText.set(text, coverage)
  return coverage
}
const shieldStateOf = (protection: VisibleProtection, raw: string, _texts: readonly string[]): ShieldState => {
  const held = protection.shieldStates.get(raw)
  if (held !== undefined) return held
  const state: ShieldState = { seen: false, exposed: false, coveredVisible: false, coveredHidden: false,
    properVisible: false, literalVisible: false, literalHidden: false }
  for (const pos of matchingPositions(protection.index, 'raw', raw)) {
    const coverage = coverageFor(protection, pos.text)
    const at = pos.at
    const token = coverage.tokens[at] as string
    state.seen = true
    if (coverage.coveredHidden[at] === true) {
      state.coveredHidden = true
      if (compareForm(token) === compareForm(raw)) state.literalHidden = true
    }
    if (coverage.properVisible[at] === true) state.properVisible = true
    if (coverage.coveredVisible[at] === true) {
      state.coveredVisible = true
      if (compareForm(token) === compareForm(raw)) state.literalVisible = true
    } else if (coverage.coveredHidden[at] !== true) state.exposed = true
  }
  protection.shieldStates.set(raw, state)
  return state
}
// A visible party's own name stays readable, in either script and in every part, except that a name a hidden person
// also carries is not protected (hiding wins), and a word shared with a hidden person stays readable only where the
// visible party's own full name stands around every occurrence of it in the given texts.
const visibleProtectionOf = (parties: readonly Party[], hidden: readonly CasePerson[], index: TextIndex): VisibleProtection => {
  const hiddenFullKeys = new Set<string>()
  const hiddenNames: string[] = []
  const hiddenWords: string[] = []
  const writtenWords = new Set<string>()
  const addWritten = (raw: string): void => {
    if (typeof raw !== 'string' || raw === '') return
    for (const match of raw.matchAll(WORD_IN_NAME)) writtenWords.add(compareForm(match[0]))
  }
  const addHidden = (raw: string, full: boolean): void => {
    if (typeof raw !== 'string' || raw === '') return
    addWritten(raw)
    const key = compareForm(raw)
    if (full && key !== '') { hiddenFullKeys.add(key); hiddenNames.push(raw) }
    for (const match of raw.matchAll(WORD_IN_NAME)) hiddenWords.push(match[0])
  }
  for (const person of hidden) {
    addHidden(person.name, true)
    for (const alias of aliasesOf(person)) addHidden(alias, false)
  }
  for (const party of Array.isArray(parties) ? parties : []) {
    if (party === null || typeof party !== 'object' || party.hidden !== true) continue
    addHidden(party.name, true)
    for (const alias of Array.isArray(party.aliases) ? party.aliases : []) addHidden(alias, false)
  }
  const uniqueHiddenWords = [...new Set(hiddenWords)]
  const hiddenKeys = new Set<string>()
  const hiddenLatin: string[] = []
  const hiddenDevanagari: string[] = []
  const hiddenDevanagariCanon = new Set<string>()
  for (const word of uniqueHiddenWords) {
    const key = compareForm(word)
    if (key !== '') hiddenKeys.add(key)
    if (LATIN_WORD.test(word)) hiddenLatin.push(word)
    else if (DEVANAGARI.test(word)) {
      hiddenDevanagari.push(word)
      hiddenDevanagariCanon.add(canonicalDevanagari(word))
    }
  }
  const sharedCache = new Map<string, boolean>()
  // A word reads the same as a hidden person's word when the compared forms agree, when it is the Devanagari reading
  // of a hidden Latin word, or when it is a Devanagari spelling of a hidden Devanagari word.
  const sharedWord = (word: string): boolean => {
    const cached = sharedCache.get(word)
    if (cached !== undefined) return cached
    let shared = hiddenKeys.has(compareForm(word))
    if (!shared && LATIN_WORD.test(word)) {
      shared = hiddenDevanagari.some((other) => devanagariMatches(other, word))
        || hiddenLatin.some((other) => other !== word
          && devanagariVariantList(other).some((theirs) => devanagariVariantList(word)
            .some((mine) => mine === theirs || canonicalDevanagari(mine) === canonicalDevanagari(theirs)
              || closeDevanagariKey(mine) === closeDevanagariKey(theirs))))
    }
    if (!shared && DEVANAGARI.test(word)) {
      shared = hiddenDevanagariCanon.has(canonicalDevanagari(word))
        || hiddenDevanagari.some((other) => closeDevanagariKey(other) === closeDevanagariKey(word))
      if (!shared) shared = hiddenLatin.some((latin) => devanagariMatches(word, latin))
    }
    sharedCache.set(word, shared)
    return shared
  }
  const names: string[] = []
  const visibleNames: { partyId: string; raw: string }[] = []
  const exclusiveKeys = new Set<string>()
  const sharedKeys = new Set<string>()
  const exclusiveLatin = new Set<string>()
  const sharedLatin = new Set<string>()
  const exclusiveDevanagari = new Set<string>()
  const sharedDevanagari = new Set<string>()
  const addWord = (word: string): void => {
    const key = compareForm(word)
    if (key === '') return
    const shared = sharedWord(word)
    if (DEVANAGARI.test(word)) {
      (shared ? sharedDevanagari : exclusiveDevanagari).add(canonicalDevanagari(word))
    } else if (LATIN_WORD.test(word)) {
      (shared ? sharedLatin : exclusiveLatin).add(word)
    }
    (shared ? sharedKeys : exclusiveKeys).add(key)
  }
  for (const party of Array.isArray(parties) ? parties : []) {
    if (party === null || typeof party !== 'object' || party.hidden === true) continue
    for (const raw of [party.name, ...(Array.isArray(party.aliases) ? party.aliases : [])]) {
      if (typeof raw !== 'string' || raw === '') continue
      const key = compareForm(raw)
      if (key === '') continue
      if (hiddenFullKeys.has(key)) continue
      names.push(raw)
      visibleNames.push({ partyId: party.id, raw })
      addWritten(raw)
      const rawWords = [...raw.matchAll(WORD_IN_NAME)].map((match) => match[0])
      if (rawWords.length > 1) exclusiveKeys.add(key)
      for (const word of rawWords) addWord(word)
      for (const dev of devanagariWordsOfName(raw)) addWord(dev)
    }
  }
  return { names, hiddenNames, visibleNames, exclusiveKeys, sharedKeys, exclusiveLatin, sharedLatin, exclusiveDevanagari, sharedDevanagari,
    shieldStates: new Map<string, ShieldState>(), coverageByText: new Map(), writtenWords, index }
}
// Whether a word reads the same as a word of a hidden person (so a visible party's protection of it is shared).
const sharedWithHidden = (protection: VisibleProtection, raw: string): boolean => {
  if (typeof raw !== 'string') return false
  const key = compareForm(raw)
  if (key === '') return false
  let shared = protection.sharedKeys.has(key)
  const folded = fold(raw)
  if (!shared && folded !== '') {
    for (const match of folded.matchAll(TEXT_WORD)) {
      const token = match[0]
      if (DEVANAGARI.test(token) && protection.exclusiveDevanagari.has(canonicalDevanagari(token))) return false
      for (const latin of protection.sharedLatin) if (devanagariMatches(token, latin)) shared = true
      if (DEVANAGARI.test(token) && protection.sharedDevanagari.has(canonicalDevanagari(token))) shared = true
    }
  }
  return shared
}
// A word a visible and a hidden person share stays readable only where the visible party's full name stands around it
// as mask() reads it. Where the visible name stands with a gap mask() splits (a full stop after a letter, an
// apostrophe), the word keeps the older protection: readable unless an occurrence stands uncovered.
const isProtectedWord = (protection: VisibleProtection, raw: string, texts: readonly string[]): boolean => {
  if (typeof raw !== 'string') return false
  const key = compareForm(raw)
  if (key === '') return false
  if (protection.exclusiveKeys.has(key)) return true
  const folded = fold(raw)
  if (folded !== '') {
    for (const match of folded.matchAll(TEXT_WORD)) {
      const token = match[0]
      for (const latin of protection.exclusiveLatin) if (devanagariMatches(token, latin)) return true
    }
  }
  if (!sharedWithHidden(protection, raw)) return false
  const state = shieldStateOf(protection, raw, texts)
  // The visible party's own name is protected only where mask() reads its full name around the word; a shared word
  // that stands anywhere else (a gap the masker splits, or on its own) is hidden like any other hidden word.
  if (!state.properVisible) return false
  return state.coveredVisible && !state.exposed && state.literalVisible && !state.literalHidden
}

/** The aliases a hidden word for this person carries when the person is named in the texts, else null. Every known
 *  spelling comes along: the person's own aliases, the names the mask map reads out of their fields, the spellings the
 *  guard reads that mask() missed, the single words left visible in the text (surname-only, first-name-only), the
 *  Devanagari spellings of a Latin word and the other Devanagari spellings of a Devanagari word, and the single words
 *  of the person's names so a later request that uses one alone still hides it. Too much hidden is safe; one hidden
 *  spelling readable is not. A visible party's name, or any part of it that no hidden person shares, is never hidden. */
const personWordsKeys = (person: CasePerson): Set<string> => {
  const keys = new Set<string>()
  for (const raw of [person.name, ...aliasesOf(person)]) {
    if (typeof raw !== 'string') continue
    for (const match of raw.matchAll(WORD_IN_NAME)) {
      const key = compareForm(match[0])
      if (key !== '') keys.add(key)
    }
  }
  return keys
}
// How many hidden people carry each name word: a word carried by one person names that person, a word carried by many
// (a common surname such as Rao) says nothing about which of them is meant.
const hiddenWordSharing = (hidden: readonly CasePerson[]): Map<string, number> => {
  const counts = new Map<string, number>()
  for (const person of hidden) {
    for (const key of personWordsKeys(person)) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}
const hiddenAliasesFor = (person: CasePerson, texts: readonly string[], protection: VisibleProtection,
  index: TextIndex, sharedCounts?: ReadonlyMap<string, number>): { aliases: string[]; distinct: boolean; shared: string[] } | null => {
  const words = personNameWords(person)
  const joinedTokens = joinedTokensFor(index, words)
  const fullNames = [person.name, ...aliasesOf(person)].filter((raw): raw is string => typeof raw === 'string')
  const activeWords = words.filter((word) => (sharedWithHidden(protection, word)
    ? shieldStateOf(protection, word, texts).exposed
    : !isProtectedWord(protection, word, texts)))
  const latinWords = words.filter((word) => LATIN_WORD.test(word))
  const devanagariWords = words.filter((word) => DEVANAGARI.test(word))
  const fullTokenLists = fullNames.map((raw) => [...raw.matchAll(TEXT_WORD)].map((match) => match[0]))
  const matchesFullNameAt = (tokens: readonly string[], at: number): boolean => fullTokenLists.some((nameWords) => {
    if (nameWords.length < 2) return false
    for (let offset = 0; offset < nameWords.length; offset += 1) {
      const start = at - offset
      if (start < 0 || start + nameWords.length > tokens.length) continue
      let all = true
      for (let k = 0; k < nameWords.length; k += 1) {
        if (!formsMatch(nameWords[k] as string, tokens[start + k] as string)) { all = false; break }
      }
      if (all) return true
    }
    return false
  })
  const nameParts = [...new Set(fullTokenLists.flat())]
  // A word of the person's own name that is also an ordinary Hindi word stands as a name only where the sentence
  // gives it as a person (ordinaryPlaceIn). A full name run is hidden whole by its phrase alias, and a listed fixed
  // expression stays readable.
  const sentenceFinalAt = (record: TextRecord) => (at: number): boolean => {
    if (at + 1 >= record.rawTokens.length) return true
    const gap = record.text.slice(record.ends[at] as number, record.starts[at + 1] as number)
    return /[\u0964.!?\n\r]/u.test(gap)
  }
  const softPlaceAt = (record: TextRecord, at: number): OrdinaryPlace | null => {
    if (matchesFullNameAt(record.rawTokens, at)) return null
    return ordinaryPlaceIn(record.rawTokens, at, nameParts, record.fixed.has(at), sentenceFinalAt(record))
  }
  const softNormStandsAt = (record: TextRecord, at: number): boolean => {
    const same = record.rawTokens.length === record.normalized.length
    const tokens = same ? record.rawTokens : record.normalized
    if (matchesFullNameAt(tokens, at)) return false
    return ordinaryPlaceIn(tokens, at, nameParts, record.fixed.has(at),
      same ? sentenceFinalAt(record) : undefined) !== null
  }
  const sourcePhraseAt = (record: TextRecord, place: OrdinaryPlace): string =>
    fold(record.text.slice(record.starts[place.lo] as number, record.ends[place.hi] as number))
  const matchesNamePart = (token: string): boolean =>
    nameParts.some((part) => formsMatch(part, token)
      || (DEVANAGARI.test(part) && DEVANAGARI.test(token) && sameDevanagari(part, token)))
  // A word that only reads alike through closeDevanagariKey is a hidden alias only when it is a party's own written
  // name part or stands beside another part of this hidden person's name in the same text ("मिरा राव" for "मीरा
  // राव"); an ordinary Hindi word that merely reads alike ("कुल", "पक्का", "दिन") stays as typed.
  const closeAllowedAt = (token: string, at: number, record: TextRecord): boolean => {
    if (protection.writtenWords.has(compareForm(token))) return true
    const before = at > 0 ? record.rawTokens[at - 1] : undefined
    const after = at + 1 < record.rawTokens.length ? record.rawTokens[at + 1] : undefined
    return (before !== undefined && matchesNamePart(before)) || (after !== undefined && matchesNamePart(after))
  }
  // A name is mentioned when one of its words matches a token of a text in either script, or when the full name
  // stands as a run of tokens; this reads the texts before any Devanagari reading is built. An ordinary-word name
  // word in a fixed expression (राम नवमी) or only inside the full name run (राम प्रसाद) is no mention of its own.
  const textNamed = new Array<boolean>(texts.length).fill(false)
  let distinctNamed = false
  let fullNameLatin = false
  let fullNameDevanagari = false
  const sharedMatched: string[] = []
  const isSharedWord = (word: string): boolean => (sharedCounts?.get(compareForm(word)) ?? 0) > 1
  for (const word of activeWords) {
    const soft = isSoftNameWord(word)
    const shared = isSharedWord(word)
    let wordStands = false
    for (const pos of matchingPositions(index, 'norm', word)) {
      if (soft) {
        const record = index.records[pos.text]
        if (record !== null && record !== undefined && !softNormStandsAt(record, pos.at)) continue
      }
      textNamed[pos.text] = true
      wordStands = true
    }
    if (wordStands) {
      if (shared) {
        const key = compareForm(word)
        if (!sharedMatched.includes(key)) sharedMatched.push(key)
      } else distinctNamed = true
    } else if (!shared && joinedTokensFor(index, [word]).length > 0) distinctNamed = true
  }
  for (const nameWords of fullTokenLists) {
    if (nameWords.length < 2) continue
    for (const start of matchingPositions(index, 'norm', nameWords[0] as string)) {
      const record = index.records[start.text]
      if (record === null || record === undefined) continue
      if (start.at + nameWords.length > record.normalized.length) continue
      let all = true
      for (let k = 0; k < nameWords.length; k += 1) {
        if (!formsMatch(nameWords[k] as string, record.normalized[start.at + k] as string)) { all = false; break }
      }
      if (all) {
        textNamed[start.text] = true
        distinctNamed = true
        if (DEVANAGARI.test(record.normalized[start.at] as string)) fullNameDevanagari = true
        else fullNameLatin = true
      }
    }
  }
  const compact = (text: string): string => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
  const compactNames = fullNames.map(compact).filter((name) => name.length >= 2)
  const compactNamed = index.compacts.some((text) => compactNames.some((name) => text.includes(name)))
  const mentioned = joinedTokens.length > 0 || textNamed.some((one) => one === true) || compactNamed
  if (compactNamed) distinctNamed = true
  if (!mentioned) return null
  const needsPhrase = (token: string): boolean => {
    const readings = wordReadings(token)
    if (readings.length === 0) return false
    return readings.some((reading) => !isStandaloneNameWord(reading) || isOrdinaryHindiWord(reading)
      || isOrdinaryWordAlsoName(reading) || isProtectedWord(protection, reading, texts))
  }
  const phraseReadings = phraseReadingsOf(fullNames, needsPhrase)
  const phraseSet = new Set(phraseReadings)
  const scriptWords = [...new Set([...words.flatMap((word) => singleReadings(word)), ...phraseReadings])]
  const shape = partyShapeOf(person)
  const map = buildMaskMapFromParties([shape])
  const extra: string[] = []
  const softPhrases: string[] = []
  const phraseRuns: string[] = []
  const addSoftPlace = (record: TextRecord, at: number, token: string, seen: Set<string>): void => {
    const place = softPlaceAt(record, at)
    if (place === null) return
    if (place.bare) {
      if (seen.has(token)) return
      seen.add(token)
      if (isProtectedWord(protection, token, texts)) return
      extra.push(token)
      return
    }
    const phrase = sourcePhraseAt(record, place)
    if (!softPhrases.includes(phrase)) softPhrases.push(phrase)
  }
  for (let at = 0; at < texts.length; at += 1) {
    const text = texts[at] as string
    if (typeof text !== 'string' || text === '') continue
    const record = index.records[at] as TextRecord
    for (const word of latinWords) {
      const soft = isSoftNameWord(word)
      const seen = new Set<string>()
      for (const pos of matchingPositions(index, 'raw', word)) {
        if (pos.text !== at) continue
        const token = record.rawTokens[pos.at] as string
        if (!DEVANAGARI.test(token) || !devanagariMatches(token, word)) continue
        if (isCloseOnlyReading(token, word) && !closeAllowedAt(token, pos.at, record)) continue
        if (soft) {
          // A close spelling standing beside another part of the person's own name is hidden as it stands, as before.
          if (isCloseOnlyReading(token, word)) {
            if (seen.has(token)) continue
            seen.add(token)
            if (!isProtectedWord(protection, token, texts)) extra.push(token)
            continue
          }
          addSoftPlace(record, pos.at, token, seen)
          continue
        }
        if (seen.has(token)) continue
        seen.add(token)
        if (isProtectedWord(protection, token, texts)) continue
        extra.push(token)
      }
    }
    for (const word of devanagariWords) {
      const soft = isSoftNameWord(word)
      const seen = new Set<string>()
      for (const pos of matchingPositions(index, 'raw', word)) {
        if (pos.text !== at) continue
        const token = record.rawTokens[pos.at] as string
        if (DEVANAGARI.test(token)) {
          if (!sameDevanagari(token, word)) continue
          if (isCloseOnlyDevanagari(token, word) && !closeAllowedAt(token, pos.at, record)) continue
          if (soft) { addSoftPlace(record, pos.at, token, seen); continue }
          if (seen.has(token)) continue
          seen.add(token)
          if (isProtectedWord(protection, token, texts)) continue
          extra.push(token)
        } else if (LATIN_WORD.test(token)) {
          if (!soundMatches(token, word)) continue
          if (!/^\p{Lu}/u.test(token) && token.length < 4 && !isCommonTableName(token)) continue
          if (soft) { addSoftPlace(record, pos.at, token, seen); continue }
          if (!isStandaloneNameWord(token) && !isSoftNameWord(token) && !isCommonTableName(token)) continue
          if (seen.has(token)) continue
          seen.add(token)
          if (isProtectedWord(protection, token, texts)) continue
          extra.push(token)
        }
      }
    }
    for (const nameWords of fullTokenLists) {
      if (nameWords.length < 2) continue
      for (const phrase of phraseRunsIn(nameWords.join(' '), index, at)) {
        if (isProtectedWord(protection, phrase, texts)) continue
        if (!phraseRuns.includes(phrase)) phraseRuns.push(phrase)
      }
    }
  }
  if (joinedTokens.length > 0) extra.push(...joinedTokens)
  const aliases: string[] = []
  const held = new Set<string>()
  const nameKey = compareForm(person.name)
  if (nameKey !== '') held.add(nameKey)
  const keep = (raw: string, always = false): void => {
    if (typeof raw !== 'string' || raw === '') return
    if (!always && isProtectedWord(protection, raw, texts)) return
    const key = compareForm(raw)
    if (key === '' || held.has(key)) return
    if (!key.includes(' ') && COMMON_NAME_WORDS.has(key)) return
    held.add(key)
    aliases.push(fold(raw))
  }
  const softBareStands = (word: string): boolean => {
    if (!LATIN_WORD.test(word)) return false
    for (const pos of matchingPositions(index, 'raw', word)) {
      const record = index.records[pos.text]
      if (record === null || record === undefined) continue
      const token = record.rawTokens[pos.at] as string
      if (compareForm(token) !== compareForm(word)) continue
      if (isProtectedWord(protection, token, texts)) continue
      const place = softPlaceAt(record, pos.at)
      if (place !== null && place.bare) return true
    }
    return false
  }
  for (const alias of aliasesOf(person)) keep(alias)
  for (const entry of map.entries) keep(entry.original)
  for (const raw of extra) keep(raw)
  for (const part of visibleNameParts([person.name, ...aliasesOf(person)].join(' '), [shape])) {
    if (isSoftNameWord(part.word)) continue
    keep(part.word)
  }
  // A soft word that also stands in a clear ordinary use in these texts is not hidden as a bare word on the strength
  // of a full name elsewhere in them: the full name phrase hides the mention, the ordinary use stays readable.
  const ordinaryCache = new Map<string, boolean>()
  const standsOrdinary = (word: string): boolean => {
    const held = ordinaryCache.get(word)
    if (held !== undefined) return held
    let ordinary = false
    for (const pos of matchingPositions(index, 'raw', word)) {
      const record = index.records[pos.text]
      if (record === null || record === undefined) continue
      if (record.fixed.has(pos.at)
        || isClearlyOrdinary(record.rawTokens, pos.at, sentenceFinalAt(record))) { ordinary = true; break }
    }
    ordinaryCache.set(word, ordinary)
    return ordinary
  }
  for (const word of words) {
    if (isSoftNameWord(word)) {
      const ownScriptSeen = LATIN_WORD.test(word) ? fullNameLatin : fullNameDevanagari
      if (softBareStands(word) || (ownScriptSeen && !standsOrdinary(word) && !FIXED_EXPRESSION_WORDS.has(compareForm(word)))) keep(word)
      continue
    }
    keep(word)
  }
  for (const word of scriptWords) {
    if (isSoftNameWord(word)) {
      const ownScriptSeen = LATIN_WORD.test(word) ? fullNameLatin : fullNameDevanagari
      if (ownScriptSeen && !standsOrdinary(word) && !FIXED_EXPRESSION_WORDS.has(compareForm(word))) keep(word, phraseSet.has(word))
      continue
    }
    keep(word, phraseSet.has(word))
  }
  for (const phrase of softPhrases) keep(phrase)
  for (const phrase of phraseRuns) keep(phrase, true)
  return { aliases, distinct: distinctNamed, shared: sharedMatched }
}

// Where a shared word is hidden on its own occurrence but a visible party's full name stands around another
// occurrence in the same call, the visible party carries its own Devanagari full-name reading so that the occurrence
// inside its name keeps the visible party's token while the exposed one hides.
const applyVisibleShields = (parties: Party[], protection: VisibleProtection, texts: readonly string[],
  keptAliases: readonly string[], index: TextIndex): Party[] => {
  const additions = new Map<string, string[]>()
  const keptKeys = new Set(keptAliases.map((alias) => compareForm(alias)))
  for (const { partyId, raw } of protection.visibleNames) {
    for (const phrase of [...phraseRunsIn(raw, index), ...phraseReadingsInScript(raw)]) {
      // Where the phrase reads as a hidden person's own name, hiding wins: the visible party is not given it.
      if (keptKeys.has(compareForm(phrase))) continue
      const words = phrase.split(/\s+/u)
      const needed = words.some((word) => {
        const state = shieldStateOf(protection, word, texts)
        if (!state.coveredVisible || (!state.exposed && !state.coveredHidden)) return false
        return keptAliases.some((alias) => compareForm(alias) === compareForm(word))
      })
      if (!needed) continue
      const held = additions.get(partyId) ?? []
      if (!held.includes(phrase)) held.push(phrase)
      additions.set(partyId, held)
    }
  }
  if (additions.size === 0) return parties
  return parties.map((party) => {
    const extra = additions.get(party.id)
    if (extra === undefined || party.hidden === true) return party
    const aliases = Array.isArray(party.aliases) ? party.aliases : []
    const fresh = extra.filter((alias) => !aliases.some((one) => compareForm(one) === compareForm(alias)))
    return fresh.length === 0 ? party : { ...party, aliases: [...aliases, ...fresh] }
  })
}

const textsOfContent = (content: EntryContent): string[] => {
  if (content.kind === 'fact') return [content.text]
  if (content.kind === 'date') return [content.text, content.dateText]
  return [content.text]
}

/** Adds the words as confirmed items (source 'advocate', no quote, no basis), writes their links into caseRegister and,
 *  in the same step, brings every hidden person of the case whose name stands in those words and is on no party of the
 *  paper, as a hidden word (the rule of carryParties, newPaperParties.ts). The matter given is never changed.
 *  A word written together with a Hindi postposition is hidden only when it stands in the texts given to this call,
 *  so callers (guardRequest) must pass the final request's own texts. */
export const putRegisterWords = (matter: CaseMatter, items: readonly WordsToPut[], people: readonly CasePerson[],
  stamp: CaseStamp): PutResult => {
  const base = matter as MatterBodyV1
  const state: CasePaperState = paperStateOf(base as Record<string, unknown>) ?? { version: 1, state: 'in', links: [] }
  const facts: Fact[] = Array.isArray(base.facts) ? [...base.facts] : []
  const chronology: ChronologyEntry[] = Array.isArray(base.chronology) ? [...base.chronology] : []
  let impugnedOrder = base.impugnedOrder ?? null
  const links: CaseItemLink[] = [...state.links]
  const placed: { entryId: string; itemId: string }[] = []
  const texts: string[] = []

  for (const one of items) {
    const { entryId, version, as, replaces } = one
    const content = version.content
    // The paper slot the words go into, never the kind of the register content: an order placed as a date row is a
    // date row on the paper, and 'order' names only the impugned-order slot.
    const itemKind: EntryKind = content.kind === 'fact' ? 'fact' : content.kind === 'date' ? 'date'
      : (as === 'impugned_order' ? 'order' : 'date')
    let itemId: string
    if (content.kind === 'fact') {
      texts.push(...textsOfContent(content))
      const at = replaces === null ? -1 : facts.findIndex((fact) => fact.id === replaces)
      if (at >= 0) {
        itemId = replaces as string
        const { carriedFrom: _carried, ...rest } = facts[at] as Fact
        facts[at] = { ...rest, text: content.text, source: 'advocate', status: 'confirmed', quote: null }
      } else {
        itemId = stamp.newId()
        facts.push({ id: itemId, text: content.text, source: 'advocate', status: 'confirmed', quote: null,
          createdAt: stamp.at })
      }
    } else if (content.kind === 'date') {
      texts.push(...textsOfContent(content))
      const dateText = content.dateText !== '' ? content.dateText : content.date ?? ''
      const at = replaces === null ? -1 : chronology.findIndex((row) => row.id === replaces)
      if (at >= 0) {
        itemId = replaces as string
        const { carriedFrom: _carried, proposedBy: _proposed, ...rest } = chronology[at] as ChronologyEntry
        chronology[at] = { ...rest, date: content.date, dateText, event: content.text, quote: null, status: 'confirmed' }
      } else {
        itemId = stamp.newId()
        chronology.push({ id: itemId, date: content.date, dateText, event: content.text, factIds: [], annexureId: null,
          quote: null, status: 'confirmed' })
      }
    } else {
      texts.push(...textsOfContent(content))
      if (as === 'impugned_order') {
        impugnedOrder = { text: content.text, date: content.date, authority: content.court, reference: content.reference }
        itemId = 'order'
      } else {
        const dateText = content.date ?? ''
        const at = replaces === null ? -1 : chronology.findIndex((row) => row.id === replaces)
        if (at >= 0) {
          itemId = replaces as string
          const { carriedFrom: _carried, proposedBy: _proposed, ...rest } = chronology[at] as ChronologyEntry
          chronology[at] = { ...rest, date: content.date, dateText, event: content.text, quote: null, status: 'confirmed' }
        } else {
          itemId = stamp.newId()
          chronology.push({ id: itemId, date: content.date, dateText, event: content.text, factIds: [], annexureId: null,
            quote: null, status: 'confirmed' })
        }
      }
    }
    placed.push({ entryId, itemId })
    const link: CaseItemLink = { itemKind, itemId, entryId, versionId: version.id, words: content, direction: 'taken',
      at: stamp.at, decision: null, declined: null }
    // A legacy 'order' link on a chronology row (itemKind 'order', id not 'order') is the date-row slot, so replacing
    // the row replaces that link instead of leaving two links on one row.
    const linked = links.findIndex((held) => (held.itemKind === itemKind && held.itemId === itemId)
      || (itemKind === 'date' && itemId !== 'order' && held.itemId === itemId
        && (held.itemKind === 'date' || held.itemKind === 'order')))
    if (linked >= 0) links[linked] = link
    else links.push(link)
  }

  const parties: Party[] = Array.isArray(base.parties) ? [...base.parties] : []
  const covered = partyKeys(parties)
  let nextOrder = parties.reduce((highest, party) => Math.max(highest, party.order), 0) + 1
  const hiddenAdded: string[] = []
  const hidden = hiddenPeople(people)
  const index = buildTextIndex(texts)
  const protection = visibleProtectionOf(parties, hidden, index)
  const sharedCounts = hiddenWordSharing(hidden)
  const addedWordKeys = new Set<string>()
  const pending: { person: CasePerson; aliases: string[]; shared: string[] }[] = []
  const addPerson = (person: CasePerson, aliases: string[]): void => {
    const own = ownKeysOf(person)
    // A person already on the paper may still have a further alias (a short surname) that the words now carry.
    const allCovered = own.length > 0 && own.every((key) => covered.has(key))
    const fresh = aliases.filter((alias) => !covered.has(compareForm(alias)))
    for (const key of personWordsKeys(person)) addedWordKeys.add(key)
    if (allCovered && fresh.length === 0) return
    parties.push({ id: stamp.newId(), role: 'other_person', order: nextOrder, name: person.name,
      aliases: allCovered ? fresh : aliases, description: HIDDEN_WORD_DESCRIPTION, hidden: true })
    nextOrder += 1
    hiddenAdded.push(person.name)
    for (const key of own) covered.add(key)
    for (const alias of fresh) covered.add(compareForm(alias))
  }
  for (const person of hidden) {
    const found = hiddenAliasesFor(person, texts, protection, index, sharedCounts)
    if (found === null) continue
    if (found.distinct || found.shared.length === 0) addPerson(person, found.aliases)
    else pending.push({ person, aliases: found.aliases, shared: found.shared })
  }
  // A word many hidden people carry (a common surname) hides once: a person named otherwise in the texts already
  // brings it along. Where none is named, the first person with the word carries it.
  for (const candidate of pending) {
    if (candidate.shared.every((key) => addedWordKeys.has(key))) continue
    addPerson(candidate.person, candidate.aliases)
  }

  const keptAliases = parties.filter((party) => party.hidden === true).flatMap((party) => party.aliases)
  const finalParties = applyVisibleShields(parties, protection, texts, keptAliases, index)
  const next = withPaperState(base, { ...state, links })
  const nextMatter = { ...(next as Record<string, unknown>), facts, chronology, impugnedOrder, parties: finalParties } as unknown as CaseMatter
  return { matter: nextMatter, items: placed, hiddenAdded }
}

/** The Devanagari runs from a detector that belong to a hidden person and to no visible party: a hidden person's
 *  derived words match every word of the run, while a visible party's own name in Devanagari is never hidden. */
export const devanagariRunsForHidden = (runs: readonly string[], people: readonly CasePerson[],
  parties: readonly Party[]): string[] => {
  const hiddenPhrases = new Set<string>()
  const hiddenWords = new Set<string>()
  const addHidden = (raw: string): void => {
    if (typeof raw !== 'string') return
    const key = compareForm(raw)
    if (key !== '') hiddenPhrases.add(key)
    for (const word of devanagariWordsOfName(raw)) hiddenWords.add(compareForm(word))
  }
  for (const person of hiddenPeople(people)) {
    addHidden(person.name)
    for (const alias of aliasesOf(person)) addHidden(alias)
  }
  const visiblePhrases = new Set<string>()
  const visibleWords = new Set<string>()
  const addVisible = (raw: string): void => {
    if (typeof raw !== 'string') return
    const key = compareForm(raw)
    if (key !== '') visiblePhrases.add(key)
    for (const word of devanagariWordsOfName(raw)) visibleWords.add(compareForm(word))
  }
  for (const party of Array.isArray(parties) ? parties : []) {
    if (party === null || typeof party !== 'object' || party.hidden === true) continue
    addVisible(party.name)
    for (const alias of Array.isArray(party.aliases) ? party.aliases : []) addVisible(alias)
  }
  const out: string[] = []
  for (const raw of Array.isArray(runs) ? runs : []) {
    if (typeof raw !== 'string') continue
    const phrase = fold(raw)
    const key = compareForm(phrase)
    if (key === '') continue
    const words = phrase.split(/\s+/u).map(compareForm).filter((word) => word !== '')
    if (visiblePhrases.has(key) || (words.length > 0 && words.every((word) => visibleWords.has(word)))) continue
    if (hiddenPhrases.has(key) || (words.length > 0 && words.every((word) => hiddenWords.has(word)))) out.push(phrase)
  }
  return out
}

/** The Latin runs of a hidden person whose name is written in Devanagari: the reverse of devanagariRunsForHidden.
 *  A run belongs to a hidden person when every Latin word reads as one of that person's Devanagari name words, and
 *  never to a visible party's own name. */
export const latinRunsForHidden = (runs: readonly string[], people: readonly CasePerson[],
  parties: readonly Party[]): string[] => {
  const devWords = (raw: string): string[] => {
    if (typeof raw !== 'string') return []
    const out: string[] = []
    for (const match of raw.matchAll(WORD_IN_NAME)) {
      if (DEVANAGARI.test(match[0]) && !out.includes(match[0])) out.push(match[0])
    }
    return out
  }
  const hiddenWords: string[] = []
  const addHidden = (raw: string): void => {
    for (const word of devWords(raw)) if (!hiddenWords.includes(word)) hiddenWords.push(word)
  }
  for (const person of hiddenPeople(people)) {
    addHidden(person.name)
    for (const alias of aliasesOf(person)) addHidden(alias)
  }
  const visibleWords: string[] = []
  const addVisible = (raw: string): void => {
    for (const word of devWords(raw)) if (!visibleWords.includes(word)) visibleWords.push(word)
  }
  for (const party of Array.isArray(parties) ? parties : []) {
    if (party === null || typeof party !== 'object' || party.hidden === true) continue
    addVisible(party.name)
    for (const alias of Array.isArray(party.aliases) ? party.aliases : []) addVisible(alias)
  }
  const out: string[] = []
  for (const raw of Array.isArray(runs) ? runs : []) {
    if (typeof raw !== 'string') continue
    const phrase = fold(raw)
    if (phrase === '') continue
    const words = phrase.split(/\s+/u).filter((word) => LATIN_WORD.test(word))
    if (words.length === 0 || words.length !== phrase.split(/\s+/u).length) continue
    const matches = (word: string, list: readonly string[]): boolean =>
      list.some((dev) => devanagariMatches(dev, word))
    if (words.every((word) => matches(word, visibleWords))) continue
    if (words.every((word) => matches(word, hiddenWords))) out.push(phrase)
  }
  return out
}

/** The guard before a request: the case's names that stand in the outgoing texts and are not on the paper's list are
 *  added as hidden words. The same matter object back, and added empty, when the paper holds no caseRegister.
 *  A word written together with a Hindi postposition is hidden only when it stands in the texts given to this call,
 *  so callers (guardRequest) must pass the final request's own texts. */
export const withCaseNames = (matter: CaseMatter, texts: readonly string[], people: readonly CasePerson[],
  newId: () => string, extraHidden: readonly string[] = []): { matter: CaseMatter; added: string[] } => {
  const base = matter as MatterBodyV1
  if (paperStateOf(base as Record<string, unknown>) === null) return { matter, added: [] }
  const parties: Party[] = Array.isArray(base.parties) ? [...base.parties] : []
  const covered = partyKeys(parties)
  let nextOrder = parties.reduce((highest, party) => Math.max(highest, party.order), 0) + 1
  const added: string[] = []
  const hidden = hiddenPeople(people)
  const index = buildTextIndex(texts)
  const protection = visibleProtectionOf(parties, hidden, index)
  const sharedCounts = hiddenWordSharing(hidden)
  const addedWordKeys = new Set<string>()
  const pending: { person: CasePerson; aliases: string[]; shared: string[] }[] = []
  const addPerson = (person: CasePerson, aliases: string[]): void => {
    const own = ownKeysOf(person)
    // A person already on the paper may still have a further alias (a short surname) that the words now carry.
    const allCovered = own.length > 0 && own.every((key) => covered.has(key))
    const fresh = aliases.filter((alias) => !covered.has(compareForm(alias)))
    for (const key of personWordsKeys(person)) addedWordKeys.add(key)
    if (allCovered && fresh.length === 0) return
    parties.push({ id: newId(), role: 'other_person', order: nextOrder, name: person.name,
      aliases: allCovered ? fresh : aliases, description: HIDDEN_WORD_DESCRIPTION, hidden: true,
      guard: true } as Party & { guard: true })
    nextOrder += 1
    added.push(person.name)
    for (const key of own) covered.add(key)
    for (const alias of fresh) covered.add(compareForm(alias))
  }
  for (const person of hidden) {
    const found = hiddenAliasesFor(person, texts, protection, index, sharedCounts)
    if (found === null) continue
    if (found.distinct || found.shared.length === 0) addPerson(person, found.aliases)
    else pending.push({ person, aliases: found.aliases, shared: found.shared })
  }
  // A word many hidden people carry (a common surname) hides once: a person named otherwise in the texts already
  // brings it along. Where none is named, the first person with the word carries it.
  for (const candidate of pending) {
    if (candidate.shared.every((key) => addedWordKeys.has(key))) continue
    addPerson(candidate.person, candidate.aliases)
  }
  // Words the caller's detector found: only a Devanagari run that matches a hidden person is hidden, never a visible
  // party's own name and never an unrelated Devanagari run. A word already on the paper's list is left as it is.
  for (const raw of devanagariRunsForHidden(extraHidden, people, parties)) {
    const phrase = fold(raw)
    const key = compareForm(phrase)
    if (key === '' || covered.has(key)) continue
    covered.add(key)
    parties.push({ id: newId(), role: 'other_person', order: nextOrder, name: phrase, aliases: [],
      description: HIDDEN_WORD_DESCRIPTION, hidden: true, guard: true } as Party & { guard: true })
    nextOrder += 1
    added.push(phrase)
  }
  if (added.length === 0) return { matter, added: [] }
  const keptAliases = parties.filter((party) => party.hidden === true).flatMap((party) => party.aliases)
  const finalParties = applyVisibleShields(parties, protection, texts, keptAliases, index)
  return { matter: { ...(base as Record<string, unknown>), parties: finalParties } as unknown as CaseMatter, added }
}
