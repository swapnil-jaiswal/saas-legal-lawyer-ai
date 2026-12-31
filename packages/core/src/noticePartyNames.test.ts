import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'
import { notesBeforeDownload } from './notesBeforeDownload'
import { nameIsMissingFrom } from './noticePartyNames'

const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })

const notice = (body: string, parties: readonly Party[]): MatterBodyV1 => ({
  ...emptyMatter(),
  paperLayout: 2,
  parties: [...parties],
  sections: { notice_body: { inForceRevisionId: 'r1', revisions: [{ id: 'r1', createdAt: '2026-12-28T10:00:00.000Z',
    source: 'advocate', paragraphs: [{ id: 'p1', text: body, factIds: [] }] }] } },
} as unknown as MatterBodyV1)

const unnamed = (matter: MatterBodyV1, document = 'notice_ni_138'): string[] =>
  notesBeforeDownload({ matter, document, template: null }).filter((note) => note.kind === 'party_unnamed')
    .map((note) => `${note.detail} ${note.place}`)

const sender = party('s', 'petitioner', 1, 'Zorvan Quillfeather')
const first = party('a', 'respondent', 2, 'M/s Brackenfold Traders Pvt. Ltd.')
const second = party('b', 'respondent', 3, 'Ottoline Varncliffe')

describe('a notice that prints its sender and addressees', () => {
  it('gives no party_unnamed note for a party it names under the heading', () => {
    const body = 'My client states that you, the drawer, issued a cheque which came back unpaid. Pay within 15 days.'
    expect(unnamed(notice(body, [sender, first, second]))).toEqual([])
  })

  it('gives no party_unnamed note when the body names a different form of the addressee', () => {
    const body = 'My client Shri Z. Quillfeather calls upon Brackenfold Traders to pay within 15 days.'
    expect(unnamed(notice(body, [sender, first, second]))).toEqual([])
  })

  it('reads the same texts when the file has its court layout', () => {
    const notes = notesBeforeDownload({ matter: notice('Pay within 15 days.', [sender]), document: 'notice_ni_138',
      template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1 })
    expect(notes.map((note) => note.kind)).not.toContain('party_unnamed')
  })

  it('still gives a party_unnamed note on an old draft that prints no sender or addressee block', () => {
    const old = { ...notice('Pay within 15 days.', [sender, first, second]), paperLayout: undefined }
    expect(unnamed(old)).toEqual([
      'sender Party register, row 1', 'addressee Party register, row 2', 'addressee Party register, row 3'])
  })

  it('is quiet on a paper that is not a notice, and on an empty notice', () => {
    expect(unnamed(notice('Pay within 15 days.', [sender]), 'petition')).toEqual([])
    expect(unnamed(notice('', [sender]))).toEqual([])
  })
})

