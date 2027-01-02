// The 60 fault papers and 112 clean papers of the earlier final Word diff (l2/final-word-1620-wip
// finalWordDiff.cases.ts), kept as they were: the full check must show every one of their changes.
// Invented test set for compareFinalWord: 60 fault papers and 112 clean papers with 10 Word-style edits each.
// Every name, place, date, amount, number and sentence here is invented.
/** The facts the earlier diff was given; the full check does not use them. */
export interface ConfirmedFacts { readonly facts: readonly string[]; readonly names?: readonly string[] }

export type PaperLang = 'en' | 'hi'

export const PAPER_TYPES = [
  'petition', 'plaint', 'misc_application', 'notice_ni_138', 'notice_tpa_106', 'first_appeal',
  'second_appeal', 'fafo', 'special_appeal', 'criminal_application', 'counter_affidavit', 'rejoinder',
  'reply', 'replication', 'affidavit', 'evidence_affidavit', 'writ_rejoinder_affidavit',
  'injunction_application', 'interim_relief_application', 'condonation_application',
  'amendment_application', 'early_hearing_application', 'substitution_application',
  'other_party_application', 'interim_order_application', 'stay',
] as const
export type PaperType = (typeof PAPER_TYPES)[number]

export type FaultKind = 'name' | 'section' | 'date' | 'amount' | 'side' | 'not' | 'relief' | 'other'

export interface FaultCase {
  id: string
  kind: FaultKind
  paperType: PaperType
  lang: PaperLang
  produced: string
  word: string
  facts: ConfirmedFacts
  expectedLine: string
  expectedGroup: 'check' | 'other'
  expectedReason: FaultKind
}

export interface CleanCase {
  id: string
  paperType: PaperType
  lang: PaperLang
  edit: string
  produced: string
  word: string
  facts: ConfirmedFacts
}

const DEVA = '०१२३४५६७८९'
const deva = (value: string): string => value.replace(/[0-9]/g, (digit) => DEVA.charAt(Number(digit)))
const pad = (value: number): string => String(value).padStart(2, '0')

const indian = (value: number): string => {
  const plain = String(value)
  if (plain.length <= 3) return plain
  const last = plain.slice(-3)
  let rest = plain.slice(0, -3)
  const parts: string[] = []
  while (rest.length > 2) {
    parts.unshift(rest.slice(-2))
    rest = rest.slice(0, -2)
  }
  if (rest !== '') parts.unshift(rest)
  return `${parts.join(',')},${last}`
}

const NAMES_A = ['Meera Kulkarni', 'Aniket Sharma', 'Latika Deshmukh', 'Farhan Qureshi', 'Tara Iyer',
  'Rohan Patil', 'Sneha Mahajan', 'Kabir Chawla']
const NAMES_B = ['Surya Logistics', 'Kaveri Papers', 'Varun Motors', 'Ratan Textiles', 'Deepak Stores',
  'Malwa Foods', 'Rewa Cables', 'Tapti Fabrics']
const NAMES_NEW = ['Radhika Menon', 'Devendra Rao', 'Pallavi Sen', 'Imran Sethi', 'Nisha Bansal',
  'Girish Kamat', 'Asha Dutta', 'Manav Kohli']
const HI_NAMES_A = ['मीरा कुलकर्णी', 'अनिकेत शर्मा', 'लतिका देशमुख', 'फरहान कुरैशी', 'तारा अय्यर', 'रोहन पाटिल']
const HI_NAMES_B = ['सूर्या लॉजिस्टिक्स', 'कावेरी पेपर्स', 'वरुण मोटर्स', 'रतन टेक्सटाइल', 'दीपक स्टोर्स', 'मालवा फूड्स']
const HI_NAMES_NEW = ['राधिका मेनन', 'देवेंद्र राव', 'पल्लवी सेन', 'इमरान सेठी', 'निशा बंसल', 'गिरीश कामत']

const WORD_AMOUNTS: readonly (readonly [string, string])[] = [
  ['five lakh rupees', 'two lakh rupees'],
  ['three lakh rupees', 'four lakh rupees'],
  ['seven lakh rupees', 'six lakh rupees'],
  ['two lakh rupees', 'nine lakh rupees'],
  ['eight lakh rupees', 'one lakh rupees'],
]
const HI_WORD_AMOUNTS: readonly (readonly [string, string])[] = [
  ['पाँच लाख रुपये', 'दो लाख रुपये'],
  ['तीन लाख रुपये', 'चार लाख रुपये'],
  ['सात लाख रुपये', 'छह लाख रुपये'],
  ['दो लाख रुपये', 'नौ लाख रुपये'],
  ['आठ लाख रुपये', 'एक लाख रुपये'],
]

