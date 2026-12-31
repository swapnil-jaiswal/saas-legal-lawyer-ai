import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import { buildPart } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { DocBlock } from '../document'
import type { MatterBodyV1, Party } from '../matter'
import { messageFor, messageIn } from '../messages'
import { vakalatnamaWords } from '../i18n-areas/vakalatnama'
import type { VakalatnamaFields } from './contract'
import { readVakalatnamaFields, vakalatnamaGaps, writeVakalatnamaField } from './fields'
import { buildVakalatnama } from './build'
import { VAKALATNAMA_WORDING } from './wording'

const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const P1 = party('p1', 'petitioner', 2, 'Invented Vaidehi', { parentage: 'daughter of Invented Harsh', address: '4 Invented Lane, Lucknow' })
const P2 = party('p2', 'petitioner', 1, 'Invented Rohan')
const R1 = party('r1', 'respondent', 1, 'Invented Board of Clerks')
const NEW = party('n1', 'other_person', 5, 'Invented Trust')
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties: [P1, P2, R1],
  caseDetails: { court: 'Invented High Court', bench: 'Invented Bench', caseNumber: 'Writ 12 of 2026', advocateName: 'Invented Advocate Mira', advocateEnrolment: 'UP 0000/2020', place: 'Lucknow' }, ...over })
const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
let n = 0
const build = (m: MatterBodyV1, fields: Partial<VakalatnamaFields> = {}) => buildVakalatnama({ matter: m, document: 'petition', template,
  usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented draft', labels: new Map(), now: '2026-12-23T09:00:00.000Z',
  values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
  newId: () => `id${(n += 1)}` }, { ...readVakalatnamaFields(m), ...fields }, buildPart)
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? block.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')).join(' | ')).join('\n')
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const lines = (doc: ReturnType<typeof build>): string[] => doc.sections.flatMap((s) => s.blocks.map(textOf))
// The paper after its cause title, which is the draft's own text and not the paper's wording.
const body = (doc: ReturnType<typeof build>): string[] => doc.sections.slice(1).flatMap((s) => s.blocks.map(textOf))
const W = VAKALATNAMA_WORDING

describe('who the signatory signs for', () => {
  const SIGNED = { signatory: 'Om Velkar, Director' }
  it('reads the stored client while that client is ticked and nothing once it is not', () => {
    const held = (value: string, clients: string) => readVakalatnamaFields(matter({ fieldValues: { 'vakalatnama.clients': clients, 'vakalatnama.signatoryFor': value } }))
    expect(held('r1', 'r1\np1').signatoryFor).toBe('r1')
    expect(held('r1', 'p1\np2').signatoryFor).toBe('')
    expect(held('gone', 'p1').signatoryFor).toBe('')
  })
  it('is the one ticked client when nothing or a blank is stored and blank with two ticked', () => {
    expect(readVakalatnamaFields(matter({ fieldValues: { 'vakalatnama.clients': 'r1' } })).signatoryFor).toBe('r1')
    expect(readVakalatnamaFields(matter({ fieldValues: { 'vakalatnama.clients': 'r1', 'vakalatnama.signatoryFor': '' } })).signatoryFor).toBe('r1')
    expect(readVakalatnamaFields(matter({ fieldValues: { 'vakalatnama.clients': 'p1\np2', 'vakalatnama.signatoryFor': '' } })).signatoryFor).toBe('')
  })
  it('prints the signatory after the one client only, in the opening sentence and on that client\'s line', () => {
    const doc = build(matter(), { clients: ['p1', 'r1'], ...SIGNED, signatoryFor: 'r1' })
    const all = lines(doc).join('\n')
    expect(all).toContain('(1) Invented Vaidehi, daughter of Invented Harsh, 4 Invented Lane, Lucknow and (2) Invented Board of Clerks, through Om Velkar, Director')
    expect(lines(doc)).toContain('Invented Board of Clerks, through Om Velkar, Director')
    expect(lines(doc)).toContain('Invented Vaidehi')
    expect(all.split('Om Velkar')).toHaveLength(3)
  })
  it('prints the signatory after the client it names when that client comes first', () => {
    const all = lines(build(matter(), { clients: ['p1', 'r1'], ...SIGNED, signatoryFor: 'p1' })).join('\n')
    expect(all).toContain('(1) Invented Vaidehi, daughter of Invented Harsh, 4 Invented Lane, Lucknow, through Om Velkar, Director and (2) Invented Board of Clerks')
  })
  it('prints the signatory for one client alone, on that line too', () => {
    const doc = build(matter(), { clients: ['r1'], ...SIGNED, signatoryFor: 'r1' })
    expect(lines(doc).join('\n')).toContain('I, Invented Board of Clerks, through Om Velkar, Director, the respondent in the above case')
    expect(lines(doc)).toContain('Invented Board of Clerks, through Om Velkar, Director')
  })
  it('prints the signatory nowhere while no client is chosen for it', () => {
    const doc = build(matter(), { clients: ['p1', 'r1'], ...SIGNED, signatoryFor: '' })
    expect(lines(doc).join('\n')).not.toContain('Om Velkar')
  })
  it('names what is blank: a typed signatory with clients ticked and no client chosen, in its own gap', () => {
    const m = matter()
    const base = readVakalatnamaFields(m)
    expect(vakalatnamaGaps(m, { ...base, clients: ['p1', 'r1'], signatory: 'Om', signatoryFor: '', advocates: 'A', address: 'X', mobile: '1', date: '2026-12-24' }))
      .toEqual(['signatory_for'])
    expect(vakalatnamaGaps(m, { ...base, clients: ['p1'], signatory: 'Om', signatoryFor: 'p1', advocates: 'A', address: 'X', mobile: '1', date: '2026-12-24' }))
      .toEqual([])
  })
})

