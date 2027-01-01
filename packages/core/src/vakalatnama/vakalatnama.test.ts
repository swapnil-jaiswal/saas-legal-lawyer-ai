import { describe, expect, it } from 'vitest'
import { emptyMatter, parseMatterBody } from '../matterOps'
import { buildPart } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { DocBlock } from '../document'
import type { DocumentId, MatterBodyV1, Party } from '../matter'
import type { VakalatnamaFields } from './contract'
import { readVakalatnamaFields, vakalatnamaClients, vakalatnamaGaps, writeVakalatnamaField } from './fields'
import { buildVakalatnama } from './build'
import { VAKALATNAMA_WORDING } from './wording'

const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const P1 = party('p1', 'petitioner', 2, 'Invented Vaidehi', { parentage: 'daughter of Invented Harsh', address: '4 Invented Lane, Lucknow' })
const P2 = party('p2', 'petitioner', 1, 'Invented Rohan')
const R1 = party('r1', 'respondent', 1, 'Invented Board of Clerks')
const HIDDEN = party('h1', 'petitioner', 9, 'Hidden Word', { hidden: true })
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties: [P1, P2, R1, HIDDEN],
  caseDetails: { court: 'Invented High Court', bench: 'Invented Bench', caseNumber: 'Writ 12 of 2026', advocateName: 'Invented Advocate Mira', advocateEnrolment: 'UP 0000/2020', place: 'Lucknow' }, ...over })
const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
let n = 0
const build = (m: MatterBodyV1, fields: Partial<VakalatnamaFields> = {}, document: DocumentId = 'petition') => buildVakalatnama({ matter: m, document, template,
  usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented draft', labels: new Map(), now: '2026-12-23T09:00:00.000Z',
  values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
  newId: () => `id${(n += 1)}` }, { ...readVakalatnamaFields(m), ...fields }, buildPart)
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? block.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')).join(' | ')).join('\n')
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const lines = (doc: ReturnType<typeof build>): string[] => doc.sections.flatMap((s) => s.blocks.map(textOf))
const W = VAKALATNAMA_WORDING

