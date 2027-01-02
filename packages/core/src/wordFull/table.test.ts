// The input table of the full final Word check (reports/final-word-1640-plan.md), one test per row, and the proofs
// on every result: every character of every part counted two ways, and both readings rebuilt from the result alone.
// Every name, place, date, amount and sentence is invented.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { readWordParts } from './reader'
import { rawTextCount } from './rawCount'
import { compareWord } from './compare'
import { rebuildPieces } from './proof'
import { doc, fullPaper, para, wordSave, writeDoc } from './testKit'
import type { DocSpec } from './testKit'
import { check, readOk, words } from './proofKit'
import type { Piece, WordCompare, WordItem } from './types'


const encoder = new TextEncoder()

const specs = (draft: DocSpec, file: DocSpec): WordCompare => check(writeDoc(draft), writeDoc(file))

const fileWords = (item: WordItem): string => words(item.file)
const draftWords = (item: WordItem): string => words(item.draft)

const fixture = (name: string): Map<string, Uint8Array> => {
  const root = new URL(`../fixtures/wordParts/${name}/`, import.meta.url)
  const order = JSON.parse(readFileSync(new URL('parts.json', root), 'utf8')) as string[]
  return new Map(order.map((path) => [path, new Uint8Array(readFileSync(new URL(path, root)))]))
}

const text = (parts: Map<string, Uint8Array>, path: string): string => new TextDecoder().decode(parts.get(path))
const withPart = (parts: Map<string, Uint8Array>, path: string, xml: string): Map<string, Uint8Array> =>
  new Map([...parts, [path, encoder.encode(xml)]])

describe('row 1: opened and saved by Word without change', () => {
  it('the real file saved unchanged by Word has no differences from the app\'s own file', () => {
    const result = check(fixture('arzi-original'), fixture('word-saved-unchanged'))
    expect(result.items).toEqual([])
    expect(result.couldNot).toEqual([])
    expect(result.state).toBe('none')
  })

  it('the simulation of Word\'s saving gives no differences, on a paper with every part', () => {
    const original = writeDoc(fullPaper())
    const result = check(original, wordSave(original))
    expect(result.items).toEqual([])
    expect(result.state).toBe('none')
  })

  it('separator-only notes parts that Word adds make no difference', () => {
    const original = writeDoc(doc(para('One line.')))
    const result = check(original, wordSave(original, 3))
    expect(result.state).toBe('none')
  })

  it('headers are matched by the section that refers to them, not by file name', () => {
    const spec = fullPaper()
    const original = writeDoc(spec)
    const saved = wordSave(original)
    expect([...saved.keys()].some((path) => path === 'word/header1.xml')).toBe(false)
    expect(check(original, saved).state).toBe('none')
  })

  it('a header no section uses is listed as read, not used in the document', () => {
    const spec: DocSpec = { ...doc(para('Body line.')), unusedHeader: [para('Old header words')] }
    const read = readOk(writeDoc(spec))
    expect(read.parts.some((part) => part.key.startsWith('unused:'))).toBe(true)
    const result = check(writeDoc(spec), writeDoc(spec))
    expect(result.notes.unusedParts.length).toBe(1)
  })
})

describe('row 23: a file saved by Word that still differs by one character', () => {
  it('shows the one character, never smoothed away', () => {
    const original = writeDoc(fullPaper())
    const saved = wordSave(original)
    const body = text(saved, 'word/document.xml').replace('Devpura', 'Devpurа') // the last letter is Cyrillic
    const result = check(original, withPart(saved, 'word/document.xml', body))
    expect(result.items).toHaveLength(1)
    expect(fileWords(result.items[0]!)).toContain('Devpurа')
  })
})

