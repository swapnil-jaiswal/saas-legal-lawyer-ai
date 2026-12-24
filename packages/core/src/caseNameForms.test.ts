import { describe, expect, it } from 'vitest'
import { ENDINGS, findPieces, foldName, wordsOfForms } from './caseNameForms'

const person = (id: string, name: string, aliases: string[] = [], visible = false) =>
  ({ id, name, aliases, visible })

describe('foldName', () => {
  it('folds case and spacing and keeps Hindi letters', () => {
    expect(foldName('  Quillfeather   Rao ')).toBe('quillfeather rao')
    expect(foldName('राव')).toBe('राव')
  })

  it('reads nukta spellings the same as plain ones', () => {
    expect(foldName('ज़ैद')).toBe(foldName('जैद'))
    expect(foldName('क़ुरेश')).toBe(foldName('कुरेश'))
  })

  it('gives the same form for composed and decomposed letters', () => {
    expect(foldName('\u095B\u0948\u0926')).toBe(foldName('ज\u093C\u0948\u0926'))
    expect(foldName('\u0929')).toBe(foldName('न\u093C'))
    expect(foldName('\u0931')).toBe(foldName('र\u093C'))
    expect(foldName('\u0934')).toBe(foldName('ळ\u093C'))
  })
})

describe('ENDINGS', () => {
  it('is the closed list of endings', () => {
    for (const ending of ['ने', 'को', 'का', 'के', 'की', 'से', 'में', 'पर', 'तक', 'जी', 'द्वारा', 'भी', 'ही', "'s", 'ji'])
      expect(ENDINGS).toContain(ending)
  })
})

describe('wordsOfForms', () => {
  it('keeps words of two letters or more and counts letters beside vowel signs', () => {
    const out = wordsOfForms(person('p1', 'राव दास यश क का', ['Zorvan Quillfeather']))
    expect(out.words).toEqual(expect.arrayContaining(['राव', 'दास', 'यश', 'zorvan', 'quillfeather']))
    expect(out.words).not.toContain('क')
    expect(out.words).not.toContain('का')
  })

  it('leaves out titles, postpositions and company words and returns them separately', () => {
    const out = wordsOfForms(person('p1', 'Shri Mirel Tandakar', ['Mr. Zorvan Quillfeather']))
    expect(out.words).toEqual(['mirel', 'tandakar', 'zorvan', 'quillfeather'])
    expect(out.notLookedForAlone).toEqual(expect.arrayContaining(['shri', 'mr']))

    const company = wordsOfForms(person('p2', 'Zentapur Traders Pvt Ltd', ['Zentapur Stores LLP']))
    expect(company.words).toEqual([])
    expect(company.notLookedForAlone).toEqual(expect.arrayContaining(['zentapur', 'traders', 'stores']))
  })
})