const dateOf = (day: number, month: number, lang: PaperLang): string => {
  const plain = `${pad(day)}.${pad(month)}.2030`
  return lang === 'hi' ? deva(plain) : plain
}

interface MadePaper {
  type: PaperType
  lang: PaperLang
  lines: string[]
  nameA: string
  nameB: string
  nameNew: string
  date1: string
  date2: string
  date3: string
  dateNew: string
  sec1: string
  sec2: string
  sec2New: string
  amountOriginal: string
  amountNew: string
  caseNo: string
  facts: ConfirmedFacts
}

const makePaper = (index: number, type: PaperType, lang: PaperLang, wordAmount: boolean): MadePaper => {
  const pick = index % 8
  const nameA = lang === 'hi' ? HI_NAMES_A[index % HI_NAMES_A.length]! : NAMES_A[pick]!
  const nameB = lang === 'hi' ? HI_NAMES_B[index % HI_NAMES_B.length]! : NAMES_B[pick]!
  const nameNew = lang === 'hi'
    ? HI_NAMES_NEW[(index + 2) % HI_NAMES_NEW.length]!
    : NAMES_NEW[(index + 3) % NAMES_NEW.length]!
  const month = 1 + (index % 12)
  const day1 = 3 + (index % 5)
  const day2 = 10 + (index % 4)
  const day3 = 24 + (index % 4)
  const dayNew = 16 + (index % 5)
  const date1 = dateOf(day1, month, lang)
  const date2 = dateOf(day2, month, lang)
  const date3 = dateOf(day3, month, lang)
  const dateNew = dateOf(dayNew, month, lang)
  const plainSec1 = 8 + (index % 7)
  const plainSec2 = 21 + (index % 9)
  const plainSecNew = 61 + (index % 30)
  const sec1 = lang === 'hi' ? deva(String(plainSec1)) : String(plainSec1)
  const sec2 = lang === 'hi' ? deva(String(plainSec2)) : String(plainSec2)
  const sec2New = lang === 'hi' ? deva(String(plainSecNew)) : String(plainSecNew)
  const plainCase = 300 + index * 7
  const caseNo = lang === 'hi' ? deva(String(plainCase)) : String(plainCase)
  let amountOriginal: string
  let amountNew: string
  if (wordAmount) {
    const pair = lang === 'hi' ? HI_WORD_AMOUNTS[index % HI_WORD_AMOUNTS.length]! : WORD_AMOUNTS[index % WORD_AMOUNTS.length]!
    amountOriginal = pair[0]
    amountNew = pair[1]
  } else {
    let base1 = 100000 + (index % 9) * 25000
    let base2 = 40000 + (index % 7) * 15000
    if (base1 === base2) {
      base1 += 20000
      base2 += 5000
    }
    const a = lang === 'hi' ? deva(indian(base1)) : indian(base1)
    const b = lang === 'hi' ? deva(indian(base2)) : indian(base2)
    amountOriginal = lang === 'hi' ? `रु. ${a}/-` : `Rs. ${a}/-`
    amountNew = lang === 'hi' ? `रु. ${b}/-` : `Rs. ${b}/-`
  }
  const title = type.replace(/_/g, ' ').toUpperCase()
  const lines = lang === 'hi' ? [
    'माननीय उच्च न्यायालय, इंदौर खंड',
    `रिट याचिका संख्या ${caseNo} वर्ष २०३०`,
    `${nameA} बनाम ${nameB}`,
    `1. याचिकाकर्ता ${nameA} की दुकान बाज़ार में है।`,
    `2. आदेश दिनांक ${date1} धारा ${sec1} के अधीन पारित हुआ।`,
    `3. प्रतिवादी ने ${date2} को ${amountOriginal} की माँग की।`,
    `4. नोटिस ${date3} को जारी हुई और ${nameB} को नहीं भेजी गई।`,
    `5. आवेदक ने धारा ${sec2} के अर्ध-न्यायिक आदेश का हवाला दिया।`,
    '6. याचिका स्वीकार की जाती है और आदेश रद्द किया जाता है।',
    '7. क्लर्क ने "सील" प्रति पर \'प्राप्त\' लिखा।',
    '8. शुल्क खजाने में रखा गया।',
    '9. आवेदन खारिज कर दिया गया।',
  ] : [
    'IN THE HIGH COURT OF MADHYA PRADESH AT INDORE',
    `${title} NO. ${caseNo} OF 2030`,
    `${nameA} versus ${nameB}`,
    `1. The petitioner ${nameA} runs a shop-keeper's stall at the market.`,
    `2. The order dated ${date1} was passed under Section ${sec1} of the Act.`,
    `3. The respondent demanded ${amountOriginal} on ${date2}.`,
    `4. The notice dated ${date3} was not served on the applicant.`,
    `5. The authority relied on Section ${sec2} and the well-known record.`,
    '6. The petition is allowed and the order is quashed.',
    '7. The clerk wrote \'received\' on the "sealed premises" copy.',
    '8. The fee was kept in the treasury.',
    '9. The application stands dismissed as withdrawn.',
  ]
  const facts: ConfirmedFacts = {
    names: [nameA, nameB],
    facts: [
      nameA, nameB, date1, date2, date3, amountOriginal,
      lang === 'hi' ? `धारा ${sec1}` : `Section ${sec1}`,
      lang === 'hi' ? `धारा ${sec2}` : `Section ${sec2}`,
      caseNo,
    ],
  }
  return { type, lang, lines, nameA, nameB, nameNew, date1, date2, date3, dateNew, sec1, sec2, sec2New,
    amountOriginal, amountNew, caseNo, facts }
}