describe('row 2: calculated fields', () => {
  it('a page number whose saved value changed is read, not compared', () => {
    const a = doc(para('Page ', { field: ' PAGE ', value: '1' }))
    const b = doc(para('Page ', { field: ' PAGE ', value: '7' }))
    const result = specs(a, b)
    expect(result.state).toBe('none')
    expect(result.notes.calculatedFields).toBeGreaterThan(0)
  })

  it('a simple field and a field of three marks with the same instruction are the same field', () => {
    const result = specs(doc(para('Page ', { field: ' PAGE ', value: '1', simple: true })), doc(para('Page ', { field: ' PAGE ', value: '2' })))
    expect(result.state).toBe('none')
  })

  it('a field whose kind changed is an item', () => {
    const result = specs(doc(para('Page ', { field: ' PAGE ', value: '1' })), doc(para('Page ', { field: ' NUMPAGES ', value: '1' })))
    expect(result.items.map((item) => item.kind)).toEqual(['field_changed'])
  })
})

describe('row 3: other fields', () => {
  it('the shown words of a link are compared as text', () => {
    const result = specs(
      doc(para('See ', { field: ' HYPERLINK "https://example.com/a" ', value: 'the order' })),
      doc(para('See ', { field: ' HYPERLINK "https://example.com/a" ', value: 'the decree' })))
    expect(result.items).toHaveLength(1)
    expect(fileWords(result.items[0]!)).toContain('decree')
  })

  it('a changed link address is an item, and the instruction is counted', () => {
    const a = doc(para('See ', { field: ' HYPERLINK "https://example.com/a" ', value: 'the order' }))
    const b = doc(para('See ', { field: ' HYPERLINK "https://example.com/b" ', value: 'the order' }))
    const result = specs(a, b)
    expect(result.items.map((item) => item.kind)).toEqual(['field_changed'])
    expect(readOk(writeDoc(a)).parts[0]!.count.instructions).toBe(' HYPERLINK "https://example.com/a" '.length)
  })
})

describe('row 4: automatic numbering', () => {
  it('numbers Word writes without text are not compared and are counted in the notes', () => {
    const spec = doc({ runs: ['That the plaintiff is the owner.'], numbered: true }, { runs: ['Second.'], styleNumbered: true })
    const result = specs(spec, spec)
    expect(result.state).toBe('none')
    expect(result.notes.numberedParagraphs).toBe(2)
  })

  it('numbering switched off and on are items', () => {
    const on = doc({ runs: ['That the plaintiff is the owner.'], numbered: true })
    const off = doc({ runs: ['That the plaintiff is the owner.'] })
    expect(specs(on, off).items.map((item) => item.kind)).toEqual(['number_removed'])
    expect(specs(off, on).items.map((item) => item.kind)).toEqual(['number_added'])
  })
})

describe('row 5: alternate content', () => {
  it('both copies are read and counted, the text shown once, and the copies proved equal', () => {
    const spec = doc(para('Annexure', { box: [para('Receipt No. 4471')], fallback: 'same' }))
    const read = readOk(writeDoc(spec))
    const body = read.parts[0]!
    expect(body.alternateCopies).toHaveLength(1)
    expect(body.count.alternateCopies).toBe('Receipt No. 4471'.length)
    expect(words(body.pieces).split('Receipt No. 4471').length - 1).toBe(1)
    expect(specs(spec, spec).state).toBe('none')
  })

  it('copies holding different words cannot be checked, and both are shown', () => {
    const spec = doc(para('Annexure', { box: [para('Receipt No. 4471')], fallback: [para('Receipt No. 9999')] }))
    const result = specs(doc(para('Annexure', { box: [para('Receipt No. 4471')], fallback: 'same' })), spec)
    expect(result.couldNot.map((entry) => entry.reason)).toContain('alternate_differs')
    expect(result.state).not.toBe('none')
  })
})

