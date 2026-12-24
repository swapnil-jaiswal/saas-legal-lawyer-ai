import { describe, expect, it } from 'vitest'
import { decideNames, sentenceKeyOf, withLeave, type OpenNameWord, type PaperLeaves } from './caseNameDecisions'
import { personOf } from './caseFixtures'
import type { CaseNameChoices } from './nameChoices'
import type { Party } from './matter'

const AT = '2031-03-01T10:00:00.000Z'
const both = (id: string, name: string, other: string, aliases: string[] = []) =>
  personOf(id, name, [other, ...aliases])
const hiddenWord = (name: string): Party =>
  ({ id: `w-${name}`, role: 'other_person', order: 1, name, aliases: [], description: '', hidden: true })
const choicesFor = (pairs: [string, string, 'hide' | 'ask'][], caseId = 'c1'): CaseNameChoices => {
  const people: CaseNameChoices['people'] = {}
  for (const [personId, word, choice] of pairs) {
    const held = people[personId] ?? { words: {}, confirmedAliases: [] }
    held.words[word] = { choice, at: AT }
    people[personId] = held
  }
  return { caseId, people }
}

describe('sentenceKeyOf', () => {
  it('is a short stable key folded by spacing and case', () => {
    const one = sentenceKeyOf('  RAMESH   Das left today. ')
    const two = sentenceKeyOf('ramesh das left today.')
    expect(one).toBe(two)
    expect(one).toMatch(/^[0-9a-f]{8}$/)
    expect(sentenceKeyOf('Ramesh Das left today.')).not.toBe(sentenceKeyOf('Ramesh Das came today.'))
  })
})

