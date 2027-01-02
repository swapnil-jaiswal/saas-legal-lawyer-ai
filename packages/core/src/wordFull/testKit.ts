// Test kit of the full final Word check: writes small Word packages from a plain description, imitates what Word
// changes when it opens and saves a file unchanged, and makes seeded edits in every part of a file.
// Used by tests only. Every name, place, date, amount and sentence is invented.
//
// The package names are shortened where the standard's own names are long: the reader matches relationship types
// and content types by their ending (…/header, …wordprocessingml.document.main+xml), and the full names are tested
// through the app's own writer and through files really saved by Word.
import type { ItemKind, PackageParts } from './types'

// ---------------------------------------------------------------------------------------------------------------
// The description.

export type Run =
  | string
  | { t: string; del?: boolean; ins?: boolean; moveFrom?: boolean; moveTo?: boolean; hidden?: boolean; font?: string }
  | { tab: true }
  | { br: 'line' | 'page' | 'column' }
  | { sym: string; font?: string }
  | { field: string; value: string; simple?: boolean }
  | { box: Block[]; fallback?: 'same' | Block[] }
  | { note: 'foot' | 'end'; id: number }
  | { comment: number; runs: Run[] }
  | { math: string }
  | { noBreakHyphen: true }
  | { softHyphen: true }

export interface Para { runs: Run[]; numbered?: boolean; styleNumbered?: boolean }
export interface Table { rows: Block[][][] }
export type Block = Para | Table

export interface HeaderSet { default?: Block[]; first?: Block[]; even?: Block[] }
export interface Section { blocks: Block[]; header?: HeaderSet; footer?: HeaderSet }

export interface DocSpec {
  sections: Section[]
  footnotes?: Record<number, Block[]>
  endnotes?: Record<number, Block[]>
  comments?: Record<number, Block[]>
  /** A header part no section refers to. */
  unusedHeader?: Block[]
  /** Extra package entries, as text, by path (unknown parts and the like). */
  extra?: Record<string, string>
}

export const para = (...runs: Run[]): Para => ({ runs })
export const doc = (...blocks: Block[]): DocSpec => ({ sections: [{ blocks }] })
export const isTable = (block: Block): block is Table => 'rows' in block

// ---------------------------------------------------------------------------------------------------------------
// Writing.

const NS = {
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  r: 'http://schemas.openxmlformats.org/package/2006/relationships',
  m: 'http://schemas.openxmlformats.org/drawingml/2006/math',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  wps: 'http://schemas.microsoft.com/wordprocessingml/2010/wordprocessingShape',
  w14: 'http://schemas.microsoft.com/wordprocessingml/2010/wordml',
  wp14: 'http://schemas.microsoft.com/wordprocessingml/2010/wordprocessingDrawing',
  mc: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
  v: 'urn:schemas-microsoft-com:vml',
} as const

const ROOT_NS = Object.entries(NS).map(([prefix, uri]) => `xmlns:${prefix}="${uri}"`).join(' ') +
  ' mc:Ignorable="w14 wp14"'

export const esc = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const space = (text: string): string => (/^\s|\s$|\s\s/.test(text) ? ' xml:space="preserve"' : '')

interface WriteState { trackId: number; boxId: number }

const runProps = (run: { hidden?: boolean; font?: string }): string => {
  const inner = (run.font ? `<w:rFonts w:ascii="${esc(run.font)}" w:hAnsi="${esc(run.font)}"/>` : '') +
    (run.hidden ? '<w:vanish/>' : '')
  return inner ? `<w:rPr>${inner}</w:rPr>` : ''
}

const DATE = '2030-03-12T10:00:00Z'

