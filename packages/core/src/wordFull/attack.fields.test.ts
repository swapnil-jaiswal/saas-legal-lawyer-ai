// Attack tests for the full final Word check: content controls, nested tables and boxes, mixed tracked
// moves, fields inside fields and unclosed fields, and number labels in numbering.xml.
// Every name, place, date, amount and sentence is invented.
import { describe, expect, it } from 'vitest'
import { doc, esc, para, writeDoc } from './testKit'
import type { Block, DocSpec } from './testKit'
import { check, words } from './proofKit'
import type { WordCompare, WordItem } from './types'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const textOf = (parts: Map<string, Uint8Array>, path: string): string => {
  const bytes = parts.get(path)
  if (bytes === undefined) throw new Error(`missing ${path}`)
  return decoder.decode(bytes)
}

const withXml = (parts: Map<string, Uint8Array>, path: string, xml: string): Map<string, Uint8Array> =>
  new Map([...parts, [path, encoder.encode(xml)]])

// A package whose body paragraph holds the given markup in place of one plain run.
const bodyWith = (markup: string): Map<string, Uint8Array> => {
  const parts = writeDoc(doc(para('X')))
  const xml = textOf(parts, 'word/document.xml').replace('<w:r><w:t>X</w:t></w:r>', markup)
  if (xml === textOf(parts, 'word/document.xml')) throw new Error('markup was not placed')
  return withXml(parts, 'word/document.xml', xml)
}

const runXml = (text: string): string => `<w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`
const fldChar = (type: 'begin' | 'separate' | 'end'): string =>
  `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`
const instr = (text: string): string =>
  `<w:r><w:instrText xml:space="preserve">${esc(text)}</w:instrText></w:r>`

const sdt = (sdtPr: string, content: string): string =>
  `<w:sdt><w:sdtPr>${sdtPr}</w:sdtPr><w:sdtContent>${content}</w:sdtContent></w:sdt>`

const fileWords = (item: WordItem): string => words(item.file)

const tableBlock = (rows: Block[][][]): Block => ({ rows })