describe('a name that is there in some other way', () => {
  it.each([
    ['Zorvan Quillfeather', 'Quillfeather, Zorvan'], ['Zorvan Quillfeather', 'Mr. Z. Quillfeather'],
    ['Zorvan Quillfeather', 'Shri Zorvan ji'], ['State Bank of India', 'S.B.I.'], ['State Bank of India', 'SBI'],
    ['Life Insurance Corporation of India', 'L.I.C.'], ['Lakshmi Narayan', 'Laxmi Narain'],
    ['K. Krishnamurthy', 'Krishnamoorthy'], ['Sheikh Salim', 'Mr. Shaikh'], ['Geeta Devi', 'Smt. Gita'],
    ['Meera', 'Mira'], ['Mohd. Yusuf', 'Mohammad'], ['Ramkumar', 'Ram Kumar'], ['Ram Kumar', 'Ramkumar'],
    ["M/s D'Souza Agencies", "Dsouza's firm"], ['Om Reddy', 'my client Om'], ['Vivek', 'Shri Vivek'],
    ['रमेश चन्द्र पाण्डेय', 'श्री पांडे जी'], ['मोहम्मद क़ुरैशी', 'श्री कुरैशी'], ['रामकुमार', 'राम कुमार'],
    // Written in the other script, or in a text that mixes scripts: nothing can be judged.
    ['Ramesh Sharma', 'रमेश शर्मा को सूचना'], ['रमेश शर्मा', 'Ramesh Sharma'],
    ['रमेश शर्मा', 'Ramesh को सूचना दी जाती है'], ['Ramesh Sharma', 'श्री रमेश to take notice'],
    // Short for a longer name, or the longer name of a short one.
    ['Kanpur Electricity Supply Company', 'KESCO'], ['उत्तर प्रदेश पावर कारपोरेशन लिमिटेड', 'यूपीपीसीएल को'],
    ['The Oriental Insurance Company Limited', 'OICL'], ['Suresh Rai', 'Advocate S. Ray'], ['Riya Roy', 'Ria Ray'],
    ['Vishwanath Tiwari', 'my client Vishvanath Tivari'], ['Awadhesh Kumar', 'Avadhesh Kr.'], ['Saraswati Devi', 'Sarasvati'],
    ['SBI', 'the Branch Manager, State Bank of India'], ['B.S.N.L.', 'Bharat Sanchar Nigam Limited'],
    ['Life Insurance Corporation of India', 'the Branch Manager, LIC, Hazratganj'],
    ['भारतीय स्टेट बैंक', 'शाखा प्रबंधक, एसबीआई'], ['भारतीय जीवन बीमा निगम', 'एलआईसी को'],
    // One word alone has too many spellings; a courtesy and the same first letter may be the person.
    ['Wasim', 'Vasim'], ['Krishna', 'Kishan'], ['खान', 'श्री खाँ'], ['गीता', 'गीताजी'],
    ['Anita Roy', 'Mrs. Ray'], ['Ram Das', 'Shri R. Dass'],
    // No telling word in the name at all.
    ['The Manager', 'you are called upon'],
  ])('%s written as %s', (name, text) => {
    expect(nameIsMissingFrom([name], /[\u0900-\u097f]/.test(text) ? text : `To ${text}: pay within fifteen days.`))
      .toBe(false)
  })

  it('still misses a name in Hindi of two telling words', () => {
    expect(nameIsMissingFrom(['रमेश पाण्डेय'], 'आप पंद्रह दिन के भीतर राशि अदा करें।')).toBe(true)
  })

  it.each([
    'Zorvan Quillfeather', 'M/s Brackenfold Traders', 'Ottoline Varncliffe', 'Harbinder Ahluwalia',
    'Gopinath Menon', 'Quorum Infraprojects Ltd.', 'Saroj Tiwari', 'Iqbal Ansari', 'Sharma & Sons', 'Tapan Bhowmick',
    'Ajit Narain Dubey', 'Tata Housing Enterprises Ltd', 'Prem Ashok Yadav', 'Yogesh Om Upadhyay', 'Mohan Chandra',
  ])('%s is missed by no chance word of a full cheque notice', (name) => {
    const body = 'Sir/Madam, under instructions from and on behalf of my client I serve upon you this notice. In '
      + 'discharge of a legally enforceable debt you issued a cheque which, on presentation through the bankers, was '
      + 'returned unpaid with the remarks "Funds Insufficient" as per the return memo. You are hereby called upon to '
      + 'pay the said amount of Rs. 2,50,000 (Rupees two lakh fifty thousand only) within fifteen days of the receipt '
      + 'of this notice, failing which my client shall be constrained to file a complaint before the competent court '
      + 'at your risk as to costs and consequences. A copy of this notice is retained in my chambers for record.'
    expect(nameIsMissingFrom([name], body)).toBe(true)
  })
})

// The words of the text as they were read for each party before: kept whole here so the new reading can be held to the
// same answers on made-up inputs.
const oldEMPTY_WORDS = new Set(('shri shree sri smt mr mrs miss messrs dr prof adv advocate km kumari late son daughter wife widow '
  + 'the and of its his her through proprietor proprietress partner partners director managing manager authorised '
  + 'authorized signatory pvt private ltd limited llp company '
  + 'श्री श्रीमती सुश्री कुमारी डॉ स्व स्वर्गीय पुत्र पुत्री पत्नी विधवा मेसर्स मैसर्स और एवं तथा का की के द्वारा प्रबंधक निदेशक '
  + 'भागीदार प्राइवेट लिमिटेड कंपनी').split(' '))
const oldDEVANAGARI = /\p{Script=Devanagari}/u
const oldANY_LETTER = /\p{L}/gu
const oldScriptOf = (value: string): 'latin' | 'devanagari' | null => {
  const letters = value.match(oldANY_LETTER) ?? []
  if (letters.length === 0) return null
  if (letters.every((letter) => /\p{Script=Latin}/u.test(letter))) return 'latin'
  return letters.every((letter) => oldDEVANAGARI.test(letter)) ? 'devanagari' : null
}
const oldWordsOf = (value: string): string[] =>
  (value.normalize('NFKD').replace(/[\u0300-\u036f\u093c]/g, '').toLowerCase().replace(/\bm\/s\b/g, ' ').replace(/['’]s(?!\p{L})/gu, '').replace(/['’]/g, '')
    .match(/[\p{L}\p{M}]+/gu) ?? []).map((word) => (/^(md|mohd|mohamm?[ae]d|muhamm?[ae]d)$/.test(word) ? 'mohammed' : word))
