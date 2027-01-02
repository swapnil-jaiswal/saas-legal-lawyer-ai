// The section catalogue and the unmasked prompt data for one drafting request.
// Pure data and pure functions: no I/O, no clock, no id generation. Section numbering, annexure labels and the
// paper choice come only from CourtTemplate, so nothing here names a style, a label pattern or a layout value.
import type {
  Basis, DocumentId, MatterBodyV1, Paragraph, Party, PromptMatter, PromptSection, SectionDraft, SectionId, SectionRevision, SectionSpec,
} from './matter'
import type { DraftSectionRequest, PromptAuthority, ReviseSectionRequest } from './api'
import type { NumberingGroup } from './numbering'
import type { CourtTemplate } from './template'
import type { AppendRevisionFn, BuildSectionRequestFn, NumberingInputFn, ToPromptMatterFn } from './signatures'
import { V1_DEFINITIONS } from './doctypes/v1'
import { docAnswerLines, provisionWithoutBlank } from './docAnswers'
import { advocateRowsFor } from './appRowTitles'
import { FILED_UNDER_KEY } from './filedUnder'
import { isNewPaperLayout } from './paperLayout'
import { catalogueOf, swornSectionsOf } from './doctypeRegistry'
import { HIDDEN_WORD_DESCRIPTION, isHiddenWord } from './hiddenWords'
import { hasVisibleText } from './visibleText'
import { buildMaskMapFromParties, compareForm } from './masking'
import { paragraphPrints } from './paragraphPrints'
import { chronologyHoldsSomething } from './printedTexts'
import { printedLabelOf } from './paragraphLabels'
import { indiaDay } from './indiaTime'
import { contextLang, resolveContextText, type PrintedLabelSource } from './contextRefs'
import { draftNumerals } from './draftLanguage'
import { COURT_TEMPLATES, DEFAULT_TEMPLATE } from './template'
import { basisOf } from './oneBasis'
import { hindiFixedLine } from './hindiFixedLines'
import { sectionAsksBasisIn } from './buildDocument'

// matter.ts keeps at most 20 revisions per section.
export const MAX_REVISIONS = 20

// What each section needs, what it may see and who writes it. Order here is document order, and numberingInput
// follows it so a shared numbering group lists its sections in reading order. The rows are the version 1 definitions
// themselves, so the catalogue and the definitions can never drift apart.
export const SECTION_CATALOGUE: readonly SectionSpec[] = catalogueOf(V1_DEFINITIONS)

const specOf = (sectionId: SectionId): SectionSpec | undefined => SECTION_CATALOGUE.find((s) => s.id === sectionId)

// The revision a section is working from, or null while it has no draft. It never falls back to an older text
// silently: currentRev is the source of truth and a draft always carries it. A stored section may hold two
// revisions with the same number (older matters did); the later one in the list is the newer text, so it wins.
// One rule for every reader of a draft: consistency.ts and matterOps.ts take it from here.
export const revisionInForce = (draft: SectionDraft | undefined): SectionRevision | null => {
  if (!draft) return null
  for (let index = draft.revisions.length - 1; index >= 0; index -= 1) {
    const revision = draft.revisions[index]
    if (revision && revision.rev === draft.currentRev) return revision
  }
  return null
}

const currentRevision = (m: MatterBodyV1, sectionId: SectionId): SectionRevision | null =>
  revisionInForce(m.sections[sectionId])

// The next number is one above the highest stored one, never above the selected one, so a new text always shows.
const nextRev = (existing: SectionDraft | undefined): number =>
  (existing?.revisions ?? []).reduce((highest, revision) => Math.max(highest, revision.rev), 0) + 1

// A paragraph as the model sees it: real names, with masking applied later by the outgoing body builder.
const toPromptParagraph = (m: MatterBodyV1, p: Paragraph): PromptSection['paragraphs'][number] =>
  ({ id: p.id, text: p.text, factIds: [...p.factIds], basis: basisOf(m, p) })