describe('content controls', () => {
  it('placeholder text changed in the file is shown as an item', () => {
    const placeholder = (text: string): string => sdt(
      '<w:id w:val="1"/><w:showingPlcHdr/><w:alias w:val="Amount"/>',
      runXml(text),
    )
    const draft = bodyWith(placeholder('Zorawar placeholder words'))
    const file = bodyWith(placeholder('Kelvani filled words'))
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    expect(result.items).toHaveLength(1)
    expect(fileWords(result.items[0]!)).toContain('Kelvani')
  })

  it('a drop-down list chosen value changed in the file is shown as an item', () => {
    const dropDown = (pr: string, shown: string): string => sdt(pr, runXml(shown))
    const list = '<w:id w:val="2"/><w:dropDownList>' +
      '<w:listItem w:displayText="Zorawar" w:value="first"/>' +
      '<w:listItem w:displayText="Kelvani" w:value="second"/></w:dropDownList>'
    const draft = bodyWith(dropDown(list, 'Zorawar'))
    const file = bodyWith(dropDown(list, 'Kelvani'))
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    expect(result.items).toHaveLength(1)
    expect(fileWords(result.items[0]!)).toContain('Kelvani')
  })

  it('a drop-down list whose choices changed but whose shown value did not is no difference', () => {
    const dropDown = (pr: string): string => sdt(pr, runXml('Zorawar'))
    const draftList = '<w:id w:val="2"/><w:dropDownList>' +
      '<w:listItem w:displayText="Zorawar" w:value="first"/>' +
      '<w:listItem w:displayText="Tamsipur" w:value="second"/></w:dropDownList>'
    const fileList = '<w:id w:val="2"/><w:dropDownList>' +
      '<w:listItem w:displayText="Zorawar" w:value="first"/>' +
      '<w:listItem w:displayText="Quillon" w:value="second"/></w:dropDownList>'
    const result = check(bodyWith(dropDown(draftList)), bodyWith(dropDown(fileList)))
    expect(result.state).toBe('none')
  })

  it('text of a data-bound control held in a customXml part is could_not, never none', () => {
    const bound = (shown: string): string => sdt(
      '<w:id w:val="3"/><w:dataBinding w:xpath="/root/value[1]" w:storeItemID="{INVENTED-1}"/>',
      runXml(shown),
    )
    const base: DocSpec = doc(para('X'))
    const draftSpec: DocSpec = {
      ...base,
      extra: {
        'customXml/item1.xml': '<?xml version="1.0" encoding="UTF-8"?><root xmlns="urn:invented:data"><value>Zorawar stored words</value></root>',
      },
    }
    const fileSpec: DocSpec = {
      ...base,
      extra: {
        'customXml/item1.xml': '<?xml version="1.0" encoding="UTF-8"?><root xmlns="urn:invented:data"><value>Kelvani stored words</value></root>',
      },
    }
    const place = (spec: DocSpec): Map<string, Uint8Array> => {
      const parts = writeDoc(spec)
      const xml = textOf(parts, 'word/document.xml')
        .replace('<w:r><w:t>X</w:t></w:r>', bound('Zorawar shown words'))
      return withXml(parts, 'word/document.xml', xml)
    }
    const result = check(place(draftSpec), place(fileSpec))
    expect(result.state).toBe('could_not')
    expect(result.couldNot.some((entry) => entry.reason === 'unknown_part' && entry.where === 'customXml/item1.xml')).toBe(true)
  })

  it('a date picker whose shown date changed in the file is shown as an item', () => {
    const picker = (date: string, iso: string): string => sdt(
      `<w:id w:val="4"/><w:date w:fullDate="${iso}"><w:dateDisplayText w:val="${date}"/></w:date>`,
      runXml(date),
    )
    const draft = bodyWith(picker('05.04.2030', '2030-04-05T00:00:00Z'))
    const file = bodyWith(picker('06.04.2030', '2030-04-06T00:00:00Z'))
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    expect(result.items).toHaveLength(1)
    // The item holds the changed word, not the whole date.
    expect(fileWords(result.items[0]!)).toContain('06')
  })
})

describe('nested tables and boxes', () => {
  it('text changed deep in a table inside a cell inside a cell is shown', () => {
    const nested = (deep: string): DocSpec => doc(tableBlock([
      [[tableBlock([[[para(deep)]]])]],
    ]))
    const result = check(writeDoc(nested('Outer cell Zorawar inner words')), writeDoc(nested('Outer cell Kelvani inner words')))
    expect(result.state).toBe('differences')
    expect(result.items.some((item) => fileWords(item).includes('Kelvani'))).toBe(true)
  })

  it('text changed in a text box inside a table cell is shown inside a box', () => {
    const inCell = (text: string): DocSpec => doc(tableBlock([
      [[para('Cell words ', { box: [para(text)] })]],
    ]))
    const result = check(writeDoc(inCell('Receipt Zorawar')), writeDoc(inCell('Receipt Kelvani')))
    expect(result.state).toBe('differences')
    expect(result.items).toHaveLength(1)
    expect(result.items[0]!.inside?.kind).toBe('box')
    expect(fileWords(result.items[0]!)).toContain('Kelvani')
  })

  it('text changed in a box inside a box is shown inside a box', () => {
    const boxed = (deep: string): DocSpec => doc(para('Outer ', {
      box: [para('Middle ', { box: [para(deep)] })],
    }))
    const result = check(writeDoc(boxed('Deep Zorawar words')), writeDoc(boxed('Deep Kelvani words')))
    expect(result.state).toBe('differences')
    expect(result.items).toHaveLength(1)
    expect(result.items[0]!.inside?.kind).toBe('box')
    expect(fileWords(result.items[0]!)).toContain('Kelvani')
  })
})

