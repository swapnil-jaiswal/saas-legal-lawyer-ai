// S1-8 CLIENT: the Word note of a reading result. Contract: ../contractReading.ts.
//
// The file is built with the same docx parts writer and the same zip writer the export uses (apps/web/src/export), and
// both are loaded on demand so the reading chunk stays small. The note holds the plain text of readingNoteText, whose
// first line is READING_NOTE_MARK, one paragraph per line: no markup, no screen words and nothing the advocate did not
// enter or choose. Nothing here reads the file back, stores it or logs it, and a name only appears in the file itself.
import type { BuildReadingDocx } from '../contractReading'
import type { CaseDocument, DocParagraph } from '@arzi/core/document'
import type { UiLang } from '@arzi/core/signaturesNext'
import { READING_NOTE_MARK } from '@arzi/core/reading/contract'
import { readingNoteText } from '@arzi/core/reading/readingResult'
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData'
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate'

const NOTE_TITLE_FALLBACK = 'Reading note'
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

// A line break or a tab inside a line would start a new paragraph or move the text, so one line stays one line:
// readingNoteText already folds breaks, this is the second gate for a result it could not read.
const oneLine = (text: string): string => text.replace(/\r\n?/gu, '\n').replace(/[\n\t]/gu, ' ')

/** The plain text of the note, or nothing at all when the stored result cannot be read. */
const noteText = (name: string, result: Parameters<BuildReadingDocx>[1], language: UiLang): string => {
  try {
    return readingNoteText(typeof name === 'string' ? name : '', result, language)
  } catch {
    // A damaged stored result still gets a note: the caution, and nothing invented about the document.
    return ''
  }
}

/** The plain lines of the note: the caution first, whatever the stored result looks like. */
const noteLines = (name: string, result: Parameters<BuildReadingDocx>[1], language: UiLang): string[] => {
  const text = noteText(name, result, language)
  // An empty paragraph between the parts is kept: the note is read as it was written.
  const lines = (text === '' ? [] : text.split('\n')).map(oneLine)
  if (lines[0] !== READING_NOTE_MARK) lines.unshift(READING_NOTE_MARK)
  return lines
}

// The OOXML of one plain paragraph. Only used by the fallback below, where no template is read.
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const CONTENT_TYPES_NS = 'http://schemas.openxmlformats.org/package/2006/content-types'
const PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships'
const CT_MAIN = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
const REL_MAIN = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument'
// A4 in twips (210 by 297 mm) and one inch margins: the same page a court paper is set on.
const A4 = '<w:pgSz w:w="11906" w:h="16838"/>'
const MARGINS = '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>'

const ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
}

// The five XML characters, escaped, and every character XML 1.0 forbids dropped. A line break or a tab inside a line
// was already made a space, so nothing that draws nothing reaches the file.
const escapeText = (text: string): string => {
  let out = ''
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x20 || (code >= 0xd800 && code <= 0xdfff) || code === 0xfffe || code === 0xffff) continue
    out += ENTITIES[char] ?? char
  }
  return out
}

/** The parts of a plain note, for the fallback below: the caution and its lines, nothing else. */
export const plainNoteParts = (lines: readonly string[]): Map<string, string> => {
  const body = lines.map((line) => (line === ''
    ? '<w:p/>'
    : `<w:p><w:r><w:t xml:space="preserve">${escapeText(line)}</w:t></w:r></w:p>`)).join('')
  const document = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + `<w:document xmlns:w="${W_NS}"><w:body>${body}<w:sectPr>${A4}${MARGINS}</w:sectPr></w:body></w:document>`
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + `<Types xmlns="${CONTENT_TYPES_NS}">`
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + `<Override PartName="/word/document.xml" ContentType="${CT_MAIN}"/></Types>`
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + `<Relationships xmlns="${PKG_REL_NS}">`
    + `<Relationship Id="rId1" Type="${REL_MAIN}" Target="word/document.xml"/></Relationships>`
  return new Map<string, string>([
    ['[Content_Types].xml', contentTypes],
    ['_rels/.rels', rels],
    ['word/document.xml', document],
  ])
}

/** One paragraph per line, in the order the note is read. */
const paragraphs = (lines: readonly string[]): DocParagraph[] => lines.map((line, index) => ({
  kind: 'paragraph' as const,
  id: `reading-note-${String(index + 1)}`,
  label: null,
  runs: line === '' ? [] : [{ text: line, use: null, bold: false, italic: false }],
  align: 'left' as const,
  keepWithNext: false,
  bookmark: null,
}))

/**
 * The Word note of one result. `language` is the interface language of the note's headings, the same words the copied
 * text carries; the contract's two argument form still works and reads English headings.
 */
export const buildReadingDocx = async (name: string, result: Parameters<BuildReadingDocx>[1],
  language: UiLang = 'en'): Promise<Blob> => {
  const lines = noteLines(name, result, language)
  // The writers of the export, on demand: the same parts builder, the same zip and the same packer.
  const [{ writeDocx }, xml] = await Promise.all([
    import('../export/docxPackage'),
    import('../export/docxXml'),
  ])
  const { writeZipStore } = await import('../export/zip')

  // The shipped template is read from the registry, so this cannot happen with a build that carries it. If it ever
  // does, the advocate still gets the note rather than a failed download.
  const template = (() => {
    try {
      return resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, loadCatalogue(COURT_TEMPLATE_DATA), DEFAULT_COURT_TEMPLATE_ID)
        ?.template ?? null
    } catch {
      return null
    }
  })()
  if (template === null) {
    const plain = writeDocx(plainNoteParts(lines), { zip: writeZipStore })
    return new Blob([plain as unknown as BlobPart], { type: DOCX_MIME })
  }
  const at = new Date().toISOString()
  const doc: CaseDocument = {
    kind: 'case-document',
    version: 1,
    document: 'petition',
    title: typeof name === 'string' && name.trim() !== '' ? name : NOTE_TITLE_FALLBACK,
    templateId: template.id,
    templateRevision: template.revision,
    // This note is not a filing and prints no page size of its own. Leaving it unset keeps docxXml's A4 fallback
    // rather than taking the template default that is meant for new drafts.
    paperSize: undefined as unknown as CaseDocument['paperSize'],
    sections: [{
      id: 'reading-note',
      sectionId: null,
      part: null,
      startOnNewPage: false,
      blocks: paragraphs(lines),
    }],
    bookmarks: [],
    warnings: [],
    builtAt: at,
  }
  const parts = xml.buildDocxParts(doc, template)
  const bytes = writeDocx(parts, { zip: writeZipStore })
  return new Blob([bytes as unknown as BlobPart], { type: DOCX_MIME })
}
