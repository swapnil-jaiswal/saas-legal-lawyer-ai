// The section catalogue and the unmasked prompt data for one drafting request.
// Pure data and pure functions: no I/O, no clock, no id generation. Section numbering, annexure labels and the
// paper choice come only from CourtTemplate, so nothing here names a style, a label pattern or a layout value.
import type {
  Basis, MatterBodyV1, Paragraph, PromptMatter, PromptSection, SectionDraft, SectionId, SectionRevision, SectionSpec,
} from './matter'
import type { DraftSectionRequest, PromptAuthority, ReviseSectionRequest } from './api'
import type { NumberingGroup } from './numbering'
import type { CourtTemplate } from './template'
import type { AppendRevisionFn, BuildSectionRequestFn, NumberingInputFn, ToPromptMatterFn } from './signatures'
import { V1_DEFINITIONS } from './doctypes/v1'
import { catalogueOf, swornSectionsOf } from './doctypeRegistry'
import { HIDDEN_WORD_DESCRIPTION, isHiddenWord } from './hiddenWords'
import { hasVisibleText } from './visibleText'

// matter.ts keeps at most 20 revisions per section.
const MAX_REVISIONS = 20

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
const toPromptParagraph = (p: Paragraph): PromptSection['paragraphs'][number] =>
  ({ id: p.id, text: p.text, factIds: [...p.factIds], basis: p.basis })

const toPromptSection = (sectionId: SectionId, rev: SectionRevision): PromptSection =>
  ({ sectionId, paragraphs: rev.paragraphs.map(toPromptParagraph) })

