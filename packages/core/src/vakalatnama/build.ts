// The vakalatnama paper: one page from the client to the advocate, built from the open draft's own cause title, the
// party register and the advocate's typed fields. Pure: the clock, the ids and the cause title part arrive as parameters.
import type { EmphasisUse } from '../courtFormat'
import { definitionFor } from '../buildDocument'
import type { CaseDocument, DocBlock, DocParagraph, DocRun, DocSection, ExportWarning } from '../document'
import type { Party } from '../matter'
import { applyNumeralScript } from '../devanagari'
import { draftNumerals } from '../draftLanguage'
import { hindiPartyLabel, hindiProformaLabel, printLanguageOf, sameEnglishLabel } from '../hindiPrint'
import { BLANK_DETAIL, partyLabel } from '../parts'
import { realParties } from '../hiddenWords'
import { formatPaperDate, paperChoicesOf, paperTemplate } from '../paperChoices'
import type { BuildVakalatnamaFn } from './contract'
import { causeTitleContextFor, type CauseTitleContext } from '../causeTitleContext'
import { isMinor, vakalatnamaClients } from './fields'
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

  // Section 1 is the cause title, built by the same part the draft's own file uses, with the same court line, suit
  // number and side labels as the draft's own cause title. A party whose role the advocate has not chosen is no
  // party to print until the role is chosen. In Hindi, each side prints its own Hindi word in the cause title and in
  // the appointing sentence, so the paper uses one word throughout, never an English label.
  const printable = m.parties.some((p) => p.roleChosen === false)
    ? { ...m, parties: m.parties.filter((p) => p.roleChosen !== false) } : m
  const definition = definitionFor(build.document)
  const ownContext: CauseTitleContext = definition === null ? {} : causeTitleContextFor(definition, printable)
  const sideKey = (r: 'petitioner' | 'respondent' | 'proforma_respondent'): 'petitioner' | 'respondent' | 'proforma' =>
    (r === 'proforma_respondent' ? 'proforma' : r)
  // The side labels of the draft's own cause title, read by the same rule the cause-title part uses (parts.ts), so
  // the vakalatnama prints the very words of the draft in its caption and in the appointing sentence. A label absent
  // from the catalogue stays as the draft prints it.
  const templateSide = (r: 'petitioner' | 'respondent' | 'proforma'): string => {
    const c = t.causeTitle
    if (c.partyLayout !== undefined) {
      return r === 'petitioner' ? c.partyLayout.petitionerSide
        : r === 'respondent' ? c.partyLayout.respondentSide : c.partyLayout.proformaSide
    }
    return r === 'petitioner' ? c.petitionerLabel : r === 'respondent' ? c.respondentLabel : c.proformaLabel
  }
  const givenSide = (r: 'petitioner' | 'respondent' | 'proforma_respondent'): string | undefined =>
    ownContext.partyLabels?.[sideKey(r)]
  const englishSide = (r: 'petitioner' | 'respondent' | 'proforma_respondent'): string => {
    const fallback = templateSide(sideKey(r))
    const given = givenSide(r)
    if (given === undefined) return fallback
    return fallback === '' || !sameEnglishLabel(given, fallback) ? given : fallback
  }
  const ROLES = ['petitioner', 'respondent', 'proforma_respondent'] as const
  const presentRoles = ROLES.filter((r) => printable.parties.some((p) => p.role === r && p.name.trim() !== ''))
  const languageRoles = ownContext.partyLabels !== undefined
    ? ROLES.filter((r) => givenSide(r) !== undefined) : presentRoles
  const hindiSides = new Map<string, string | null>()
  if (hindi) for (const r of languageRoles) hindiSides.set(r, hindiPartyLabel(englishSide(r), build.hindiLines === true))
  const sidesHindi = hindi && languageRoles.length > 0
    && languageRoles.every((r) => (hindiSides.get(r) ?? null) !== null)
  const ownLabel = (r: 'petitioner' | 'respondent' | 'proforma_respondent'): string => {
    // A notice offers no vakalatnama: its side words are the paper's own Sender and Addressee labels, read by the
    // same rule the cause-title part uses, and fall back to the role's own words as before when the table has none.
    if (hindi && definition?.family === 'notice') {
      const given = givenSide(r)
      const own = given === undefined ? null : hindiPartyLabel(given, build.hindiLines === true)
      if (own !== null) return own
      return hindiPartyLabel(templateSide(sideKey(r)), build.hindiLines === true) ?? templateSide(sideKey(r))
    }
    if (sidesHindi) {
      // With the switch on the proforma side follows the word of the respondent side of the same paper (प्रपत्र
      // प्रत्यर्थी), as the cause-title part names it, so the caption and the appointing sentence use one word.
      if (r === 'proforma_respondent' && build.hindiLines === true) {
        const proforma = hindiProformaLabel(englishSide(r), ownLabel('respondent'))
        if (proforma !== null) return proforma
      }
      const held = hindiSides.get(r)
      if (held !== undefined) return held as string
      return hindiPartyLabel(englishSide(r), build.hindiLines === true) ?? englishSide(r)
    }
    const given = givenSide(r)
    if (hindi && given !== undefined) return given
    return englishSide(r)
  }
  const titleContext: CauseTitleContext = hindi && definition?.family === 'notice'
    ? { ...ownContext, partyLabels: {
      petitioner: ownLabel('petitioner'), respondent: ownLabel('respondent'),
      ...(givenSide('proforma_respondent') === undefined ? {} : { proforma: ownLabel('proforma_respondent') }),
    } }
    : ownContext
  const causeTitle = part('cause_title', { matter: printable, template: t, labels: build.labels, values: build.values,
    document: build.document, hindiLines: build.hindiLines === true, ...titleContext }, newId)
  const causeSection: DocSection = { id: newId(), sectionId: null, part: 'cause_title', startOnNewPage: false, blocks: causeTitle.blocks }

  const chosen = vakalatnamaClients(m).filter((p) => fields.clients.includes(p.id))
  const signatory = fields.signatory.trim()
  const described = (p: Party): string => [p.name, p.parentage ?? '', p.address ?? '']
    .map((s) => s.trim()).filter((s) => s !== '').join(', ')
  // The one client the signatory signs for, when that client is ticked. The signatory is printed for that client only.
  // A minor with nobody typed to sign is named through a blank, here and on the signing line.
  const signer = signatory === '' ? undefined : chosen.find((p) => p.id === fields.signatoryFor)
  const signedThrough = (text: string): string => fill(W.through, { who: text, signatory })
  const listed = chosen.map((p, at) => {
    const text = chosen.length > 1 ? `(${numeral(at + 1)}) ${described(p)}` : described(p)
    if (p.id === signer?.id) return signedThrough(text)
    return isMinor(p, build.now) ? fill(W.through, { who: text, signatory: BLANK_DETAIL }) : text
  })
  const clientsText = chosen.length === 0 ? BLANK_DETAIL : joinList(listed, W.and)

  // Each group of the clients names its own side: petitioner(s), respondent(s), proforma respondent(s), then the
  // person(s) to be added. The side is named as the cause title above names it: by the title's own label where it
  // has one that differs from the petition's, else by the petition's word, which keeps the plural the template gives.
  const namedSide = (r: 'petitioner' | 'respondent' | 'proforma_respondent'): string | undefined => {
    const named = ownLabel(r).replace(/\s*\([^)]*\)\s*$/, '')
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
  const hindiSide = (r: 'petitioner' | 'respondent' | 'proforma_respondent', n: number): string => {
    // The cause title's leading ellipsis and plural bracket are not part of the word in a sentence.
    const word = stripLead(ownLabel(r)).replace(/\s*\([^)]*\)\s*$/, '').trim()
    if (word === '') return ''
    if (n === 1) return word
    return /[\u0900-\u097F]/.test(word) ? `${word}गण` : ownEnglish(word, n)
  }
  const addedRegistered = realParties(printable.parties)
    .filter((p) => p.role === 'other_person' && p.name.trim() !== '').length
  const sideText = (): string => joinList((['petitioner', 'respondent', 'proforma_respondent', 'added'] as const).flatMap((r) => {
    const n = groupOf(r).length
    if (n === 0) return []
    if (r === 'added') return [addedRegistered > 1 ? W.joiningMany : W.joiningOne]
    if (hindi) return [hindiSide(r, n)]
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
  // The client the signatory signs for has the signatory on that line too, so the hand and the office match. A minor
  // with no signatory prints "through" and a blank, never the minor alone.
  const signers = chosen.length === 0 ? [BLANK_DETAIL]
    : chosen.map((p) => (p.id === signer?.id ? signedThrough(p.name.trim())
      : isMinor(p, build.now) ? fill(W.through, { who: p.name.trim(), signatory: BLANK_DETAIL }) : p.name.trim()))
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