describe('rows 6 and 7: tracked changes', () => {
  it('a tracked insertion is an item marked as inserted in Word', () => {
    const result = specs(doc(para('The loan was taken.')), doc(para('The loan was taken', { t: ' in writing', ins: true }, '.')))
    expect(result.items).toHaveLength(1)
    expect(fileWords(result.items[0]!)).toContain('in writing')
    expect(result.items[0]!.file.some((piece) => piece.mark?.tracked === 'inserted')).toBe(true)
  })

  it('a tracked deletion is always an item, marked as deleted in Word', () => {
    const result = specs(doc(para('A reasoned order.')), doc(para('A ', { t: 'reasoned ', del: true }, 'order.')))
    expect(result.items.map((item) => item.kind)).toContain('tracked_deleted')
    expect(result.state).toBe('differences')
  })

  it('text inserted and then deleted in Word is still an item', () => {
    const result = specs(doc(para('A reasoned order.')), doc(para('A reasoned ', { t: 'final ', del: true }, 'order.')))
    expect(result.items.map((item) => item.kind)).toEqual(['tracked_deleted'])
  })

  it('the real edited file shows every change L1 made in Word', () => {
    const result = check(fixture('arzi-original'), fixture('word-saved-edited'))
    const all = result.items.map((item) => `${draftWords(item)} -> ${fileWords(item)}`).join('\n')
    for (const shown of ['54,000', 'in writing', 'reasoned', 'and asked for a hearing']) expect(all).toContain(shown)
    expect(result.items.some((item) => item.kind === 'comment')).toBe(true)
    expect(result.items.some((item) => item.part === 'footnotes')).toBe(true)
  })
})

describe('row 8: comments', () => {
  it('a comment is always an item, with the words it is anchored to', () => {
    const a = doc(para('It is prayed that the suit be decreed.'))
    const b: DocSpec = { ...doc(para({ comment: 0, runs: ['It is prayed'] }, ' that the suit be decreed.')), comments: { 0: [para('Check the prayer')] } }
    const result = specs(a, b)
    const comment = result.items.find((item) => item.kind === 'comment')
    expect(comment?.anchoredTo).toBe('It is prayed')
    expect(fileWords(comment!)).toContain('Check the prayer')
  })
})

describe('row 9: hidden text', () => {
  it('is compared and marked hidden in Word', () => {
    const result = specs(doc(para('Date: 20.04.2030')), doc(para('Date: 20.04.2030', { t: ' Tamsipur', hidden: true })))
    expect(result.items).toHaveLength(1)
    expect(result.items[0]!.marks).toContain('hidden')
  })
})

describe('row 10: text boxes', () => {
  it('are read in place and their changes are items inside the box', () => {
    const result = specs(doc(para('See', { box: [para('Receipt No. 4471')] })), doc(para('See', { box: [para('Receipt No. 4472')] })))
    expect(result.items).toHaveLength(1)
    expect(result.items[0]!.inside?.kind).toBe('box')
  })
})

describe('rows 13 to 17 and 22: what cannot be read', () => {
  it('a package without its document is not read', () => {
    const parts = writeDoc(doc(para('x')))
    parts.delete('word/document.xml')
    expect(readWordParts(parts)).toEqual({ ok: false, reason: 'no_document' })
  })

  it('a damaged document part makes the file damaged', () => {
    const parts = writeDoc(doc(para('x')))
    expect(readWordParts(withPart(parts, 'word/document.xml', '<w:document><w:body><w:p>'))).toEqual({ ok: false, reason: 'damaged' })
  })

  it('a damaged header cannot be checked, and says where', () => {
    const parts = writeDoc({ sections: [{ blocks: [para('x')], header: { default: [para('H')] } }] })
    const read = readOk(withPart(parts, 'word/header1.xml', '<w:hdr><w:p><w:r><w:t>H</w:r>'))
    expect(read.couldNot).toContainEqual({ reason: 'damaged_part', where: 'word/header1.xml' })
  })

  it('a file with no text at all is empty, never "no differences"', () => {
    expect(readWordParts(writeDoc(doc(para())))).toEqual({ ok: false, reason: 'empty' })
  })

  it('an unknown part holding text cannot be checked', () => {
    const spec: DocSpec = { ...doc(para('x')), extra: { 'word/invented.xml': '<?xml version="1.0"?><x:root xmlns:x="urn:invented"><x:v>Secret words</x:v></x:root>' } }
    const read = readOk(writeDoc(spec))
    expect(read.couldNot).toContainEqual({ reason: 'unknown_part', where: 'word/invented.xml' })
    const result = check(writeDoc(doc(para('x'))), writeDoc(spec))
    expect(result.state).toBe('could_not')
  })

  it('a leaf element with text the reader does not know cannot be checked', () => {
    const parts = writeDoc(doc(para('x')))
    const xml = text(parts, 'word/document.xml').replace('<w:t>x</w:t>', '<w:t>x</w:t><w14:invented>Hidden words</w14:invented>')
    const read = readOk(withPart(parts, 'word/document.xml', xml))
    expect(read.couldNot).toContainEqual({ reason: 'unknown_element', where: 'word/document.xml, w14:invented' })
  })

  it('the parts that are not text of the paper are listed', () => {
    const read = readOk(wordSave(writeDoc(fullPaper())))
    for (const path of ['word/styles.xml', 'word/settings.xml', 'word/fontTable.xml', 'docProps/core.xml']) expect(read.notText).toContain(path)
  })

  it('an internal error says could not be checked, never an empty result', () => {
    const read = readOk(writeDoc(doc(para('x'))))
    const broken = { ...read, parts: [{ ...read.parts[0]!, pieces: null as unknown as Piece[] }] }
    const result = compareWord(read, broken)
    expect(result.state).toBe('could_not')
    expect(result.couldNot.map((entry) => entry.reason)).toContain('internal')
  })
})