describe('decideNames rules', () => {
  it('hides every whole form of two words or more without its ending', () => {
    const people = [both('p1', 'अनिल राव', 'Anil Rao')]
    const text = 'अनिल रावने कहा और Anil Rao ने सुना।'
    const out = decideNames({ texts: [text], people, parties: [], choices: null, leaves: {} })
    expect(out.hide).toEqual(expect.arrayContaining(['अनिल राव', 'Anil Rao']))
    expect(out.open).toEqual([])
  })

  it('opens a row for a word marked ask with every sentence it stands in', () => {
    const people = [personOf('p1', 'Mira Rao', ['Rao'])]
    const texts = ['Rao appeared today. Tandakar spoke.', 'Later Rao left.']
    const out = decideNames({ texts, people, parties: [], choices: choicesFor([['p1', 'rao', 'ask']]), leaves: {} })
    expect(out.hide).toEqual([])
    expect(out.open).toHaveLength(1)
    expect(out.open[0]!.word).toBe('rao')
    expect(out.open[0]!.people).toEqual(['Mira Rao'])
    expect(out.open[0]!.sentences).toEqual(['Rao appeared today.', 'Later Rao left.'])
  })

  it('reads a person without choices as every word ask', () => {
    const people = [personOf('p1', 'Mira Rao')]
    const out = decideNames({ texts: ['Rao left.'], people, parties: [], choices: null, leaves: {} })
    expect(out.hide).toEqual([])
    expect(out.open.map((row) => row.word)).toEqual(['rao'])
  })

  it('closes an ask word when every sentence stays and opens it for a new sentence', () => {
    const people = [personOf('p1', 'Mira Rao')]
    const texts = ['Rao signed today.', 'Later Rao left.']
    const first = decideNames({ texts, people, parties: [], choices: null, leaves: {} })
    expect(first.open).toHaveLength(1)
    const leaves = withLeave({}, first.open[0] as OpenNameWord)
    expect(leaves.rao).toHaveLength(2)
    const closed = decideNames({ texts, people, parties: [], choices: null, leaves })
    expect(closed.open).toEqual([])
    const grown = decideNames({ texts: [...texts, 'Again Rao came.'], people, parties: [], choices: null, leaves })
    expect(grown.open).toHaveLength(1)
    expect(grown.open[0]!.sentences).toContain('Again Rao came.')
  })

  it('hides a word marked hide and gives a row for a longer word beginning with it', () => {
    const people = [personOf('p1', 'Mohan जान')]
    const choice = choicesFor([['p1', 'जान', 'hide']])
    const plain = decideNames({ texts: ['जान ने कहा।'], people, parties: [], choices: choice, leaves: {} })
    expect(plain.hide).toContain('जान')
    expect(plain.open).toEqual([])
    const joined = decideNames({ texts: ['जानकी ने कहा।'], people, parties: [], choices: choice, leaves: {} })
    expect(joined.hide).toEqual([])
    expect(joined.open).toHaveLength(1)
    expect(joined.open[0]!.word).toBe('जान')
    expect(joined.open[0]!.joined).toContain('जानकी')
    const leaves = withLeave({}, joined.open[0] as OpenNameWord)
    const left = decideNames({ texts: ['जानकी ने कहा।'], people, parties: [], choices: choice, leaves })
    expect(left.open).toEqual([])
    expect(left.leave).toContain('जानकी')
  })

  it('gives no row for a word inside a whole form or a visible party full name', () => {
    const people = [personOf('p1', 'Mira Rao', ['Rao'])]
    const parties: Party[] = [{ id: 'pa', role: 'petitioner', order: 1, name: 'Asha Rao', aliases: [], description: '' }]
    const text = 'Asha Rao signed. Mira Rao spoke. Rao left.'
    const out = decideNames({ texts: [text], people, parties, choices: choicesFor([['p1', 'rao', 'ask']]), leaves: {} })
    expect(out.open).toHaveLength(1)
    expect(out.open[0]!.sentences).toEqual(['Rao left.'])
    expect(out.open[0]!.visibleParty).toBe('Asha Rao')
  })

  it('names every hidden person who shares a word', () => {
    const people = [personOf('p1', 'Mira Rao'), personOf('p2', 'Asha Rao')]
    const out = decideNames({ texts: ['Rao left.'], people, parties: [], choices: null, leaves: {} })
    expect(out.open).toHaveLength(1)
    expect(out.open[0]!.people).toEqual(['Mira Rao', 'Asha Rao'])
  })

  it('honours an explicit hide of initials and asks about a person whose only name or alias is initials', () => {
    const rk = [personOf('p1', 'R.K. Tandakar')]
    const hidden = decideNames({ texts: ['R.K. came. RK left.'], people: rk, parties: [],
      choices: choicesFor([['p1', 'rk', 'hide']]), leaves: {} })
    expect(hidden.open).toEqual([])
    expect(hidden.hide.length).toBeGreaterThan(0)
    const sole = decideNames({ texts: ['R.K. came.'], people: [personOf('p1', 'R.K.')], parties: [],
      choices: null, leaves: {} })
    expect(sole.open).toHaveLength(1)
    const alias = decideNames({ texts: ['R.K. came.'], people: [personOf('p1', 'Mirel Tandakar', ['R.K.'])], parties: [],
      choices: null, leaves: {} })
    expect(alias.open).toHaveLength(1)
  })

  it('leaves no row for a word the paper already hides', () => {
    const people = [personOf('p1', 'Mira')]
    const parties = [hiddenWord('Mira')]
    const out = decideNames({ texts: ['Mira left.'], people, parties, choices: null, leaves: {} })
    expect(out.hide).toEqual([])
    expect(out.open).toEqual([])
  })
})

// Names paired across the two scripts, with both spellings confirmed.
const R3_PAIRS: [string, string][] = [
  ['Hrishikesh Sharma', 'ऋषिकेश शर्मा'],
  ['Kamlesh Sharma', 'कमलेश शर्मा'],
  ['Siddhi Rao', 'सिद्धि राव'],
  ['Riddhi Rao', 'ऋद्धि राव'],
  ['Trupti Rao', 'तृप्ति राव'],
  ['Yagnesh Rao', 'यज्ञेश राव'],
  ['Myra Rao', 'मायरा राव'],
  ['Mrityunjay Rao', 'मृत्युंजय राव'],
  ['Pradyuman Rao', 'प्रद्युम्न राव'],
  ['Dhananjay Rao', 'धनंजय राव'],
  ['Satchidanand Rao', 'सच्चिदानंद राव'],
  ['Smythe Rao', 'स्मिथ राव'],
  ['Rhythm Rao', 'रिदम राव'],
]

