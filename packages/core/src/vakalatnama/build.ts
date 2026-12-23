// The vakalatnama paper: one page from the client to the advocate, built from the open draft's own cause title, the
// party register and the advocate's typed fields. Pure: the clock, the ids and the cause title part arrive as parameters.
import type { EmphasisUse } from '../courtFormat'
import { definitionFor } from '../buildDocument'
import type { CaseDocument, DocBlock, DocParagraph, DocRun, DocSection, ExportWarning } from '../document'
import type { Party } from '../matter'
import { applyNumeralScript } from '../devanagari'
import { draftNumerals } from '../draftLanguage'
import { hindiPartyLabel, hindiRoleLabel, printLanguageOf, sameEnglishLabel } from '../hindiPrint'
import { BLANK_DETAIL, partyLabel } from '../parts'
import { formatPaperDate, paperChoicesOf, paperTemplate } from '../paperChoices'
import type { BuildVakalatnamaFn } from './contract'
import { vakalatnamaClients } from './fields'
import { VAKALATNAMA_WORDING } from './wording'

const SIGN_LINE = '_'.repeat(20)
const stripLead = (label: string): string => label.replace(/^[\s.\u2026]+/, '')

// {name} tokens are filled once: a value that holds braces is printed as typed, never filled again.
const fill = (template: string, values: Readonly<Record<string, string>>): string =>
  template.replace(/\{(\w+)\}/g, (token: string, name: string) => values[name] ?? token)

const joinList = (items: readonly string[], and: string): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')}${and}${items.at(-1) ?? ''}`

