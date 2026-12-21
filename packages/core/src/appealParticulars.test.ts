// Appeal particulars: the advocate's typed values survive a save and a reopen, an old draft without them opens
// unchanged, and the export gate clears once the required court fee is entered.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1 } from './matter'
import { emptyMatter, parseMatterBody } from './matterOps'
import { appealParticularsView } from './doctypes/appeals'
import { exportGate } from './exportGate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { AnnexureReport } from './export'

describe('appeal particulars saved with the matter', () => {
  it('keeps the typed court fee with its spaces, trimmed only in the view that checks it', () => {
    const body: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'first_appeal', fieldValues: { court_fee: 'Rs 500 paid ' } }
    const read = parseMatterBody(body)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter.fieldValues).toEqual({ court_fee: 'Rs 500 paid ' })
    expect(appealParticularsView('first_appeal', read.matter.fieldValues).missingRequired).toEqual([])
  })

  it('shows the typed court fee with its spaces in the panel row', () => {
    expect(appealParticularsView('first_appeal', { court_fee: 'Rs 500 paid ' }).rows[0]?.typed).toBe('Rs 500 paid ')
  })

  it('keeps the typed particulars through a parse and a save', () => {
    const body: MatterBodyV1 = {
      ...emptyMatter(), docTypeId: 'first_appeal',
      fieldValues: { court_fee: 'Rs 5,000', valuation: 'Rs 1,00,000' },
    }
    const read = parseMatterBody(body)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter.fieldValues).toEqual({ court_fee: 'Rs 5,000', valuation: 'Rs 1,00,000' })
    const again = parseMatterBody(JSON.parse(JSON.stringify(read.matter)) as Record<string, unknown>)
    expect(again).toEqual(read)
  })

  it('opens an old draft without fieldValues unchanged and writes no field back', () => {
    const old: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'first_appeal' }
    const read = parseMatterBody(old)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter).toEqual(old)
    expect(read.matter).not.toHaveProperty('fieldValues')
  })

  it('passes the appeal_particulars gate once the court fee is entered and parsed', () => {
    const base: MatterBodyV1 = {
      ...emptyMatter(),
      docTypeId: 'first_appeal',
      caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'No. 1',
        advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'Appellant',
        deponent: 'Invented Person', place: 'Invented Town', date: '1 January 2099' },
      parties: [
        { id: 'p-1', role: 'petitioner', order: 1, name: 'Invented Appellant', aliases: [], description: '' },
        { id: 'p-2', role: 'respondent', order: 2, name: 'Invented Respondent', aliases: [], description: '' },
      ],
    }
    const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
    const report: AnnexureReport = { items: [], complete: true }
    const gateFor = (matter: MatterBodyV1) => exportGate({
      matter, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: report, importPending: false, defects: [], documentId: 'first_appeal',
    })

    const before = gateFor(base)
    expect(before.items.find((item) => item.id === 'appeal_particulars')?.status).toBe('block')
    expect(before.blockedBy).toContain('appeal_particulars')

    const saved = parseMatterBody({ ...base, fieldValues: { court_fee: 'Rs 5,000' } })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    const after = gateFor(saved.matter)
    expect(after.items.find((item) => item.id === 'appeal_particulars')?.status).toBe('pass')
    expect(after.blockedBy).not.toContain('appeal_particulars')
  })
})