describe('the sides the paper names', () => {
  it('names the petitioners, the respondent and the person to be added each on its own', () => {
    const joinMatter = matter({ docTypeId: 'other_party_application', parties: [P1, P2, R1, NEW] })
    expect(lines(build(joinMatter, { clients: ['r1', 'n1'] })).join('\n'))
      .toContain(`the respondent and ${W.en.joiningOne} in the above case`)
    expect(lines(build(joinMatter, { clients: ['p1', 'p2', 'r1'] })).join('\n'))
      .toContain('the petitioners and the respondent in the above case')
    expect(lines(build(matter(), { clients: ['p1', 'r1'] })).join('\n')).toContain('the petitioner and the respondent in the above case')
    expect(lines(build(matter(), { clients: ['p1', 'r1'] })).join('\n')).not.toContain('the parties')
  })
  it('agrees in number of the persons to be added in the sentence and the cause title', () => {
    const second = party('n2', 'other_person', 2, 'Invented Society')
    const two = matter({ docTypeId: 'other_party_application', parties: [P1, R1, NEW, second] })
    const en = build(two, { clients: ['n1'] })
    expect(lines(en).join('\n')).toContain(W.en.joiningMany)
    expect(lines(en).join('\n')).toContain('Persons to be added')
    const hi = build(matter({ ...two, draftLanguage: 'hi' }), { clients: ['n1'] })
    expect(lines(hi).join('\n')).toContain(W.hi.joiningMany)
    expect(lines(hi).join('\n')).toContain('जोड़े जाने वाले व्यक्ति')
  })
  it('names the sides in Hindi, one group at a time, with the person to be added last', () => {
    const joinMatter = matter({ docTypeId: 'other_party_application', parties: [P1, R1, NEW], draftLanguage: 'hi' })
    const hindi = body(build(joinMatter, { clients: ['r1', 'n1'] })).join('\n')
    expect(hindi).toContain(W.hi.joiningOne)
    expect(hindi).toContain(' और ')
  })
})

describe('the side a counsel-for words name', () => {
  const started = (over: Partial<MatterBodyV1>): readonly string[] => readVakalatnamaFields(matter(over)).clients
  const withNew = (over: Partial<MatterBodyV1>): MatterBodyV1 => matter({ parties: [P1, P2, R1, NEW], ...over })
  it('starts the interim order with the respondents when counsel is for the applicant', () => {
    expect(started({ docTypeId: 'interim_order_application', caseDetails: { counselFor: 'Applicant' } })).toEqual(['r1'])
    expect(started({ docTypeId: 'interim_order_application', caseDetails: { counselFor: 'Petitioner' } })).toEqual(['p2', 'p1'])
  })
  it('starts the other party application with the person to be added when the question is answered yes', () => {
    expect(started(withNew({ docTypeId: 'other_party_application', docAnswers: { made_by_new_party: 'Yes, he is' } }))).toEqual(['n1'])
    expect(started(withNew({ docTypeId: 'other_party_application', docAnswers: { made_by_new_party: true } }))).toEqual(['n1'])
    expect(started(withNew({ docTypeId: 'other_party_application', docAnswers: { made_by_new_party: 'हाँ' } }))).toEqual(['n1'])
    expect(started(withNew({ docTypeId: 'other_party_application', docAnswers: { made_by_new_party: 'y' } }))).toEqual(['n1'])
  })
  it('does not read a yes that is only the start of a word', () => {
    expect(started(withNew({ docTypeId: 'other_party_application', docAnswers: { made_by_new_party: 'yesterday' } }))).toEqual(['p2', 'p1'])
    expect(started(withNew({ docTypeId: 'other_party_application', docAnswers: { made_by_new_party: 'No' } }))).toEqual(['p2', 'p1'])
  })
  it('starts with the person to be added when counsel is for the applicant and that person is named', () => {
    expect(started(withNew({ docTypeId: 'other_party_application', caseDetails: { counselFor: 'Applicant' } }))).toEqual(['n1'])
    expect(started({ docTypeId: 'other_party_application', caseDetails: { counselFor: 'Applicant' } })).toEqual(['p2', 'p1'])
  })
  it('starts with nobody, not the petitioner, when the answer is yes and that person has no name yet', () => {
    const unnamed = matter({ docTypeId: 'other_party_application', parties: [P1, P2, party('n2', 'other_person', 6, '  ')],
      docAnswers: { made_by_new_party: 'yes' } })
    expect(readVakalatnamaFields(unnamed).clients).toEqual([])
  })
  it('still lets a named respondent or petitioner win and keeps the applicant as a petitioner word elsewhere', () => {
    expect(started(withNew({ docTypeId: 'other_party_application', docAnswers: { made_by_new_party: 'yes' },
      caseDetails: { counselFor: 'Respondent' } }))).toEqual(['r1'])
    expect(started({ docTypeId: 'petition', caseDetails: { counselFor: 'Applicant' } })).toEqual(['p2', 'p1'])
    expect(started({ docTypeId: 'counter_affidavit', caseDetails: {} })).toEqual(['r1'])
  })
})