// ---- The usable name of a party row ----
// Whether a name or alias can be listed: the masker replaces it whole by its placeholder and its final check
// then finds nothing of it left. The rule is local so the section builder imports no masker, and answers what the
// masker does: a name holds at least one letter, mark or digit; the punctuation at its own ends is the
// punctuation the mask reads as the separator between two words or as a joiner (a space, a dot, a dash, a slash,
// an underscore, a zero-width space, a zero-width joiner or non-joiner, a word joiner or a soft hyphen), and the
// spacing of that run is one plain space (a no-break space or a second space before a trailing stop is not
// replaced whole); a note in brackets at the end ("(minor)", "(since deceased)") is a note and not the name; a
// trailing @ is the masker's alias joint, so the name listed is the part before it; and a name that reads inside
// the placeholder [[PARTY_1]] itself ("Party", "1") would still be found there, so it is not listed either.
const NAME_CHAR = /[\p{L}\p{M}\p{N}]/u
const DRAWS_NOTHING = /[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}\u0640]/gu
const MASK_SEPARATOR_CHAR = /[\s\u00a0._/\-\u200b\ufeff\u2060\u00ad]/u
const maskSeparator = (char: string): boolean => MASK_SEPARATOR_CHAR.test(char) || char === '\u200c' || char === '\u200d'
const NOTE_AT_END = /(?:\s*\([^()]*\)?)+$/u
const NAME_EDGES = /^[(\s,]+|[),\s]+$/gu
const NAME_JOINER = /[\u200c-\u200d\u2060\u00ad]/gu
const NAME_APOSTROPHE = /['\u2018\u2019\u02bc`\u00b4]/gu
const NAME_SEPARATOR_RUN = /[\s\u00a0._/\-\u200b\ufeff]+/gu
const ALIAS_AT = /\s*@\s*/u
const PLACEHOLDER = '[[party 1]]'
const LEADING_TITLES = /^(?:(?:the|shri|sri|shree|smt|shrimati|srimati|km|kumari|mr|mrs|ms|miss|dr|prof|late|master|adv|justice|श्री|श्रीमती|स्व|डॉ|कुमारी)(?:\.\s*|\s+))+/iu
/** Letters, marks and digits of a name, as the masker counts them: at least three make a plain name. */
const nameLength = (text: string): number =>
  Array.from(text.replace(DRAWS_NOTHING, '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]/gu, '')).length
/** The name without a note in brackets at its end, without commas or brackets around it and without leading titles. */
const plainName = (text: string): string => {
  const trimmed = text.replace(NOTE_AT_END, '').replace(NAME_EDGES, '').trim()
  const bare = trimmed.replace(LEADING_TITLES, '').trim()
  return bare === '' ? trimmed : bare
}
/** The part before a trailing alias mark @, when the masker would read it as the name. */
const aliasMain = (text: string): string => {
  if (!text.includes('@')) return ''
  return text.split(ALIAS_AT).map((part) => part.trim()).find((part) => part !== '' && nameLength(part) >= 3) ?? ''
}
/** The masker folds a run of whitespace to one space before it compares, so a no-break space or a second space
 * before a trailing stop is a run it cannot replace whole. */
const edgesMatchCollapsed = (text: string): boolean => {
  const collapsed = text.replace(/\s+/gu, ' ')
  const run = /^[^\p{L}\p{M}\p{N}]+/u
  const end = /[^\p{L}\p{M}\p{N}]+$/u
  return (text.match(run)?.[0] ?? '') === (collapsed.match(run)?.[0] ?? '')
    && (text.match(end)?.[0] ?? '') === (collapsed.match(end)?.[0] ?? '')
}
/** A joiner between two words merges them only when it stands alone; beside a space or punctuation the masker's
 * word-between pattern cannot cross it, so the name is not one it replaces whole. */
const mixedInternalJoiner = (text: string): boolean => {
  const run = /(?<=[\p{L}\p{M}\p{N}])[^\p{L}\p{M}\p{N}]+(?=[\p{L}\p{M}\p{N}])/gu
  return [...text.matchAll(run)].some((found) =>
    /[\u200c-\u200d\u2060\u00ad]/u.test(found[0]) && /[^\u200c-\u200d\u2060\u00ad]/u.test(found[0]))
}
/** The folded form two spellings of a name are compared in: case, spacing, joiners and address separators. */
const foldedName = (text: string): string =>
  text.normalize('NFC').replace(NAME_JOINER, '').replace(NAME_APOSTROPHE, "'").replace(NAME_SEPARATOR_RUN, ' ').trim().toLowerCase()
const readsInPlaceholder = (entry: string): boolean => {
  const words = foldedName(entry).split(' ').filter((word) => word !== '')
  if (words.length === 0) return false
  const between = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('[^\\p{L}\\p{N}]+')
  return new RegExp(`(?<![\\p{L}\\p{M}])${between}(?![\\p{L}\\p{M}])`, 'u').test(PLACEHOLDER)
}
const usableName = (text: string): string => {
  const trimmed = text.trim()
  if (trimmed === '') return ''
  const atMain = aliasMain(trimmed)
  const name = atMain !== '' ? atMain : trimmed
  const plain = plainName(name)
  // A name too short to be a plain name (one or two letters or digits) is held whole, as the masker holds it.
  const entry = plain !== '' && nameLength(plain) >= 3 ? plain : name
  const lead = entry.match(/^[^\p{L}\p{M}\p{N}]+/u)?.[0] ?? ''
  const trail = entry.match(/[^\p{L}\p{M}\p{N}]+$/u)?.[0] ?? ''
  if ([...lead, ...trail].some((char) => !maskSeparator(char))) return ''
  if (!edgesMatchCollapsed(entry)) return ''
  if (mixedInternalJoiner(entry)) return ''
  if (!NAME_CHAR.test(entry)) return ''
  return readsInPlaceholder(entry) ? '' : name
}

// Confirmed parties, facts, chronology entries and answered questions only. Everything stays unmasked here.
// A hidden word is listed too, because the advocate's text holds its token and the model must know what that token is:
// it is named as the word the advocate hid, with one fixed description, and never as a party to the case.
export const toPromptMatter: ToPromptMatterFn = (m) => {
  // A party row with a blank name is sent under its first readable alias, so the placeholder that alias already
  // carries in the request is explained to the model with the row's role and description. A name or alias counts
  // when the masker can replace it whole by its placeholder and finds nothing of it left afterwards; the rule is
  // written out above so this module reads no masker. A number counts (the mask keeps digits and marks: a
  // telephone, Aadhaar or account number is a hidden word, and a row of digits is listed under its token too),
  // and so does any name holding a letter, mark or digit. Zero-width characters and punctuation alone show nothing
  // readable; an alias wrapped in brackets, quotes or dashes, or a name with a no-break space or a second space
  // before its trailing stop, cannot be replaced whole (the mask holds the wrapping punctuation as part of the
  // name), so both are blank: a nameless row would otherwise send a name raw and be refused. A trailing alias mark
  // @ and the joiners, a soft hyphen or a trailing stop at the ends are replaced whole, so the row is listed under
  // the name the masker reads. A row whose name and every alias are blank is left out of the sent register: an
  // empty party tells the model nothing and there is no name to read. Every non-blank alias is still masked from
  // the full register before the request is built.
  const hideable = (text: string): string => usableName(text)
  const hasLetter = (text: string): boolean => /\p{L}/u.test(text)
  const parties = [...m.parties].sort((a, b) => a.order - b.order)
    .map((p) => {
      const name = hideable(p.name)
      if (name !== '') return { p, name: name === p.name.trim() ? p.name : name }
      // A readable alias that holds a letter is preferred, so a number kept beside it never takes the row's place.
      const aliases = p.aliases.map(hideable).filter((a) => a !== '')
      const alias = aliases.find(hasLetter) ?? aliases[0] ?? ''
      return { p, name: alias === '' ? '' : alias }
    })
    .filter(({ name }) => name !== '')
  return {
    parties: parties.map(({ p, name }) => (isHiddenWord(p)
      ? { name, role: 'other_person' as const, description: HIDDEN_WORD_DESCRIPTION }
      : { name, role: p.role, description: p.description })),
    facts: m.facts.filter((f) => f.status === 'confirmed').map((f) => ({ id: f.id, text: f.text })),
    // The annexure is named by its source id; the displayed label comes from the template at export time.
    chronology: m.chronology.filter((c) => c.status === 'confirmed')
      .map((c) => ({ id: c.id, dateText: c.dateText, event: c.event, annexure: c.annexureId })),
    annexures: m.annexures.map((a) => ({ id: a.id, label: a.label, description: a.description })),
    interview: m.interview.map((i) => ({ key: i.key, answer: i.answer })),
    // The stored date is ISO and carries no court date style; an empty string means the date is unknown.
    impugnedOrder: m.impugnedOrder
      ? { dateText: m.impugnedOrder.date ?? '', authority: m.impugnedOrder.authority, text: m.impugnedOrder.text }
      : null,
    reliefSought: m.reliefSought,
    stay: { sought: m.stay.sought, interimRelief: m.stay.interimRelief },
    answers: m.questions.filter((q) => q.status === 'answered' && q.answer !== null)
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

// Only the sections the catalogue allows as context, each taken from its current revision.
const contextFor = (m: MatterBodyV1, spec: SectionSpec): PromptSection[] => {
  const out: PromptSection[] = []
  for (const id of spec.contextFrom) {
    const rev = currentRevision(m, id)
    if (rev) out.push(toPromptSection(id, rev))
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
const assertSwornBases = (sectionId: SectionId, context: PromptSection[], own: SectionRevision | null): void => {
  const adopted = sectionId === 'verification'
    ? context.flatMap((c) => c.paragraphs.filter((p) => p.basis === null).map((p) => `${c.sectionId}/${p.id}`))
    : []
  const unsworn = (own?.paragraphs ?? []).filter((p) => p.factIds.length === 0 && p.basis === null)
    .map((p) => `${sectionId}/${p.id}`)
  const all = [...adopted, ...unsworn]
  if (all.length > 0) throw new Error(`a sworn section needs a basis for every paragraph: ${all.join(', ')}`)
}

export const buildSectionRequest: BuildSectionRequestFn = (i) => {
  const spec = specOf(i.sectionId)
  if (!spec) throw new Error(`unknown section: ${i.sectionId}`)
  const matter = toPromptMatter(i.m)
  const context = contextFor(i.m, spec)
  const current = currentRevision(i.m, i.sectionId)
  const own = SWORN_SECTIONS.has(i.sectionId) ? current : null
  if (i.sectionId === 'verification' || own !== null) assertSwornBases(i.sectionId, context, own)
  const authorities = authoritiesFor(i.m, i.passageText)
  const base: DraftSectionRequest = { task: 'draft_section', matterId: i.matterId, requestId: i.requestId,
    sectionId: i.sectionId, matter, context, authorities }
  // A Hindi draft asks for the text in Hindi; an English one carries no language field at all, so its body is as it was.
  if (i.m.draftLanguage === 'hi') base.language = 'hi'
  // A revision needs both an instruction and a current draft to revise; otherwise this is a fresh draft.
  if (i.instruction === null || current === null) return base
  const revise: ReviseSectionRequest = { ...base, task: 'revise_section',
    current: toPromptSection(i.sectionId, current), instruction: i.instruction }
  return revise
}

// The closing verification of an affidavit is built from the paragraphs a clause part reads. Each part is one sworn
// section with its own label lookup, so a position never shifts across sections. Only a paragraph whose basis the
// advocate chose is described: a missing basis is never guessed into "personal knowledge". Consecutive paragraphs
// with the same basis share one range, shown with the numbers the file prints for them, also across a section
// boundary: the evidence affidavit numbers its sworn sections as one continuous run. Returns null when no paragraph
// has a basis (nothing is sworn by this clause) or a printed paragraph with a basis has no label.
const BASIS_PREDICATE: Record<Basis, string> = {
  personal_knowledge: 'are true to my personal knowledge',
  records: 'are true as per records',
  legal_advice: 'are based on legal advice, which I believe to be true',
}
export interface VerificationClausePart {
  paragraphs: readonly Paragraph[]
  labelOf: (paragraph: Paragraph, position: number) => string | null
}
export const affidavitVerificationClauseOf = (sections: readonly VerificationClausePart[]): string | null => {
  // Each printed paragraph keeps its own position in the stored section, so a blank paragraph skipped here never
  // shifts the number a label is asked for. A missing label stops the clause instead of guessing one.
  interface Entry { labelOf: (paragraph: Paragraph, position: number) => string | null; p: Paragraph; position: number
    basis: Basis | null; printedAt: number }
  const entries: Entry[] = []
  for (const section of sections) {
    section.paragraphs.forEach((p, position) => {
      if (!hasVisibleText(p.text)) return
      entries.push({ labelOf: section.labelOf, p, position, basis: p.basis, printedAt: entries.length })
    })
  }
  interface Run { basis: Basis; first: Entry; last: Entry }
  const runs: Run[] = []
  for (const entry of entries) {
    if (entry.basis === null) continue
    const basis = entry.basis
    const last = runs[runs.length - 1]
    if (last !== undefined && last.basis === basis && last.last.printedAt === entry.printedAt - 1) last.last = entry
    else runs.push({ basis, first: entry, last: entry })
  }
  if (runs.length === 0) return null
  const order: Basis[] = []
  for (const run of runs) if (!order.includes(run.basis)) order.push(run.basis)
  const rangeText = (run: Run): string | null => {
    const from = run.first.labelOf(run.first.p, run.first.position)
    if (from === null) return null
    if (run.first === run.last) return `paragraph ${from}`
    const to = run.last.labelOf(run.last.p, run.last.position)
    return to === null ? null : `paragraphs ${from} to ${to}`
  }
  const join = (parts: readonly string[]): string => {
    if (parts.length <= 1) return parts.join('')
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
    clauses.push(`that the contents of ${join(own)} ${BASIS_PREDICATE[basis]}`)
  }
  return `I, the deponent above named, do hereby verify ${join(clauses)}.`
}
export const affidavitVerificationClause = (
  paragraphs: readonly Paragraph[],
  labelOf: (paragraph: Paragraph, position: number) => string | null,
): string | null => affidavitVerificationClauseOf([{ paragraphs, labelOf }])

// Appends one revision, drops the oldest beyond the cap, and invalidates approval and staleness: a new text has
// not been reviewed yet.
export const appendRevision: AppendRevisionFn = (m, sectionId, paragraphs, meta) => {
  const existing = m.sections[sectionId]
  const rev = nextRev(existing)
  const revision: SectionRevision = {
    rev, createdAt: meta.at,
    paragraphs: paragraphs.map((p) => ({ id: p.id, text: p.text, factIds: [...p.factIds], basis: p.basis })),
    instruction: meta.instruction, model: meta.model, promptVersion: meta.promptVersion,
  }
  const revisions = [...(existing?.revisions ?? []), revision].slice(-MAX_REVISIONS)
  return { ...m, sections: { ...m.sections, [sectionId]: {
    sectionId, status: 'drafted', currentRev: rev, staleBecause: null, revisions } } }
}

// The last paragraph that prints text: the closing prayer of a section whose rule sets lastUnnumbered. A paragraph
// with blank text is not the prayer, so it stays where it is and the search goes on above it.
const lastPrinted = (paragraphs: readonly { id: string; text: string }[]): number => {
  for (let index = paragraphs.length - 1; index >= 0; index -= 1) {
    if (hasVisibleText(paragraphs[index]?.text)) return index
  }
  return -1
}

// Numbering groups for one document, taken from the template alone. Sections the template does not number, or
// that have no draft yet, take no part.
export const numberingInput: NumberingInputFn = (m, doc, template: CourtTemplate) => {
  const order: string[] = []
  const byGroup = new Map<string, NumberingGroup>()
  for (const spec of SECTION_CATALOGUE) {
    if (spec.document !== doc) continue
    const rule = template.numbering[spec.id]
    if (!rule) continue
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
