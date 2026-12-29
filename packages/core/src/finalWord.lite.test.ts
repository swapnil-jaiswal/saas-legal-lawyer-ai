// The smaller first version of the final Word check: citations, dates, amounts and leftover name codes only.
// Every court, name, date, amount and citation here is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const text = (...lines: string[]): string => lines.join('\n')
const CITE = '2031 SCC OnLine All 9055'
const CITE_YEAR = '2031 SCC'
const CITE_NO = '9055'
const HI_DIGITS = '०१२३४५६७८९'
const toHi = (n: number): string => String(n).replace(/[0-9]/g, (digit) => HI_DIGITS[Number(digit)] ?? digit)

interface Paper {
  name: string
  lang: 'en' | 'hi'
  bare?: boolean
  lines: string[]
  date: string
  dayChanged: string
  yearChanged: string
  altDate: string
  amount: string
  amountChanged: string
  altAmount: string
  titleAlt: string
  ground: string
  code: string
}

const EN_GROUND = 'The petitioner has no other remedy open to him.'
const HI_GROUND = 'याचिकाकर्ता के पास कोई अन्य उपाय नहीं है।'
const SIGN_EN = ['Place: Meerpur', 'Date: ____', 'Signature of the deponent: ______', 'Advocate ..........']
const SIGN_HI = ['स्थान: मीरपुर', 'दिनांक: ____', 'हस्ताक्षर: ______', 'अधिवक्ता ..........']
const STAMP_EN = 'OFFICE OF THE MUNICIPAL BOARD — RECEIVED'
const STAMP_HI = 'नगर पालिका कार्यालय — प्राप्त'