const R4_SURNAME_PAIRS: [string, string][] = [
  ['Siddharth Naik', 'सिद्धार्थ नायक'], ['Nandhini Naik', 'नंदिनी नायक'],
  ['Manas Naik', 'मानस नायक'], ['Sunil Naik', 'सुनील नायक'],
  ['Naveen Rathod', 'नवीन राठौड़'], ['Bimal Rathod', 'बिमल राठौड़'], ['Sunita Rathod', 'सुनीता राठौड़'],
  ['Yogesh Gaikwad', 'योगेश गायकवाड़'], ['Hetal Gaikwad', 'हेतल गायकवाड़'], ['Reena Gaikwad', 'रीना गायकवाड़'],
  ['Mamta Baruah', 'ममता बरुआ'], ['Arif Baruah', 'आरिफ बरुआ'], ['Sumit Baruah', 'सुमित बरुआ'],
  ['Harish Tirkey', 'हरीश तिर्की'], ['Manoj Tirkey', 'मनोज तिर्की'], ['Mary Tirkey', 'मैरी तिर्की'],
  ['Srinivas Bhatia', 'श्रीनिवास भाटिया'], ['Srinivas Bedi', 'श्रीनिवास बेदी'],
  ['Sekar Mittal', 'शेखर मित्तल'], ['Sekar Mishra', 'शेखर मिश्रा'],
  ['Sowmya Banerjee', 'सौम्या बनर्जी'], ['Sridevi Saikia', 'श्रीदेवी सैकिया'],
  ['George Gill', 'जॉर्ज गिल'], ['John Sharma', 'जॉन शर्मा'], ['Peter Tiwari', 'पीटर तिवारी'],
  ['Mathew Joshi', 'मैथ्यू जोशी'], ['Annie Shetty', 'एनी शेट्टी'], ['Rosy Khan', 'रोज़ी खान'],
  ['David Arora', 'डेविड अरोड़ा'], ['Stephen Jain', 'स्टीफन जैन'], ['Ghulam Kulkarni', 'गुलाम कुलकर्णी'],
  ['Jignesh Ansari', 'जिग्नेश अंसारी'], ['Balwinder Bansal', 'बलविंदर बंसल'],
  ['Harjinder Mehrotra', 'हरजिंदर मेहरोत्रा'], ['Sukhwinder Kamath', 'सुखविंदर कामत'],
  ['Rupinder Bhardwaj', 'रूपिंदर भारद्वाज'], ['Ayesha Jadhav', 'आयशा जाधव'],
]