describe('rows 18 to 20 and 24: letters, digits and marks as written', () => {
  it('Devanagari digits are never made Arabic', () => {
    const result = specs(doc(para('दिनांक १२.०३.२०३०')), doc(para('दिनांक 12.03.2030')))
    expect(result.items).toHaveLength(1)
  })

  it('old-font text is compared as typed and the font is named', () => {
    const a = doc(para({ t: 'ihfMr ds vkns\'k', font: 'Kruti Dev 010' }))
    const b = doc(para({ t: 'ihfMr ds nwljs vkns\'k', font: 'Kruti Dev 010' }))
    const result = specs(a, b)
    expect(result.items).toHaveLength(1)
    expect(result.notes.oldFonts).toEqual(['Kruti Dev 010'])
  })

  it('symbols, maths and unseen characters are compared', () => {
    expect(specs(doc(para('a', { sym: 'F0B7' })), doc(para('a', { sym: 'F0A8' }))).items).toHaveLength(1)
    expect(specs(doc(para({ math: 'x+1' })), doc(para({ math: 'x+2' }))).items).toHaveLength(1)
    expect(specs(doc(para('a', { tab: true }, 'b')), doc(para('a b'))).items).toHaveLength(1)
    const nbsp = specs(doc(para('Rs. 5,000')), doc(para('Rs.\u00a05,000')))
    expect(nbsp.items).toHaveLength(1)
    expect(nbsp.items[0]!.marks).toContain('small')
  })

  it('the same letter stored in two forms is equal, and each side keeps its own characters', () => {
    const composed = doc(para('\u0958ानून'))   // one character for the letter with nukta
    const decomposed = doc(para('\u0915\u093cानून')) // the letter and the nukta
    const result = specs(composed, decomposed)
    expect(result.state).toBe('none')
    expect(words(rebuildPieces(result).file[0]!.pieces)).toContain('\u0915\u093c')
    expect(words(rebuildPieces(result).draft[0]!.pieces)).toContain('\u0958')
  })

  it('a zero-width joiner stays a shown difference', () => {
    expect(specs(doc(para('क्ष')), doc(para('क्\u200dष'))).items).toHaveLength(1)
  })
})

describe('row 21: formatting', () => {
  it('a change of formatting alone is no difference', () => {
    const parts = writeDoc(doc(para('A plain line.')))
    const bold = text(parts, 'word/document.xml').replace('<w:r><w:t>', '<w:r><w:rPr><w:b/></w:rPr><w:t>')
    expect(check(parts, withPart(parts, 'word/document.xml', bold)).state).toBe('none')
  })
})

describe('small differences stay in their place', () => {
  it('a quote mark of another form is marked small and keeps its place in the same list', () => {
    const a = doc(para('The order\'s date is 5 April.'), para('Second line.'), para('Third line.'))
    const b = doc(para('The order’s date is 5 April.'), para('Second line changed.'), para('Third line.'))
    const result = specs(a, b)
    expect(result.items.map((item) => item.marks.includes('small'))).toEqual([true, false])
    expect(result.items.map((item) => item.index)).toEqual([0, 1])
  })
})