describe('mixed tracked moves', () => {
  it('moved text that is also changed in the file is shown', () => {
    const draft = writeDoc(doc(
      para('The claimant paid the sum in full.'),
      para('Receipt noted.'),
    ))
    const file = writeDoc(doc(
      para('The claimant paid ', { t: 'the sum', moveFrom: true }, ' in full.'),
      para('Receipt noted. ', { t: 'the amount', moveTo: true }),
    ))
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    expect(result.items.some((item) => fileWords(item).includes('the amount'))).toBe(true)
    expect(result.items.some((item) => item.kind === 'tracked_deleted' && fileWords(item).includes('the sum'))).toBe(true)
  })

  it('a move with a deletion inside shows the deleted words as tracked deleted', () => {
    const draft = bodyWith(runXml('Start Zorawar words Kelvani clue end.'))
    const file = bodyWith(
      runXml('Start ') +
      '<w:moveTo w:id="500" w:author="Invented Reviewer" w:date="2030-03-12T10:00:00Z">' +
      '<w:r><w:t xml:space="preserve">Zorawar words</w:t></w:r>' +
      '<w:del w:id="501" w:author="Invented Reviewer" w:date="2030-03-12T10:00:00Z">' +
      '<w:r><w:delText xml:space="preserve"> Kelvani clue</w:delText></w:r>' +
      '</w:del></w:moveTo>' +
      runXml(' end.'),
    )
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    const deleted = result.items.filter((item) => item.kind === 'tracked_deleted')
    expect(deleted).toHaveLength(1)
    expect(fileWords(deleted[0]!)).toContain('Kelvani')
  })
})

