// Proof piece for 1.59.0: every row builds a NEW draft (paperLayout: 2), so the wanted print or result is
// checked on the path new drafts take. Rows the base already does right are ordinary tests; rows it does not do
// are marked it.fails('OPEN: ...') and name both the wanted text and the text the base prints. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument, definitionFor } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { exportGate } from './exportGate'
import { printedTexts } from './printedTexts'
import { withDateFacts } from './dateFacts'
import { earlierPetitionStatement } from './filingChoices'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { PartContext, PartValues, StandardPartId } from './export'
import type { MatterBodyV1, Party, Paragraph, SectionDraft } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string, basis: Paragraph['basis'] = null): Paragraph =>
  ({ id, text, factIds: [], basis })
const sec = (sectionId: string, texts: string[], basis: Paragraph['basis'] = null): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: texts.map((text, at) => para(`${sectionId}-${String(at + 1)}`, text, basis)),
    instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: Party['role'], order: number, name: string, extra: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...extra })

const VALUES: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const make = (id: 'notice_ni_138' | 'notice_tpa_106', over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: id, paperLayout: 2,
  parties: [
    party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { parentage: 'son of Shri Arvind Quillfeather', address: '14 Mall Road, Invented Town' }),
    party('a1', 'respondent', 2, 'Mirel Tandakar', { parentage: 'wife of Shri Dev Tandakar', address: '22 Station Road, Invented Town' }),
  ],
  dateValues: { notice_date: '2026-11-10' },
  docAnswers: {
    filed_under: id === 'notice_tpa_106'
      ? 'Section 106 of the Transfer of Property Act'
      : 'Section 138 of the Negotiable Instruments Act',
  },
  caseDetails: { advocateName: 'A. Counsel', advocateEnrolment: 'UP/12345/2020', place: 'Lucknow', date: '2026-12-23' },
  sections: {
    notice_subject: sec('notice_subject', ['Payment of the cheque amount.']),
    notice_body: sec('notice_body', ['The cheque was issued for an invented debt.', 'Pay within fifteen days.']),
  } as MatterBodyV1['sections'], ...over,
})

const build = (m: MatterBodyV1, document: 'notice_ni_138' | 'notice_tpa_106' = 'notice_ni_138'): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented',
    labels: new Map(), values: { ...VALUES }, now: AT, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (b: DocBlock): string => b.kind === 'heading' || b.kind === 'paragraph' ? b.runs.map((r) => r.text).join('') : ''
const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks).map(textOf).filter((x) => x !== '')
const count = (text: string, needle: string): number => text.split(needle).length - 1

const NOTICE_TYPES = ['notice_ni_138', 'notice_tpa_106'] as const

