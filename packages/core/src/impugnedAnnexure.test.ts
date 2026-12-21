// Decision of the product owner (n21 review, Opus #4 and Sol #4): the advocate ticks the annexure that is the impugned
// order or decree. An appeal cannot be exported until one is ticked, and the index and the PDF both read the same
// function: every annexure is listed, the ticked one first. An old draft with no tick is asked, never guessed.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { buildIndexPlan, listedAnnexures, impugnedAnnexuresOf, requiresImpugnedAnnexure } from './indexPlan'
import { applicationIdsFor } from './filingApplications'
import { parseMatterBody } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput } from './export'
import type { Annexure, MatterBodyV1 } from './matter'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const annex = (id: string, description: string, over: Partial<Annexure> = {}): Annexure =>
  ({ id, label: `A-${id}`, description, date: null, attached: true, scanned: false, ...over })
const matter = (annexures: Annexure[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures, interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const gate = (documentId: string, annexures: Annexure[], report: ExportGateInput['annexures'] = { items: [], complete: true }) => exportGate({
  matter: matter(annexures), template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: report, importPending: false, defects: [], documentId,
} as ExportGateInput)
const item = (g: ReturnType<typeof gate>, id: string) => g.items.find((one) => one.id === id)

const LIST = [annex('1', 'Invented rent receipt'), annex('2', 'Invented certified copy of the order'), annex('3', 'Invented plaint copy')]
const TICKED = [LIST[0]!, { ...LIST[1]!, impugned: true }, LIST[2]!]

describe('the one rule for the annexures a file lists', () => {
  it('lists every annexure of an appeal, the ticked one first, the others in their own order', () => {
    expect(listedAnnexures('first_appeal', TICKED).map((a) => a.id)).toEqual(['2', '1', '3'])
  })

  it('never drops an annexure, whatever its description says', () => {
    const odd = [annex('1', ''), annex('2', 'Certified copy of decree dated 1 January', { impugned: true }), annex('3', 'Impugned order')]
    expect(listedAnnexures('second_appeal', odd).map((a) => a.id).sort()).toEqual(['1', '2', '3'])
  })

  it('does not guess from the description when nothing is ticked: the list stays as it is', () => {
    const named = [annex('1', 'Rent receipt'), annex('2', 'Impugned order')]
    expect(listedAnnexures('fafo', named).map((a) => a.id)).toEqual(['1', '2'])
    expect(impugnedAnnexuresOf('fafo', named)).toEqual([])
  })

  it('puts several ticked annexures first, in their own order (an order and the decree it follows)', () => {
    const many = [annex('1', 'x'), annex('2', 'y', { impugned: true }), annex('3', 'z', { impugned: true })]
    expect(listedAnnexures('first_appeal', many).map((a) => a.id)).toEqual(['2', '3', '1'])
  })

  it('leaves a petition and any other document exactly as entered, even if an old tick is stored', () => {
    expect(listedAnnexures('petition', TICKED).map((a) => a.id)).toEqual(['1', '2', '3'])
    expect(listedAnnexures('misc_application', TICKED).map((a) => a.id)).toEqual(['1', '2', '3'])
  })

  it('asks the tick of the four appeals and of nothing else', () => {
    for (const id of ['first_appeal', 'second_appeal', 'fafo', 'special_appeal']) expect(requiresImpugnedAnnexure(id)).toBe(true)
    for (const id of ['petition', 'stay', 'misc_application', 'condonation_application']) expect(requiresImpugnedAnnexure(id)).toBe(false)
  })

  it('gives the same rows in the index as the shared function gives the PDF', () => {
    const plan = buildIndexPlan([], matter(TICKED), tpl(), 'first_appeal')
    expect(plan.rows.map((row) => row.annexureLabel)).toEqual(listedAnnexures('first_appeal', TICKED).map((a) => a.label))
    expect(plan.rows.map((row) => row.annexureLabel)).toEqual(['A-2', 'A-1', 'A-3'])
  })
})

describe('the export gate for an appeal', () => {
  it('blocks, with its own item, when no annexure is ticked, even if one is described as the impugned order', () => {
    const g = gate('first_appeal', [annex('1', 'Impugned order')])
    expect(item(g, 'impugned_order_missing')).toMatchObject({ status: 'block' })
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toContain('impugned_order_missing')
  })

  it('blocks an appeal with no annexure at all', () => {
    expect(item(gate('second_appeal', []), 'impugned_order_missing')?.status).toBe('block')
  })

  it('passes once one annexure is ticked, and does not warn about the others', () => {
    const g = gate('first_appeal', TICKED)
    expect(item(g, 'impugned_order_missing')?.status).toBe('pass')
    expect(item(g, 'annexures')?.status).toBe('pass')
  })

  it('blocks when the ticked annexure has no file attached, while the annexures row warns', () => {
    const g = gate('fafo', [annex('1', 'Order', { impugned: true, attached: false })],
      { items: [{ annexureId: '1', label: 'A-1', status: 'not_attached', referencedIn: [], query: null }], complete: true })
    expect(item(g, 'impugned_order_missing')?.status).toBe('block')
    expect(item(g, 'annexures')?.status).toBe('warn')
    expect(g.canExport).toBe(false)
  })

  it('blocks when the report says the ticked annexure is not attached, even if the draft still flags it', () => {
    const g = gate('fafo', [annex('1', 'Order', { impugned: true, attached: true })],
      { items: [{ annexureId: '1', label: 'A-1', status: 'not_attached', referencedIn: [], query: null }], complete: true })
    expect(item(g, 'impugned_order_missing')?.status).toBe('block')
  })

  it('asks nothing of a petition, a stay or an application', () => {
    for (const id of ['petition', 'stay', 'misc_application']) {
      expect(item(gate(id, []), 'impugned_order_missing')?.status).toBe('pass')
    }
  })
})

describe('an old appeal draft', () => {
  const body = (annexures: unknown[]) => ({ ...matter([]), annexures })
  it('loads unchanged when no tick is stored', () => {
    const parsed = parseMatterBody(body([{ id: '1', label: 'A-1', description: 'Order', date: null, attached: true, scanned: false }]))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.matter.annexures[0]).not.toHaveProperty('impugned')
  })

  it('keeps a stored tick, and reads only a real true as a tick', () => {
    const base = { id: '1', label: 'A-1', description: 'Order', date: null, attached: true, scanned: false }
    const parsed = parseMatterBody(body([{ ...base, impugned: true }, { ...base, id: '2', impugned: 'yes' }, { ...base, id: '3', impugned: false }]))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.matter.annexures.map((a) => a.impugned === true)).toEqual([true, false, false])
      expect(parsed.matter.annexures[2]).not.toHaveProperty('impugned')
    }
  })
})

describe('condonation of delay as a filing choice of an appeal', () => {
  it('is offered for every appeal, after the main paper, and the petition list is unchanged', () => {
    for (const id of ['first_appeal', 'second_appeal', 'fafo', 'special_appeal']) {
      const ids = applicationIdsFor(id)
      expect(ids[0]).toBe('main')
      expect(ids).toContain('condonation_application')
    }
    expect(applicationIdsFor('petition')).toContain('condonation_application')
  })
})