describe('fields', () => {
  it('a nested MERGEFIELD result changed inside an IF field is shown', () => {
    const nested = (innerWord: string): string =>
      fldChar('begin') + instr(' IF ') +
      fldChar('begin') + instr(' MERGEFIELD Zorawar ') + fldChar('separate') +
      runXml(innerWord) + fldChar('end') +
      instr(' = "Kelvani" "Tamsipur" "Quillon" ') + fldChar('separate') +
      runXml('Tamsipur') + fldChar('end')
    const draft = bodyWith(nested('Kelvani'))
    const file = bodyWith(nested('Brahmvar'))
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    expect(result.items.some((item) => fileWords(item).includes('Brahmvar'))).toBe(true)
  })

  it('a nested MERGEFIELD name changed inside an IF field is a field_changed item', () => {
    const nested = (name: string): string =>
      fldChar('begin') + instr(' IF ') +
      fldChar('begin') + instr(` MERGEFIELD ${name} `) + fldChar('separate') +
      runXml('Kelvani') + fldChar('end') +
      instr(' = "Kelvani" "Tamsipur" "Quillon" ') + fldChar('separate') +
      runXml('Tamsipur') + fldChar('end')
    const draft = bodyWith(nested('Zorawar'))
    const file = bodyWith(nested('Brahmvar'))
    const result = check(draft, file)
    expect(result.items.map((item) => item.kind)).toContain('field_changed')
  })

  it('a field begin without an end: a changed HYPERLINK address is an item', () => {
    const open = (address: string): string =>
      fldChar('begin') + instr(` HYPERLINK "https://invented.test/${address}" `) + runXml('the order')
    const draft = bodyWith(open('a'))
    const file = bodyWith(open('b'))
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    expect(result.items.map((item) => item.kind)).toContain('field_changed')
  })

  it('a field with separate but no end: a changed HYPERLINK address is an item', () => {
    const open = (address: string): string =>
      fldChar('begin') + instr(` HYPERLINK "https://invented.test/${address}" `) +
      fldChar('separate') + runXml('the order')
    const draft = bodyWith(open('a'))
    const file = bodyWith(open('b'))
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    expect(result.items.map((item) => item.kind)).toContain('field_changed')
  })

  it('a changed HYPERLINK address in a closed field is a field_changed item', () => {
    const link = (address: string): string =>
      fldChar('begin') + instr(` HYPERLINK "https://invented.test/${address}" `) +
      fldChar('separate') + runXml('the order') + fldChar('end')
    const result = check(bodyWith(link('a')), bodyWith(link('b')))
    expect(result.items.map((item) => item.kind)).toEqual(['field_changed'])
  })

  it('a changed REF bookmark name in a closed field is a field_changed item', () => {
    const ref = (name: string): string =>
      fldChar('begin') + instr(` REF ${name} `) + fldChar('separate') +
      runXml('page 4') + fldChar('end')
    const result = check(bodyWith(ref('Zorawar')), bodyWith(ref('Kelvani')))
    expect(result.items.map((item) => item.kind)).toEqual(['field_changed'])
  })

  it('a nested REF bookmark name changed inside an IF field is a field_changed item', () => {
    const nested = (name: string): string =>
      fldChar('begin') + instr(' IF ') +
      fldChar('begin') + instr(` REF ${name} \\h `) + fldChar('separate') +
      runXml('page 4') + fldChar('end') +
      instr(' = 4 "Tamsipur" "Quillon" ') + fldChar('separate') +
      runXml('Tamsipur') + fldChar('end')
    const result = check(bodyWith(nested('Zorawar')), bodyWith(nested('Kelvani')))
    expect(result.items.map((item) => item.kind)).toContain('field_changed')
  })

  it('a changed HYPERLINK address in a simple field is a field_changed item', () => {
    const link = (address: string): string =>
      `<w:fldSimple w:instr="${esc(` HYPERLINK "https://invented.test/${address}" `)}">` +
      `${runXml('the order')}</w:fldSimple>`
    const result = check(bodyWith(link('a')), bodyWith(link('b')))
    expect(result.items.map((item) => item.kind)).toEqual(['field_changed'])
  })

  it('a DATE field whose result text was changed to other words is a difference (old rule changed by brief gf616)', () => {
    const date = (value: string): string =>
      fldChar('begin') + instr(' DATE \\@ "d.M.yyyy" ') + fldChar('separate') +
      runXml(value) + fldChar('end')
    const result = check(bodyWith(date('5.4.2030')), bodyWith(date('Kelvani other words')))
    expect(result.state).toBe('differences')
  })

  it('a PAGE field whose result text was changed by hand to other words is a difference (old rule changed by brief gf616)', () => {
    const page = (value: string): string =>
      fldChar('begin') + instr(' PAGE ') + fldChar('separate') +
      runXml(value) + fldChar('end')
    const result: WordCompare = check(bodyWith(page('1')), bodyWith(page('Zorawar notes')))
    expect(result.state).toBe('differences')
    expect(result.items.map((item) => fileWords(item)).join(' ')).toContain('Zorawar')
  })
})

describe('numbering labels in numbering.xml', () => {
  const numbered = (): DocSpec => doc({ runs: ['That the claimant paid the sum.'], numbered: true })
  const withLabel = (label: string): Map<string, Uint8Array> => {
    const parts = writeDoc(numbered())
    const old = 'w:lvlText w:val="%1."'
    const xml = textOf(parts, 'word/numbering.xml')
    if (!xml.includes(old)) throw new Error('label not found')
    return withXml(parts, 'word/numbering.xml', xml.replace(old, `w:lvlText w:val="${label}"`))
  }

  it('English label words changed in numbering.xml only are not a silent none', () => {
    const result = check(withLabel('Ground %1:'), withLabel('Question %1:'))
    expect(result.state).not.toBe('none')
  })

  it('Devanagari label words changed in numbering.xml only are not a silent none', () => {
    const result = check(withLabel('आधार %1:'), withLabel('प्रश्न %1:'))
    expect(result.state).not.toBe('none')
  })

  it('numbering removed in the file is a number_removed item', () => {
    const draft = writeDoc(numbered())
    const file = writeDoc(doc(para('That the claimant paid the sum.')))
    const result = check(draft, file)
    expect(result.items.map((item) => item.kind)).toEqual(['number_removed'])
  })
})