describe('names in either script with both spellings confirmed', () => {
  it('hides a whole form written with a joined Hindi ending and keeps the ending outside the piece', () => {
    const people = [both('p1', 'मिरेल टंडाकर', 'Mirel Tandakar')]
    const out = decideNames({ texts: ['मिरेल टंडाकरने कहा।'], people, parties: [], choices: null, leaves: {} })
    expect(out.hide).toContain('मिरेल टंडाकर')
    expect(out.open).toEqual([])
  })

  it('hides a dotted short form and leaves bare initials readable', () => {
    const people = [both('p1', 'Kiran Zorawar Rao', 'किरण ज़ोरवर राव', ['K. Z. Rao', 'के. ज़ेड. राव'])]
    const dotted = decideNames({ texts: ['K. Z. Rao signed the deed.'], people, parties: [], choices: null, leaves: {} })
    expect(dotted.hide).toContain('K. Z. Rao')
    expect(dotted.open.some((row) => row.word === 'rao')).toBe(false)
    const dev = decideNames({ texts: ['के. ज़ेड. राव ने कहा।'], people, parties: [], choices: null, leaves: {} })
    expect(dev.hide).toContain('के. ज़ेड. राव')
    const bare = decideNames({ texts: ['K. Z. signed the deed.'], people, parties: [], choices: null, leaves: {} })
    expect(bare.hide).toEqual([])
    expect(bare.open).toEqual([])
  })

  it('hides a whole form written in either script', () => {
    for (const [latin, dev] of [...R3_PAIRS, ...R4_SURNAME_PAIRS]) {
      const people = [both('p1', latin, dev)]
      const inDev = decideNames({ texts: [`${dev} ने कहा।`], people, parties: [], choices: null, leaves: {} })
      expect(inDev.hide, `${latin} in Devanagari`).toContain(dev)
      const inLatin = decideNames({ texts: [`${latin} signed the deed.`], people, parties: [], choices: null, leaves: {} })
      expect(inLatin.hide, `${dev} in Latin`).toContain(latin)
    }
  })

  it('leaves ordinary Hindi words readable when words are ask and left', () => {
    const names: [string, string][] = [
      ['Kamal Sarkar', 'कमल सरकार'], ['Kiran Chandan', 'किरण चंदन'], ['Pawan Sagar', 'पवन सागर'],
      ['Rajesh Pal', 'राजेश पाल'], ['Mohan Das', 'मोहन दास'], ['Pooja Shah', 'पूजा शाह'],
    ]
    const people = names.map(([latin, dev], i) => both(`p${i}`, latin, dev))
    const text = 'राज्य सरकार ने अदालत में कमल का फूल और सागर और पाल और दास पर आदेश दिया। '
      + 'उपयोग पूजा में होता है और उसका उपयोग पूजा में होता है।'
    const first = decideNames({ texts: [text], people, parties: [], choices: null, leaves: {} })
    expect(first.hide).toEqual([])
    let leaves: PaperLeaves = {}
    for (const row of first.open) {
      leaves = withLeave(leaves, row)
      leaves[row.word] = row.sentences.map(sentenceKeyOf)
    }
    const second = decideNames({ texts: [text], people, parties: [], choices: null, leaves })
    expect(second.hide).toEqual([])
    expect(second.open).toEqual([])
  })
})