describe('notice rows on new drafts (paperLayout: 2)', () => {
  it.each(NOTICE_TYPES)('%s keeps the addressee block when the body sentence starts with To', (id) => {
    const m = make(id, {
      sections: {
        notice_subject: sec('notice_subject', ['Subject words.']),
        notice_body: sec('notice_body', ['To recover the amount of the cheque, this notice is served.']),
      } as MatterBodyV1['sections'],
    })
    const out = lines(build(m, id)).join('\n')
    expect(out).toContain('To,')
    expect(out).toContain('Mirel Tandakar')
    expect(out).toContain('wife of Shri Dev Tandakar')
    expect(out).toContain('22 Station Road, Invented Town')
  })

  it.each(NOTICE_TYPES)('%s numbers two addressees 1. and 2.', (id) => {
    const m = make(id, { parties: [
      party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Sender address' }),
      party('a1', 'respondent', 2, 'Mirel Tandakar', { address: 'First address' }),
      party('a2', 'respondent', 3, 'Ottoline Varncliffe', { address: 'Second address' }),
    ] })
    const out = lines(build(m, id)).join('\n')
    expect(out).toContain('1. Mirel Tandakar')
    expect(out).toContain('2. Ottoline Varncliffe')
  })

  it.each(NOTICE_TYPES)('%s prints Hindi lines on a Hindi draft (प्रति)', (id) => {
    const out = lines(build(make(id, { draftLanguage: 'hi' }), id)).join('\n')
    expect(out).toContain('प्रति,')
    expect(out).toContain('महोदय/महोदया,')
    expect(out).toContain('दिनांक:')
  })

  it.each(NOTICE_TYPES)('%s prints a fill-in address and warns when the addressee address is missing', (id) => {
    const m = make(id, { parties: [
      party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Sender address' }),
      party('a1', 'respondent', 2, 'Mirel Tandakar', { parentage: 'wife of Shri Dev Tandakar' }),
    ] })
    const doc = build(m, id)
    expect(lines(doc).join('\n')).toContain('Address: ________')
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'notice_address')).toBe(true)
    const hi = build(make(id, { draftLanguage: 'hi', parties: m.parties }), id)
    expect(lines(hi).join('\n')).toContain('पता: ________')
  })

  it.each(NOTICE_TYPES)('%s prints every sender in the opening and closing', (id) => {
    const two = [
      party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Addr 1' }),
      party('s2', 'petitioner', 2, 'Second Sender', { address: 'Addr 2' }),
      party('a1', 'respondent', 2, 'Mirel Tandakar', { parentage: 'wife of Shri Dev Tandakar', address: '22 Station Road, Invented Town' }),
    ]
    const withAdv = build(make(id, { parties: two }), id)
    const withAdvocate = lines(withAdv).join('\n')
    expect(withAdvocate).toContain('my clients, Zorvan Quillfeather, Addr 1; Second Sender, Addr 2, I hereby serve upon you the following notice:')
    expect(partTexts(withAdv, 'advocate_block')).toEqual(['A. Counsel', 'UP/12345/2020', 'Advocate for the Sender', 'Place: Lucknow'])
    const noAdv = build(make(id, { parties: two, caseDetails: { place: 'Lucknow' } }), id)
    const noAdvocate = lines(noAdv).join('\n')
    expect(noAdvocate).toContain('Zorvan Quillfeather')
    expect(noAdvocate).toContain('Second Sender')
    expect(noAdvocate).toContain('Addr 1')
    expect(noAdvocate).toContain('Addr 2')
    expect(partTexts(noAdv, 'advocate_block')).toEqual(['Zorvan Quillfeather', 'Addr 1', 'Second Sender', 'Addr 2'])
  })

  it.each(NOTICE_TYPES)('%s prints the Hindi opening with and without an advocate, for one and two senders', (id) => {
    const single = 'Zorvan Quillfeather, son of Shri Arvind Quillfeather, 14 Mall Road, Invented Town'
    const hiOne = lines(build(make(id, { draftLanguage: 'hi' }), id)).join('\n')
    expect(hiOne).toContain(`मेरे मुवक्किल ${single} के निर्देशानुसार और उनकी ओर से आपको निम्नलिखित नोटिस दिया जाता है:`)
    expect(hiOne).not.toContain('सूचना की सेवा')
    const hiNoAdv = lines(build(make(id, { draftLanguage: 'hi', caseDetails: { place: 'Lucknow' } }), id)).join('\n')
    expect(hiNoAdv).toContain(`मेरी (${single}) ओर से आपको निम्नलिखित नोटिस दिया जाता है:`)
    const two = [
      party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Addr 1' }),
      party('s2', 'petitioner', 2, 'Second Sender', { address: 'Addr 2' }),
      party('a1', 'respondent', 2, 'Mirel Tandakar', { address: '22 Station Road, Invented Town' }),
    ]
    const both = 'Zorvan Quillfeather, Addr 1; Second Sender, Addr 2'
    const hiTwo = lines(build(make(id, { draftLanguage: 'hi', parties: two }), id)).join('\n')
    expect(hiTwo).toContain(`मेरे मुवक्किलों ${both} के निर्देशानुसार और उनकी ओर से आपको निम्नलिखित नोटिस दिया जाता है:`)
    const hiTwoNoAdv = lines(build(make(id, { draftLanguage: 'hi', parties: two, caseDetails: { place: 'Lucknow' } }), id)).join('\n')
    expect(hiTwoNoAdv).toContain(`हमारी (${both}) ओर से आपको निम्नलिखित नोटिस दिया जाता है:`)
  })

  it.each(NOTICE_TYPES)('%s prints the English opening with and without an advocate, for one and two senders', (id) => {
    const single = 'Zorvan Quillfeather, son of Shri Arvind Quillfeather, 14 Mall Road, Invented Town'
    const enOne = lines(build(make(id), id)).join('\n')
    expect(enOne).toContain(`Under instructions from and on behalf of my client, ${single}, I hereby serve upon you the following notice:`)
    const enOneNoAdv = lines(build(make(id, { caseDetails: { place: 'Lucknow' } }), id)).join('\n')
    expect(enOneNoAdv).toContain(`I, ${single}, hereby serve upon you the following notice:`)
    const two = [
      party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Addr 1' }),
      party('s2', 'petitioner', 2, 'Second Sender', { address: 'Addr 2' }),
      party('a1', 'respondent', 2, 'Mirel Tandakar', { address: '22 Station Road, Invented Town' }),
    ]
    const both = 'Zorvan Quillfeather, Addr 1; Second Sender, Addr 2'
    const enTwo = lines(build(make(id, { parties: two }), id)).join('\n')
    expect(enTwo).toContain(`Under instructions from and on behalf of my clients, ${both}, I hereby serve upon you the following notice:`)
    const enTwoNoAdv = lines(build(make(id, { parties: two, caseDetails: { place: 'Lucknow' } }), id)).join('\n')
    expect(enTwoNoAdv).toContain(`We, ${both}, hereby serve upon you the following notice:`)
  })

  it.each(NOTICE_TYPES)('%s prints the notice date in the draft numeral script', (id) => {
    const m = make(id, { draftLanguage: 'hi', draftNumerals: 'devanagari' })
    expect(lines(build(m, id)).join('\n')).toContain('दिनांक: १० नवंबर २०२६')
  })

  it('uses the notice_address answer on the section 106 notice when the register has no address', () => {
    const m = make('notice_tpa_106', {
      parties: [party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Sender address' }),
        party('a1', 'respondent', 2, 'Mirel Tandakar')],
      docAnswers: { filed_under: 'Section 106', notice_address: 'The scheduled shop, Invented Bazaar' },
    })
    expect(lines(build(m, 'notice_tpa_106')).join('\n')).toContain('The scheduled shop, Invented Bazaar')
  })

  it.each(NOTICE_TYPES)('%s uses the sender signature block when no advocate is given', (id) => {
    const m = make(id, { caseDetails: { place: 'Lucknow' } })
    const doc = build(m, id)
    const out = lines(doc).join('\n')
    expect(out).toContain('I, Zorvan Quillfeather, son of Shri Arvind Quillfeather, 14 Mall Road, Invented Town, hereby serve upon you the following notice:')
    expect(out).not.toContain('Advocate for the Sender')
    expect(out).toContain('Zorvan Quillfeather')
    expect(partTexts(doc, 'advocate_block')).toEqual(
      ['Zorvan Quillfeather', 'son of Shri Arvind Quillfeather', '14 Mall Road, Invented Town'])
  })

  it('reads a party name of a notice when it prints and blocks the placeholder in it', () => {
    const m = make('notice_tpa_106', { parties: [
      party('s1', 'petitioner', 1, 'Sender { name }', { address: '14 Mall Road, Invented Town' }),
      party('a1', 'respondent', 2, 'Mirel Tandakar', { address: '22 Station Road, Invented Town' }),
    ] })
    const template = tpl()
    expect(lines(build(m, 'notice_tpa_106')).some((text) => text.includes('{ name }'))).toBe(true)
    expect(printedTexts(m, 'notice_tpa_106', template).some((one) => one.text.includes('{ name }'))).toBe(true)
    const gate = exportGate({ matter: m, documentId: 'notice_tpa_106', template, unconfirmed: [],
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
      importPending: false, defects: [] } as never)
    const item = gate.items.find((one) => one.id === 'placeholder_left')
    expect(item?.status).toBe('block')
  })

  it('blocks the download when the sender or addressee name is missing', () => {
    for (const one of [
      { side: 'sender', parties: [
        party('s1', 'petitioner', 1, '', { parentage: 'son of Shri Arvind Quillfeather', address: '14 Mall Road, Invented Town' }),
        party('a1', 'respondent', 2, 'Mirel Tandakar', { parentage: 'wife of Shri Dev Tandakar', address: '22 Station Road, Invented Town' }),
      ] },
      { side: 'addressee', parties: [
        party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { parentage: 'son of Shri Arvind Quillfeather', address: '14 Mall Road, Invented Town' }),
        party('a1', 'respondent', 2, '', { parentage: 'wife of Shri Dev Tandakar', address: '22 Station Road, Invented Town' }),
      ] },
    ]) {
      const m = make('notice_ni_138', { parties: one.parties })
      const gate = exportGate({ matter: m, documentId: 'notice_ni_138', template: tpl(), unconfirmed: [],
        citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
        importPending: false, defects: [] } as never)
      const item = gate.items.find((x) => x.id === 'details_missing')
      expect(gate.blockedBy).toContain('details_missing')
      expect(item?.detail).toEqual(['counsel for', one.side])
    }
  })

  it('prints one salutation and one opening sentence in Hindi and English on a new draft', () => {
    const hindi = make('notice_ni_138', {
      draftLanguage: 'hi',
      sections: {
        notice_subject: sec('notice_subject', ['Subject words.']),
        notice_body: sec('notice_body', ['मेरे मुवक्किल Zorvan Quillfeather के निर्देशों से और उनकी ओर से, मैं आपको निम्नलिखित सूचना की सेवा देता हूँ: The cheque bounced.']),
      } as MatterBodyV1['sections'],
    })
    const hindiOut = lines(build(hindi)).join('\n')
    expect(count(hindiOut, 'मेरे मुवक्किल')).toBe(1)
    expect(count(hindiOut, 'महोदय/महोदया,')).toBe(1)
    const sender = make('notice_ni_138', {
      caseDetails: { place: 'Lucknow' },
      sections: {
        notice_subject: sec('notice_subject', ['Subject words.']),
        notice_body: sec('notice_body', ['I, Zorvan Quillfeather, hereby serve upon you the following notice: The cheque bounced.']),
      } as MatterBodyV1['sections'],
    })
    const senderOut = lines(build(sender)).join('\n')
    expect(count(senderOut, 'hereby serve upon you the following notice')).toBe(1)
    expect(count(senderOut, 'Sir/Madam,')).toBe(1)
    const salutation = make('notice_ni_138', {
      sections: {
        notice_subject: sec('notice_subject', ['Subject words.']),
        notice_body: sec('notice_body', ['Sir/Madam,',
          'Under instructions from and on behalf of my client, Zorvan Quillfeather, I hereby serve upon you the following notice:']),
      } as MatterBodyV1['sections'],
    })
    const salutationOut = lines(build(salutation)).join('\n')
    expect(count(salutationOut, 'Sir/Madam,')).toBe(1)
    expect(count(salutationOut, 'Under instructions')).toBe(1)
  })

  it.each(NOTICE_TYPES)('%s prints the fixed opening when the subject section has no revision', (id) => {
    const m = make(id, {
      sections: {
        notice_subject: { sectionId: 'notice_subject', status: 'drafted', currentRev: 0, staleBecause: null, revisions: [] },
        notice_body: sec('notice_body', ['The cheque bounced.']),
      } as MatterBodyV1['sections'],
    })
    const out = lines(build(m, id)).join('\n')
    expect(out).toContain('Dated: 10 November 2026')
    expect(out).toContain('To,')
    expect(out).toContain('Sir/Madam,')
    expect(out).toContain('Under instructions from and on behalf of my client')
  })

  it("prints the bank's return memo label for the return memo date (the template names the bank's memo)", () => {
    const m: MatterBodyV1 = {
      ...emptyMatter(), docTypeId: 'notice_ni_138', paperLayout: 2,
      facts: [{ id: 'f1', text: 'An invented fact.', source: 'advocate', status: 'confirmed', quote: null, createdAt: '' }],
      dateValues: {
        cheque_date: '2026-10-01', presentation_date: '2026-10-20', return_memo_date: '2026-10-22',
        notice_date: '2026-11-10', bank_information_date: '2026-10-21', notice_received_date: '2026-11-24',
        notice_return_date: '2026-11-25', notice_refusal_date: '2026-11-26',
      },
    }
    const out = withDateFacts(m, definitionFor('notice_ni_138')!).facts.map((f) => f.text)
    expect(out).toContain('Date on the cheque: 1 October 2026.')
    expect(out).toContain('Date the cheque was presented: 20 October 2026.')
    expect(out).toContain("Date of the bank's return memo: 22 October 2026.")
    expect(out).toContain('Date of the notice: 10 November 2026.')
    expect(out.some((t) => t.includes('21 October 2026'))).toBe(true)
    expect(out.some((t) => t.includes('24 November 2026'))).toBe(true)
    expect(out.some((t) => t.includes('25 November 2026'))).toBe(true)
    expect(out.some((t) => t.includes('26 November 2026'))).toBe(true)
  })
})

