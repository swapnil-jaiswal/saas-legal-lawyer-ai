// K3b part 2a: the exact requests of the model comparison (laptop only, pure: no call, no key, no clock of its own
// beyond today's date when one is not given). For one made-up case, one task and one side {model, level} it gives the
// body the live relay would send: the same request builders (buildSectionRequest / buildDocRequest), the same masking
// (buildMaskMapFromParties, withRequestHidden, buildOutgoing), the same modelPayload and the same buildBody. No code
// of theirs is copied; every piece is imported from where the live app and relay already use it.
// Nothing outside apps/relay/src/compare may import this file (requests.test.ts proves it), and no real prompt text,
// key, model name or price stands here: invented data and a pretend service only.
import { V1_DOC_TYPES } from '@arzi/core/apiNext'
import type { ExtractRequest, OutgoingBodies } from '@arzi/core/api'
import { definitionFor } from '@arzi/core/buildDocument'
import { buildDocRequest } from '@arzi/core/docRequest'
import type { DocTypeDefinition, DocTypeId, SectionKey } from '@arzi/core/doctype'
import { indiaDay } from '@arzi/core/indiaTime'
import { buildMaskMapFromParties, maskDeep, unmaskDeep } from '@arzi/core/masking'
import type { MaskMap } from '@arzi/core/masking'
import type { DocumentId, MatterBodyV1, ModelSectionId, Paragraph } from '@arzi/core/matter'
import { appendRevision, buildSectionRequest } from '@arzi/core/sections'
import { withRequestHidden } from '../../../web/src/drafting/docAnswerNames'
import { buildOutgoing } from '../../../web/src/drafting/outgoing'
import { docPromptName, isDocRequest } from '../docPrompts'
import { modelPayload } from '../modelPayload'
import { promptNameFor } from '../prompts'
import { parseRequest } from '../routes/model'
import type { AnthropicCall, PromptRecord } from '../signatures'
import { buildBody } from '../upstream/anthropic'
import { toolFor } from '../upstream/toolSchemas'

export type CompareSide = { model: string; level?: string }
export type CompareStop = 'end' | 'length' | 'other'
export type SideName = 'old side' | 'new side'

/** The part of a K2 case this file reads (keyTypes.ts holds the whole type; not imported, so this folder stays apart). */
export interface CompareCase {
  id: string
  docTypeId: DocumentId
  language: 'en' | 'hi'
  matter: MatterBodyV1
  source: string
  key: { changes: readonly { id: string; section: string; change: string; currentText: string[] }[] }
}

export interface CompareSettings {
  outputMode: 'json_schema' | 'forced_tool'
  /** Prompt records by their KV name ('system.common', the task record, 'system.language.hi'). */
  prompts: Readonly<Record<string, PromptRecord | undefined>>
}

export interface CompareInput {
  case: CompareCase
  task: 'section' | 'facts' | 'change'
  /** Section key for 'section' and 'change'. */
  section?: string
  /** The change entry of the case key for task 'change'. */
  changeId?: string
  side: CompareSide
  settings: CompareSettings
  /** Saved text of earlier sections, by section key; needed when the section has contextFrom. */
  savedSections?: Readonly<Record<string, string | readonly string[]>>
  matterId?: string
  requestId?: string
  today?: string
  hindiLines?: boolean
}

export type CompareRefusalReason = 'level_missing' | 'prompt_missing' | 'needs_saved_sections' | 'saved_section_not_good'
  | 'bad_input' | 'request_refused' | 'build_refused'

export interface CompareRefusal {
  ok: false
  reason: CompareRefusalReason
  /** The prompt record name, never its text, when reason is 'prompt_missing'. */
  record?: string
  /** The section key when one is named. */
  section?: string
  message: string
}

export interface CompareReady {
  ok: true
  /** The upstream request body (model, system, user, tool/output format, max_tokens, effort). */
  body: Record<string, unknown>
  bodyJson: string
  /** The exact JSON the browser would POST to /v1/model for this request (masked). */
  sentRequest: string
  /** The mask map that masked the request: hand it to namesBack for the answer. */
  map: MaskMap
}

const refuse = (reason: CompareRefusalReason, message: string, extra: { record?: string; section?: string } = {}): CompareRefusal =>
  ({ ok: false, reason, message, ...extra })