describe('the Hindi paper', () => {
  it('says the case as a matter, never as a suit (वाद)', () => {
    expect(JSON.stringify(W.hi)).not.toContain('वाद')
    const all = body(build(matter({ draftLanguage: 'hi' }), { clients: ['p1'], date: '2026-12-24', settle: true })).join('\n')
    expect(all).toContain('उपर्युक्त मामले में')
    expect(all).toContain(W.hi.settle)
    expect(all).not.toContain('वाद')
  })
  it('gives the hidden-name sentence the ordinary export gives, in both languages', () => {
    expect(vakalatnamaWords['vakalatnama.hidden_name']).toEqual({ en: messageFor('token_unknown'), hi: messageIn('hi', 'token_unknown') })
  })
})

describe('counsel for the non-applicant', () => {
  it('does not start with the person to be added', () => {
    for (const counselFor of ['Non-applicant', 'non applicant']) {
      expect(readVakalatnamaFields(matter({ docTypeId: 'other_party_application', parties: [P1, P2, R1, NEW],
        caseDetails: { counselFor } })).clients).toEqual(['p2', 'p1'])
    }
  })
})

describe('a no answer or a named non-applicant stops the person to be added', () => {
  const started = (docAnswers: Record<string, string | boolean> | undefined, counselFor?: string): readonly string[] =>
    readVakalatnamaFields(matter({ docTypeId: 'other_party_application', parties: [P1, P2, R1, NEW],
      ...(docAnswers === undefined ? {} : { docAnswers }),
      ...(counselFor === undefined ? {} : { caseDetails: { counselFor } }) })).clients
  it('reads an explicit no as no, even when counsel for says applicant', () => {
    for (const counselFor of ['Applicant', 'applicant', undefined]) {
      for (const docAnswers of [{ made_by_new_party: false }, { made_by_new_party: 'No' }, { made_by_new_party: 'no' }]) {
        expect(started(docAnswers, counselFor), `${counselFor ?? ''} ${JSON.stringify(docAnswers)}`).toEqual(['p2', 'p1'])
      }
    }
  })
  it('does not add the person when counsel is for the non-applicant, whatever the answer says', () => {
    for (const counselFor of ['Non-applicant', 'non applicant', 'अनावेदक']) {
      for (const docAnswers of [{ made_by_new_party: true }, { made_by_new_party: 'yes' }, undefined]) {
        expect(started(docAnswers, counselFor), `${counselFor} ${JSON.stringify(docAnswers)}`).toEqual(['p2', 'p1'])
      }
    }
  })
})

describe('a signatory never moves to another client by itself', () => {
  it('stays with the client it was typed for when the ticks change', () => {
    const typed = matter({ fieldValues: { 'vakalatnama.clients': 'r1', 'vakalatnama.signatory': 'Om Velkar, Director' } })
    const none = { ...typed, fieldValues: writeVakalatnamaField(typed, 'clients', []) }
    const other = { ...none, fieldValues: writeVakalatnamaField(none, 'clients', ['p1']) }
    expect(readVakalatnamaFields(other).signatoryFor).toBe('')
    expect(body(build(other)).join('\n')).not.toContain('Velkar')
    const back = { ...other, fieldValues: writeVakalatnamaField(other, 'clients', ['p1', 'r1']) }
    expect(readVakalatnamaFields(back).signatoryFor).toBe('r1')
  })
})
