// Visible differences of the full final Word check: calculated fields, notes, automatic numbers and symbols.
// Every name, place, date, amount and sentence is invented.
import { describe, expect, it } from 'vitest'
import { doc, esc, para, writeDoc } from './testKit'
import type { Block, DocSpec } from './testKit'
import { check, readOk, words } from './proofKit'
import type { Piece, WordCompare } from './types'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const textOf = (parts: Map<string, Uint8Array>, path: string): string => {
  const bytes = parts.get(path)
  if (bytes === undefined) throw new Error(`missing ${path}`)
  return decoder.decode(bytes)
}

const withXml = (parts: Map<string, Uint8Array>, path: string, xml: string): Map<string, Uint8Array> =>
  new Map([...parts, [path, encoder.encode(xml)]])

const runXml = (text: string): string => `<w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`
const fldChar = (type: 'begin' | 'separate' | 'end', lock = false): string =>
  `<w:r><w:fldChar w:fldCharType="${type}"${lock ? ' w:fldLock="true"' : ''}/></w:r>`
const instr = (text: string): string =>
  `<w:r><w:instrText xml:space="preserve">${esc(text)}</w:instrText></w:r>`
const field = (instruction: string, value: string): string =>
  fldChar('begin') + instr(instruction) + fldChar('separate') + runXml(value) + fldChar('end')
const lockedField = (instruction: string, value: string, how: 'fldChar' | 'fldSimple'): string => {
  if (how === 'fldSimple') return `<w:fldSimple w:instr="${esc(instruction)}" w:fldLock="true">${runXml(value)}</w:fldSimple>`
  return fldChar('begin', true) + instr(instruction) + fldChar('separate') + runXml(value) + fldChar('end')
}
const PLACE = '<w:r><w:t>X</w:t></w:r>'

// A package whose first paragraph (body, or the default header) holds the given markup in place of one plain run.
const place = (markup: string, where: 'body' | 'header' = 'body'): Map<string, Uint8Array> => {
  if (where === 'body') {
    const parts = writeDoc(doc(para('X')))
    const xml = textOf(parts, 'word/document.xml')
    if (!xml.includes(PLACE)) throw new Error('run not found')
    return withXml(parts, 'word/document.xml', xml.replace(PLACE, markup))
  }
  const spec: DocSpec = { sections: [{ blocks: [para('Body words.')], header: { default: [para('X')] } }] }
  const parts = writeDoc(spec)
  const xml = textOf(parts, 'word/header1.xml')
  if (!xml.includes(PLACE)) throw new Error('header run not found')
  return withXml(parts, 'word/header1.xml', xml.replace(PLACE, markup))
}

interface Row { name: string; draft: string; file: string; expect: 'none' | 'differences'; header?: boolean }

const FIELD_ROWS: Row[] = [
  { name: 'PAGE 1 against PAGE 7', draft: field(' PAGE ', '1'), file: field(' PAGE ', '7'), expect: 'none', header: true },
  { name: 'PAGE 1 against PAGE with MERGEFORMAT showing 2', draft: field(' PAGE ', '1'), file: field(' PAGE   \\* MERGEFORMAT ', '2'), expect: 'none', header: true },
  { name: 'PAGE 1 (Devanagari) against PAGE 2 (Devanagari)', draft: field(' PAGE ', '१'), file: field(' PAGE ', '२'), expect: 'none', header: true },
  { name: 'PAGE decimal against PAGE ROMAN', draft: field(' PAGE ', '1'), file: field(' PAGE \\* ROMAN ', 'I'), expect: 'differences', header: true },
  { name: 'PAGEREF a1 against PAGEREF b2', draft: field(' PAGEREF a1 ', '1'), file: field(' PAGEREF b2 ', '4'), expect: 'differences', header: true },
  { name: 'PAGE 1 against PAGE showing added words', draft: field(' PAGE ', '1'), file: field(' PAGE ', '1 The appeal is withdrawn.'), expect: 'differences', header: true },
  { name: 'PAGE 1 then paragraph x against PAGE begun in one paragraph and the sentence in the next', draft: field(' PAGE ', '1') + '</w:p><w:p>' + runXml('x'), file: fldChar('begin') + instr(' PAGE ') + fldChar('separate') + '</w:p><w:p>' + runXml('The appeal is withdrawn.') + fldChar('end') + runXml('x'), expect: 'differences' },
  { name: 'DATE two values', draft: field(' DATE ', '1 January 2025'), file: field(' DATE ', '2 February 2026'), expect: 'differences' },
  { name: 'DATE locked (fldSimple and fldChar) two values', draft: lockedField(' DATE ', '01 January 2025', 'fldSimple'), file: lockedField(' DATE ', '02 February 2026', 'fldChar'), expect: 'differences' },
  { name: 'PAGE locked showing 1 against 2', draft: lockedField(' PAGE ', '1', 'fldChar'), file: lockedField(' PAGE ', '2', 'fldChar'), expect: 'differences' },
  { name: 'DATE 1 May against the same with w:ins inside the result', draft: field(' DATE ', '1 May'), file: fldChar('begin') + instr(' DATE ') + fldChar('separate') + runXml('1 May') + '<w:ins w:id="9" w:author="Invented Reviewer" w:date="2030-03-12T10:00:00Z">' + runXml(' sworn') + '</w:ins>' + fldChar('end'), expect: 'differences' },
]