const LEVELS = ['low', 'medium', 'high'] as const
const UUID_SAFE = (d: DocumentId): string => {
  let hex = ''
  for (let i = 0; i < 32; i += 1) {
    const code = d.charCodeAt(i % Math.max(d.length, 1)) + i * 7
    hex += (code % 16).toString(16)
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}
const paragraphsOf = (text: string | readonly string[]): Paragraph[] => {
  const texts = typeof text === 'string' ? text.split(/\n\s*\n/).map((t) => t.trim()).filter((t) => t !== '') : text
  return texts.map((t, i) => ({ id: `saved-${i + 1}`, text: t, factIds: [], basis: null }))
}

/** The request builder the live app uses for this paper type: version 1 keeps its own, later types use buildDocRequest. */
const buildRaw = (a: { matter: MatterBodyV1; def: DocTypeDefinition; section: string; instruction: string | null;
  matterId: string; requestId: string; today: string; hindiLines: boolean; passageText: (a: string, p: string) => string | null }):
  ReturnType<typeof buildSectionRequest> | ReturnType<typeof buildDocRequest> =>
  V1_DOC_TYPES.includes(a.def.id)
    ? buildSectionRequest({ m: a.matter, matterId: a.matterId, sectionId: a.section as ModelSectionId, instruction: a.instruction,
        requestId: a.requestId, passageText: a.passageText, today: a.today })
    : buildDocRequest({ matter: a.matter, matterId: a.matterId, docType: a.def.id as DocTypeId, sectionId: a.section as SectionKey,
        instruction: a.instruction, requestId: a.requestId, passageText: a.passageText, today: a.today, hindiLines: a.hindiLines })

/**
 * The one pure function: for one case, one task and one side, the upstream body the live relay would send and the
 * exact request JSON the browser would send to it. Every refusal sends nothing.
 */
export function buildCompareRequest(input: CompareInput): CompareReady | CompareRefusal {
  const { case: c, task, side, settings } = input
  if (task !== 'section' && task !== 'facts' && task !== 'change') return refuse('bad_input', 'unknown task')
  if (typeof side?.model !== 'string' || side.model.trim() === '') return refuse('bad_input', 'missing model')
  if (side.level === undefined || side.level === '' || !(LEVELS as readonly string[]).includes(side.level)) {
    return refuse('level_missing', 'a level is needed on both sides')
  }
  const level = side.level as AnthropicCall['model'] extends never ? never : (typeof LEVELS)[number]
  const def = definitionFor(c.docTypeId)
  if (def === null) return refuse('bad_input', 'unknown paper type')
  const matterId = input.matterId ?? UUID_SAFE(c.docTypeId)
  const requestId = input.requestId ?? `compare-${c.id}`
  const today = input.today ?? indiaDay(Date.now())
  const hindiLines = input.hindiLines ?? false
  const noPassages = (): null => null

  let matter: MatterBodyV1 = c.matter
  let raw: ReturnType<typeof buildSectionRequest> | ReturnType<typeof buildDocRequest>
  let map: MaskMap
  try {
    if (task === 'facts') {
      const source = c.source
      const registerMap = buildMaskMapFromParties(matter.parties)
      const firstMap = withRequestHidden(registerMap, null, matter, { task: 'extract', maskedText: maskDeep(source, registerMap) },
        { task: 'extract', maskedText: source })
      const request: ExtractRequest = { task: 'extract', matterId, requestId, maskedText: maskDeep(source, firstMap), today }
      map = firstMap
      raw = request as unknown as ReturnType<typeof buildSectionRequest>
    } else {
      if (typeof input.section !== 'string' || input.section === '') return refuse('bad_input', 'missing section')
      const sectionKey = input.section
      const sectionDef = def.sections.find((s) => s.key === sectionKey)
      if (sectionDef === undefined) return refuse('bad_input', 'unknown section', { section: sectionKey })
      // Saved text for earlier sections: a section with contextFrom is refused without it; both sides get the same map.
      const needed = sectionDef.contextFrom
      if (needed.length > 0) {
        if (input.savedSections === undefined || needed.some((k) => input.savedSections?.[k] === undefined)) {
          return refuse('needs_saved_sections', 'saved sections are needed for this section', { section: sectionKey })
        }
      }
      if (input.savedSections !== undefined) {
        for (const [key, text] of Object.entries(input.savedSections)) {
          if (text === undefined || text === '' || (Array.isArray(text) && text.length === 0)) continue
          matter = appendRevision(matter, key, paragraphsOf(text), { instruction: null, model: null, promptVersion: null,
            at: `${today}T00:00:00.000Z` })
        }
      }
      if (task === 'change') {
        const change = c.key.changes.find((ch) => ch.id === input.changeId)
        if (change === undefined) return refuse('bad_input', 'unknown change', { section: sectionKey })
        matter = appendRevision(matter, sectionKey, change.currentText.map((t, i) => ({ id: `cur-${i + 1}`, text: t, factIds: [], basis: null })),
          { instruction: null, model: null, promptVersion: null, at: `${today}T00:00:00.000Z` })
        raw = buildRaw({ matter, def, section: sectionKey, instruction: change.change, matterId, requestId, today, hindiLines, passageText: noPassages })
      } else {
        raw = buildRaw({ matter, def, section: sectionKey, instruction: null, matterId, requestId, today, hindiLines, passageText: noPassages })
      }
      const registerMap = buildMaskMapFromParties(matter.parties)
      map = withRequestHidden(registerMap, def, matter, raw)
    }
  } catch (error) {
    return refuse('build_refused', error instanceof Error && /sworn section/.test(error.message) ? 'sworn section needs a basis' : 'request could not be built')
  }

  const outgoing = buildOutgoing('model', raw as unknown as OutgoingBodies['model'], map)
  if (!outgoing.ok) return refuse('request_refused', outgoing.message)
  const sentRequest = outgoing.body.json
  const parsed = parseRequest(JSON.parse(sentRequest) as unknown)
  if (parsed === null) return refuse('request_refused', 'the relay would refuse this request')

  const fn = isDocRequest(parsed) ? docPromptName(parsed) : promptNameFor(parsed as unknown as Parameters<typeof promptNameFor>[0])
  const needsLanguage = (parsed.task === 'draft_section' || parsed.task === 'revise_section') && parsed.language === 'hi'
  const common = settings.prompts['system.common']
  if (common === undefined) return refuse('prompt_missing', 'a prompt record is missing', { record: 'system.common' })
  const taskRecord = settings.prompts[fn]
  if (taskRecord === undefined) return refuse('prompt_missing', 'a prompt record is missing', { record: fn })
  const language = needsLanguage ? settings.prompts['system.language.hi'] ?? null : null
  if (needsLanguage && language === null) return refuse('prompt_missing', 'a prompt record is missing', { record: 'system.language.hi' })

  const call: AnthropicCall = { model: side.model, ...modelPayload(parsed, { common, task: taskRecord, language }, toolFor),
    maxOutputTokens: taskRecord.maxOutputTokens }
  const body = buildBody(call, settings.outputMode, level)
  return { ok: true, body, bodyJson: JSON.stringify(body), sentRequest, map }
}

/** The answer's text with the very names of the case, put back through the very map that masked the request. */
export function namesBack<T>(map: MaskMap, value: T): T {
  return unmaskDeep(value, map)
}

/** The stop reason as the reply said it: the app's own three words. */
export function stopOf(raw: string | null | undefined): CompareStop {
  if (raw === 'end_turn' || raw === 'tool_use') return 'end'
  if (raw === 'max_tokens') return 'length'
  return 'other'
}

/** One finished section answer of a comparison draft, as the reply said it. */
export interface FinishedAnswer {
  section: string
  text: string
  stopReason?: string | null
}

/** The draft as keyTypes.ts's DraftUnderTest defines it (same fields; the type is not imported to stay apart). */
export interface DraftUnderTest {
  caseId: string
  side: SideName
  draftNo: 1 | 2
  language: 'en' | 'hi'
  sections: Record<string, string>
  citationsSupplied: string[]
  stopReason: CompareStop
}

/** A finished set of answers, as one draft under test: any 'other' stop makes the draft 'other', else any cut-off is
 * 'length', else 'end'. */
export function draftUnderTest(i: { caseId: string; side: SideName; draftNo: 1 | 2; language: 'en' | 'hi';
  answers: readonly FinishedAnswer[]; citationsSupplied?: readonly string[] }): DraftUnderTest {
  const stops = i.answers.map((a) => stopOf(a.stopReason))
  const stopReason: CompareStop = stops.includes('other') ? 'other' : stops.includes('length') ? 'length' : 'end'
  const sections: Record<string, string> = {}
  for (const a of i.answers) sections[a.section] = a.text
  return { caseId: i.caseId, side: i.side, draftNo: i.draftNo, language: i.language, sections,
    citationsSupplied: [...(i.citationsSupplied ?? [])], stopReason }
}

/** One draft of one section of the old side, as the comparison collected it. */
export interface SavedDraft {
  side: SideName
  section: string
  draftNo: 1 | 2
  stopReason?: string | null
  text: string
}

/**
 * The old side's draft 1 of each earlier section when it is good (ends, not cut off, with words), else its draft 2;
 * neither good: refused, named by section.
 */
export function savedSectionsFrom(drafts: readonly SavedDraft[]): { ok: true; savedSections: Record<string, string> }
  | CompareRefusal {
  const sections: string[] = []
  for (const d of drafts) if (d.side === 'old side' && !sections.includes(d.section)) sections.push(d.section)
  const savedSections: Record<string, string> = {}
  for (const section of sections) {
    const mine = (n: 1 | 2) => drafts.find((d) => d.side === 'old side' && d.section === section && d.draftNo === n)
    const good = (d: SavedDraft | undefined): d is SavedDraft =>
      d !== undefined && stopOf(d.stopReason) === 'end' && d.text.trim() !== ''
    const one = mine(1)
    const two = mine(2)
    if (good(one)) savedSections[section] = one.text
    else if (good(two)) savedSections[section] = two.text
    else return refuse('saved_section_not_good', 'neither old side draft of this section is good', { section })
  }
  return { ok: true, savedSections }
}