const replaceOnce = (line: string, target: string, replacement: string): string => {
  if (!line.includes(target)) throw new Error(`invented case setup: missing "${target}"`)
  return line.replace(target, replacement)
}

const FAULT_KINDS: readonly FaultKind[] = [
  ...Array<FaultKind>(10).fill('name'),
  ...Array<FaultKind>(10).fill('section'),
  ...Array<FaultKind>(10).fill('date'),
  ...Array<FaultKind>(10).fill('amount'),
  ...Array<FaultKind>(5).fill('side'),
  ...Array<FaultKind>(5).fill('not'),
  ...Array<FaultKind>(5).fill('relief'),
  ...Array<FaultKind>(5).fill('other'),
]

export const FAULT_CASES: readonly FaultCase[] = FAULT_KINDS.map((kind, index) => {
  const type = PAPER_TYPES[index % PAPER_TYPES.length]!
  const lang: PaperLang = index % 3 === 0 ? 'hi' : 'en'
  const wordAmount = kind === 'amount' && index % 2 === 1
  const paper = makePaper(index, type, lang, wordAmount)
  const lines = [...paper.lines]
  let expectedLine: string
  if (kind === 'name') {
    lines[3] = replaceOnce(lines[3]!, paper.nameA, paper.nameNew)
    expectedLine = lines[3]!
  } else if (kind === 'section') {
    lines[7] = replaceOnce(lines[7]!, paper.sec2, paper.sec2New)
    expectedLine = lines[7]!
  } else if (kind === 'date') {
    lines[4] = replaceOnce(lines[4]!, paper.date1, paper.dateNew)
    expectedLine = lines[4]!
  } else if (kind === 'amount') {
    lines[5] = replaceOnce(lines[5]!, paper.amountOriginal, paper.amountNew)
    expectedLine = lines[5]!
  } else if (kind === 'side') {
    const at = lang === 'hi' ? 7 : 6
    lines[at] = lang === 'hi'
      ? replaceOnce(lines[at]!, 'आवेदक', 'प्रत्यर्थी')
      : replaceOnce(lines[at]!, 'applicant', 'appellant')
    expectedLine = lines[at]!
  } else if (kind === 'not') {
    const at = 6
    lines[at] = lang === 'hi'
      ? replaceOnce(lines[at]!, ' को नहीं भेजी', ' को भेजी')
      : replaceOnce(lines[at]!, ' was not served', ' was served')
    expectedLine = paper.lines[at]!
  } else if (kind === 'relief') {
    lines[8] = lang === 'hi'
      ? replaceOnce(lines[8]!, 'रद्द', 'निरस्त')
      : replaceOnce(lines[8]!, 'quashed', 'refused')
    expectedLine = lines[8]!
  } else if (lang === 'hi') {
    lines[10] = replaceOnce(lines[10]!, 'रखा', 'धरा')
    expectedLine = lines[10]!
  } else {
    lines[10] = replaceOnce(lines[10]!, 'kept', 'held')
    expectedLine = lines[10]!
  }
  return {
    id: `fault-${index}-${kind}-${lang}`,
    kind,
    paperType: type,
    lang,
    produced: paper.lines.join('\n'),
    word: lines.join('\n'),
    facts: paper.facts,
    expectedLine,
    expectedGroup: kind === 'other' ? 'other' : 'check',
    expectedReason: kind,
  }
})