describe('RULE 1: calculated fields', () => {
  for (const row of FIELD_ROWS) {
    const places: ('body' | 'header')[] = row.header === true ? ['body', 'header'] : ['body']
    for (const where of places) {
      it(`${row.name} (${where})`, () => {
        const draft = place(row.draft, where)
        const file = place(row.file, where)
        if (row.name.startsWith('PAGE 1 against PAGE showing added words')) {
          const result = check(draft, file)
          expect(result.state).toBe('differences')
          expect(result.items.map((item) => words(item.file)).join(' ')).toContain('The appeal is withdrawn.')
          return
        }
        if (row.name.includes('sentence in the next')) {
          const result = check(draft, file)
          expect(result.state).toBe('differences')
          expect(result.items.map((item) => words(item.file)).join(' ')).toContain('The appeal is withdrawn.')
          return
        }
        expect(check(draft, file).state).toBe(row.expect)
      })
      it(`${row.name} (${where}): the same file twice`, () => {
        const same = place(row.draft, where)
        const again = place(row.draft, where)
        expect(check(same, again).state).toBe('none')
      })
    }
  }
})

// ---------------------------------------------------------------------------------------------------------------

const noteDoc = (refs: number[], notes: Record<number, Block[]>, kind: 'foot' | 'end'): DocSpec =>
  kind === 'foot'
    ? { sections: [{ blocks: [para('Body words ', ...refs.map((id) => ({ note: 'foot' as const, id })), '.')] }], footnotes: notes }
    : { sections: [{ blocks: [para('Body words ', ...refs.map((id) => ({ note: 'end' as const, id })), '.')] }], endnotes: notes }

const notesTwo = (): Record<number, Block[]> => ({ 1: [para('Note one')], 2: [para('Note two')] })

describe('RULE 2: notes in the order the body refers to them', () => {
  it('footnotes referred 1,2 against 2,1 in the same notes is a difference', () => {
    const result = check(writeDoc(noteDoc([1, 2], notesTwo(), 'foot')), writeDoc(noteDoc([2, 1], notesTwo(), 'foot')))
    expect(result.state).toBe('differences')
  })
  it('endnotes referred 1,2 against 2,1 in the same notes is a difference', () => {
    const result = check(writeDoc(noteDoc([1, 2], notesTwo(), 'end')), writeDoc(noteDoc([2, 1], notesTwo(), 'end')))
    expect(result.state).toBe('differences')
  })
  it('ids renamed in body and notes with the same words are none', () => {
    const renamed: Record<number, Block[]> = { 5: [para('Note one')], 9: [para('Note two')] }
    const result = check(writeDoc(noteDoc([1, 2], notesTwo(), 'foot')), writeDoc(noteDoc([5, 9], renamed, 'foot')))
    expect(result.state).toBe('none')
  })
  it('refs 1,2 against refs 1,1 with the same notes is a difference', () => {
    const result = check(writeDoc(noteDoc([1, 2], notesTwo(), 'foot')), writeDoc(noteDoc([1, 1], notesTwo(), 'foot')))
    expect(result.state).toBe('differences')
  })
  it('a note the body refers to but the notes part lacks is a difference', () => {
    const result = check(writeDoc(noteDoc([1], { 1: [para('Note one')] }, 'foot')), writeDoc(noteDoc([1], { 2: [para('Other note')] }, 'foot')))
    expect(result.state).toBe('differences')
  })
  it('each note_ref carries its number in the order the body refers to it', () => {
    const read = readOk(writeDoc(noteDoc([2, 1], notesTwo(), 'foot')))
    const body = read.parts[0]!
    const refs = body.pieces.filter((piece) => piece.kind === 'note_ref')
    expect(refs.map((piece) => piece.mark?.note)).toEqual([1, 2])
    const missing = readOk(writeDoc(noteDoc([7], notesTwo(), 'foot'))).parts[0]!
    expect(missing.pieces.filter((piece) => piece.kind === 'note_ref').map((piece) => piece.mark?.note)).toEqual([0])
  })
})