const oldSound = (word: string): string => (oldDEVANAGARI.test(word)
  ? word.replace(/[ङञणनम]\u094d/g, '').replace(/ेय$/, '').replace(/\p{M}/gu, '').replace(/[शष]/g, 'स').replace(/ब/g, 'व').replace(/ण/g, 'न')
  : word.replace(/ph/g, 'f').replace(/x/g, 'ks').replace(/ck|[cq]/g, 'k').replace(/z/g, 'j').replace(/b/g, 'v')
    .replace(/^[aeiou]/, 'a').replace(/(?!^)[aeiouwyh]/g, ''))
  .replace(/(.)\1+/gu, '$1')
const oldSounds = (word: string): string[] => [...new Set([oldSound(word), oldSound(word.replace(/w/g, 'v'))])]
const oldOneApart = (a: string, b: string): boolean => {
  if (Math.abs(a.length - b.length) > 1) return false
  let at = 0
  while (at < a.length && at < b.length && a[at] === b[at]) at += 1
  return a.slice(at + 1) === b.slice(at + 1) || a.slice(at + 1) === b.slice(at) || a.slice(at) === b.slice(at + 1)
}
const oldSoundsAlike = (name: string, word: string): boolean => (name.length >= 3 && word.startsWith(name)
  && word.length - name.length <= 2) || (Math.min(name.length, word.length) >= 5 && oldOneApart(name, word))
const oldJoinedPairs = (words: readonly string[]): string[] => words.slice(1).map((word, at) => `${words[at] ?? ''}${word}`)
const oldCOURTESIES = new Set('shri shree sri smt mr mrs ms miss messrs dr prof श्री श्रीमती सुश्री कुमारी डॉ मेसर्स मैसर्स'.split(' '))
const oldNO_INITIALS = new Set('the and for you your his her him has had was are not but any all our out who may per due its pay act she they them this that'.split(' '))
const oldLINKS = new Set(['of', 'and', 'the', 'for'])
const oldHINDI_INSTITUTION = /बैंक|निगम|बीमा|बोर्ड|प्राधिकरण|परिषद|सरकार|कारपोरेशन|कॉरपोरेशन|कॉर्पोरेशन|कार्पोरेशन|रेलवे|आयोग|विभाग|समिति|संस्थान|विश्वविद्यालय/u
const oldGreetedAlike = (words: readonly string[], telling: readonly string[]): boolean => words.some((word, at) =>
  oldCOURTESIES.has(word) && words.slice(at + 1, at + 4).some((next) => telling.some((one) => one[0] === next[0])))
const oldFirstLetters = (words: readonly string[]): string => words.map((word) => word[0] ?? '').join('')
const oldSpelledOut = (words: readonly string[]): string[] =>
  words.map((word) => (/^\p{L}\p{M}*$/u.test(word) ? word : ' ')).join('').split(' ').filter((run) => run.length > 1)