const renumber = (lines: readonly string[], lang: PaperLang): string[] => lines.map((line) => {
  const match = /^(\s*)([0-9\u0966-\u096F]{1,4})([.)])(\s+)([\s\S]*)$/u.exec(line)
  if (!match) return line
  const digits = match[2]!.replace(/[\u0966-\u096F]/g, (ch) => String(DEVA.indexOf(ch)))
  const shifted = String(Number(digits) + 11)
  const next = lang === 'hi' ? deva(shifted) : shifted
  return `${match[1]}${next}${match[3]}${match[4]}${match[5]}`
})

const smartQuotes = (lines: readonly string[]): string[] => lines.map((line) =>
  line.replace(/"([^"]*)"/g, '\u201C$1\u201D').replace(/'([^']*)'/g, '\u2018$1\u2019'))

const paragraphSplit = (lines: readonly string[]): string[] => {
  const at = lines.findIndex((line) => /^\s*[0-9\u0966-\u096F]{1,4}[.)]\s+\S/u.test(line))
  if (at < 0) return [...lines]
  const words = lines[at]!.split(' ')
  const cut = Math.max(2, Math.floor(words.length / 2))
  const first = words.slice(0, cut).join(' ')
  const second = words.slice(cut).join(' ')
  return [...lines.slice(0, at), first, second, ...lines.slice(at + 1)]
}

const lineBreaks = (lines: readonly string[]): string[] => {
  const out: string[] = []
  lines.forEach((line, index) => {
    const words = line.split(' ')
    if (index > 0 && words.length > 6) {
      const mid = Math.floor(words.length / 2)
      out.push(`  ${words.slice(0, mid).join('  ')}  `)
      out.push('')
      out.push(`\t${words.slice(mid).join('\t')}`)
    } else {
      out.push(`  ${line}  `)
    }
  })
  return out
}

const pageNumbers = (lines: readonly string[], lang: PaperLang): string[] => {
  const out: string[] = []
  let page = 1
  lines.forEach((line, index) => {
    out.push(line)
    if (index === 3 || index === 7) {
      out.push('')
      out.push(lang === 'hi' ? `पृष्ठ ${page + 1}` : `Page ${page + 1}`)
      out.push(`- ${page + 2} -`)
      out.push(String(page + 3))
      page += 3
    }
  })
  return out
}

const trailingSpaces = (lines: readonly string[]): string[] => lines.map((line) => ` ${line} `)

const dashKinds = (lines: readonly string[]): string[] => lines.map((line, index) =>
  line.replace(/(?<=\p{L})-(?=\p{L})/gu, index % 2 === 0 ? '\u2013' : '\u2014'))

const EDITS: readonly { name: string; apply: (lines: readonly string[], lang: PaperLang) => string[] }[] = [
  { name: 'same', apply: (lines) => [...lines] },
  { name: 'renumber', apply: (lines, lang) => renumber(lines, lang) },
  { name: 'smart_quotes', apply: (lines) => smartQuotes(lines) },
  { name: 'paragraph_split', apply: (lines) => paragraphSplit(lines) },
  { name: 'line_breaks', apply: (lines) => lineBreaks(lines) },
  { name: 'page_numbers', apply: (lines, lang) => pageNumbers(lines, lang) },
  { name: 'trailing_spaces', apply: (lines) => trailingSpaces(lines) },
  { name: 'dash_kinds', apply: (lines) => dashKinds(lines) },
  { name: 'combined_one', apply: (lines, lang) => pageNumbers(paragraphSplit(smartQuotes(renumber(lines, lang))), lang) },
  { name: 'combined_two', apply: (lines, lang) => renumber(dashKinds(lineBreaks(lines)), lang) },
]

export const CLEAN_CASES: readonly CleanCase[] = (() => {
  const out: CleanCase[] = []
  for (let index = 0; index < 112; index += 1) {
    const type = PAPER_TYPES[index % PAPER_TYPES.length]!
    const lang: PaperLang = index % 4 === 3 ? 'hi' : 'en'
    const paper = makePaper(index, type, lang, false)
    for (const edit of EDITS) {
      const wordLines = edit.apply(paper.lines, lang)
      out.push({
        id: `clean-${index}-${edit.name}`,
        paperType: type,
        lang,
        edit: edit.name,
        produced: paper.lines.join('\n'),
        word: wordLines.join('\n'),
        facts: paper.facts,
      })
    }
  }
  return out
})()