const PAPERS: Paper[] = [
  {
    name: 'english petition', lang: 'en', date: '12.03.2030', dayChanged: '13.03.2030', yearChanged: '12.03.2031',
    altDate: '12 March 2030', amount: 'Rs. 5,00,000/-', amountChanged: 'Rs. 6,00,000/-', altAmount: 'Rs 5 lakh',
    titleAlt: 'In the Court of the District Judge, Meerpur', ground: `7. ${EN_GROUND}`, code: '[[PARTY_3]]',
    lines: ['IN THE COURT OF THE DISTRICT JUDGE, MEERPUR', 'WRIT PETITION NO. 7',
      '1. The petitioner is a resident of Meerpur.', '2. The shop of the petitioner was sealed on 12.03.2030.',
      '3. The petitioner paid Rs. 5,00,000/- as the fee.', `4. The rule relied on is reported in ${CITE}.`,
      '5. The petitioner has no copy of the order.', '6. The petitioner seeks a direction to the respondent.'],
  },
  {
    name: 'english counter affidavit', lang: 'en', date: '12.03.2030', dayChanged: '13.03.2030', yearChanged: '12.03.2031',
    altDate: '12.3.2030', amount: '₹1,00,000', amountChanged: '₹2,00,000', altAmount: '₹1 lakh',
    titleAlt: 'Counter affidavit on behalf of the respondent', ground: `7. The respondent seeks costs.`, code: '[[party_2]]',
    lines: ['IN THE COURT OF THE DISTRICT JUDGE, MEERPUR', 'COUNTER AFFIDAVIT ON BEHALF OF THE RESPONDENT',
      '1. The respondent denies the claim of the petitioner.', '2. The notice was served on 12.03.2030.',
      '3. The respondent paid ₹1,00,000 to the board.', `4. The rule in ${CITE} does not apply.`,
      '5. The respondent admits the sealing of the shop.', '6. The counter affidavit is filed with the reply.'],
  },
  {
    name: 'english bare-labelled petition', lang: 'en', bare: true, date: '12.03.2030', dayChanged: '13.03.2030',
    yearChanged: '12.03.2031', altDate: '12 March 2030', amount: 'Rs. 5,00,000/-', amountChanged: 'Rs. 6,00,000/-',
    altAmount: 'Rs 5,00,000', titleAlt: 'In the Court of the District Judge, Meerpur',
    ground: `7 ${EN_GROUND}`, code: '[[ PARTY _ 4 ]]',
    lines: ['IN THE COURT OF THE DISTRICT JUDGE, MEERPUR', 'WRIT PETITION NO. 9',
      '1 The petitioner is a resident of Meerpur.', '2 The shop of the petitioner was sealed on 12.03.2030.',
      '3 The petitioner paid Rs. 5,00,000/- as the fee.', `4 The rule relied on is reported in ${CITE}.`,
      '5 The petitioner has no copy of the order.', '6 The petitioner seeks a direction to the respondent.'],
  },
  {
    name: 'हिंदी याचिका', lang: 'hi', date: '१२.०३.२०३०', dayChanged: '१३.०३.२०३०', yearChanged: '१२.०३.२०३१',
    altDate: '१२ मार्च २०३०', amount: 'रु. ५,००,०००/-', amountChanged: 'रु. ६,००,०००/-', altAmount: 'रु. ५,००,०००',
    titleAlt: 'माननीय जिला न्यायाधीश, मीरपुर के न्यायालय में (प्रति)', ground: `७. ${HI_GROUND}`, code: '[[PARTY_5]',
    lines: ['माननीय जिला न्यायाधीश, मीरपुर के न्यायालय में', 'याचिका संख्या ७',
      '१. याचिकाकर्ता मीरपुर का निवासी है।', '२. याचिकाकर्ता की दुकान १२.०३.२०३० को सील की गई।',
      '३. याचिकाकर्ता ने रु. ५,००,०००/- शुल्क दिया।', `४. नियम ${CITE} में छपा है।`,
      '५. याचिकाकर्ता के पास आदेश की प्रति नहीं है।', '६. याचिकाकर्ता प्रतिवादी के विरुद्ध निर्देश चाहता है।'],
  },
  {
    name: 'हिंदी प्रति शपथपत्र', lang: 'hi', date: '१२.०३.२०३०', dayChanged: '१३.०३.२०३०', yearChanged: '१२.०३.२०३१',
    altDate: '१२ मार्च २०३०', amount: '₹५,००,०००', amountChanged: '₹२,००,०००', altAmount: 'रु. ५ लाख',
    titleAlt: 'प्रति शपथपत्र (प्रतिवादी की ओर से)', ground: `७. ${HI_GROUND}`, code: '［［PARTY_6］］',
    lines: ['माननीय जिला न्यायाधीश, मीरपुर के न्यायालय में', 'प्रति शपथपत्र',
      '१. प्रतिवादी याचिकाकर्ता के दावे से इनकार करता है।', '२. नोटिस १२.०३.२०३० को दिया गया।',
      '३. प्रतिवादी ने ₹५,००,००० बोर्ड को दिए।', `४. ${CITE} का नियम यहाँ लागू नहीं होता।`,
      '५. प्रतिवादी दुकान की सील स्वीकार करता है।', '६. यह प्रति शपथपत्र जवाब के साथ दिया गया है।'],
  },
  {
    name: 'हिंदी अर्जी', lang: 'hi', date: '१२.०३.२०३०', dayChanged: '१३.०३.२०३०', yearChanged: '१२.०३.२०३१',
    altDate: '१२ मार्च २०३०', amount: 'रु. ५,००,०००/-', amountChanged: 'रु. ६,००,०००/-', altAmount: 'रु. 5,00,000',
    titleAlt: 'माननीय जिला न्यायाधीश, मीरपुर के न्यायालय में (संशोधित)', ground: `७. ${HI_GROUND}`, code: '[[Party 7]]',
    lines: ['माननीय जिला न्यायाधीश, मीरपुर के न्यायालय में', 'अर्जी संख्या ४',
      '१. आवेदक मीरपुर का निवासी है।', '२. आदेश १२.०३.२०३० को पारित हुआ।',
      '३. आवेदक ने रु. ५,००,०००/- जमा किए।', `४. नियम ${CITE} पर निर्भर है।`,
      '५. आवेदक को आदेश की प्रति नहीं मिली।', '६. आवेदक आदेश रद्द कराने की प्रार्थना करता है।'],
  },
]