// ---- earlier petition rows on new drafts (paperLayout: 2) ------------------------------------------------------
const SENTENCE_ANSWER = 'The order has not been challenged in any earlier proceeding.'
const answer = (text = SENTENCE_ANSWER) => ({
  key: 'earlier_proceedings' as const, answer: text, notApplicable: false, answeredAt: AT,
})

const runPart = (id: StandardPartId, m: MatterBodyV1): string[] => {
  let n = 0
  const ctx: PartContext = { matter: m, template: tpl(), labels: new Map(), values: { ...VALUES } }
  const out = buildPart(id, ctx, () => `id-${String(++n)}`)
  return out.blocks.filter((b): b is Extract<DocBlock, { kind: 'paragraph' | 'heading' }> =>
    b.kind === 'paragraph' || b.kind === 'heading').map((b) => b.runs.map((r) => r.text).join(''))
}

const petitionMatter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'petition', paperLayout: 2,
  parties: [
    party('p1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Invented Address One', age: '40', parentage: 'son of Invented Father' }),
    party('r1', 'respondent', 2, 'Mirel Tandakar', { address: 'Invented Address Two' }),
  ],
  caseDetails: {
    court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'petitioner',
    deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10',
  },
  sections: {
    synopsis: sec('synopsis', ['Invented synopsis.']),
    facts: sec('facts', ['Invented fact one.', 'Invented fact two.'], 'records'),
    grounds: sec('grounds', ['Invented ground.']),
    prayer: sec('prayer', ['Invented prayer.']),
    affidavit: sec('affidavit', ['Invented affidavit paragraph.'], 'records'),
    verification: sec('verification', ['Invented verification paragraph.'], 'records'),
    stay_application: sec('stay_application', ['Invented stay paragraph.']),
    stay_affidavit: sec('stay_affidavit', ['Invented stay affidavit paragraph.']),
  } as MatterBodyV1['sections'],
  ...over,
})

