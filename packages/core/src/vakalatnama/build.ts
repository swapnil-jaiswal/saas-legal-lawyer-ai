// The vakalatnama paper: one page from the client to the advocate, built from the open draft's own cause title, the
// party register and the advocate's typed fields. Pure: the clock, the ids and the cause title part arrive as parameters.
import type { EmphasisUse } from '../courtFormat'
import { causeTitleContextFor, definitionFor } from '../buildDocument'
import type { CaseDocument, DocBlock, DocParagraph, DocRun, DocSection, ExportWarning } from '../document'
import type { Party } from '../matter'
import { applyNumeralScript } from '../devanagari'
import { draftNumerals } from '../draftLanguage'
import { hindiSideLabel, printLanguageOf, sameEnglishLabel } from '../hindiPrint'
import { BLANK_DETAIL, partyLabel } from '../parts'
import { formatPaperDate, paperChoicesOf, paperTemplate } from '../paperChoices'
import type { BuildVakalatnamaFn } from './contract'
import { vakalatnamaClients } from './fields'
import { VAKALATNAMA_HINDI_SIDES, VAKALATNAMA_WORDING } from './wording'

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

  const definition = definitionFor(build.document)
  // A party whose role the advocate has not chosen is no party to print until the role is chosen.
  const printable = m.parties.some((p) => p.roleChosen === false)
    ? { ...m, parties: m.parties.filter((p) => p.roleChosen !== false) } : m

  // Section 1 is the cause title, built by the same part the draft's own file uses, with the type's own side labels
  // and court lines the way buildDocument gives them. The vakalatnama uses one role word throughout: the paper's
  // own definition word in the cause title and in the appointing sentence, in English and in Hindi.
  const ownLabels = definition === null ? undefined : causeTitleContextFor(definition, printable)
  const causeRoleLabel = (r: 'petitioner' | 'respondent' | 'proforma_respondent'): string => {
    const key = r === 'proforma_respondent' ? 'proforma' : r
    const raw = definition?.parties.find((s) => s.role === r)?.label
      ?? (r === 'petitioner' ? 'Petitioner' : r === 'respondent' ? 'Respondent' : 'Proforma respondent')
    if (hindi) return `\u2026${VAKALATNAMA_HINDI_SIDES[raw] ?? hindiSideLabel(r, raw)}(गण)`
    if (definition?.family === 'notice' || definition?.family === 'appeal') return ownLabels?.partyLabels?.[key] ?? raw
    if (sameEnglishLabel(raw, 'Applicant')) return '\u2026Applicant(s)'
    if (sameEnglishLabel(raw, 'Opposite party')) return '\u2026Opposite party'
    return raw
  }
  const causePartyLabels = definition === null ? undefined : {
    petitioner: causeRoleLabel('petitioner'),
    respondent: causeRoleLabel('respondent'),
    ...(definition.parties.some((s) => s.role === 'proforma_respondent') || definition.family === 'appeal'
      ? { proforma: causeRoleLabel('proforma_respondent') } : {}),
  }
  const causeTitle = part('cause_title', { matter: printable, template: t, labels: build.labels, values: build.values,
    ...ownLabels,
    ...(causePartyLabels === undefined ? {} : { partyLabels: causePartyLabels }) }, newId)
  const causeSection: DocSection = { id: newId(), sectionId: null, part: 'cause_title', startOnNewPage: false, blocks: causeTitle.blocks }

  const chosen = vakalatnamaClients(m).filter((p) => fields.clients.includes(p.id))
  const signatory = fields.signatory.trim()
  const described = (p: Party): string => [p.name, p.parentage ?? '', p.address ?? '']
    .map((s) => s.trim()).filter((s) => s !== '').join(', ')
  // The one client the signatory signs for, when that client is ticked. The signatory is printed for that client only.
  const signer = signatory === '' ? undefined : chosen.find((p) => p.id === fields.signatoryFor)
  const signedThrough = (text: string): string => fill(W.through, { who: text, signatory })
  const listed = chosen.map((p, at) => {
    const text = chosen.length > 1 ? `(${numeral(at + 1)}) ${described(p)}` : described(p)
    return p.id === signer?.id ? signedThrough(text) : text
  })
  const clientsText = chosen.length === 0 ? BLANK_DETAIL : joinList(listed, W.and)

  // Each group of the clients names its own side: petitioner(s), respondent(s), proforma respondent(s), then the
  // person(s) to be added. The side uses the paper's own definition word, or the petition's word with its plural.
  const namedSide = (r: 'petitioner' | 'respondent' | 'proforma_respondent'): string | undefined => {
    const named = definition?.parties.find((s) => s.role === r)?.label
    const usual = r === 'petitioner' ? 'Petitioner' : r === 'respondent' ? 'Respondent' : 'Proforma respondent'
    return named === undefined || sameEnglishLabel(named, usual) ? undefined : named
  }
  const groupOf = (r: 'petitioner' | 'respondent' | 'proforma_respondent' | 'added'): Party[] => chosen.filter((p) =>
    (r === 'added' ? p.role === 'other_person' : p.role === r))
  // The type's own English label in the sentence: the word the English paper prints, plural for more than one.
  const ownEnglish = (label: string, n: number): string => {
    const word = stripLead(label).toLowerCase()
    return n === 1 ? word : word.endsWith('y') ? `${word.slice(0, -1)}ies` : `${word}s`
  }
  const hindiSide = (r: 'petitioner' | 'respondent' | 'proforma_respondent', n: number, label?: string): string => {
    const word = (label === undefined ? undefined : VAKALATNAMA_HINDI_SIDES[label]) ?? hindiSideLabel(r, label)
    return stripLead(partyLabel(word.includes('(') ? word : `${word}(गण)`, n))
  }
  const sideText = (): string => joinList((['petitioner', 'respondent', 'proforma_respondent', 'added'] as const).flatMap((r) => {
    const n = groupOf(r).length
    if (n === 0) return []
    if (r === 'added') return [n > 1 ? W.joiningMany : W.joiningOne]
    if (hindi) return [hindiSide(r, n, namedSide(r))]
    const defined = namedSide(r)
    if (defined !== undefined) return [`the ${ownEnglish(defined, n)}`]
    const usual = r === 'petitioner' ? 'petitioner(s)' : r === 'respondent' ? 'respondent(s)' : 'proforma respondent(s)'
    return [`the ${partyLabel(usual, n)}`]
  }), W.and)

  const advocateList = fields.advocates.split('\n').map((s) => s.trim()).filter((s) => s !== '')
  const advocates = advocateList.length === 0 ? BLANK_DETAIL : joinList(advocateList, W.and)
  // With no client ticked the side prints as a blank too, so the sentence still names a side to fill in.
  const side = sideText()
  const sentence = definition?.family === 'notice'
    ? (chosen.length > 1 ? W.appointNoticeMany : W.appointNoticeOne)
    : (chosen.length > 1 ? W.appointMany : W.appointOne)
  const appoint = fill(sentence, { who: clientsText, side: side === '' ? BLANK_DETAIL : side, advocates })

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
  // The client the signatory signs for has the signatory on that line too, so the hand and the office match.
  const signers = chosen.length === 0 ? [BLANK_DETAIL]
    : chosen.map((p) => (p.id === signer?.id ? signedThrough(p.name.trim()) : p.name.trim()))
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
