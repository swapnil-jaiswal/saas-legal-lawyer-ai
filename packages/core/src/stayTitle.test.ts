// Per-document stay title override: the title lines of the stay application can be edited for one draft, kept in
// the matter body as an extension field, and with no override the printed title is byte-for-byte the shipped one.
import { describe, expect, it } from 'vitest'
import { buildPart } from './parts'
import { parseMatterBody } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'
import type { PartContext, PartValues } from './export'
import {
  applyStayTitleOverride, defaultStayTitleLines, parseStayTitleOverride, readStayTitleOverride, sameStayTitleLines,
  STAY_TITLE_OVERRIDE_KEY, STAY_TITLE_PLACEHOLDERS, unknownStayTitlePlaceholders, withStayTitleOverride,
} from './stayTitle'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: true, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
})

const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Invented Deponent' }

const stayTitle = (t: CourtTemplateV1, m: MatterBodyV1): ReturnType<typeof buildPart> => {
  let n = 0
  const ctx: PartContext = { matter: m, template: t, labels: new Map(), values: VALUES }
  return buildPart('stay_title', ctx, () => `id-${++n}`)
}

const lines = (blocks: ReturnType<typeof buildPart>['blocks']): string[] =>
  blocks.filter((b) => b.kind === 'paragraph' || b.kind === 'heading')
    .map((b) => (b.kind === 'paragraph' || b.kind === 'heading' ? b.runs.map((r) => r.text).join('') : ''))

describe('stay title override: reading and storing one draft\'s lines', () => {
  it('reads nothing from a draft without an override, and stores one under the extension key', () => {
    const m = matter()
    expect(readStayTitleOverride(m)).toBeNull()
    const edited = withStayTitleOverride(m, ['Invented Court', 'In re:'])
    expect(readStayTitleOverride(edited)?.lines).toEqual(['Invented Court', 'In re:'])
    // The key is not one the matter contract names, so parseMatterBody keeps it as an extension field.
    const parsed = parseMatterBody(edited)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) throw new Error(parsed.errors.join(', '))
    expect((parsed.matter as unknown as Record<string, unknown>)[STAY_TITLE_OVERRIDE_KEY]).toBeDefined()
    expect(readStayTitleOverride(parsed.matter)?.lines).toEqual(['Invented Court', 'In re:'])
  })

  it('does not change the matter it is given, and reset removes the key', () => {
    const m = matter()
    const edited = withStayTitleOverride(m, ['Zq line'])
    expect((m as unknown as Record<string, unknown>)[STAY_TITLE_OVERRIDE_KEY]).toBeUndefined()
    const reset = withStayTitleOverride(edited, null)
    expect(readStayTitleOverride(reset)).toBeNull()
    expect(STAY_TITLE_OVERRIDE_KEY in (reset as unknown as Record<string, unknown>)).toBe(false)
  })

  it('reads damaged stored values tolerantly: wrong kind, version or lines read as no override', () => {
    expect(parseStayTitleOverride(null)).toBeNull()
    expect(parseStayTitleOverride('text')).toBeNull()
    expect(parseStayTitleOverride({ kind: 'other', version: 1, lines: ['Zq'] })).toBeNull()
    expect(parseStayTitleOverride({ kind: 'arzi-stay-title', version: 2, lines: ['Zq'] })).toBeNull()
    expect(parseStayTitleOverride({ kind: 'arzi-stay-title', version: 1, lines: 'Zq' })).toBeNull()
    // A bad entry is dropped on its own and the rest kept.
    expect(parseStayTitleOverride({ kind: 'arzi-stay-title', version: 1, lines: ['Zq', 7, null, 'Second'] }))
      .toEqual(['Zq', 'Second'])
  })

  it('keeps an empty line list as an override of its own', () => {
    const m = withStayTitleOverride(matter(), [])
    expect(readStayTitleOverride(m)?.lines).toEqual([])
    expect(sameStayTitleLines([], ['a'])).toBe(false)
    expect(sameStayTitleLines(['a', 'b'], ['a', 'b'])).toBe(true)
  })
})

describe('stay title override: laying the lines over the template', () => {
  it('with no override leaves the printed stay title byte-for-byte as it was', () => {
    const t = tpl()
    const before = JSON.stringify(t)
    const m = matter({ caseDetails: { court: 'Invented Court', bench: 'Invented Bench', applicationNumber: 'Zq-App-7' } })
    const applied = applyStayTitleOverride(t, null)
    expect(applied).toBe(t)
    expect(JSON.stringify(applied)).toBe(before)
    expect(stayTitle(applied, m)).toEqual(stayTitle(t, m))
  })

  it('replaces the title lines on a copy, keeping the heading and alignment of the block', () => {
    const t = tpl()
    t.parts.stayTitle = { heading: 'Invented Heading', lines: [...t.parts.stayTitle.lines], align: 'left' }
    const before = JSON.stringify(t)
    const applied = applyStayTitleOverride(t, { kind: 'arzi-stay-title', version: 1,
      lines: ['{{court}}, {{bench}}', 'Stay Application in {{case_number}}'] })
    expect(JSON.stringify(t)).toBe(before)
    expect(applied.parts.stayTitle.heading).toBe('Invented Heading')
    expect(applied.parts.stayTitle.align).toBe('left')
    const m = matter({ caseDetails: { court: 'Invented Court', bench: 'Invented Bench',
      applicationNumber: 'Zq-App-7', caseNumber: 'Invented Case 9' } })
    expect(lines(stayTitle(applied, m).blocks)).toEqual(['Invented Heading', 'Invented Court, Invented Bench',
      'Stay Application in Invented Case 9'])
  })

  it('prints the edited lines when the override came from the matter body', () => {
    const t = tpl()
    const m = withStayTitleOverride(matter({ caseDetails: { court: 'Invented Court', applicationNumber: 'Zq-App-7' } }),
      ['In the matter of {{court}}', 'Stay Application No. {{application_number}}', ''])
    const override = readStayTitleOverride(m)
    expect(override).not.toBeNull()
    const applied = applyStayTitleOverride(t, override)
    expect(lines(stayTitle(applied, m).blocks)).toEqual(['In the matter of Invented Court',
      'Stay Application No. Zq-App-7'])
  })

  it('offers the default lines and explains every placeholder the default lines use', () => {
    const t = tpl()
    const def = defaultStayTitleLines(t)
    expect(def).toEqual(t.parts.stayTitle.lines)
    const known = new Set(STAY_TITLE_PLACEHOLDERS.map((p) => p.token))
    for (const token of def.join('\n').match(/\{\{[a-z_]+\}\}/g) ?? []) {
      expect(known.has(token as `{{${string}}}`), token).toBe(true)
    }
    expect(unknownStayTitlePlaceholders(['{{court}} and {{invented_thing}}'])).toEqual(['{{invented_thing}}'])
  })
})