// ---------------------------------------------------------------------------------------------------------------

const numberingXml = (opts: { start?: number; fmt?: string; text?: string; extraNum?: boolean } = {}): string => {
  const start = opts.start ?? 1
  const fmt = opts.fmt ?? 'decimal'
  const text = opts.text ?? '%1.'
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
    `<w:numbering ${ns}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="${start}"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/></w:lvl></w:abstractNum>` +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
    (opts.extraNum === true ? '<w:num w:numId="4"><w:abstractNumId w:val="0"/></w:num>' : '') +
    '</w:numbering>'
}

const numberedDoc = (count: number, extraText?: string): DocSpec => {
  const blocks: Block[] = Array.from({ length: count }, (_, at) => ({ runs: [`Clause ${String(at + 1)} of the list.`], numbered: true }))
  if (extraText !== undefined) blocks.splice(2, 0, { runs: [extraText], numbered: true })
  return doc(...blocks)
}

const numPkg = (spec: DocSpec, opts: Parameters<typeof numberingXml>[0] = {}): Map<string, Uint8Array> => {
  const parts = writeDoc(spec)
  return withXml(parts, 'word/numbering.xml', numberingXml(opts))
}

describe('RULE 3: automatic numbers', () => {
  it('label %1. against (%1) is a difference', () => {
    expect(check(numPkg(numberedDoc(1), { text: '%1.' }), numPkg(numberedDoc(1), { text: '(%1)' })).state).toBe('differences')
  })
  it('start 1 against start 9 is a difference', () => {
    expect(check(numPkg(numberedDoc(1), { start: 1 }), numPkg(numberedDoc(1), { start: 9 })).state).toBe('differences')
  })
  it('decimal against upperRoman is a difference', () => {
    expect(check(numPkg(numberedDoc(1), { fmt: 'decimal' }), numPkg(numberedDoc(1), { fmt: 'upperRoman' })).state).toBe('differences')
  })
  it('a second paragraph moved to another numId with the same look is a difference', () => {
    const draft = numPkg(numberedDoc(2), { extraNum: true })
    const xml = textOf(draft, 'word/document.xml')
    const first = xml.indexOf('<w:numId w:val="1"/>')
    const second = xml.indexOf('<w:numId w:val="1"/>', first + 1)
    if (second < 0) throw new Error('second numbered paragraph not found')
    const file = withXml(draft, 'word/document.xml', xml.slice(0, second) + '<w:numId w:val="4"/>' + xml.slice(second + '<w:numId w:val="1"/>'.length))
    expect(check(draft, file).state).toBe('differences')
  })
  it('a sixth paragraph inserted after the second gives exactly one item', () => {
    const draft = numPkg(numberedDoc(5))
    const file = numPkg(numberedDoc(5, 'Inserted clause words.'))
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    expect(result.items).toHaveLength(1)
  })
  it('numId 1 against numId 4 with the same look is none', () => {
    const numId1 = numPkg(numberedDoc(1), { extraNum: true })
    const xml = textOf(numId1, 'word/document.xml')
    const numId4 = withXml(numId1, 'word/document.xml', xml.replace('<w:numId w:val="1"/>', '<w:numId w:val="4"/>'))
    expect(check(numId1, numId4).state).toBe('none')
  })
  it('numbering by style against the same numbering by numPr is none', () => {
    const byStyle = writeDoc(doc({ runs: ['A styled line.'], styleNumbered: true }))
    const byNumPr = writeDoc(doc({ runs: ['A styled line.'], numbered: true }))
    expect(check(byStyle, byNumPr).state).toBe('none')
  })
  it('the paragraph_end mark carries level, format, text, start and first', () => {
    const split = numPkg(doc({ runs: ['First line.'], numbered: true }, para('Plain line.'), { runs: ['Again.'], numbered: true }))
    const ends = readOk(split).parts[0]!.pieces.filter((piece) => piece.kind === 'paragraph_end')
    expect(ends[0]?.mark?.numbering).toEqual({ level: 0, format: 'decimal', text: '%1.', start: 1, first: true, form: '1.' })
    expect(ends[1]?.mark?.numbering).toBeUndefined()
    expect(ends[2]?.mark?.numbering).toEqual({ level: 0, format: 'decimal', text: '%1.', start: 1, first: false, form: '1.' })
  })
  it('only numbering differing is a changed item holding the two forms as words the screen shows', () => {
    const result: WordCompare = check(numPkg(numberedDoc(1), { fmt: 'decimal' }), numPkg(numberedDoc(1), { fmt: 'upperRoman' }))
    expect(result.items.map((item) => item.kind)).toEqual(['changed'])
    const item = result.items[0]!
    const forms = (pieces: Piece[]): string[] => pieces.map((piece) => piece.mark?.numbering?.form ?? '').filter((form) => form !== '')
    expect(forms(item.draft)).toContain('1.')
    expect(forms(item.file)).toContain('I.')
  })
  it('a bullet level compares only format and text, not its start', () => {
    const bullet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
      '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="\u2022"/></w:lvl></w:abstractNum>' +
      '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>'
    const draft = withXml(writeDoc(numberedDoc(1)), 'word/numbering.xml', bullet)
    const file = withXml(writeDoc(numberedDoc(1)), 'word/numbering.xml', bullet.replace('<w:start w:val="1"/>', '<w:start w:val="5"/>'))
    expect(check(draft, file).state).toBe('none')
  })
  it('a numId that cannot be resolved has format unknown', () => {
    const orphan = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
      '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:num w:numId="1"><w:abstractNumId w:val="9"/></w:num></w:numbering>'
    const parts = withXml(writeDoc(numberedDoc(1)), 'word/numbering.xml', orphan)
    const end = readOk(parts).parts[0]!.pieces.find((piece) => piece.kind === 'paragraph_end')
    expect(end?.mark?.numbering?.format).toBe('unknown')
  })
  it('w:lvlOverride with a whole w:lvl and with w:startOverride is resolved', () => {
    const base = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
      '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>' +
      '<w:num w:numId="1"><w:abstractNumId w:val="0"/>' +
      '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="9"/></w:lvlOverride></w:num>' +
      '<w:num w:numId="2"><w:abstractNumId w:val="0"/>' +
      '<w:lvlOverride w:ilvl="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperRoman"/><w:lvlText w:val="%1."/></w:lvl></w:lvlOverride></w:num>' +
      '</w:numbering>'
    const start = readOk(withXml(writeDoc(numberedDoc(1)), 'word/numbering.xml', base)).parts[0]!
      .pieces.find((piece) => piece.kind === 'paragraph_end')
    expect(start?.mark?.numbering?.start).toBe(9)
    const whole = withXml(writeDoc(numberedDoc(1)), 'word/numbering.xml', base)
    const moved = withXml(whole, 'word/document.xml', textOf(whole, 'word/document.xml').replace('<w:numId w:val="1"/>', '<w:numId w:val="2"/>'))
    const roman = readOk(moved).parts[0]!.pieces.find((piece) => piece.kind === 'paragraph_end')
    expect(roman?.mark?.numbering?.format).toBe('upperRoman')
  })
  it('numbering switched on or off keeps number_added and number_removed', () => {
    expect(check(numPkg(numberedDoc(1)), numPkg(doc(para('Clause 1 of the list.')))).items.map((item) => item.kind)).toEqual(['number_removed'])
    expect(check(numPkg(doc(para('Clause 1 of the list.'))), numPkg(numberedDoc(1))).items.map((item) => item.kind)).toEqual(['number_added'])
  })
})

// ---------------------------------------------------------------------------------------------------------------

describe('RULE 4: w:sym holds its font', () => {
  it('the same character in Wingdings against Symbol is a difference', () => {
    const a = writeDoc(doc(para('Mark ', { sym: 'F0B7', font: 'Wingdings' })))
    const b = writeDoc(doc(para('Mark ', { sym: 'F0B7', font: 'Symbol' })))
    expect(check(a, b).state).toBe('differences')
  })
  it('the same character in the same font is none', () => {
    const a = writeDoc(doc(para('Mark ', { sym: 'F0B7', font: 'Wingdings' })))
    const b = writeDoc(doc(para('Mark ', { sym: 'F0B7', font: 'Wingdings' })))
    expect(check(a, b).state).toBe('none')
  })
})