const oldLongSounds = (list: readonly string[]): string[] => list.filter((one) => one.length >= 4).flatMap(oldSounds)
const oldReadText = (text: string) => {
  const words = oldWordsOf(text)
  const pairs = oldJoinedPairs(words)
  return {
    words,
    said: new Set([...words, ...pairs]),
    heard: [...new Set(words.filter((word) => !oldNO_INITIALS.has(word)).flatMap(oldSounds))],
    together: new Set(pairs.flatMap(oldSounds)),
    longHeard: new Set(oldLongSounds(words)),
    letters: oldSpelledOut(words),
    inFull: [oldFirstLetters(words), oldFirstLetters(words.filter((word) => !oldLINKS.has(word)))],
  }
}
let oldLastRead: { text: string; read: ReturnType<typeof oldReadText> } | null = null
const oldHeardIn = (text: string): ReturnType<typeof oldReadText> => {
  if (oldLastRead?.text !== text) oldLastRead = { text, read: oldReadText(text) }
  return oldLastRead.read
}
const oldNameIsMissingFrom = (names: readonly string[], text: string): boolean => {
  const script = oldScriptOf(text)
  if (script === null) return false
  const { words, said, heard, together, longHeard, letters, inFull } = oldHeardIn(text)
  let told = false
  for (const name of names) {
    if (name.trim() === '') continue
    if (oldScriptOf(name) !== script) return false
    if (oldHINDI_INSTITUTION.test(name)) return false
    const own = oldWordsOf(name)
    const short = name.replace(/[^\p{L}]/gu, '')
    if (short.length >= 2 && short.length <= 6 && short === short.toUpperCase() && short !== short.toLowerCase()
      && inFull.some((letters) => letters.includes(short.toLowerCase()))) return false
    if (own.some((word) => word.length >= 2 && !oldEMPTY_WORDS.has(word) && said.has(word))) return false
    const telling = own.filter((word) => !oldEMPTY_WORDS.has(word) && word.length >= (script === 'latin' ? 3 : 2))
    if (telling.length === 0) continue
    if (oldGreetedAlike(words, telling)) return false
    if (telling.length < 2 || !telling.some((word) => word.length >= (script === 'latin' ? 5 : 4))) continue
    if (words.some((word, at) => word.length === 1 && word === telling[0]?.[0]
      && telling.slice(1).some((one) => one[0] === words[at + 1]?.[0]))) return false
    told = true
    const written = [...telling, ...oldJoinedPairs(own)]
    if (written.some((one) => said.has(one))) return false
    if (written.flatMap(oldSounds).some((one) => heard.some((word) => oldSoundsAlike(one, word))
      || (one.length >= 3 && together.has(one)))) return false
    if (oldLongSounds(written).some((one) => one.length >= 2 && longHeard.has(one))) return false
    const forms = [own, own.filter((word) => !oldLINKS.has(word)), own.filter((word) => !oldEMPTY_WORDS.has(word))]
    for (const form of forms) {
      const initials = form.map((word) => word[0] ?? '').join('')
      if (initials.length >= 2 && letters.some((run) => run.includes(initials)
        || (run.length >= 3 && initials.startsWith(run)))) return false
      if (initials.length >= 3 && words.some((word) => word.length >= 3 && !oldNO_INITIALS.has(word)
        && (initials.startsWith(word) || (word.startsWith(initials) && word.length <= initials.length + 2)))) return false
    }
  }
  return told
}

const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}
const pickOne = <T,>(rand: () => number, list: readonly T[]): T => list[Math.floor(rand() * list.length)]!

const LATIN_ONSETS = ['bh', 'ch', 'dh', 'gh', 'jh', 'kh', 'nv', 'pr', 'rv', 'sh', 'tr', 'vr', 'zh',
  'k', 'm', 'n', 'r', 's', 't', 'v', 'y', 'd', 'l', 'p', 'g', 'j']
const LATIN_VOWELS = ['a', 'e', 'i', 'o', 'u', 'aa', 'ee', 'oo', 'ai', 'au']
const LATIN_ENDS = ['n', 'r', 'l', 'm', 's', 't', 'd', 'k', 'v', 'y', 'sh', '']
const HINDI_ONSETS = ['क', 'ख', 'ग', 'च', 'छ', 'ज', 'झ', 'ट', 'त', 'थ', 'द', 'ध', 'न', 'प', 'फ', 'ब', 'भ', 'म', 'य', 'र', 'ल', 'व', 'श', 'ष', 'स', 'ह']
const HINDI_MATRAS = ['', 'ा', 'ि', 'ी', 'ु', 'ू', 'े', 'ै', 'ो', 'ौ']
const HINDI_ENDS = ['', 'न', 'र', 'म', 'त', 'द', 'क', 'व', 'य', 'ल', 'स']
const LATIN_HONORIFICS = ['Shri', 'Smt.', 'Mr.', 'Mrs.', 'Dr.', 'Ms.', 'Shree', 'Prof.']
const HINDI_HONORIFICS = ['श्री', 'श्रीमती', 'सुश्री', 'कुमारी', 'डॉ']

const madeLatinWord = (rand: () => number): string => {
  const raw = `${pickOne(rand, LATIN_ONSETS)}${pickOne(rand, LATIN_VOWELS)}${pickOne(rand, LATIN_ENDS)}`
  return raw[0]!.toUpperCase() + raw.slice(1)
}
const madeHindiWord = (rand: () => number): string =>
  `${pickOne(rand, HINDI_ONSETS)}${pickOne(rand, HINDI_MATRAS)}${pickOne(rand, HINDI_ENDS)}`
const madeName = (rand: () => number, hindi: boolean): string => {
  const word = hindi ? madeHindiWord : madeLatinWord
  const count = 1 + Math.floor(rand() * 3)
  return Array.from({ length: count }, () => word(rand)).join(' ')
}
const madeAlias = (rand: () => number, name: string, hindi: boolean): string => {
  const honor = hindi ? pickOne(rand, HINDI_HONORIFICS) : pickOne(rand, LATIN_HONORIFICS)
  const parts = name.split(' ')
  const kind = Math.floor(rand() * 5)
  if (kind === 0) return `${honor} ${name}`
  if (kind === 1) return [...parts].reverse().join(' ')
  if (kind === 2) return parts.map((one) => `${one[0]}.`).join(' ')
  if (kind === 3) return parts.map((one) => one[0]).join('').toUpperCase()
  return madeName(rand, hindi)
}