describe('findPieces', () => {
  it('finds a whole form with a joined or separate Hindi ending and keeps the ending apart', () => {
    const people = [person('p1', 'अनिल राव')]
    const text = 'अनिल रावने कहा और अनिल राव ने सुना।'
    const out = findPieces([text], people, { p1: { राव: 'hide' } })
    const pieces = out.hide.filter((piece) => piece.kind === 'form')
    expect(pieces.map((piece) => piece.text)).toEqual(['अनिल राव', 'अनिल राव'])
    expect(pieces.map((piece) => piece.ending)).toEqual(['ने', 'ने'])
    for (const piece of pieces) {
      expect(text.slice(piece.start, piece.end)).toBe(piece.text)
    }
  })

  it('finds an English possessive ending apart from the name', () => {
    const people = [person('p1', 'Asha Rao')]
    const text = "Asha Rao's statement was read."
    const out = findPieces([text], people, { p1: { asha: 'hide', rao: 'hide' } })
    expect(out.hide.map((piece) => piece.text)).toEqual(['Asha Rao'])
    expect(out.hide[0]!.ending).toBe("'s")
  })

  it('follows the word choice for a one-word form', () => {
    const people = [person('p1', 'Rao')]
    const none = findPieces(['Rao signed.'], people, { p1: { rao: 'ask' } })
    expect(none.hide).toEqual([])
    const hidden = findPieces(['Rao signed.'], people, { p1: { rao: 'hide' } })
    expect(hidden.hide.map((piece) => piece.text)).toEqual(['Rao'])
  })

  it('finds a name written with nukta and one written without', () => {
    const people = [person('p1', 'ज़ैद राव')]
    const text = 'जैद राव ने कहा।'
    const out = findPieces([text], people, { p1: {} })
    expect(out.hide.map((piece) => piece.text)).toEqual(['जैद राव'])
    expect(out.hide[0]!.ending).toBe('ने')
    expect(out.hide[0]!.start).toBe(0)
    expect(out.hide[0]!.end).toBe('जैद राव'.length)
  })

  it('ignores capitals and spacing and finds across line breaks, double spaces and a danda', () => {
    const people = [person('p1', 'Zorvan Quillfeather')]
    const texts = [
      'THE ZORVAN   QUILLFEATHER signed.',
      'Read by Zorvan\nQuillfeather today.',
      'Read by Zorvan। Quillfeather today.',
    ]
    for (const text of texts) {
      const out = findPieces([text], people, { p1: {} })
      expect(out.hide).toHaveLength(1)
      expect(text.slice(out.hide[0]!.start, out.hide[0]!.end)).toBe(out.hide[0]!.text)
    }
  })

  it('finds a word cut by a hyphen at a line end', () => {
    const people = [person('p1', 'Quillfeather Rao')]
    const text = 'The Quill-\nfeather Rao signed.'
    const out = findPieces([text], people, { p1: {} })
    expect(out.hide).toHaveLength(1)
    expect(out.hide[0]!.text).toBe('Quill-\nfeather Rao')
    expect(text.slice(out.hide[0]!.start, out.hide[0]!.end)).toBe('Quill-\nfeather Rao')
  })

  it('never finds a piece inside a longer word', () => {
    const people = [person('p1', 'Asha Rao')]
    const out = findPieces(['Asha Raokumar signed.', 'Asha Rao signed.'], people, { p1: {} })
    expect(out.hide.map((piece) => [piece.textIndex, piece.text])).toEqual([[1, 'Asha Rao']])
  })

  it('leaves company words and titles out of word choices', () => {
    const people = [person('p1', 'Zentapur Traders Pvt Ltd', ['Shri Zorvan Quillfeather'])]
    const form = wordsOfForms(people[0]!)
    expect(form.words).toEqual(['zorvan', 'quillfeather'])
    const out = findPieces(['Zentapur Traders and Shri Zorvan signed.'], people,
      { p1: { zentapur: 'hide', traders: 'hide', shri: 'hide', zorvan: 'hide', quillfeather: 'hide' } })
    expect(out.hide.map((piece) => piece.text)).toEqual(['Zorvan'])
  })

  it('gives a row for a word marked ask with every sentence it appears in', () => {
    const people = [person('p1', 'Mirel Tandakar', ['Rao'])]
    const texts = ['Rao appeared today. Tandakar spoke.', 'Later Rao left.']
    const out = findPieces(texts, people, { p1: { rao: 'ask' } })
    const rao = out.rows.find((row) => row.personId === 'p1' && row.word === 'rao')!
    expect(rao.sentences).toContain('Rao appeared today.')
    expect(rao.sentences).toContain('Later Rao left.')
    expect(rao.sentences).toHaveLength(2)
  })

  it('asks about a word with no choice and a visible short alias hides nothing', () => {
    const people = [person('p1', 'Mirel Rao', [], false), person('p2', 'Asha Zed', ['Rao'], true)]
    const asked = findPieces(['Rao came.'], [people[0]!], { p1: {} })
    expect(asked.rows.find((row) => row.word === 'rao')!.sentences).toEqual(['Rao came.'])
    const hidden = findPieces(['Rao came.'], [people[0]!], { p1: { rao: 'hide' } })
    expect(hidden.hide.map((piece) => piece.text)).toEqual(['Rao'])
    const both = findPieces(['Rao came.'], people, { p1: { rao: 'hide' }, p2: {} })
    expect(both.hide.some((piece) => piece.personId === 'p1' && piece.text === 'Rao')).toBe(true)
  })

  it('gives no row for a word inside a found whole form or a visible party full name', () => {
    const people = [person('p1', 'Mirel Tandakar', ['Rao']), person('p2', 'Asha Rao', [], true)]
    const text = 'Asha Rao signed. Mirel Tandakar spoke. Rao left.'
    const out = findPieces([text], people, { p1: { rao: 'ask' }, p2: { asha: 'ask', rao: 'ask' } })
    expect(out.rows.filter((row) => row.personId === 'p2' && row.word === 'asha')).toEqual([])
    expect(out.rows.filter((row) => row.personId === 'p2')).toEqual([])
    expect(out.rows.find((row) => row.personId === 'p1' && row.word === 'rao')!.sentences).toEqual(['Rao left.'])
  })

  it('gives a row for a longer word beginning with a hidden word', () => {
    const people = [person('p1', 'Mohan जान'), person('p2', 'Kiran शर्मा')]
    const text = 'जानकी शर्मा ने कहा।'
    const out = findPieces([text], people, { p1: { जान: 'hide' } })
    expect(out.hide).toEqual([])
    const row = out.rows.find((one) => one.personId === 'p1' && one.word === 'जान')!
    expect(row.joined).toContain('जानकी')
    expect(row.sentences).toEqual(['जानकी शर्मा ने कहा।'])
  })
})

