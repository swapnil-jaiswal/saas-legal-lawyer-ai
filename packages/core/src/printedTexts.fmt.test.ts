// FM4 (matterOps.ts, printedTexts.ts and the Entry form): the new details a draft carries are kept on every round
// trip, and the download gate reads exactly the new texts the file prints: the stay application's own number, the
// deponent's particulars and the parties in the stay title, and no annexure in the stay file.
import { describe, expect, it } from 'vitest'
import { parseMatterBody } from './matterOps'
import { printedTexts } from './printedTexts'
import { COURT_TEMPLATE_DATA } from './templateData'
import { earlierPetitionChoice } from './filingChoices'
import { BLANK_DETAIL } from './parts'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: true, interimRelief: '' },
  parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar'),
    party('d1', 'deponent', 1, 'Rovan Selk', { age: 'Zq-age-41', parentage: 'Zq-parentage', address: 'Zq-address' })],
  facts: [], chronology: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [],
  annexures: [{ id: 'a1', label: 'Annexure No. 1', description: 'Zq-annexure-description', date: null, attached: true, scanned: false }],
  caseDetails: { deponent: 'Rovan Selk', applicationNumber: 'Zq-app-number', earlierPetition: 'none_filed' },
  ...over,
})
const asBody = (m: MatterBodyV1): Record<string, unknown> => JSON.parse(JSON.stringify(m)) as Record<string, unknown>