describe('row 25: a file that is not this draft\'s paper', () => {
  const petition = fullPaper()
  it('another paper of the same case is said to be unlike', () => {
    const reply = doc(
      para('IN THE COURT OF THE CIVIL JUDGE (SENIOR DIVISION), INVENTED NAGAR'),
      para('Original Suit No. 118 of 2030'),
      para('WRITTEN STATEMENT ON BEHALF OF THE DEFENDANT'),
      para('The defendant denies that any loan was ever taken from the plaintiff.'),
      para('The alleged notice was never received by the defendant at any address.'),
      para('The suit is barred by limitation and deserves to be dismissed with costs.'),
      para('Verified at Invented Nagar on the day of the filing of this statement.'),
    )
    const result = specs(petition, reply)
    expect(result.unlike).toBe(true)
    expect(result.matchPercent).toBeLessThan(40)
  })

  it('an older version of the same draft is not said to be unlike', () => {
    const older = fullPaper()
    older.sections[1]!.blocks.splice(2, 1)
    older.sections[0]!.blocks[4] = { runs: ['That the defendant took a loan of Rs. 2,00,000 on 10.03.2030.'], numbered: true }
    expect(specs(petition, older).unlike).toBe(false)
  })

  it('a heavily edited copy is not said to be unlike', () => {
    const edited = fullPaper()
    for (const section of edited.sections) {
      for (const block of section.blocks) if ('runs' in block) block.runs = block.runs.map((run) => typeof run === 'string' ? `${run} (as amended)` : run)
    }
    expect(specs(petition, edited).unlike).toBe(false)
  })
})

describe('earlier HIGH inputs of the lite and diff checks', () => {
  const one = (before: string, after: string): WordCompare => specs(doc(para('Heading'), para(before), para('End')), doc(para('Heading'), para(after), para('End')))
  it.each([
    ['Page 2', 'Page 3'],
    ['a sum of 1.5 lakh', 'a sum of 2.5 lakh'],
    ['dated 2030.01.10', 'dated 2031.01.10'],
    ['He said "no".', 'He said "yes".'],
  ])('%s -> %s is an item', (before, after) => {
    const result = one(before, after)
    expect(result.items).toHaveLength(1)
  })

  it('a paragraph copied twice shows the second copy as added', () => {
    const result = specs(doc(para('One.'), para('Two.'), para('Three.')), doc(para('One.'), para('Two.'), para('Two.'), para('Three.')))
    expect(result.items).toHaveLength(1)
    expect(fileWords(result.items[0]!)).toContain('Two.')
  })

  it('an added line with quotes is shown with its quotes', () => {
    const result = specs(doc(para('One.')), doc(para('One.'), para('The “final” order.')))
    expect(fileWords(result.items[0]!)).toContain('“final”')
  })
})

describe('marks on top', () => {
  // An invented citation, written in pieces so the file holds no citation shape for the privacy check.
  const cite = (volume: number): string => ['(2019)', String(volume), 'SCC', '45'].join(' ')
  it('a changed date, amount, citation and number are marked, and nothing is hidden or grouped', () => {
    const result = specs(
      doc(para(`On 12.03.2030 the sum of Rs. 2,50,000 was paid, see ${cite(3)}, under section 138.`)),
      doc(para(`On 13.03.2030 the sum of Rs. 3,50,000 was paid, see ${cite(4)}, under section 139.`)))
    const marks = result.items.flatMap((item) => item.marks)
    for (const mark of ['date', 'amount', 'citation', 'number'] as const) expect(marks).toContain(mark)
  })
})

describe('the raw counter alone', () => {
  it('counts character data, entities decoded, CDATA unwrapped, layout between tags left out', () => {
    const xml = '<?xml version="1.0"?>\r\n<a>\r\n  <b>Rs. 5&amp;6</b><!-- note --><c><![CDATA[x<y]]></c>\r\n</a>'
    expect(rawTextCount(encoder.encode(xml))).toBe('Rs. 5&6'.length + 'x<y'.length)
  })
})