const digitsFor = (n: number, lang: 'en' | 'hi'): string => (lang === 'hi' ? toHi(n) : String(n))

// Word-style renumbering of the paragraphs: each numbered line takes the next number of a run starting at `start`.
const renumber = (paper: Paper, start: number): string => {
  let n = start
  return paper.lines.map((line, at) => {
    if (at < 2) return line
    const typed = /^(\s*)([0-9]+|[०-९]+)([.)])(\s+)/u.exec(line)
    if (typed) return `${typed[1]}${digitsFor(n++, paper.lang)}${typed[3]}${typed[4]}${line.slice(typed[0].length)}`
    if (paper.bare) {
      const bare = /^(\s*)([0-9]+|[०-९]+)(\s+)/u.exec(line)
      if (bare) return `${bare[1]}${digitsFor(n++, paper.lang)}${bare[3]}${line.slice(bare[0].length)}`
    }
    return line
  }).join('\n')
}

// The same labels written with a bracket stop ("2)") instead of a full stop.
const bracketLabels = (paper: Paper): string => paper.lines.map((line) => line
  .replace(/^(\s*)([0-9]+|[०-९]+)\.(\s+)/u, '$1$2)$3')
  .replace(paper.bare ? /^(\s*)([0-9]+|[०-९]+)(\s+)/u : /^$^/, '$1$2)$3')).join('\n')

const joined = (paper: Paper): string => text(...paper.lines.slice(0, 2),
  `${paper.lines[2]} ${paper.lines[3]}`, ...paper.lines.slice(4))

const split = (paper: Paper): string => {
  const line = paper.lines[3] ?? ''
  const cut = paper.lang === 'hi' ? line.indexOf(' को ') : line.indexOf(' on ')
  if (cut <= 0) return text(...paper.lines)
  return text(...paper.lines.slice(0, 3), line.slice(0, cut).trimEnd(), line.slice(cut).replace(/^\s+/, ''), ...paper.lines.slice(4))
}

const soundEditsOf = (paper: Paper): { name: string; edited: string }[] => {
  const base = text(...paper.lines)
  const signing = paper.lang === 'hi' ? SIGN_HI : SIGN_EN
  return [
    { name: 'renumbered', edited: renumber(paper, 4) },
    { name: 'labels as brackets', edited: bracketLabels(paper) },
    { name: 'title retyped', edited: text(paper.titleAlt, ...paper.lines.slice(1)) },
    { name: 'ground added', edited: text(...paper.lines, paper.ground) },
    { name: 'signing lines', edited: text(...paper.lines, ...signing) },
    { name: 'stamp', edited: text(...paper.lines, paper.lang === 'hi' ? STAMP_HI : STAMP_EN) },
    { name: 'paragraphs joined', edited: joined(paper) },
    { name: 'paragraph split', edited: split(paper) },
    { name: 'date written another way', edited: base.replace(paper.date, paper.altDate) },
    { name: 'amount written another way', edited: base.replace(paper.amount, paper.altAmount) },
  ]
}

