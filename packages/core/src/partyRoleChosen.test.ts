// A party added in the register whose role the advocate has not chosen yet (review6b Sol 9, piece K3). The unchosen
// mark is stored on the party (roleChosen: false), survives a save and a reload, keeps the name and aliases masked
// exactly as for any party, holds the export gate with a named repair and never prints as the placeholder role.
import { describe, expect, it } from 'vitest'
import { parseMatterBody, causeTitle } from './matterOps'
import { buildMaskMapFromParties, mask } from './masking'
import { exportGate } from './exportGate'
import type { AnnexureReport, ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'

const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as CourtTemplateV1
const report: AnnexureReport = { items: [], complete: true }
const AT = '2031-04-05T09:00:00.000Z'

const waiting: Party = { id: 'p-1', role: 'other_person', order: 1, name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'],
  description: '', roleChosen: false }
const petitioner: Party = { id: 'p-2', role: 'petitioner', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' }
const respondent: Party = { id: 'p-3', role: 'respondent', order: 3, name: 'Kestrel Vindane', aliases: [], description: '' }

const body = (parties: Party[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'Made-up facts.',
  reliefSought: '', stay: { sought: false, interimRelief: '' }, parties, facts: [], chronology: [], annexures: [],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench' },
})
const gateOf = (parties: Party[]) => exportGate({
  matter: body(parties), template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: report, importPending: false, defects: [],
} as ExportGateInput)
const item = (g: ReturnType<typeof exportGate>, id: 'party_role_missing' | 'details_missing') =>
  g.items.find((one) => one.id === id)

describe('the stored unchosen-role mark', () => {
  it('survives reading a stored draft and drops the true and absent values silently', () => {
    const stored = {
      kind: 'matter', version: 1, entryMode: 'full_form', createdAt: AT,
      parties: [
        { id: 'p-1', role: 'other_person', order: 1, name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'],
          description: '', roleChosen: false },
        { id: 'p-2', role: 'petitioner', order: 2, name: 'Mirel Tandakar', aliases: [], description: '', roleChosen: true },
        { id: 'p-3', role: 'respondent', order: 3, name: 'Kestrel Vindane', aliases: [], description: '' },
      ],
    }
    const parsed = parseMatterBody(stored)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter.parties[0]).toEqual(waiting)
    expect('roleChosen' in parsed.matter.parties[1]!).toBe(false)
    expect('roleChosen' in parsed.matter.parties[2]!).toBe(false)
  })

  it('keeps an older draft without the flag reading as a chosen role: the gate stays open', () => {
    const g = gateOf([petitioner, respondent])
    expect(item(g, 'party_role_missing')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('refuses any value of the flag other than true or false, never guessing', () => {
    const parsed = parseMatterBody({ kind: 'matter', version: 1, entryMode: 'full_form',
      parties: [{ id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '',
        roleChosen: 'yes' }] })
    expect(parsed.ok).toBe(false)
    if (parsed.ok) return
    expect(parsed.errors.some((line) => line.includes('roleChosen'))).toBe(true)
  })
})

describe('the name of an unchosen party is masked exactly as any party', () => {
  it('masks the name and its aliases under the same token by order', () => {
    const map = buildMaskMapFromParties([waiting, petitioner])
    expect(mask('Zorvan Quillfeather and Z. Quillfeather wrote to Mirel Tandakar.', map))
      .toBe('[[PARTY_1]] and [[PARTY_1]] wrote to [[PARTY_2]].')
  })
})

describe('the export gate names a party without a role', () => {
  it('blocks with one named repair per named party still waiting, and never counts it as another role', () => {
    const g = gateOf([waiting, petitioner, respondent])
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toEqual(['party_role_missing'])
    expect(item(g, 'party_role_missing')).toEqual({
      id: 'party_role_missing', status: 'block', detail: ['Choose a role for Zorvan Quillfeather'],
    })
    // Not reported as a party whose role is not printed: the placeholder role is not the advocate's choice.
    expect(item(g, 'details_missing')?.detail.some((line) => line.includes('whose role is not printed'))).toBe(false)
  })

  it('does not block on a blank new row, whose name the advocate has not given yet', () => {
    const blank: Party = { id: 'p-0', role: 'other_person', order: 1, name: '  ', aliases: [], description: '',
      roleChosen: false }
    const g = gateOf([blank, petitioner, respondent])
    expect(item(g, 'party_role_missing')?.status).toBe('pass')
  })

  it('lists every waiting party in register order and no hidden word', () => {
    const second: Party = { id: 'p-4', role: 'other_person', order: 4, name: 'An Invented Fourth Person', aliases: [],
      description: '', roleChosen: false }
    const gem: Party = { id: 'h-1', role: 'other_person', order: 5, name: 'Zentapur school', aliases: [], description: '',
      hidden: true }
    const g = gateOf([second, gem, waiting, petitioner, respondent])
    expect(item(g, 'party_role_missing')?.detail)
      .toEqual(['Choose a role for Zorvan Quillfeather', 'Choose a role for An Invented Fourth Person'])
  })

  it('passes once a role is chosen and the party is counted under it', () => {
    const chosen: Party = { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }
    const g = gateOf([chosen, respondent])
    expect(item(g, 'party_role_missing')).toEqual({ id: 'party_role_missing', status: 'pass', detail: [] })
    expect(g.canExport).toBe(true)
  })
})

describe('the Word parts never print an unchosen party under the placeholder role', () => {
  it('leaves it out of the cause title sides until a role is chosen', () => {
    const title = causeTitle(body([waiting, petitioner, respondent]))
    expect(title.petitioners.map((p) => p.id)).toEqual(['p-2'])
    expect(title.respondents.map((p) => p.id)).toEqual(['p-3'])
    expect(title.proforma).toEqual([])
  })
})