const writeRun = (run: Run, s: WriteState): string => {
  if (typeof run === 'string') return `<w:r><w:t${space(run)}>${esc(run)}</w:t></w:r>`
  if ('t' in run) {
    const track = `w:id="${s.trackId++}" w:author="Invented Reviewer" w:date="${DATE}"`
    if (run.del || run.moveFrom) {
      const tag = run.del ? 'w:del' : 'w:moveFrom'
      return `<${tag} ${track}><w:r>${runProps(run)}<w:delText${space(run.t)}>${esc(run.t)}</w:delText></w:r></${tag}>`
    }
    const inner = `<w:r>${runProps(run)}<w:t${space(run.t)}>${esc(run.t)}</w:t></w:r>`
    if (run.ins) return `<w:ins ${track}>${inner}</w:ins>`
    if (run.moveTo) return `<w:moveTo ${track}>${inner}</w:moveTo>`
    return inner
  }
  if ('tab' in run) return '<w:r><w:tab/></w:r>'
  if ('br' in run) return run.br === 'line' ? '<w:r><w:br/></w:r>' : `<w:r><w:br w:type="${run.br}"/></w:r>`
  if ('sym' in run) return `<w:r><w:sym w:font="${esc(run.font ?? 'Symbol')}" w:char="${run.sym}"/></w:r>`
  if ('field' in run) {
    if (run.simple) return `<w:fldSimple w:instr="${esc(run.field)}"><w:r><w:t${space(run.value)}>${esc(run.value)}</w:t></w:r></w:fldSimple>`
    return '<w:r><w:fldChar w:fldCharType="begin"/></w:r>' +
      `<w:r><w:instrText xml:space="preserve">${esc(run.field)}</w:instrText></w:r>` +
      '<w:r><w:fldChar w:fldCharType="separate"/></w:r>' +
      `<w:r><w:t${space(run.value)}>${esc(run.value)}</w:t></w:r>` +
      '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
  }
  if ('box' in run) {
    const id = s.boxId++
    const content = `<w:txbxContent>${writeBlocks(run.box, s)}</w:txbxContent>`
    const drawing = '<w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="1" ' +
      'behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>' +
      '<wp:positionH relativeFrom="column"><wp:posOffset>1270</wp:posOffset></wp:positionH>' +
      '<wp:positionV relativeFrom="paragraph"><wp:align>top</wp:align></wp:positionV>' +
      `<wp:extent cx="1828800" cy="457200"/><wp:docPr id="${id + 1}" name="Text Box ${id + 1}"/>` +
      '<a:graphic><a:graphicData uri="http://schemas.microsoft.com/wordprocessingml/2010/wordprocessingShape">' +
      `<wps:wsp><wps:txbx>${content}</wps:txbx><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic>` +
      '<wp14:sizeRelH relativeFrom="margin"><wp14:pctWidth>0</wp14:pctWidth></wp14:sizeRelH>' +
      '</wp:anchor></w:drawing>'
    if (run.fallback === undefined) return `<w:r>${drawing}</w:r>`
    const fallbackBlocks = run.fallback === 'same' ? run.box : run.fallback
    const vml = `<w:pict><v:shape id="box${id}"><v:textbox><w:txbxContent>${writeBlocks(fallbackBlocks, s)}</w:txbxContent></v:textbox></v:shape></w:pict>`
    return `<w:r><mc:AlternateContent><mc:Choice Requires="wps">${drawing}</mc:Choice><mc:Fallback>${vml}</mc:Fallback></mc:AlternateContent></w:r>`
  }
  if ('note' in run) {
    const tag = run.note === 'foot' ? 'w:footnoteReference' : 'w:endnoteReference'
    return `<w:r><${tag} w:id="${run.id}"/></w:r>`
  }
  if ('comment' in run) {
    return `<w:commentRangeStart w:id="${run.comment}"/>${run.runs.map((inner) => writeRun(inner, s)).join('')}` +
      `<w:commentRangeEnd w:id="${run.comment}"/><w:r><w:commentReference w:id="${run.comment}"/></w:r>`
  }
  if ('math' in run) return `<m:oMath><m:r><m:t${space(run.math)}>${esc(run.math)}</m:t></m:r></m:oMath>`
  if ('noBreakHyphen' in run) return '<w:r><w:noBreakHyphen/></w:r>'
  return '<w:r><w:softHyphen/></w:r>'
}