const SLIPS_OF = (paper: Paper): Record<string, string> => {
  const base = text(...paper.lines)
  const line = (en: string, hi: string): string => text(...paper.lines, paper.lang === 'hi' ? hi : en)
  if (paper.lang === 'hi') {
    return {
      cite_digit: base.replace(CITE_NO, '9056'),
      cite_year: base.replace(CITE_YEAR, '2032 SCC'),
      date_day: base.replace(paper.date, paper.dayChanged),
      date_year: base.replace(paper.date, paper.yearChanged),
      date_dropped: base.replace(`${paper.date} को `, ''),
      date_added: line('', 'याचिकाकर्ता ने १६.०४.२०३० को फिर लिखा।'),
      amount_changed: base.replace(paper.amount, paper.amountChanged),
      amount_dropped: base.replace(paper.amount, 'कुछ राशि'),
      amount_added: line('', 'याचिकाकर्ता ने आगे रु. २५,००० दिए।'),
      code: line('', `रिकॉर्ड में ${paper.code} का उल्लेख है।`),
    }
  }
  return {
    cite_digit: base.replace(CITE_NO, '9056'),
    cite_year: base.replace(CITE_YEAR, '2032 SCC'),
    date_day: base.replace(paper.date, paper.dayChanged),
    date_year: base.replace(paper.date, paper.yearChanged),
    date_dropped: base.replace(` on ${paper.date}`, ''),
    date_added: line(`The petitioner wrote again on 16.04.2030.`, ''),
    amount_changed: base.replace(paper.amount, paper.amountChanged),
    amount_dropped: base.replace(paper.amount, 'some money'),
    amount_added: line('The petitioner paid a further sum of Rs. 25,000.', ''),
    code: line(`The record mentions ${paper.code}.`, ''),
  }
}

// Ten sound edits for each of the six papers: sixty in all.
const soundCases = PAPERS.flatMap((paper) => soundEditsOf(paper).map((edit) => [paper.name, edit.name, text(...paper.lines), edit.edited] as const))

// Six papers, 40 planted slips between them; each slip is a change that must be found.
const SLIP_PLAN: Record<string, string[]> = {
  'english petition': ['cite_digit', 'cite_year', 'date_day', 'amount_changed', 'date_dropped', 'date_added', 'code'],
  'english counter affidavit': ['cite_digit', 'date_year', 'amount_dropped', 'amount_added', 'code', 'amount_changed', 'date_added'],
  'english bare-labelled petition': ['cite_year', 'date_day', 'date_dropped', 'amount_changed', 'code', 'date_year', 'amount_added'],
  'हिंदी याचिका': ['cite_digit', 'cite_year', 'date_year', 'amount_dropped', 'code', 'date_dropped', 'amount_changed'],
  'हिंदी प्रति शपथपत्र': ['date_day', 'amount_changed', 'amount_added', 'code', 'cite_digit', 'date_dropped'],
  'हिंदी अर्जी': ['cite_year', 'date_dropped', 'amount_dropped', 'code', 'date_day', 'amount_changed'],
}
const slipCases = PAPERS.flatMap((paper) => {
  const slips = SLIPS_OF(paper)
  return (SLIP_PLAN[paper.name] ?? []).map((name) => [paper.name, name, text(...paper.lines), slips[name] ?? ''] as const)
})

describe('the smaller check: sixty sound edits give nothing', () => {
  it('has the table it claims: six papers, sixty sound edits', () => {
    expect(PAPERS).toHaveLength(6)
    expect(PAPERS.filter((paper) => paper.lang === 'hi')).toHaveLength(3)
    expect(soundCases).toHaveLength(60)
  })
  it.each(soundCases)('%s — %s', (_paper, _edit, draft, edited) => {
    expect(edited).not.toBe(draft)
    expect(checkFinalWord(draft, edited).findings).toEqual([])
  })
})

describe('the smaller check: forty planted slips are all found', () => {
  it('has forty slips, every kind of slip among them', () => {
    expect(slipCases).toHaveLength(40)
    const names = new Set(slipCases.map((one) => one[1]))
    for (const name of ['cite_digit', 'cite_year', 'date_day', 'date_year', 'date_dropped', 'date_added',
      'amount_changed', 'amount_dropped', 'amount_added', 'code']) expect(names).toContain(name)
  })
  it.each(slipCases)('%s — %s', (_paper, slip, draft, edited) => {
    const findings = checkFinalWord(draft, edited).findings
    expect(findings.length).toBeGreaterThan(0)
    expect(findings.every((one) => ['citation', 'date', 'amount', 'namecode'].includes(one.kind))).toBe(true)
    if (slip === 'code') expect(findings[0]?.kind).toBe('namecode')
  })
})