const buildPetition = (m: MatterBodyV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'petition', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented petition', labels: new Map(), values: { ...VALUES }, now: AT, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const partTexts = (doc: CaseDocument, part: string): string[] => {
  const s = doc.sections.find((x) => x.part === part)
  return (s?.blocks ?? []).flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak'
    ? [] : [b.runs.map((r) => r.text).join('')]))
}
const earlierWarnings = (doc: CaseDocument): string[] =>
  doc.warnings.filter((w) => w.code.startsWith('earlier_petition')).map((w) => w.code)

describe('earlier petition rows on new drafts (paperLayout: 2)', () => {
  it.fails('OPEN: keeps none_filed when the interview answer says no earlier proceeding, with no recorded case (wanted none_filed; printed conflict)', () => {
    const m = petitionMatter({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer()] })
    const printed = earlierPetitionStatement(m)
    expect(printed, `wanted: none_filed; printed: ${printed}`).toBe('none_filed')
  })

  it('still calls none_filed a conflict when an earlier case is recorded', () => {
    const m = petitionMatter({ caseDetails: { earlierPetition: 'none_filed' },
      earlierProceedingRefs: ['Invented Writ Petition No. 701 of 2021'], interview: [answer()] })
    expect(earlierPetitionStatement(m)).toBe('conflict')
  })

  it.fails('OPEN: never prints the cases recorded when the advocate chose none_filed, and keeps the answer written (wanted answer printed, case hidden; printed nothing)', () => {
    const m = petitionMatter({ caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: ['Zq case 1'],
      interview: [answer('Zq answer')] })
    const printed = runPart('earlier_proceedings', m).join('\n')
    const ok = printed.includes('Zq answer') && !printed.includes('Zq case 1')
    expect(ok ? 'ok' : `wanted: answer Zq answer printed, case Zq case 1 hidden; printed: ${JSON.stringify(printed)}`).toBe('ok')
  })

  it('prints the interview answer in the earlier proceedings slot when the choice is unset', () => {
    const m = petitionMatter({ interview: [answer()] })
    const doc = buildPetition(m)
    expect(partTexts(doc, 'earlier_proceedings')).toEqual([SENTENCE_ANSWER])
    expect(earlierWarnings(doc)).toContain('earlier_petition_unset')
  })

  it.fails('OPEN: prints the interview answer with the none_filed statement and no conflict (wanted no conflict and answer printed; printed conflict warning and no lines)', () => {
    const m = petitionMatter({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer()] })
    const doc = buildPetition(m)
    const conflicts = earlierWarnings(doc).filter((code) => code === 'earlier_petition_conflict')
    const printed = partTexts(doc, 'earlier_proceedings')
    const joined = printed.join('\n')
    const ok = conflicts.length === 0 && joined.includes(SENTENCE_ANSWER)
      && joined.includes('No earlier petition on this cause')
    expect(ok ? 'ok' : `wanted: no conflict, none_filed statement and answer printed; printed: warnings ${JSON.stringify(conflicts)} texts ${JSON.stringify(printed)}`).toBe('ok')
  })

  it('builds the petition fixture with no other export blocker beside the earlier-petition row', () => {
    const m = petitionMatter({ interview: [answer()] })
    const gate = exportGate({
      matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [],
    } as never)
    expect(gate.blockedBy).toEqual([])
  })

  it.fails('OPEN: warns about an unanswered earlier petition choice when an interview answer is written (wanted warn unset; printed pass)', () => {
    const m = petitionMatter({ interview: [answer()] })
    const gate = exportGate({
      matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [],
    } as never)
    const item = gate.items.find((one) => one.id === 'earlier_petition')
    const ok = item?.status === 'warn' && JSON.stringify(item.detail) === JSON.stringify(['unset']) && gate.canExport
    expect(ok ? 'ok' : `wanted: earlier_petition warn unset, canExport true; printed: status ${String(item?.status)} detail ${JSON.stringify(item?.detail)} canExport ${String(gate.canExport)}`).toBe('ok')
  })
})