const lettersOf = (n: number): string => {
  let x = n
  let out = ''
  do {
    out = String.fromCharCode(97 + (x % 26)) + out
    x = Math.floor(x / 26)
  } while (x > 0)
  return out
}

describe('speed', () => {
  it('counts several places of one word in one long sentence', () => {
    const pad = 'lorem ipsum dolor sit amet '.repeat(20)
    const text = `${pad}Tandakar ${pad}Tandakar ${pad}Tandakar.`
    const out = findPieces([text], [person('p1', 'Mirel Tandakar')], { p1: { tandakar: 'ask' } })
    expect(out.rows).toHaveLength(1)
    expect(out.rows[0]!.sentences).toHaveLength(1)
    expect(out.rows[0]!.sentences[0]!.length).toBeLessThanOrEqual(650)
    expect(out.rows[0]!.sentences[0]!.match(/Tandakar/gu)).toHaveLength(3)
    expect(out.rows[0]!.wholeSentences).toEqual([text])
    expect(out.rows[0]!.sentenceCounts).toEqual([3])
  })

  it('finds 200 people in 200,000 characters under 300 ms', () => {
    const people = Array.from({ length: 200 }, (_, i) =>
      person(`p${i}`, `Zorvan${lettersOf(i)} Quill${lettersOf(i + 500)}`))
    const line = 'The clerk read the note from Zorvanabc Quillabc today and signed it. '
    const text = line.repeat(Math.ceil(200_000 / line.length)).slice(0, 200_000)
    const choices: Record<string, Record<string, 'hide' | 'ask'>> = {}
    for (const one of people) choices[one.id] = { [`zorvan${one.id.slice(1)}`]: 'ask' }
    const started = performance.now()
    const out = findPieces([text], people, choices)
    const ms = performance.now() - started
    console.log(`caseNameForms speed: ${ms.toFixed(1)} ms for 200 people and ${text.length} characters`)
    expect(ms).toBeLessThan(300)
    expect(out.rows.length).toBeGreaterThan(0)
  })
})