const toPromptSection = (m: MatterBodyV1, sectionId: SectionId, rev: SectionRevision): PromptSection =>
  ({ sectionId, paragraphs: rev.paragraphs.map((p) => toPromptParagraph(m, p)) })

// The facts a request carries: only those the advocate confirmed. A fact still proposed is left out, and the one
// count of what a request leaves out is read from this same selection (factsLeftOut), never counted a second way.
// A row with no visible text holds nothing: it prints nothing, is not sent and is not counted as left out.
const confirmedFactsOf = (m: MatterBodyV1): MatterBodyV1['facts'] =>
  m.facts.filter((f) => f.status === 'confirmed' && hasVisibleText(f.text))

/** How many facts in the matter a request leaves out, read from the same selection that builds the request. */
export const factsLeftOut = (m: MatterBodyV1): number =>
  m.facts.filter((f) => hasVisibleText(f.text)).length - confirmedFactsOf(m).length

// The label the filed-under question carries in every definition, for an older answer stored by its words.
const FILED_UNDER_PROMPT_LABEL = 'Filed under (section, order or rule, and the Act)'

// A provision holding a standalone underscore run ("Rule __") is no answer: never sent to the model.
const holdsBlankProvision = (answer: string): boolean =>
  answer.trim() !== '' && provisionWithoutBlank(answer) === ''
// The number the mask map gives a token: [[PARTY_<n>]] is n.
const registerNumberOf = (token: string): number => {
  const digits = /PARTY_(\d+)/.exec(token)?.[1]
  return digits === undefined ? Number.MAX_SAFE_INTEGER : Number(digits)
}

