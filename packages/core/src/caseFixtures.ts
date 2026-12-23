// Invented data for the tests of the case register. Never imported by product code. Planner-owned.
import type { CaseEntry, CasePerson, CaseRecord, CaseStamp, CaseVersion, FactContent, OrderContent, DateContent, PaperRecord } from './caseTypes'
import { emptyMatter } from './matterOps'
import type { ChronologyEntry, Fact, MatterBodyV1, SectionDraft } from './matter'
import type { DraftMeta } from './types'

export const AT = '2031-03-01T10:00:00.000Z'
export const LATER = '2031-04-01T10:00:00.000Z'
/** A stamp whose ids are new-1, new-2 and so on. */
export const stampOf = (prefix = 'new', at = AT, device = 'dev-a'): CaseStamp => {
  let count = 0
  return { at, device, newId: () => `${prefix}-${++count}` }
}
export const factOf = (text: string, asOn: string | null = null): FactContent => ({ kind: 'fact', text, asOn })
export const dateOf = (text: string, date = '2031-01-09'): DateContent => ({ kind: 'date', text, date, dateText: '9 January 2031', asOn: null })
export const orderOf = (text: string): OrderContent => ({ kind: 'order', text, court: 'Invented Tribunal', date: '2031-01-05',
  reference: 'R-1', finality: 'interim', state: 'in_force' })
export const versionOf = (id: string, over: Partial<CaseVersion> = {}): CaseVersion => ({ id, content: factOf('The shop was sealed.'),
  standing: 'ours', by: null, source: { kind: 'paper', draftId: 'd1', title: 'Invented petition' }, reason: null, after: [],
  approvedAt: AT, device: 'dev-a', ...over })
export const entryOf = (id: string, ...versions: unknown[]): CaseEntry => ({ id, versions })
export const personOf = (id: string, name: string, aliases: string[] = []): CasePerson => ({ id, name, aliases, kind: 'party', hide: [] })
export const caseRecordOf = (over: Partial<CaseRecord> = {}): CaseRecord => ({ schemaVersion: 1, id: 'd1',
  name: { value: 'Invented case 2031', at: AT, device: 'dev-a' }, people: [], entries: [], papers: [], deleted: false, ...over })
export const paperFact = (id: string, text: string, status: Fact['status'] = 'confirmed'): Fact =>
  ({ id, text, source: 'advocate', status, quote: null, createdAt: AT })
export const paperDate = (id: string, event: string, status: Fact['status'] = 'confirmed'): ChronologyEntry =>
  ({ id, date: '2031-01-09', dateText: '9 January 2031', event, factIds: [], annexureId: null, quote: null, status })
export const matterOf = (over: Partial<MatterBodyV1> & Record<string, unknown> = {}): MatterBodyV1 => ({ ...emptyMatter(), ...over })
export const sectionOf = (sectionId: SectionDraft['sectionId'], text: string, factIds: string[] = []): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null,
    model: 'm-test', promptVersion: 'v-test', paragraphs: [{ id: `${sectionId}-p1`, text, factIds, basis: null }] }] })
export const paperOf = (id: string, body: Record<string, unknown> = matterOf(), over: Partial<DraftMeta> = {}): PaperRecord =>
  ({ schemaVersion: 1, body, meta: { id, title: `Invented paper ${id}`, status: 'in_progress', dueDate: null, urgent: false,
    nextDate: null, orderNote: '', paperSize: 'legal', createdAt: AT, updatedAt: AT, versions: { d: 1 }, revision: 1, deleted: false, ...over } })
export const linkOf = (itemId: string, entryId: string, version: CaseVersion): import('./caseTypes').CaseItemLink =>
  ({ itemKind: version.content.kind, itemId, entryId, versionId: version.id, words: version.content, direction: 'taken', at: AT,
    decision: null, declined: null })