describe('FM4: a draft keeps the new details', () => {
  it('keeps the application number, the earlier-petition choice and the party particulars on a round trip', () => {
    const parsed = parseMatterBody(asBody(matter()))
    if (!parsed.ok) throw new Error(parsed.errors.join('; '))
    expect(parsed.matter.caseDetails).toMatchObject({ applicationNumber: 'Zq-app-number', earlierPetition: 'none_filed' })
    expect(parsed.matter.parties.find((p) => p.id === 'd1')).toMatchObject({ age: 'Zq-age-41', parentage: 'Zq-parentage', address: 'Zq-address' })
  })

  it('opens a draft saved before these fields exactly as before, with no particulars added', () => {
    const old = asBody(matter({ caseDetails: {}, parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather')] }))
    const parsed = parseMatterBody(old)
    if (!parsed.ok) throw new Error(parsed.errors.join('; '))
    expect(Object.keys(parsed.matter.parties[0] ?? {}).sort()).toEqual(['aliases', 'description', 'id', 'name', 'order', 'role'])
  })

  it('refuses a particular that is not text, and names the field without its value', () => {
    const body = asBody(matter())
    ;(body.parties as Record<string, unknown>[])[2]!.age = 41
    const parsed = parseMatterBody(body)
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.errors.join(' ')).toMatch(/age/)
  })
})

describe('FM4: the gate reads exactly what the file prints', () => {
  const texts = (m: MatterBodyV1, document: 'petition' | 'stay', t: CourtTemplateV1 | null = tpl()) =>
    printedTexts(m, document, t).map((p) => p.text)

  it('reads the application number in the stay file, and not in the petition', () => {
    expect(texts(matter(), 'stay')).toContain('Zq-app-number')
    expect(texts(matter(), 'petition')).not.toContain('Zq-app-number')
  })

  it('reads the deponent\'s particulars where the affidavit line prints them, and not when the template has no such line', () => {
    for (const document of ['petition', 'stay'] as const) {
      expect(texts(matter(), document)).toEqual(expect.arrayContaining(['Zq-age-41', 'Zq-parentage', 'Zq-address']))
    }
    const t = tpl(); delete t.parts.affidavitOpening
    expect(texts(matter(), 'petition', t)).not.toContain('Zq-age-41')
  })

  it('never reads the particulars of a party who is not the deponent printed', () => {
    const m = matter({ caseDetails: { deponent: 'Zorvan Quillfeather' } })
    expect(texts(m, 'petition')).not.toContain('Zq-age-41')
  })

  it('reads the parties\' names in the stay title that prints them through {{parties}}', () => {
    expect(texts(matter(), 'stay')).toEqual(expect.arrayContaining(['Zorvan Quillfeather', 'Mirel Tandakar']))
  })

  it('reads no annexure in the stay file, whose index lists none', () => {
    expect(texts(matter(), 'stay')).not.toContain('Zq-annexure-description')
    expect(texts(matter(), 'petition')).toContain('Zq-annexure-description')
  })
})

// FM4, the other direction: what the template does not ask for, and what the advocate did not enter, is never read,
// and no reader ever invents a particular.
describe('FM4: nothing is read that the template does not ask for', () => {
  const texts = (m: MatterBodyV1, document: 'petition' | 'stay', t: CourtTemplateV1 | null = tpl()) =>
    printedTexts(m, document, t).map((p) => p.text)

  it('reads no application number when the stay title has no place for it, nor a blank one', () => {
    const t = tpl(); t.parts.stayTitle = { heading: null, lines: ['{{court}}', '{{parties}}'], align: 'center' }
    expect(texts(matter(), 'stay', t)).not.toContain('Zq-app-number')
    const blank = matter({ caseDetails: { applicationNumber: '   ', earlierPetition: 'filed' } })
    expect(texts(blank, 'stay')).not.toContain('Zq-app-number')
    expect(texts(blank, 'stay')).not.toContain('   ')
  })

  it('reads the application number in the stay file only, whatever the title holds', () => {
    const t = tpl(); t.parts.stayTitle = { heading: null, lines: ['Application No. {{application_number}}'], align: 'center' }
    expect(texts(matter(), 'stay', t)).toContain('Zq-app-number')
    expect(texts(matter(), 'petition', t)).not.toContain('Zq-app-number')
  })

  it('reads each particular only where its own placeholder stands', () => {
    const t = tpl()
    t.parts.affidavitOpening = { heading: null, lines: ['I, {{deponent}}, aged {{deponent_age}} years, depose:'], align: 'justify' }
    for (const document of ['petition', 'stay'] as const) {
      expect(texts(matter(), document, t)).toContain('Zq-age-41')
      expect(texts(matter(), document, t)).not.toContain('Zq-parentage')
      expect(texts(matter(), document, t)).not.toContain('Zq-address')
    }
    t.parts.affidavitOpening = { heading: null, lines: ['{{deponent_address}}'], align: 'justify' }
    expect(texts(matter(), 'petition', t)).toContain('Zq-address')
  })

  it('reads no particular when the template has no affidavit opening at all', () => {
    const t = tpl(); delete t.parts.affidavitOpening
    for (const document of ['petition', 'stay'] as const) {
      const read = texts(matter(), document, t)
      for (const value of ['Zq-age-41', 'Zq-parentage', 'Zq-address']) expect(read).not.toContain(value)
    }
    const withoutTemplate = texts(matter(), 'petition', null)
    for (const value of ['Zq-age-41', 'Zq-parentage', 'Zq-address']) expect(withoutTemplate).not.toContain(value)
  })

  it('reads the first deponent of the register when no deponent was typed, and none when it was cleared', () => {
    for (const typed of [undefined, '', '   ']) {
      const m = matter({ caseDetails: typed === undefined ? {} : { deponent: typed } })
      expect(texts(m, 'petition')).toEqual(expect.arrayContaining(['Zq-age-41', 'Zq-parentage', 'Zq-address']))
    }
  })

  it('never prints the blank as a text of the matter when a particular is missing', () => {
    const m = matter({ parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('d1', 'deponent', 2, 'Rovan Selk', { age: '  ' })] })
    const read = texts(m, 'petition')
    expect(read).not.toContain(BLANK_DETAIL)
    expect(read).not.toContain('Zq-age-41')
  })

  it('names each particular by a fixed phrase and a line number, never by a value', () => {
    const printed = printedTexts(matter(), 'stay', tpl())
    for (const label of ['deponent age', 'deponent parentage', 'deponent address']) {
      const entry = printed.find((p) => p.place.endsWith(label))
      expect(entry, label).toBeDefined()
      expect(entry!.place).toMatch(/^Affidavit opening, line \d+, deponent (age|parentage|address)$/)
      expect(entry!.place).not.toContain(entry!.text)
    }
    const number = printed.find((p) => p.text === 'Zq-app-number')
    expect(number!.place).toBe('Stay title, line 3, application number')
    expect(number!.checked).toBe(false)
  })

  it('reads neither side in a stay title that names no party at all', () => {
    const t = tpl(); t.parts.stayTitle = { heading: null, lines: ['{{court}}', '{{case_number}}'], align: 'center' }
    const read = texts(matter(), 'stay', t)
    expect(read).not.toContain('Zorvan Quillfeather')
    expect(read).not.toContain('Mirel Tandakar')
    expect(texts(matter(), 'petition', t)).toEqual(expect.arrayContaining(['Zorvan Quillfeather', 'Mirel Tandakar']))
  })

  it('reads the parties of a stay title that names one side, and no party the cause title leaves out', () => {
    const t = tpl(); t.parts.stayTitle = { heading: null, lines: ['{{petitioners}}'], align: 'center' }
    const m = matter({ parties: [...matter().parties, party('o1', 'other_person', 9, 'Zq Other Person')] })
    expect(texts(m, 'stay', t)).toContain('Zorvan Quillfeather')
    expect(texts(m, 'stay', t)).not.toContain('Zq Other Person')
  })
})

// FM4, the parse: what an older draft carries back, and what a damaged particular is refused as.
describe('FM4: the parse keeps exactly what is there', () => {
  const partyOf = (body: Record<string, unknown>, id: string): Record<string, unknown> =>
    (body.parties as Record<string, unknown>[]).find((at) => at.id === id) ?? {}

  it('keeps an empty particular as text and adds no key for one that is absent', () => {
    const body = asBody(matter())
    partyOf(body, 'd1').age = ''
    delete partyOf(body, 'd1').parentage
    const parsed = parseMatterBody(body)
    if (!parsed.ok) throw new Error(parsed.errors.join('; '))
    const deponent = parsed.matter.parties.find((p) => p.id === 'd1')!
    expect(Object.keys(deponent).sort()).toEqual(['address', 'age', 'aliases', 'description', 'id', 'name', 'order', 'role'])
    expect(deponent.age).toBe('')
  })

  for (const field of ['age', 'parentage', 'address'] as const) {
    it(`refuses a ${field} that is not text, names the field and never its value`, () => {
      for (const wrong of [['Zq', 'value'], 41, null, { at: 'Zq value' }]) {
        const body = asBody(matter())
        partyOf(body, 'd1')[field] = wrong
        const parsed = parseMatterBody(body)
        expect(parsed.ok).toBe(false)
        if (!parsed.ok) {
          expect(parsed.errors.join(' ')).toContain(`parties[2].${field}`)
          expect(parsed.errors.join(' ')).not.toContain('Zq')
        }
      }
    })
  }

  it('keeps any earlier-petition text as it was stored, and only the two exact values are a choice', () => {
    for (const stored of ['none_filed', 'filed', 'Zq Something Else', '', 'None_filed']) {
      const parsed = parseMatterBody(asBody(matter({ caseDetails: { earlierPetition: stored } })))
      if (!parsed.ok) throw new Error(parsed.errors.join('; '))
      expect(parsed.matter.caseDetails?.earlierPetition).toBe(stored)
      const choice = earlierPetitionChoice(parsed.matter)
      expect(choice).toBe(stored === 'none_filed' || stored === 'filed' ? stored : null)
    }
  })

  it('refuses an application number that is not text', () => {
    const body = asBody(matter({ caseDetails: { applicationNumber: 'Zq-app-number' } }))
    ;(body.caseDetails as Record<string, unknown>).applicationNumber = 3
    const parsed = parseMatterBody(body)
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.errors.join(' ')).toContain('caseDetails.applicationNumber')
      expect(parsed.errors.join(' ')).not.toContain('Zq')
    }
  })

  it('opens a draft with no case details at all, and adds no key to it', () => {
    const body = asBody(matter())
    delete body.caseDetails
    const parsed = parseMatterBody(body)
    if (!parsed.ok) throw new Error(parsed.errors.join('; '))
    expect(parsed.matter.caseDetails).toBeUndefined()
  })
})