// The register order the mask map numbers parties in: real parties first, hidden words after, each by order and id.
const registerOrder = (parties: readonly Party[]): Party[] =>
  [...parties].sort((a, b) => (a.hidden === true ? 1 : 0) - (b.hidden === true ? 1 : 0)
    || a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

// The numbers the mask map assigns to the hidden-word rows, in the same register order the map walks them. Each row is
// matched to its own place in the map's hidden entries, never by comparing the words it holds.
const hiddenNumbers = (parties: readonly Party[], map: ReturnType<typeof buildMaskMapFromParties>): Map<Party, number> => {
  const numbers = new Map<Party, number>()
  const hiddenEntries = map.entries.filter((entry) => entry.hidden === true)
  const hiddenParties = registerOrder(parties).filter((party) => party.hidden === true)
  const guardHeld = hiddenParties.some((party) => (party as Party & { guard?: true }).guard === true)
  const seen = new Set(map.entries.filter((entry) => entry.hidden !== true).map((entry) => compareForm(entry.original)))
  const hiddenHeld = new Set<string>()
  let cursor = 0
  for (const party of hiddenParties) {
    const guard = (party as Party & { guard?: true }).guard === true
    for (const raw of [party.name, ...(party.aliases ?? [])]) {
      if (guardHeld) {
        const original = (raw ?? '').trim()
        const key = original === '' ? '' : compareForm(original)
        if (key === '' || hiddenHeld.has(original) || (!guard && seen.has(key))) continue
        hiddenHeld.add(original)
      } else {
        const key = compareForm(raw ?? '')
        if (key === '' || seen.has(key)) continue
        seen.add(key)
      }
      const entry = hiddenEntries[cursor]
      if (entry === undefined) break
      cursor += 1
      if (!numbers.has(party)) numbers.set(party, registerNumberOf(entry.token))
    }
  }
  return numbers
}

// Confirmed parties, facts, chronology entries and answered questions only. Everything stays unmasked here.
// A hidden word is listed too, because the advocate's text holds its token and the model must know what that token is:
// it is named as the word the advocate hid, with one fixed description, and never as a party to the case.
export const toPromptMatter: ToPromptMatterFn = (m) => {
  // The sent party list keeps the number the mask map gives each party: the one function that numbers them decides
  // the order and the number, so the list, the masked text and a request stored for a later answer cannot disagree.
  // A party is matched to its number by its own place in the register, never by its name text, so a title, relation
  // or "(minor)" note cannot lose it. A row with no name is not sent at all, neither its description nor its other
  // fields; an alternate spelling it holds is still masked from the full register in every other text.
  const map = buildMaskMapFromParties(m.parties)
  const numbers = hiddenNumbers(m.parties, map)
  registerOrder(m.parties).filter((party) => party.hidden !== true)
    .forEach((party, index) => numbers.set(party, index + 1))
  const rows = m.parties.flatMap((party) => {
    const named = party.name ?? ''
    const number = numbers.get(party)
    if (!hasVisibleText(named) || number === undefined) return []
    return [{ party, shown: named, number }]
  }).sort((a, b) => a.number - b.number)
  const parties = rows.map(({ party, shown }) => (isHiddenWord(party)
    ? { name: shown, role: 'other_person' as const, description: HIDDEN_WORD_DESCRIPTION }
    : { name: shown, role: party.role, description: party.description }))
  return {
    parties,
    facts: confirmedFactsOf(m).map((f) => ({ id: f.id, text: f.text })),
    // The annexure is named by its source id; the displayed label comes from the template at export time.
    // A row the advocate left blank holds nothing: it prints nothing, is not sent and is not counted.
    chronology: m.chronology.filter((c) => c.status === 'confirmed' && chronologyHoldsSomething(c))
      // A date chosen only in the calendar travels as it is stored, like the order's date below: the list of dates
      // prints it, so the draft is told it too.
      .map((c) => ({ id: c.id, dateText: hasVisibleText(c.dateText) ? c.dateText : c.date ?? '', event: c.event,
        annexure: c.annexureId })),
    annexures: m.annexures.map((a) => ({ id: a.id, label: a.label, description: a.description })),
    // An answer marked "Not applicable" keeps its words on screen but is not sent: no paper prints it either.
    // A provision still holding a blank token is no answer and is left out, like the same answer on the form.
    interview: m.interview
      .filter((i) => !(i.key === FILED_UNDER_KEY && !i.notApplicable && holdsBlankProvision(i.answer)))
      .map((i) => ({ key: i.key, answer: i.notApplicable ? '' : i.answer })),
    // The stored date is ISO and carries no court date style; an empty string means the date is unknown.
    impugnedOrder: m.impugnedOrder
      ? { dateText: m.impugnedOrder.date ?? '', authority: m.impugnedOrder.authority, text: m.impugnedOrder.text }
      : null,
    reliefSought: m.reliefSought,
    stay: { sought: m.stay.sought, interimRelief: m.stay.interimRelief },
    answers: m.questions.filter((q) => q.status === 'answered' && q.answer !== null)
      .filter((q) => !((q.factKey === FILED_UNDER_KEY || q.text.trim() === FILED_UNDER_PROMPT_LABEL)
        && holdsBlankProvision(q.answer ?? '')))
      .map((q) => ({ question: q.text, answer: q.answer ?? '' })),
  }
}

/**
 * Every piece of the advocate's own free text the prompt matter carries and a request sends: the confirmed facts,
 * the confirmed chronology dates and events, the annexure descriptions, EVERY interview answer (whatever its key,
 * since the whole interview travels), the impugned order text, the relief and the interim relief sought, and the
 * answers typed in the Questions tab. It reads the view toPromptMatter builds, so a field added to the body can be
 * covered here once and every masking path follows. The question beside an answer is the model's own text, so only
 * the answer is taken; blank entries are left out.
 */
export const promptMatterFreeTexts = (view: PromptMatter): string[] => [
  ...view.facts.map((fact) => fact.text),
  ...view.chronology.flatMap((entry) => [entry.dateText, entry.event]),
  ...view.annexures.map((entry) => entry.description),
  ...view.interview.map((entry) => entry.answer),
  ...(view.impugnedOrder === null ? [] : [view.impugnedOrder.text]),
  view.reliefSought,
  view.stay.interimRelief,
  ...view.answers.map((entry) => entry.answer),
].filter((text) => text.trim() !== '')

// Only the sections the catalogue allows as context, each taken from its current revision. A paragraph reference
// inside that text is shown as the number the paper prints (or "an earlier paragraph"), never as the stored mark.
// The label comes from printedLabelOf, the same function the paper and the checks read, so a blank paragraph takes
// no number here either: the context and the file never disagree on what paragraph a reference names.
const v1ContextLabels = (m: MatterBodyV1): PrintedLabelSource => {
  const template: CourtTemplate = COURT_TEMPLATES.find((t) => t.id === (m.templateId ?? DEFAULT_TEMPLATE.id))
    ?? DEFAULT_TEMPLATE
  return {
    get: (id: string) => printedLabelOf(m, 'petition', template.numbering, id)
      ?? printedLabelOf(m, 'stay', template.numbering, id) ?? undefined,
  }
}

const contextFor = (m: MatterBodyV1, spec: SectionSpec): PromptSection[] => {
  const out: PromptSection[] = []
  const labels = v1ContextLabels(m)
  const lang = contextLang(m)
  const numerals = draftNumerals(m)
  for (const id of spec.contextFrom) {
    const rev = currentRevision(m, id)
    if (rev) {
      const section = toPromptSection(m, id, rev)
      out.push({ ...section, paragraphs: section.paragraphs.map((p) => ({
        ...p, text: resolveContextText(p.text, labels, lang, numerals),
      })) })
    }
  }
  return out
}

// Hash-verified fetched passage text is the only authority text that may travel. An authority with no fetched
// passage cannot be quoted and is left out.
type PassageText = (authorityId: string, passageId: string) => string | null

const authoritiesFor = (m: MatterBodyV1, passageText: PassageText): PromptAuthority[] => {
  const out: PromptAuthority[] = []
  for (const entry of m.authorities) {
    const passages = entry.passages
      .map((p) => ({ id: p.id, text: passageText(entry.authority.id, p.id) }))
      .filter((p): p is { id: string; text: string } => typeof p.text === 'string')
    if (passages.length > 0) {
      out.push({ id: entry.authority.id, title: entry.authority.title, citation: entry.authority.citation, passages })
    }
  }
  return out
}

// Verification and both affidavits are sworn. Their own paragraphs come from the model, which states no basis, so
// a paragraph with no confirmed fact behind it stays unsworn until the advocate states one. The set is read from the
// version 1 definitions, so a section marked sworn there is sworn here.
export const SWORN_SECTIONS: ReadonlySet<SectionId> = new Set(swornSectionsOf(V1_DEFINITIONS))

// Verification is sworn: every paragraph it reads into itself needs a basis the advocate chose. A missing basis is
// an error, never something this module fills in. A sworn section's own drafted paragraphs are held to the rule
// too, so a model paragraph with no confirmed fact behind it stops the section being built until the advocate
// states the basis. The facts and grounds a sworn section only reads are not sworn text and are left alone.
const assertSwornBases = (m: MatterBodyV1, sectionId: SectionId, context: PromptSection[],
  own: SectionRevision | null): void => {
  const adopted = sectionId === 'verification'
    // Context paragraphs already carry the basis they are sworn on (toPromptParagraph applies basisOf once), so an
    // explicit not set is basis null here and never reads the draft-wide choice again.
    ? context.flatMap((c) => c.paragraphs.filter((p) => p.basis === null && paragraphPrints(p)).map((p) => `${c.sectionId}/${p.id}`))
    : []
  // The rule's own untouched clause asks no basis of its own on the card either (sectionAsksBasisIn), so it is left
  // out here too; a clause changed by hand, or any other sworn paragraph, is still held as before.
  const ruleOwnLeftOut = sectionId === 'verification'
    && !sectionAsksBasisIn(m.sections, m.docTypeId ?? 'petition', sectionId)
  const unsworn = ruleOwnLeftOut ? []
    : (own?.paragraphs ?? []).filter((p) => p.factIds.length === 0 && basisOf(m, p) === null && paragraphPrints(p))
      .map((p) => `${sectionId}/${p.id}`)
  const all = [...adopted, ...unsworn]
  if (all.length > 0) throw new Error(`a sworn section needs a basis for every paragraph: ${all.join(', ')}`)
}

/** The version 1 definition whose document-type answers one section's request carries, or null when none holds it. */
export const v1DefinitionOf = (sectionId: SectionId) =>
  V1_DEFINITIONS.find((one) => one.sections.some((section) => section.key === sectionId)) ?? null

export const buildSectionRequest: BuildSectionRequestFn = (i) => {
  const spec = specOf(i.sectionId)
  if (!spec) throw new Error(`unknown section: ${i.sectionId}`)
  const matter = toPromptMatter(i.m)
  const context = contextFor(i.m, spec)
  const current = currentRevision(i.m, i.sectionId)
  const own = SWORN_SECTIONS.has(i.sectionId) ? current : null
  if (i.sectionId === 'verification' || own !== null) assertSwornBases(i.m, i.sectionId, context, own)
  const authorities = authoritiesFor(i.m, i.passageText)
  const definition = v1DefinitionOf(i.sectionId)
  // An advocate row titled like one of the app's own rows goes out with the advocate prefix in a new draft only.
  const rows = advocateRowsFor(i.m, definition === null ? matter.answers
    : [...matter.answers, ...docAnswerLines(definition, i.m.docAnswers, isNewPaperLayout(i.m))], [])
  const base: DraftSectionRequest = { task: 'draft_section', matterId: i.matterId, requestId: i.requestId,
    sectionId: i.sectionId, matter: { ...matter, answers: rows }, context, authorities, today: i.today ?? indiaDay(Date.now()) }
  // A Hindi draft asks for the text in Hindi; an English one carries no language field at all, so its body is as it was.
  if (i.m.draftLanguage === 'hi') base.language = 'hi'
  // A revision needs both an instruction and a current draft to revise; otherwise this is a fresh draft.
  if (i.instruction === null || current === null) return base
  const revise: ReviseSectionRequest = { ...base, task: 'revise_section',
    current: toPromptSection(i.m, i.sectionId, current), instruction: i.instruction }
  return revise
}

// The closing verification of an affidavit is built from the paragraphs a clause part reads. Each part is one sworn
// section with its own label lookup, so a position never shifts across sections. Only a paragraph whose basis the
// advocate chose is described: a missing basis is never guessed into "personal knowledge". Consecutive paragraphs
// with the same basis share one range, shown with the numbers the file prints for them, also across a section
// boundary: the evidence affidavit numbers its sworn sections as one continuous run. Returns null when no paragraph
// has a basis (nothing is sworn by this clause) or a printed paragraph with a basis has no label.
export const BASIS_PREDICATE: Record<Basis, string> = {
  personal_knowledge: 'are true to my personal knowledge',
  records: 'are true as per records',
  legal_advice: 'are based on legal advice, which I believe to be true',
}
export interface VerificationClausePart {
  paragraphs: readonly Paragraph[]
  labelOf: (paragraph: Paragraph, position: number) => string | null
  /** The draft-wide basis of the matter this part comes from; absent means none. */
  oneBasis?: Basis | null
  // Parts with different group ids never share a run of consecutive paragraphs: the petition verification numbers
  // the facts and the affidavit each from 1, so a run may not cross from one section into the other. Absent on
  // every part, as for a closing verification, the whole scope is one continuous run. A qualifier follows the number
  // or range, such as paragraph 1 of the facts, when a section's numbers need naming.
  group?: number
  qualifier?: string
}
export interface VerificationClauseOptions {
  language?: 'en' | 'hi'
  hindiLines?: boolean
}
export const affidavitVerificationClauseOf = (sections: readonly VerificationClausePart[],
  options: VerificationClauseOptions = {}): string | null => {
  // Each printed paragraph keeps its own position in the stored section, so a blank paragraph skipped here never
  // shifts the number a label is asked for. A missing label stops the clause instead of guessing one.
  interface Entry { labelOf: (paragraph: Paragraph, position: number) => string | null; p: Paragraph; position: number
    basis: Basis | null; printedAt: number; group: number; qualifier: string }
  const entries: Entry[] = []
  for (const section of sections) {
    section.paragraphs.forEach((p, position) => {
      if (!paragraphPrints(p)) return
      const basis = basisOf({ oneBasis: section.oneBasis ?? undefined }, p)
      entries.push({ labelOf: section.labelOf, p, position, basis, printedAt: entries.length,
        group: section.group ?? 0, qualifier: section.qualifier ?? '' })
    })
  }
  interface Run { basis: Basis; first: Entry; last: Entry }
  const runs: Run[] = []
  for (const entry of entries) {
    if (entry.basis === null) continue
    const basis = entry.basis
    const last = runs[runs.length - 1]
    if (last !== undefined && last.basis === basis && last.last.printedAt === entry.printedAt - 1
      && last.last.group === entry.group) last.last = entry
    else runs.push({ basis, first: entry, last: entry })
  }
  if (runs.length === 0) return null
  const order: Basis[] = []
  for (const run of runs) if (!order.includes(run.basis)) order.push(run.basis)
  const hindi = options.language === 'hi' && options.hindiLines === true
  const fixed = (english: string, extra: { from?: string; to?: string } = {}): string =>
    hindiFixedLine(english, { language: 'hi', hindiLines: true, ...extra })
  const rangeText = (run: Run): string | null => {
    const from = run.first.labelOf(run.first.p, run.first.position)
    if (from === null) return null
    if (run.first === run.last) {
      return hindi ? run.first.qualifier + fixed('verification.paragraphs_one', { from }) : `paragraph ${from}${run.first.qualifier}`
    }
    const to = run.last.labelOf(run.last.p, run.last.position)
    if (to === null) return null
    return hindi ? run.first.qualifier + fixed('verification.paragraphs_range', { from, to }) : `paragraphs ${from} to ${to}${run.first.qualifier}`
  }
  const join = (parts: readonly string[]): string => {
    if (parts.length <= 1) return parts.join('')
    if (hindi) return `${parts.slice(0, -1).join(` ${fixed('and')} `)} ${fixed('and')} ${parts[parts.length - 1]!}`
    return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]!}`
  }
  const clauses: string[] = []
  for (const basis of order) {
    const own: string[] = []
    for (const run of runs.filter((r) => r.basis === basis)) {
      const text = rangeText(run)
      if (text === null) return null
      own.push(text)
    }
    if (hindi) {
      clauses.push(`${join(own)} ${fixed(BASIS_PREDICATE[basis])}`)
    } else {
      clauses.push(`that the contents of ${join(own)} ${BASIS_PREDICATE[basis]}`)
    }
  }
  if (hindi) {
    const lead = fixed('I, the deponent above named, do hereby verify that the contents of paragraph')
    return `${lead} ${join(clauses)}।`
  }
  return `I, the deponent above named, do hereby verify ${join(clauses)}.`
}
export const affidavitVerificationClause = (
  paragraphs: readonly Paragraph[],
  labelOf: (paragraph: Paragraph, position: number) => string | null,
  oneBasis?: Basis | null,
): string | null => affidavitVerificationClauseOf([{ paragraphs, labelOf, ...(oneBasis === undefined ? {} : { oneBasis }) }])

// The revisions a section keeps once one more is added: the newest twenty. The revision that was in force until now is
// never the one dropped: an advocate who went back to the oldest and typed into it keeps those words, and the oldest of
// the others goes in its place.
export const capRevisions = (revisions: readonly SectionRevision[],
  held: SectionRevision | null): SectionRevision[] => {
  const newest = revisions.slice(-MAX_REVISIONS)
  return held === null || newest.includes(held) ? newest : [held, ...newest.slice(1)]
}

// Appends one revision, drops the oldest beyond the cap, and invalidates approval and staleness: a new text has
// not been reviewed yet.
export const appendRevision: AppendRevisionFn = (m, sectionId, paragraphs, meta) => {
  const existing = m.sections[sectionId]
  const rev = nextRev(existing)
  const revision: SectionRevision = {
    rev, createdAt: meta.at,
    paragraphs: paragraphs.map((p) => ({
      id: p.id, text: p.text, factIds: [...p.factIds], basis: p.basis,
      // An explicit "not set" (basisNotSet) is part of the paragraph and is kept with its words.
      ...(p.basisNotSet === true ? { basisNotSet: true as const } : {}),
      ...(p.editedBy === undefined ? {} : { editedBy: p.editedBy }),
      ...(p.editedAt === undefined ? {} : { editedAt: p.editedAt }),
    })),
    instruction: meta.instruction, model: meta.model, promptVersion: meta.promptVersion,
  }
  const revisions = capRevisions([...(existing?.revisions ?? []), revision], revisionInForce(existing))
  return { ...m, sections: { ...m.sections, [sectionId]: {
    sectionId, status: 'drafted', currentRev: rev, staleBecause: null, revisions } } }
}

// The last paragraph that prints text: the closing prayer of a section whose rule sets lastUnnumbered. A paragraph
// with blank text is not the prayer, so it stays where it is and the search goes on above it.
const lastPrinted = (paragraphs: readonly { id: string; text: string }[]): number => {
  for (let index = paragraphs.length - 1; index >= 0; index -= 1) {
    if (paragraphPrints(paragraphs[index]!)) return index
  }
  return -1
}

// The grounds of a new writ petition are numbered (i), (ii), (iii); a draft begun before that rule keeps its letters
// so no reference it already holds prints a wrong label. Other documents and sections are not touched.
export const petitionGroundsRoman = (m: MatterBodyV1, document: DocumentId, sectionId: string): boolean =>
  document === 'petition' && sectionId === 'grounds' && m.groundsNumbering === 'roman'

// Numbering groups for one document, taken from the template alone. Sections the template does not number, or
// that have no draft yet, take no part.
export const numberingInput: NumberingInputFn = (m, doc, template: CourtTemplate) => {
  const order: string[] = []
  const byGroup = new Map<string, NumberingGroup>()
  for (const spec of SECTION_CATALOGUE) {
    if (spec.document !== doc) continue
    const found = template.numbering[spec.id]
    if (!found) continue
    const rule = petitionGroundsRoman(m, doc, spec.id) ? { ...found, style: 'lower_roman' } : found
    const rev = currentRevision(m, spec.id)
    if (!rev || rev.paragraphs.length === 0) continue
    const all = rev.paragraphs.map((p) => ({ id: p.id, text: p.text }))
    // lastUnnumbered: the closing prayer takes no number, so it stays out of the map the screen and the file read
    // and both print it without a label. A section that is only that paragraph is left out whole.
    const last = rule.lastUnnumbered === true ? lastPrinted(all) : -1
    const paragraphs = last < 0 ? all : [...all.slice(0, last), ...all.slice(last + 1)]
    if (paragraphs.length === 0) continue
    const section = { sectionId: spec.id, paragraphs }
    const group = byGroup.get(rule.group)
    if (group) group.sections.push(section)
    else {
      order.push(rule.group)
      byGroup.set(rule.group, { groupId: rule.group, style: rule.style, sections: [section] })
    }
  }
  return order.map((id) => byGroup.get(id)).filter((g): g is NumberingGroup => g !== undefined)
}