type SeededCase = { text: string; parties: string[][] }
const seededCases = (): SeededCase[] => {
  const rand = seededRandom(20261229)
  const out: SeededCase[] = []
  for (let index = 0; index < 300; index += 1) {
    const mode = (['latin', 'devanagari', 'mixed'] as const)[index % 3]!
    const parties: string[][] = []
    const count = 1 + Math.floor(rand() * 4)
    for (let p = 0; p < count; p += 1) {
      const hindi = mode === 'devanagari' || (mode === 'mixed' && rand() < 0.5)
      const name = madeName(rand, hindi)
      const names = [name]
      const aliases = Math.floor(rand() * 3)
      for (let a = 0; a < aliases; a += 1) names.push(madeAlias(rand, name, hindi))
      parties.push(names)
    }
    const token = (hindi: boolean): string =>
      rand() < 0.6 ? pickOne(rand, pickOne(rand, parties)) : madeName(rand, hindi)
    const latinClause = (): string => {
      const who = token(false)
      const honor = pickOne(rand, LATIN_HONORIFICS)
      return pickOne(rand, [
        `This notice is served on ${who} at the address given below.`,
        `My client calls upon ${honor} ${who} to reply within fifteen days.`,
        `${who} is asked to settle the account of my client within fifteen days.`,
        `A copy of this notice is kept on record for ${who}.`,
        `"Please take note," said the clerk, "${who}."`,
        `${who}\nThe reply should reach my chambers within fifteen days.`,
        `The reply should reach my chambers within fifteen days, ${who}.`,
        `${who}, you are asked to send your reply to my chambers.`,
        `My client asks ${who} to send a reply to my chambers at once.`,
        `The account of ${who} (enclosed here) is due within fifteen days.`,
      ])
    }
    const hindiClause = (): string => {
      const who = token(true)
      const honor = pickOne(rand, HINDI_HONORIFICS)
      return pickOne(rand, [
        `यह सूचना ${who} को दी जाती है।`,
        `मेरे मुवक्किल ${honor} ${who} से पंद्रह दिन में उत्तर माँगते हैं।`,
        `${who} को पंद्रह दिन के भीतर राशि अदा करनी होगी।`,
        `इस सूचना की एक प्रति ${who} के लिए कार्यालय में रखी है।`,
        `${who}\nउत्तर पंद्रह दिन में कार्यालय भेजें।`,
        `उत्तर मेरे कार्यालय में भेजें, ${who}।`,
        `${who}, कृपया अपना उत्तर शीघ्र भेजें।`,
      ])
    }
    const clauses: string[] = []
    const total = 2 + Math.floor(rand() * 6)
    for (let c = 0; c < total; c += 1) {
      if (mode === 'latin') clauses.push(latinClause())
      else if (mode === 'devanagari') clauses.push(hindiClause())
      else clauses.push(rand() < 0.5 ? latinClause() : hindiClause())
    }
    out.push({ text: clauses.join(mode === 'mixed' ? '\n' : ' '), parties })
  }
  return out
}

describe('the same answers as before, on made-up texts', () => {
  it('agrees with the older reading on 300 seeded texts and party lists', () => {
    let missing = 0
    let held = 0
    for (const one of seededCases()) {
      for (const names of one.parties) {
        const now = nameIsMissingFrom(names, one.text)
        const before = oldNameIsMissingFrom(names, one.text)
        expect(now).toBe(before)
        if (now) missing += 1
        else held += 1
      }
    }
    expect(missing).toBeGreaterThan(0)
    expect(held).toBeGreaterThan(0)
  })

  it('checks a nine-thousand word notice for fourteen parties in under a hundred milliseconds', () => {
    const rand = seededRandom(9000)
    const unique = Array.from({ length: 2250 }, () => madeLatinWord(rand).toLowerCase())
    const words = Array.from({ length: 9000 }, (_, at) => unique[at % unique.length]!)
    const text = words.join(' ')
    const names: string[] = []
    while (names.length < 14) names.push(madeName(rand, false))
    const started = performance.now()
    for (const name of names) nameIsMissingFrom([name], text)
    expect(performance.now() - started).toBeLessThan(100)
  })
})