describe('the fields', () => {
  it('start from the draft: every named petitioner in register order, the advocate, the place and no date or extra power', () => {
    expect(readVakalatnamaFields(matter())).toEqual({ clients: ['p2', 'p1'], advocates: 'Invented Advocate Mira, UP 0000/2020', address: '',
      mobile: '', email: '', signatory: '', signatoryFor: '', place: 'Lucknow', date: '', settle: false, money: false, witness: false, clientKinds: {} })
  })
  it('starts the date from the draft date until the panel stores or clears one', () => {
    const draft = matter({ caseDetails: { court: 'Invented High Court', caseNumber: 'Writ 12 of 2026',
      advocateName: 'Invented Advocate Mira', advocateEnrolment: 'UP 0000/2020', place: 'Lucknow', date: '2026-12-02' } })
    expect(readVakalatnamaFields(draft).date).toBe('2026-12-02')
    expect(readVakalatnamaFields({ ...draft, fieldValues: { 'vakalatnama.date': '' } }).date).toBe('')
    expect(readVakalatnamaFields({ ...draft, fieldValues: { 'vakalatnama.date': '2026-12-24' } }).date).toBe('2026-12-24')
    expect(readVakalatnamaFields({ ...draft, caseDetails: { ...draft.caseDetails, date: '2 December 2026' } }).date).toBe('2026-12-02')
  })
  it('reads a written, numeric or Hindi draft date into the date box', () => {
    const base = matter().caseDetails
    for (const written of ['2 December 2026', '02/12/2026', '2 दिसंबर 2026']) {
      expect(readVakalatnamaFields(matter({ caseDetails: { ...base, date: written } })).date).toBe('2026-12-02')
    }
  })
  it('prints the date from the draft in English and Hindi', () => {
    const draft = matter({ caseDetails: { ...matter().caseDetails, date: '2026-12-02' } })
    expect(lines(build(draft, { clients: ['p1'] })).join('\n')).toContain('Signed at Lucknow on 2 December 2026.')
    const hindi = lines(build(matter({ draftLanguage: 'hi', caseDetails: { ...matter().caseDetails, date: '2026-12-02' } }), { clients: ['p1'] }))
    expect(hindi.join('\n')).toContain('2 दिसंबर 2026')
  })
  it('start with the respondents when the advocate appears for them', () => {
    expect(readVakalatnamaFields(matter({ caseDetails: { counselFor: 'Respondent No. 1' } })).clients).toEqual(['r1'])
    expect(readVakalatnamaFields(matter({ caseDetails: { counselFor: 'प्रतिवादी' } })).clients).toEqual(['r1'])
    expect(readVakalatnamaFields(matter({ docTypeId: 'counter_affidavit', caseDetails: {} })).clients).toEqual(['r1'])
  })
  it('never offer a hidden word, a party with no name or a role not chosen', () => {
    const odd = matter({ parties: [P1, HIDDEN, party('p3', 'petitioner', 3, '  '), party('p4', 'petitioner', 4, 'Invented Unsure', { roleChosen: false })] })
    expect(readVakalatnamaFields(odd).clients).toEqual(['p1'])
  })
  it('come back as written, cleared ones too, and keep the other typed particulars', () => {
    let m = matter({ fieldValues: { court_fee: 'Rs 100' } })
    const put = <K extends keyof VakalatnamaFields>(key: K, value: VakalatnamaFields[K]) => { m = { ...m, fieldValues: writeVakalatnamaField(m, key, value) } }
    put('clients', ['p1']); put('advocates', 'A One\nB Two'); put('place', ''); put('settle', true); put('date', '2026-12-24')
    const read = parseMatterBody(JSON.parse(JSON.stringify(m)))
    if (!read.ok) throw new Error('not read')
    const back = read.matter
    expect(readVakalatnamaFields(back)).toMatchObject({ clients: ['p1'], advocates: 'A One\nB Two', place: '', settle: true, money: false, date: '2026-12-24' })
    expect(back.fieldValues?.court_fee).toBe('Rs 100')
    put('clients', []); put('settle', false)
    expect(readVakalatnamaFields(m)).toMatchObject({ clients: [], settle: false })
  })
  it('drop a stored client the register no longer holds and never fail on damaged values', () => {
    const m = matter({ fieldValues: { 'vakalatnama.clients': 'p1\ngone', 'vakalatnama.date': '2026-02-31', 'vakalatnama.settle': 'maybe' } })
    expect(readVakalatnamaFields(m)).toMatchObject({ clients: ['p1'], date: '', settle: false })
  })
  it('names the court, bench and case number lines that print blank', () => {
    const bare = matter({ parties: [], caseDetails: {} })
    expect(vakalatnamaGaps(bare, readVakalatnamaFields(bare))).toEqual(['court', 'bench', 'case_number', 'clients', 'advocates', 'address', 'mobile', 'place', 'date'])
    expect(vakalatnamaGaps(matter(), { ...readVakalatnamaFields(matter()), address: 'X', mobile: '1', date: '2026-12-24' })).toEqual([])
    const answered = matter({ docTypeId: 'injunction_application', caseDetails: {},
      docAnswers: { court: 'Invented District Court', suit_number: 'Invented Suit 7 of 2026' } })
    const gaps = vakalatnamaGaps(answered, readVakalatnamaFields(answered))
    expect(gaps).not.toContain('court')
    expect(gaps).not.toContain('bench')
    expect(gaps).not.toContain('case_number')
  })
  it('names only the court, bench and case number lines the draft template prints', () => {
    const delhi = matter({ templateId: 'delhi-hc', parties: [P1, R1],
      caseDetails: { court: '', bench: '', caseNumber: 'Writ 12 of 2026', advocateName: 'Invented Mira', place: 'Invented Town' } })
    const delhiGaps = vakalatnamaGaps(delhi, readVakalatnamaFields(delhi))
    expect(delhiGaps).not.toContain('court')
    expect(delhiGaps).not.toContain('bench')
    const custom = structuredClone(COURT_TEMPLATE_DATA[1]) as CourtTemplateV1
    custom.causeTitle.caseNumberLine = ''
    const bare = matter({ parties: [P1, R1], caseDetails: {} })
    expect(vakalatnamaGaps(bare, readVakalatnamaFields(bare), { template: custom })).not.toContain('case_number')
  })
  it('names the lines of the document the paper is built for', () => {
    const answers = { court: 'Invented District Court', suit_number: 'Invented Suit 7 of 2026' }
    const petitionDraft = matter({ docTypeId: 'petition', parties: [P1, R1], caseDetails: {}, docAnswers: answers })
    const asApplication = vakalatnamaGaps(petitionDraft, readVakalatnamaFields(petitionDraft), { document: 'injunction_application' })
    expect(asApplication).not.toContain('court')
    expect(asApplication).not.toContain('bench')
    expect(asApplication).not.toContain('case_number')
    const paperA = lines(build(petitionDraft, {}, 'injunction_application')).join('\n')
    expect(paperA).toContain('Invented District Court')
    expect(paperA).toContain('Invented Suit 7 of 2026')

    const applicationDraft = matter({ docTypeId: 'injunction_application', parties: [P1, R1], caseDetails: {},
      docAnswers: answers, paperLayout: 2 })
    const asPetition = vakalatnamaGaps(applicationDraft, readVakalatnamaFields(applicationDraft), { document: 'petition' })
    expect(asPetition).toContain('court')
    expect(asPetition).toContain('bench')
    expect(asPetition).toContain('case_number')
    expect(lines(build(applicationDraft, {}, 'petition')).slice(0, 2))
      .toEqual(['Court: __________', 'Case number: __________'])
  })
})