export const buildVakalatnama: BuildVakalatnamaFn = (build, fields, part) => {
  const m = build.matter
  const lang = printLanguageOf(m)
  const hindi = lang === 'hi'
  const W = VAKALATNAMA_WORDING[lang]
  const numerals = draftNumerals(m)
  const t = paperTemplate(build.template, paperChoicesOf(m))
  const newId = build.newId

  const run = (text: string, use: EmphasisUse | null): DocRun => ({
    text,
    use,
    bold: use !== null && t.emphasis.bold.includes(use),
    italic: use !== null && t.emphasis.italic.includes(use),
  })
  const paragraph = (text: string, opts: { label?: string; heading?: boolean; keep?: boolean } = {}): DocParagraph => ({
    kind: opts.heading === true ? 'heading' : 'paragraph',
    id: newId(),
    label: opts.label ?? null,
    runs: [run(text, opts.heading === true ? 'heading' : null)],
    align: opts.heading === true ? t.headings.align : t.body.alignment,
    keepWithNext: opts.keep === true || opts.heading === true,
    bookmark: null,
  })
  const numeral = (n: number): string => applyNumeralScript(String(n), numerals)

  // Section 1 is the cause title, built by the same part the draft's own file uses.
  const causeTitle = part('cause_title', { matter: m, template: t, labels: build.labels, values: build.values }, newId)
  const causeSection: DocSection = { id: newId(), sectionId: null, part: 'cause_title', startOnNewPage: false, blocks: causeTitle.blocks }

  const chosen = vakalatnamaClients(m).filter((p) => fields.clients.includes(p.id))
  const count = Math.max(chosen.length, 1)
  const described = (p: Party): string => [p.name, p.parentage ?? '', p.address ?? '']
    .map((s) => s.trim()).filter((s) => s !== '').join(', ')
  const listed = chosen.length > 1
    ? chosen.map((p, at) => `(${numeral(at + 1)}) ${described(p)}`) : chosen.map(described)
  const clientsText = chosen.length === 0 ? BLANK_DETAIL : joinList(listed, W.and)
  const signatory = fields.signatory.trim()
  const who = signatory === '' ? clientsText : fill(W.through, { who: clientsText, signatory })

  // The side the clients stand on: one side, or both (the parties). A person to be added is on neither side yet.
  const joining = chosen.length > 0 && chosen.every((p) => p.role === 'other_person')
  const roles = new Set(chosen.map((p) => (p.role === 'petitioner' ? 'petitioner' : 'respondent')))
  const side: 'petitioner' | 'respondent' | 'parties' = roles.size > 1 ? 'parties'
    : roles.has('respondent') ? 'respondent' : 'petitioner'
  const role: 'petitioner' | 'respondent' = side === 'respondent' ? 'respondent' : 'petitioner'
  // A document type names its sides in its own words only when they differ from the petition's: "Petitioner" on a
  // petition keeps the plural the template gives.
  const namedSide = (r: 'petitioner' | 'respondent'): string | undefined => {
    const named = definitionFor(build.document)?.parties.find((s) => s.role === r)?.label
    return named === undefined || sameEnglishLabel(named, r === 'petitioner' ? 'Petitioner' : 'Respondent')
      ? undefined : named
  }
  const definedSide = namedSide(role)
  const sideCount = (r: 'petitioner' | 'respondent'): number =>
    chosen.filter((p) => (p.role === 'petitioner') === (r === 'petitioner')).length
  const hindiSide = (r: 'petitioner' | 'respondent', n: number, label?: string): string => {
    const word = (label === undefined ? null : hindiPartyLabel(label)) ?? hindiRoleLabel(r) ?? r
    return partyLabel(word.includes('(') ? word : `${word}(गण)`, n)
  }
  const sideText = (): string => {
    if (joining) return count > 1 ? W.joiningMany : W.joiningOne
    if (hindi) {
      return side === 'parties'
        ? (['petitioner', 'respondent'] as const).map((r) => hindiSide(r, sideCount(r), namedSide(r))).join(W.and)
        : hindiSide(role, count, definedSide)
    }
    if (side === 'parties') return 'the parties'
    if (definedSide !== undefined) {
      // A definition's own word carries no plural mark: "appellants", "opposite parties".
      const word = stripLead(definedSide).toLowerCase()
      return `the ${count === 1 ? word : word.endsWith('y') ? `${word.slice(0, -1)}ies` : `${word}s`}`
    }
    return `the ${partyLabel(role === 'petitioner' ? 'petitioner(s)' : 'respondent(s)', count)}`
  }

  const advocateList = fields.advocates.split('\n').map((s) => s.trim()).filter((s) => s !== '')
  const advocates = advocateList.length === 0 ? BLANK_DETAIL : joinList(advocateList, W.and)
  const appoint = fill(chosen.length > 1 ? W.appointMany : W.appointOne,
    { who, side: sideText(), advocates })

  const place = fields.place.trim() === '' ? BLANK_DETAIL : fields.place.trim()
  const date = fields.date.trim() === '' ? BLANK_DETAIL
    : formatPaperDate(fields.date.trim(), paperChoicesOf(m).dateStyle ?? 'dmy_words', lang, numerals)
  const powers = [...W.powers, ...(fields.settle ? [W.settle] : []), ...(fields.money ? [W.money] : [])]

  const blocks: DocBlock[] = [
    paragraph(W.heading, { heading: true }),
    paragraph(appoint),
    ...powers.map((text, at) => paragraph(text, { label: `${numeral(at + 1)}.` })),
    paragraph(chosen.length > 1 ? W.closingMany : W.closingOne),
    paragraph(fill(W.signedAt, { place, date })),
  ]
  // A client who signs gets a line and the name under it; with no client named, one blank line to fill in by hand.
  const signers = chosen.length === 0 ? [BLANK_DETAIL] : chosen.map((p) => p.name.trim())
  // One client that signs through a person: the line names both, so the hand and the office match.
  if (chosen.length === 1 && signatory !== '') signers[0] = fill(W.through, { who: signers[0] ?? '', signatory })
  for (const name of signers) {
    blocks.push(paragraph(`${W.clientSigns}: ${SIGN_LINE}`, { keep: true }), paragraph(name))
  }
  if (fields.witness) blocks.push(paragraph(`${W.witness}: ${SIGN_LINE}`, { keep: true }))
  blocks.push(paragraph(W.accepted, { heading: true }))
  for (const name of advocateList.length === 0 ? [BLANK_DETAIL] : advocateList) {
    blocks.push(paragraph(`${W.advocateSigns}: ${SIGN_LINE}`, { keep: true }), paragraph(name))
  }
  blocks.push(paragraph(`${W.address}: ${fields.address.trim() === '' ? BLANK_DETAIL : fields.address.trim()}`))
  blocks.push(paragraph(`${W.mobile}: ${fields.mobile.trim() === '' ? BLANK_DETAIL : fields.mobile.trim()}`))
  if (fields.email.trim() !== '') blocks.push(paragraph(`${W.email}: ${fields.email.trim()}`))

  const bodySection: DocSection = { id: newId(), sectionId: null, part: null, startOnNewPage: false, blocks }

  const warnings: ExportWarning[] = [...causeTitle.warnings]
  if (build.usedFallback) warnings.push({ code: 'template_fallback', detail: null })
  if (build.unconfirmed.length > 0) warnings.push({ code: 'template_unconfirmed', detail: null })

  const doc: CaseDocument = {
    kind: 'case-document',
    version: 1,
    document: build.document,
    title: W.heading,
    templateId: t.id,
    templateRevision: t.revision,
    paperSize: build.paperSize,
    sections: [causeSection, bodySection],
    bookmarks: [],
    warnings,
    builtAt: build.now,
    ...(build.margins === undefined ? {} : { margins: build.margins }),
  }
  return doc
}