const writePara = (p: Para, s: WriteState, sectPr = ''): string => {
  const props = (p.styleNumbered ? '<w:pStyle w:val="ListNumber"/>' : '') +
    (p.numbered ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : '') + sectPr
  return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${p.runs.map((run) => writeRun(run, s)).join('')}</w:p>`
}

const writeBlocks = (blocks: readonly Block[], s: WriteState): string =>
  blocks.map((block) => isTable(block)
    ? `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>${block.rows.map((row) =>
      `<w:tr>${row.map((cell) => `<w:tc><w:tcPr/>${writeBlocks(cell.length ? cell : [para()], s)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`
    : writePara(block, s)).join('')

const part = (root: string, inner: string): string =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<${root} ${ROOT_NS}>${inner}</${root}>`

const KINDS = ['default', 'first', 'even'] as const
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships'
const relType = (kind: string): string => `http://schemas.openxmlformats.org/package/2006/relationships/${kind}`
const MAIN_CT = 'application/vnd.openxmlformats-wordprocessingml.document.main+xml'
const ct = (kind: string): string => `application/vnd.openxmlformats-wordprocessingml.${kind}+xml`

const encoder = new TextEncoder()

/** Writes the description as a package: every entry's bytes by path, as the web side would hand them over. */
export const writeDoc = (spec: DocSpec): Map<string, Uint8Array> => {
  const s: WriteState = { trackId: 100, boxId: 0 }
  const files = new Map<string, string>()
  const rels: string[] = []
  const overrides: string[] = [`<Override PartName="/word/document.xml" ContentType="${MAIN_CT}"/>`]
  let relId = 10
  let headerNo = 1
  let footerNo = 1
  const addRel = (kind: string, target: string): string => {
    const id = `rId${relId++}`
    rels.push(`<Relationship Id="${id}" Type="${relType(kind)}" Target="${target}"/>`)
    return id
  }
  const sectPr = (section: Section): string => {
    const refs: string[] = []
    for (const [tag, set, name] of [['w:headerReference', section.header, 'header'], ['w:footerReference', section.footer, 'footer']] as const) {
      if (!set) continue
      for (const kind of KINDS) {
        const blocks = set[kind]
        if (!blocks) continue
        const file = name === 'header' ? `header${headerNo++}.xml` : `footer${footerNo++}.xml`
        files.set(`word/${file}`, part(name === 'header' ? 'w:hdr' : 'w:ftr', writeBlocks(blocks, s)))
        overrides.push(`<Override PartName="/word/${file}" ContentType="${ct(name)}"/>`)
        refs.push(`<${tag} w:type="${kind}" r:id="${addRel(name, file)}"/>`)
      }
    }
    const titlePg = section.header?.first || section.footer?.first ? '<w:titlePg/>' : ''
    return `<w:sectPr>${refs.join('')}<w:pgSz w:w="11906" w:h="16838"/>${titlePg}</w:sectPr>`
  }
  const body: string[] = []
  spec.sections.forEach((section, at) => {
    const last = at === spec.sections.length - 1
    const blocks = section.blocks.length || !last ? section.blocks : []
    if (last) { body.push(writeBlocks(blocks, s)); body.push(sectPr(section)); return }
    // A section that is not the last ends with a paragraph holding its section properties.
    const front = blocks.slice(0, -1)
    const end = blocks[blocks.length - 1]
    body.push(writeBlocks(front, s))
    const endPara: Para = end && !isTable(end) ? end : para()
    if (end && isTable(end)) body.push(writeBlocks([end], s))
    body.push(writePara(endPara, s, sectPr(section)))
  })
  files.set('word/document.xml', part('w:document', `<w:body>${body.join('')}</w:body>`))
  const notes = (map: Record<number, Block[]> | undefined, root: string, tag: string, file: string, kind: string): void => {
    if (!map) return
    const inner = Object.entries(map).map(([id, blocks]) => `<${tag} w:id="${id}">${writeBlocks(blocks, s)}</${tag}>`).join('')
    files.set(`word/${file}`, part(root, inner))
    overrides.push(`<Override PartName="/word/${file}" ContentType="${ct(kind)}"/>`)
    addRel(kind, file)
  }
  notes(spec.footnotes, 'w:footnotes', 'w:footnote', 'footnotes.xml', 'footnotes')
  notes(spec.endnotes, 'w:endnotes', 'w:endnote', 'endnotes.xml', 'endnotes')
  if (spec.comments) {
    const inner = Object.entries(spec.comments).map(([id, blocks]) =>
      `<w:comment w:id="${id}" w:author="Invented Reviewer" w:date="${DATE}" w:initials="IR">${writeBlocks(blocks, s)}</w:comment>`).join('')
    files.set('word/comments.xml', part('w:comments', inner))
    overrides.push(`<Override PartName="/word/comments.xml" ContentType="${ct('comments')}"/>`)
    addRel('comments', 'comments.xml')
  }
  if (spec.unusedHeader) {
    const file = `header${headerNo++}.xml`
    files.set(`word/${file}`, part('w:hdr', writeBlocks(spec.unusedHeader, s)))
    overrides.push(`<Override PartName="/word/${file}" ContentType="${ct('header')}"/>`)
    addRel('header', file)
  }
  files.set('word/styles.xml', part('w:styles',
    '<w:style w:type="paragraph" w:styleId="ListNumber"><w:name w:val="List Number"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>'))
  files.set('word/numbering.xml', part('w:numbering',
    '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'))
  files.set('word/settings.xml', part('w:settings', '<w:zoom w:percent="100"/>'))
  addRel('styles', 'styles.xml')
  addRel('numbering', 'numbering.xml')
  addRel('settings', 'settings.xml')
  overrides.push(`<Override PartName="/word/styles.xml" ContentType="${ct('styles')}"/>`,
    `<Override PartName="/word/numbering.xml" ContentType="${ct('numbering')}"/>`,
    `<Override PartName="/word/settings.xml" ContentType="${ct('settings')}"/>`)
  files.set('word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="${REL}">${rels.join('')}</Relationships>`)
  files.set('_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="${REL}"><Relationship Id="rId1" Type="${relType('document')}" Target="word/document.xml"/></Relationships>`)
  for (const [path, text] of Object.entries(spec.extra ?? {})) files.set(path, text)
  files.set('[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    `<Default Extension="xml" ContentType="application/xml"/>${overrides.join('')}</Types>`)
  const out = new Map<string, Uint8Array>()
  for (const [path, text] of files) out.set(path, encoder.encode(text))
  return out
}

// ---------------------------------------------------------------------------------------------------------------
// What Word changes when it opens and saves a file unchanged: a simulation, until files really saved by Word come
// from L1 (l1/word-fixtures). Nothing here changes a character of the text.

const decoder = new TextDecoder()

/** A small seeded random source, so every generated file is the same on every run. */
export const seeded = (seed: number): (() => number) => {
  let state = seed >>> 0 || 1
  return () => {
    state ^= state << 13; state >>>= 0
    state ^= state >>> 17
    state ^= state << 5; state >>>= 0
    return state / 0x100000000
  }
}

const RUN_WITH_TEXT = /<w:r>((?:<w:rPr>(?:(?!<\/w:rPr>).)*<\/w:rPr>)?)<w:t( xml:space="preserve")?>([^<]*)<\/w:t><\/w:r>/g

/** Splits a run's text in two at a space (never inside an entity), keeping its properties, as Word does when rsids differ. */
const splitRuns = (xml: string, random: () => number): string =>
  xml.replace(RUN_WITH_TEXT, (whole, props: string, _space: string | undefined, text: string) => {
    if (text.length < 8 || random() < 0.4) return whole
    const middle = text.indexOf(' ', Math.floor(text.length / 2))
    if (middle <= 0) return whole
    const a = text.slice(0, middle)
    const b = text.slice(middle)
    return `<w:r w:rsidR="00AB12CD">${props}<w:t xml:space="preserve">${a}</w:t></w:r>` +
      `<w:proofErr w:type="spellStart"/><w:r w:rsidRPr="00CD34EF">${props}<w:t xml:space="preserve">${b}</w:t></w:r><w:proofErr w:type="spellEnd"/>`
  })

/** Joins two neighbouring runs with the same properties into one, as Word did in the real file (107 text runs of the
 *  app's file became 98). */
const mergeRuns = (xml: string): string =>
  xml.replace(/<w:r>((?:<w:rPr>(?:(?!<\/w:rPr>).)*<\/w:rPr>)?)<w:t(?: xml:space="preserve")?>([^<]*)<\/w:t><\/w:r><w:r>\1<w:t(?: xml:space="preserve")?>([^<]*)<\/w:t><\/w:r>/g,
    (_whole, props: string, a: string, b: string) => `<w:r>${props}<w:t xml:space="preserve">${a}${b}</w:t></w:r>`)

/** A simple field written as a field of three marks, as Word wrote every w:fldSimple of the app's file, the
 *  instruction kept as it was. */
const unfoldSimpleFields = (xml: string): string =>
  xml.replace(/<w:fldSimple w:instr="([^"]*)">((?:(?!<\/w:fldSimple>).)*)<\/w:fldSimple>/g, (_whole, instr: string, inner: string) =>
    `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve">${instr.replace(/&quot;/g, '"')}</w:instrText></w:r>` +
    `<w:r><w:fldChar w:fldCharType="separate"/></w:r>${inner}<w:r><w:fldChar w:fldCharType="end"/></w:r>`)

/** Characters written another way without changing them: Word wrote the app's &apos; as a plain apostrophe. */
const respell = (xml: string): string =>
  xml.replace(/(<w:(?:t|delText|instrText)(?: xml:space="preserve")?>)([^<]*)(<\/w:)/g, (_whole, open: string, text: string, close: string) =>
    `${open}${text.replace(/&apos;/g, '\'').replace(/&quot;/g, '"')}${close}`)

/** Relationship ids numbered again, as Word did (the app's footer rId3 became rId6). */
const renumberIds = (files: Map<string, string>): void => {
  for (const [path, text] of files) {
    if (!/^word\/(document\.xml|_rels\/document\.xml\.rels)$/.test(path)) continue
    files.set(path, text.replace(/\b(r:id|Id)="rId(\d+)"/g, (_whole, attr: string, n: string) => `${attr}="rId${Number(n) + 20}"`))
  }
}

/** Table rows and cells stamped with Word's own properties, which hold no text. */
const stampTables = (xml: string): string =>
  xml.replace(/<w:tr>/g, '<w:tr w:rsidR="00AB12CD" w14:paraId="70ED1D30" w14:textId="77777777"><w:tblPrEx><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPrEx>')

const wrapSome = (xml: string, random: () => number): string => {
  let n = 0
  return xml.replace(/<w:r>(?:<w:rPr>(?:(?!<\/w:rPr>).)*<\/w:rPr>)?<w:t[^>]*>[^<]*<\/w:t><\/w:r>/g, (run) => {
    const pick = random()
    n += 1
    if (pick < 0.08) return `<w:smartTag w:uri="urn:invented:tags" w:element="place">${run}</w:smartTag>`
    if (pick < 0.14) return `<w:sdt><w:sdtPr><w:id w:val="${1000 + n}"/></w:sdtPr><w:sdtContent>${run}</w:sdtContent></w:sdt>`
    if (pick < 0.2) return `<w:bookmarkStart w:id="${n}" w:name="_Ref${n}"/>${run}<w:bookmarkEnd w:id="${n}"/>`
    if (pick < 0.24) return run.replace('<w:r>', '<w:r><w:lastRenderedPageBreak/>')
    return run
  })
}

const stampParagraphs = (xml: string): string => {
  let n = 0
  return xml.replace(/<w:p>/g, () => `<w:p w14:paraId="${(0x1a2b3c00 + n++).toString(16).toUpperCase()}" w14:textId="77777777" w:rsidR="00AB12CD" w:rsidRDefault="00AB12CD">`)
}

/** Header and footer files renamed the way Word renames them on saving, with the relationships and types kept right. */
const renameHeaders = (files: Map<string, string>): void => {
  const names = [...files.keys()].filter((path) => /^word\/(header|footer)\d+\.xml$/.test(path)).sort()
  const renamed = new Map<string, string>()
  names.forEach((path, at) => {
    const kind = path.includes('header') ? 'header' : 'footer'
    renamed.set(path, `word/${kind}${names.length + at + 1}.xml`)
  })
  for (const [from, to] of renamed) {
    const text = files.get(from)
    files.delete(from)
    if (text !== undefined) files.set(to, text)
  }
  for (const key of ['word/_rels/document.xml.rels', '[Content_Types].xml']) {
    let text = files.get(key)
    if (text === undefined) continue
    for (const [from, to] of renamed) text = text.split(from.slice(5)).join(`@@${to.slice(5)}@@`)
    files.set(key, text.replace(/@@/g, ''))
  }
}

const SEPARATORS = (root: string, tag: string): string =>
  `<${root} ${ROOT_NS}><${tag} w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></${tag}>` +
  `<${tag} w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></${tag}></${root}>`

/** Adds separator notes to an existing notes part, or a notes part holding only separators, as Word does. */
const addSeparators = (files: Map<string, string>, path: string, root: string, tag: string): void => {
  const text = files.get(path)
  if (text === undefined) {
    files.set(path, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n${SEPARATORS(root, tag)}`)
    const relsPath = 'word/_rels/document.xml.rels'
    const kind = root === 'w:footnotes' ? 'footnotes' : 'endnotes'
    files.set(relsPath, (files.get(relsPath) ?? '').replace('</Relationships>',
      `<Relationship Id="rId9${kind.length}" Type="${relType(kind)}" Target="${path.slice(5)}"/></Relationships>`))
    files.set('[Content_Types].xml', (files.get('[Content_Types].xml') ?? '').replace('</Types>',
      `<Override PartName="/${path}" ContentType="${ct(kind)}"/></Types>`))
    return
  }
  const open = text.indexOf('>', text.indexOf(`<${root} `)) + 1
  const seps = SEPARATORS(root, tag)
  const inner = seps.slice(seps.indexOf('>') + 1, seps.lastIndexOf(`</${root}>`))
  files.set(path, text.slice(0, open) + inner + text.slice(open))
}

/** The package as Word would save it unchanged: runs split with rsids, proofing marks, smart tags, content controls,
 *  bookmarks, rendered page breaks, paragraph ids, renamed header files, separator notes and extra settings parts. */
export const wordSave = (parts: PackageParts, seed = 7): Map<string, Uint8Array> => {
  const random = seeded(seed)
  const files = new Map<string, string>()
  for (const [path, bytes] of parts) if (bytes) files.set(path, decoder.decode(bytes))
  for (const [path, text] of files) {
    if (!/^word\/(document|header\d+|footer\d+|footnotes|endnotes|comments)\.xml$/.test(path)) continue
    files.set(path, stampTables(stampParagraphs(wrapSome(splitRuns(mergeRuns(respell(unfoldSimpleFields(text))), random), random))))
  }
  renameHeaders(files)
  renumberIds(files)
  addSeparators(files, 'word/footnotes.xml', 'w:footnotes', 'w:footnote')
  addSeparators(files, 'word/endnotes.xml', 'w:endnotes', 'w:endnote')
  files.set('word/webSettings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:webSettings ${ROOT_NS}><w:optimizeForBrowser/></w:webSettings>`)
  files.set('word/fontTable.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:fonts ${ROOT_NS}><w:font w:name="Times New Roman"><w:panose1 w:val="02020603050405020304"/></w:font></w:fonts>`)
  files.set('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Properties><Template>Normal.dotm</Template><TotalTime>0</TotalTime><Pages>1</Pages><Words>12</Words><Application>Invented Writer</Application></Properties>')
  files.set('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<cp:coreProperties xmlns:cp="urn:invented:core" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Invented Reviewer</dc:creator><dc:title>Invented title</dc:title></cp:coreProperties>')
  const out = new Map<string, Uint8Array>()
  for (const [path, text] of files) out.set(path, encoder.encode(text))
  return out
}

// ---------------------------------------------------------------------------------------------------------------
// Seeded edits. Each edit changes one place of one part and says where and what, so a test can ask that the
// comparison shows it. The words of an edit are new words that the paper does not hold elsewhere.

export type EditPlace = 'body' | 'table' | 'header' | 'footer' | 'footnote' | 'endnote' | 'comment' | 'box' |
  'tracked_insert' | 'tracked_delete' | 'field' | 'alternate' | 'hidden' | 'numbering' | 'hindi' | 'old_font' |
  'symbol' | 'math' | 'space' | 'quote'

export interface Edit {
  id: string
  place: EditPlace
  /** The edited description. */
  spec: DocSpec
  /** Words that must stand in an item of the comparison: on the file side ('added') or the draft side ('removed'). */
  expect: { side: 'draft' | 'file'; words: string; kind?: ItemKind }
}

const NEW_WORDS = ['Zorawar', 'Kelvani', 'Tamsipur', 'Quillon', 'Brahmvar', 'Ostrelia', 'Vintara', 'Maheswin',
  'Pelorum', 'Sundrak', 'Galvani', 'Rudrapal', 'Xenthe', 'Yamuvati', 'Kestrov', 'Lorimba']
const NEW_HINDI = ['ज़ोरावरपुर', 'केलवानी', 'तमसीपुर', 'ब्रह्मवर', 'विन्तारा', 'महेश्विन', 'सुन्द्रक', 'रुद्रपाल']
const NEW_SUMS = ['Rs. 7,43,219', '₹ 3,18,642', 'Rs. 91,07,355']
const NEW_DATES = ['17.11.2031', '29 February 2032', '03/08/2033']

/** A plain invented paper with every part: two sections with headers and footers, a table, notes, a text box
 *  (stored twice, as Word does), fields, numbering, Hindi and old-font text. */
export const fullPaper = (): DocSpec => ({
  sections: [
    {
      blocks: [
        para('IN THE COURT OF THE CIVIL JUDGE (SENIOR DIVISION), INVENTED NAGAR'),
        para('Original Suit No. 118 of 2030'),
        para('Harinder Pal Singh', { tab: true }, '…Plaintiff'),
        { runs: ['That the plaintiff is the owner of the house at 14 Lake Road, Devpura.', { note: 'foot', id: 1 }], numbered: true },
        { runs: ['That the defendant took a loan of Rs. 2,50,000 on 12.03.2030 and has not repaid it.'], numbered: true },
        { rows: [[[para('Date')], [para('Amount')]], [[para('12.03.2030')], [para('Rs. 2,50,000')]]] },
        para('The notice dated 5 April 2030 is at', { tab: true }, 'Annexure P-2.', { box: [para('Receipt No. 4471 of 5 April 2030')], fallback: 'same' }),
        para('यह कि वादी ने दिनांक 12.03.2030 को प्रतिवादी को ₹ 2,50,000 दिए।'),
        para({ t: 'ihfMr ds vkns\'k dh izfr', font: 'Kruti Dev 010' }),
      ],
      header: { default: [para('Harinder Pal Singh v. Karan Mehta')] },
      footer: { default: [para('Page ', { field: ' PAGE ', value: '1' }, ' of ', { field: ' NUMPAGES ', value: '3' })] },
    },
    {
      blocks: [
        para('PRAYER'),
        para('It is prayed that a decree for Rs. 2,50,000 with interest at 9% per annum be passed.', { note: 'end', id: 1 }),
        para('Place: Invented Nagar', { br: 'line' }, 'Date: 20.04.2030'),
        para('Advocate for the plaintiff', { sym: 'F0B7' }, { math: 'x+1' }),
      ],
      footer: { default: [para('Verified at Invented Nagar ', { field: ' DATE \\@ "d.M.yyyy" ', value: '2.1.2027' })] },
    },
  ],
  footnotes: { 1: [para('Sale deed dated 1 January 2020, registered at No. 88.')] },
  endnotes: { 1: [para('Interest from the date of the loan.')] },
})

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

type ParaPath = { get: (spec: DocSpec) => Para | undefined }

const bodyPara = (section: number, block: number): ParaPath => ({
  get: (spec) => { const b = spec.sections[section]?.blocks[block]; return b && !isTable(b) ? b : undefined },
})

/** Three hundred seeded edits over every part of fullPaper(), the same on every run. */
export const generateEdits = (count = 300, seed = 20270102): Edit[] => {
  const random = seeded(seed)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T
  const makers: ((n: number) => Edit)[] = [
    (n) => { const spec = fullPaper(); const w = pick(NEW_WORDS); const p = bodyPara(0, 3).get(spec); p?.runs.push(` ${w}`); return { id: `body-add-${n}`, place: 'body', spec, expect: { side: 'file', words: w } } },
    (n) => { const spec = fullPaper(); const p = bodyPara(0, 4).get(spec); if (p) p.runs = ['That the defendant took a loan of Rs. 2,50,000 and has not repaid it.']; return { id: `body-del-${n}`, place: 'body', spec, expect: { side: 'draft', words: '12.03.2030' } } },
    (n) => { const spec = fullPaper(); const sum = pick(NEW_SUMS); const t = spec.sections[0]?.blocks[5]; if (t && isTable(t)) t.rows[1]![1] = [para(sum)]; return { id: `table-${n}`, place: 'table', spec, expect: { side: 'file', words: sum } } },
    (n) => { const spec = fullPaper(); const w = pick(NEW_WORDS); spec.sections[0]!.header = { default: [para(`Harinder Pal Singh v. ${w}`)] }; return { id: `header-${n}`, place: 'header', spec, expect: { side: 'file', words: w } } },
    (n) => { const spec = fullPaper(); const w = pick(NEW_WORDS); spec.sections[1]!.footer = { default: [para(`Verified at ${w} `, { field: ' DATE \\@ "d.M.yyyy" ', value: '2.1.2027' })] }; return { id: `footer-${n}`, place: 'footer', spec, expect: { side: 'file', words: w } } },
    (n) => { const spec = fullPaper(); const d = pick(NEW_DATES); spec.footnotes = { 1: [para(`Sale deed dated ${d}, registered at No. 88.`)] }; return { id: `footnote-${n}`, place: 'footnote', spec, expect: { side: 'file', words: d } } },
    (n) => { const spec = fullPaper(); const w = pick(NEW_WORDS); spec.endnotes = { 1: [para(`Interest from the date of ${w}.`)] }; return { id: `endnote-${n}`, place: 'endnote', spec, expect: { side: 'file', words: w } } },
    (n) => { const spec = fullPaper(); const w = pick(NEW_WORDS); const p = bodyPara(1, 1).get(spec); if (p) p.runs = [{ comment: 0, runs: ['It is prayed'] }, ' that a decree for Rs. 2,50,000 with interest at 9% per annum be passed.', { note: 'end', id: 1 }]; spec.comments = { 0: [para(`Check with ${w}`)] }; return { id: `comment-${n}`, place: 'comment', spec, expect: { side: 'file', words: w } } },
    (n) => { const spec = fullPaper(); const w = pick(NEW_WORDS); const p = bodyPara(0, 6).get(spec); if (p) p.runs[3] = { box: [para(`Receipt No. 4471 of ${w}`)], fallback: 'same' }; return { id: `box-${n}`, place: 'box', spec, expect: { side: 'file', words: w } } },
    (n) => { const spec = fullPaper(); const w = pick(NEW_WORDS); bodyPara(1, 0).get(spec)?.runs.push({ t: ` ${w}`, ins: true }); return { id: `ins-${n}`, place: 'tracked_insert', spec, expect: { side: 'file', words: w } } },
    (n) => { const spec = fullPaper(); const p = bodyPara(1, 0).get(spec); if (p) p.runs = [{ t: 'PRAYER', del: true }]; return { id: `del-${n}`, place: 'tracked_delete', spec, expect: { side: 'file', words: 'PRAYER' } } },
    (n) => { const spec = fullPaper(); spec.sections[0]!.footer = { default: [para('Page ', { field: ' SECTIONPAGES ', value: '1' }, ' of ', { field: ' NUMPAGES ', value: '3' })] }; return { id: `field-${n}`, place: 'field', spec, expect: { side: 'file', words: 'SECTIONPAGES', kind: 'field_changed' } } },
    (n) => { const spec = fullPaper(); const w = pick(NEW_WORDS); const p = bodyPara(0, 6).get(spec); if (p) p.runs[3] = { box: [para(`Receipt No. 4471 of ${w}`)], fallback: [para(`Receipt No. 4471 of ${w}`)] }; return { id: `alt-${n}`, place: 'alternate', spec, expect: { side: 'file', words: w } } },
    (n) => { const spec = fullPaper(); const w = pick(NEW_WORDS); bodyPara(1, 2).get(spec)?.runs.push({ t: ` ${w}`, hidden: true }); return { id: `hidden-${n}`, place: 'hidden', spec, expect: { side: 'file', words: w } } },
    (n) => { const spec = fullPaper(); const p = bodyPara(0, 4).get(spec); if (p) p.numbered = false; return { id: `numbering-${n}`, place: 'numbering', spec, expect: { side: 'draft', words: '', kind: 'number_removed' } } },
    (n) => { const spec = fullPaper(); const w = pick(NEW_HINDI); const p = bodyPara(0, 7).get(spec); if (p) p.runs = [`यह कि वादी ने दिनांक 12.03.2030 को ${w} को ₹ 2,50,000 दिए।`]; return { id: `hindi-${n}`, place: 'hindi', spec, expect: { side: 'file', words: w } } },
    (n) => { const spec = fullPaper(); const p = bodyPara(0, 8).get(spec); if (p) p.runs = [{ t: 'ihfMr ds vkns\'k dh nwljh izfr', font: 'Kruti Dev 010' }]; return { id: `oldfont-${n}`, place: 'old_font', spec, expect: { side: 'file', words: 'nwljh' } } },
    (n) => { const spec = fullPaper(); const p = bodyPara(1, 3).get(spec); if (p) p.runs = ['Advocate for the plaintiff', { sym: 'F0A8' }, { math: 'x+1' }]; return { id: `symbol-${n}`, place: 'symbol', spec, expect: { side: 'file', words: '\uf0a8' } } },
    (n) => { const spec = fullPaper(); const p = bodyPara(1, 3).get(spec); if (p) p.runs = ['Advocate for the plaintiff', { sym: 'F0B7' }, { math: 'x+2' }]; return { id: `math-${n}`, place: 'math', spec, expect: { side: 'file', words: 'x+2' } } },
    (n) => { const spec = fullPaper(); const p = bodyPara(0, 1).get(spec); if (p) p.runs = ['Original Suit No.  118 of 2030']; return { id: `space-${n}`, place: 'space', spec, expect: { side: 'file', words: '  ' } } },
    (n) => { const spec = fullPaper(); const p = bodyPara(1, 1).get(spec); if (p) p.runs = ['It is prayed that a decree for Rs. 2,50,000 with interest at 9% per annum be passed.', { note: 'end', id: 1 }, ' “Costs”'] ; return { id: `quote-${n}`, place: 'quote', spec, expect: { side: 'file', words: '“Costs”' } } },
  ]
  const edits: Edit[] = []
  for (let n = 0; n < count; n += 1) edits.push((makers[n % makers.length] as (k: number) => Edit)(n))
  return edits.map((edit) => ({ ...edit, spec: clone(edit.spec) }))
}