describe('word positions and common words', () => {
  const POSITIONS = [
    (w: string) => `अदालत ने ${w} को तलब किया।`,
    (w: string) => `${w} का घर जला।`,
    (w: string) => `${w} नामक व्यक्ति उपस्थित था।`,
    (w: string) => `${w} के साथ दो लोग थे।`,
    (w: string) => `${w} के विरुद्ध आरोप लगे।`,
    (w: string) => `${w}, जो आया, बैठा।`,
    (w: string) => `${w} और उसके पुत्र आए।`,
    (w: string) => `${w} से पूछताछ हुई।`,
    (w: string) => `${w} पर आरोप लगा।`,
    (w: string) => `${w} की ओर से कहा गया।`,
    (w: string) => `यह बात ${w} को बताई गई।`,
  ]
  const WORDS: [string, string, string][] = [
    ['Kamal Sarkar', 'कमल सरकार', 'कमल'],
    ['Rajesh Pal', 'राजेश पाल', 'पाल'],
    ['Diya Kapoor', 'दिया कपूर', 'दिया'],
    ['Ram Prasad', 'राम प्रसाद', 'राम'],
    ['Ramesh Das', 'रमेश दास', 'दास'],
  ]

  it('finds a word marked hide in every usual position, without its ending', () => {
    for (const [latin, dev, word] of WORDS) {
      const people = [both('p1', latin, dev)]
      const choice = choicesFor([['p1', word, 'hide']])
      for (const make of POSITIONS) {
        const text = make(word)
        const out = decideNames({ texts: [text], people, parties: [], choices: choice, leaves: {} })
        expect(out.hide.some((piece) => piece.replace(/\u093C/gu, '') === word), text).toBe(true)
      }
    }
  })

  it('keeps a company name whole and does not borrow single words of other names', () => {
    const people = [
      both('p1', 'Sagar Agro Pvt Ltd', 'सागर एग्रो प्राइवेट लिमिटेड'),
      both('p2', 'Pooja Shah', 'पूजा शाह'),
      both('p3', 'Deepak Sagar', 'दीपक सागर'),
      both('p4', 'Ramesh Das', 'रमेश दास'),
      both('p5', 'Kamal Sarkar', 'कमल सरकार'),
      both('p6', 'Kiran Zorawar Rao', 'किरण ज़ोरवर राव', ['K. Z. Rao', 'के. ज़ेड. राव']),
    ]
    const text = 'मेसर्स सागर एग्रो प्राइवेट लिमिटेड ने दीपक सागर के माध्यम से माल की सप्लाई की।'
    const out = decideNames({ texts: [text], people, parties: [], choices: null, leaves: {} })
    expect(out.hide).toEqual(expect.arrayContaining(['सागर एग्रो प्राइवेट लिमिटेड', 'दीपक सागर']))
    expect(out.hide).not.toContain('सागर के माध्यम से')
    expect(out.hide).not.toContain('मेसर्स सागर एग्रो प्राइवेट')
    expect(out.hide.some((piece) => piece === 'के')).toBe(false)

    const ordinary = decideNames({
      texts: ['सरकार ने आदेश दिया और जिला सागर के निवासी और किसान हैं।'],
      people, parties: [], choices: null, leaves: {},
    })
    expect(ordinary.hide).toEqual([])

    const firm = decideNames({
      texts: ['The firm Shah Agro Pvt Ltd was shown as a separate entity.'],
      people, parties: [], choices: null, leaves: {},
    })
    expect(firm.hide).toEqual([])
    expect(firm.open.some((row) => row.word === 'shah')).toBe(true)

    const office = decideNames({
      texts: ['सागर एग्रो प्राइवेट लिमिटेड के कार्यालय गए।'],
      people, parties: [], choices: null, leaves: {},
    })
    expect(office.hide).toContain('सागर एग्रो प्राइवेट लिमिटेड')
    expect(office.hide.some((piece) => piece === 'के')).toBe(false)

    const others = decideNames({
      texts: ['The petitioner, Shri Kamal Sarkar, son of late Mohan Das, spoke; Mohan Das and Sita Das came; water of the Sagar; lotus in the pond (Kamal); temple where Pooja is performed.'],
      people, parties: [], choices: null, leaves: {},
    })
    expect(others.hide).not.toContain('Das')
    expect(others.hide).not.toContain('Sagar')
    expect(others.hide).not.toContain('Kamal')
  })
})

describe('speed', () => {
  it('decides 200 people in 200,000 characters under 300 ms', () => {
    const people = Array.from({ length: 200 }, (_, i) =>
      personOf(`p${i}`, `Person${String(i).padStart(3, '0')} Rao${i}`))
    const pieces: string[] = []
    for (let i = 0; i < 200; i += 1) {
      pieces.push(`The clerk read the note from Person${String(i).padStart(3, '0')} Rao${i} today and signed it. `)
    }
    const line = pieces.join('')
    const text = line.repeat(Math.ceil(200_000 / line.length)).slice(0, 200_000)
    const choices: CaseNameChoices = { caseId: 'c1', people: {} }
    for (const person of people) {
      choices.people[person.id] = { words: { [`rao${person.id.slice(1)}`]: { choice: 'hide', at: AT } }, confirmedAliases: [] }
    }
    const started = performance.now()
    const out = decideNames({ texts: [text], people, parties: [], choices, leaves: {} })
    const ms = performance.now() - started
    console.log(`decideNames speed: ${ms.toFixed(1)} ms for 200 people and ${text.length} characters`)
    expect(out.hide.length).toBeGreaterThan(0)
    expect(ms).toBeLessThan(300)
  })
})