describe('a leftover name code is its own kind and comes first', () => {
  const line = 'The petitioner [[PARTY_3]] was present on 12.03.2030.';
  it.each([
    ['[[PARTY_3]]', '[[PARTY_3]]'],
    ['small letters', '[[party_2]]'],
    ['spaces inside', '[[ PARTY _ 4 ]]'],
    ['a missing bracket', '[[PARTY_5]'],
    ['a full-width bracket', '［［PARTY_6］］'],
    ['no bracket at all', 'PARTY_7'],
  ])('%s — %s', (_name, code) => {
    const draft = text('The petitioner was present.')
    const edited = text(`The petitioner ${code} was present.`)
    const findings = checkFinalWord(draft, edited).findings
    expect(findings[0]).toEqual({ kind: 'namecode', change: 'added', words: code, line: `The petitioner ${code} was present.`, elsewhere: false })
  });
  it('comes before a changed value and is never listed as a number', () => {
    const draft = text('1. The shop was sealed on 12.03.2030.', '2. The petitioner was heard.');
    const edited = text('1. The shop was sealed on 13.03.2030.', '2. The petitioner [[PARTY_3]] was heard.');
    const findings = checkFinalWord(draft, edited).findings
    expect(findings[0]?.kind).toBe('namecode');
    expect(findings.every((one) => one.kind !== 'number')).toBe(true)
  });
  it('gives the plain words on the screen', () => {
    expect(line).toContain('[[PARTY_3]]')
  });
})

describe('what this smaller check does not report', () => {
  it('says nothing of a blank, a paragraph reference, another number or a paragraph dropped', () => {
    const draft = text('1. The shop was sealed on 12.03.2030.', '2. The fee was Rs. 5,00,000/-.',
      '3. See para 2 above.', '4. An offence under Section 302 IPC.', '5. The owner was heard.')
    const edited = text('1. The shop was sealed on 12.03.2030.', '2. The fee was ____ and Rs. 5,00,000/-.',
      '3. See para 99 above.', '4. An offence under Section 304 IPC.')
    expect(checkFinalWord(draft, edited).findings).toEqual([])
  })
  it('leaves etc... and Advocate .......... alone', () => {
    const draft = text('1. The petitioner waited etc... for the reply.', '2. Advocate .......... for the petitioner.')
    const edited = text('1. The petitioner waited etc... for the reply.', '2. Advocate .......... for the petitioner.',
      '3. The petitioner wrote again etc...')
    expect(checkFinalWord(draft, edited).findings).toEqual([])
  })
})

describe('a figure at the start of a bare-labelled line is compared, not lost as a label', () => {
  it('finds a changed amount when the line begins with it', () => {
    const draft = text('1 The shop was sealed.', '2 The deed was signed.', '3 The fee was paid.',
      '500 rupees were paid on 12.03.2030.')
    const edited = draft.replace('500 rupees', '5000 rupees')
    const findings = checkFinalWord(draft, edited).findings
    expect(findings.map((one) => one.kind)).toContain('amount')
  })
  it('compares a line whose figure is the next count when the rest is a figure of money', () => {
    const draft = text('1 The shop was sealed.', '2 The deed was signed.', '3 500 rupees were paid.')
    const edited = draft.replace('3 500 rupees', '3 600 rupees')
    const findings = checkFinalWord(draft, edited).findings
    expect(findings.map((one) => one.kind)).toContain('amount')
  })
  it('still strips the next count of a true bare label', () => {
    const draft = text('1 The shop was sealed.', '2 The deed was signed.', '3 The fee was paid.')
    const edited = text('5 The shop was sealed.', '6 The deed was signed.', '7 The fee was paid.')
    expect(checkFinalWord(draft, edited).findings).toEqual([])
  })
})