describe('the paper', () => {
  it('opens with the draft\'s own cause title and the heading, and holds nothing of the draft\'s other text', () => {
    const doc = build(matter({ bareFacts: 'Secret facts', reliefSought: 'Secret relief' }))
    const all = lines(doc).join('\n')
    expect(doc.sections[0]?.part).toBe('cause_title')
    expect(all).toContain('Writ 12 of 2026')
    expect(lines(doc)).toContain(W.en.heading)
    expect(all).not.toMatch(/Secret|Hidden Word|\{|\}|undefined|null/)
  })
  it('appoints in the words for one client, with parentage and address when the register holds them', () => {
    const all = lines(build(matter(), { clients: ['p1'] }))
    expect(all).toContain(W.en.appointOne.replace('{who}', 'Invented Vaidehi, daughter of Invented Harsh, 4 Invented Lane, Lucknow')
      .replace('{side}', 'the petitioner').replace('{advocates}', 'Invented Advocate Mira, UP 0000/2020'))
    expect(all).toContain(W.en.closingOne)
  })
  it('appoints in the words for several clients and names each advocate', () => {
    const all = lines(build(matter(), { advocates: ' A One \n\nB Two\nC Three' })).join('\n')
    expect(all).toContain('We, (1) Invented Rohan and (2) Invented Vaidehi, daughter of Invented Harsh, 4 Invented Lane, Lucknow, the petitioners in the above case')
    expect(all).toContain('appoint A One, B Two and C Three as counsel')
    expect(all).toContain(W.en.closingMany)
  })
  it('names the side of a respondent and the person who signs for an office', () => {
    const all = lines(build(matter(), { clients: ['r1'], signatory: 'Invented Secretary Tara', signatoryFor: 'r1' })).join('\n')
    expect(all).toContain('I, Invented Board of Clerks, through Invented Secretary Tara, the respondent in the above case')
  })
  it('names each side on its own when the clients stand on both sides', () => {
    const all = lines(build(matter(), { clients: ['p1', 'r1'] })).join('\n')
    expect(all).toContain('the petitioner and the respondent in the above case')
    expect(all).not.toContain('the parties')
  })
  it('numbers the powers in one run and prints an extra power only when it is ticked', () => {
    const plain = lines(build(matter()))
    W.en.powers.forEach((power, at) => expect(plain).toContain(`${at + 1}. ${power}`))
    expect(plain.join('\n')).not.toContain(W.en.settle)
    expect(plain.join('\n')).not.toContain(W.en.money)
    const more = lines(build(matter(), { settle: true, money: true }))
    expect(more).toContain(`5. ${W.en.settle}`)
    expect(more).toContain(`6. ${W.en.money}`)
    expect(lines(build(matter(), { money: true }))).toContain(`5. ${W.en.money}`)
  })
  it('gives every client and every advocate a signing line, and a witness only when asked', () => {
    const doc = lines(build(matter(), { advocates: 'A One\nB Two' }))
    expect(doc.filter((line) => line.includes(W.en.clientSigns))).toHaveLength(2)
    expect(doc.filter((line) => line.includes(W.en.advocateSigns))).toHaveLength(2)
    expect(doc.join('\n')).not.toContain(W.en.witness)
    expect(lines(build(matter(), { witness: true })).join('\n')).toContain(W.en.witness)
  })
  it('prints a blank line for whatever is not typed', () => {
    const bare = matter({ parties: [], caseDetails: {} })
    const all = lines(build(bare)).join('\n')
    expect(all).toContain('I, __________')
    expect(all).toContain('appoint __________ as counsel')
    expect(all).toContain('Signed at __________ on __________.')
    expect(all).toContain(`${W.en.address}: __________`)
    expect(all).toContain(`${W.en.mobile}: __________`)
    expect(all).not.toContain(W.en.email)
  })
  it('prints the date in words and the address, mobile and e-mail typed', () => {
    const all = lines(build(matter(), { date: '2026-12-24', address: '9 Invented Chambers', mobile: '00000 00000', email: 'mira at example' })).join('\n')
    expect(all).toContain('Signed at Lucknow on 24 December 2026.')
    expect(all).toContain(`${W.en.address}: 9 Invented Chambers`)
    expect(all).toContain(`${W.en.email}: mira at example`)
  })
  it('is in Hindi for a Hindi draft, with the numerals the draft asked for', () => {
    const hindi = lines(build(matter({ draftLanguage: 'hi' }), { clients: ['p1'], date: '2026-12-24' }))
    expect(hindi).toContain(W.hi.heading)
    expect(hindi.join('\n')).toContain('24 दिसंबर 2026')
    expect(hindi).toContain(`1. ${W.hi.powers[0]}`)
    for (const line of [W.en.closingOne, W.en.clientSigns, W.en.accepted, 'the petitioner']) expect(hindi.join('\n')).not.toContain(line)
    const deva = lines(build(matter({ draftLanguage: 'hi', draftNumerals: 'devanagari' }), { clients: ['p1'], date: '2026-12-24' })).join('\n')
    expect(deva).toContain('२४ दिसंबर २०२६')
    expect(deva).toContain(`१. ${W.hi.powers[0]}`)
  })
  it('gives every block its own id and the section marks a file needs', () => {
    const doc = build(matter(), { witness: true, settle: true })
    const ids = doc.sections.flatMap((s) => [s.id, ...s.blocks.map((b) => b.id)])
    expect(new Set(ids).size).toBe(ids.length)
    expect(doc).toMatchObject({ kind: 'case-document', version: 1, paperSize: 'A4', templateId: template.id })
  })
})

describe('a person to be added', () => {
  const NEW = party('n1', 'other_person', 5, 'Invented Trust')
  const joinMatter = matter({ docTypeId: 'other_party_application', parties: [P1, R1, NEW] })
  it('can sign in the application that adds them, and in no other draft', () => {
    expect(vakalatnamaClients(joinMatter).map((p) => p.id)).toEqual(['p1', 'r1', 'n1'])
    expect(vakalatnamaClients({ ...joinMatter, docTypeId: 'petition' }).map((p) => p.id)).toEqual(['p1', 'r1'])
    expect(readVakalatnamaFields({ ...joinMatter, caseDetails: { counselFor: 'Respondent' } }).clients).toEqual(['r1'])
  })
  it('is named as such, with the person who signs for them under the line', () => {
    const doc = build(joinMatter, { clients: ['n1'], signatory: 'Invented Trustee Om', signatoryFor: 'n1' })
    expect(lines(doc).join('\n')).toContain('I, Invented Trust, through Invented Trustee Om, the person to be added as a party in the above case')
    expect(lines(doc).filter((line) => line === 'Invented Trust, through Invented Trustee Om')).toHaveLength(1)
    expect(doc.title).toBe(W.en.heading)
  })
})
