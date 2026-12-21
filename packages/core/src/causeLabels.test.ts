// The side labels of the cause title and the memo of parties after the cause-labels decision: the four appeals
// print Appellant and Respondent; an application, the replication and the evidence affidavit print the pair of the
// main case they are filed in (writ, suit or appeal); the injunction application keeps Plaintiff and Defendant; the
// petition, stay, rejoinder and counter affidavit keep every byte they printed before. A matter's own choice over
// the three pairs saves with the matter and survives a backup. Both languages, one and several parties, proforma
// respondents, the leading dots and the bracketed plural are checked for every changed type.
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { ALL_DEFINITIONS } from './doctypes'
import { APPEAL_DEFINITIONS } from './doctypes/appeals'
import { paragraphLabels } from './paragraphLabels'
import { parseMatterBody } from './matterOps'
import { decryptBackup, encryptBackup } from './backup'
import { PAPER_CHOICES_KEY, PARTY_LABELS_CHOICES, paperChoicesOf, readPaperChoices } from './paperChoices'
import type { PaperChoices } from './paperChoices'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument } from './document'
import type { MatterBodyV1, Party, SectionDraft } from './matter'
import type { PartValues } from './export'
import { automaticPartyPair, followsMainCase, partyLabelsOfPair } from './partyLabels'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const sec = (sectionId: string, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }] }],
}) as unknown as SectionDraft
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' }

const APP_IDS = ['misc_application', 'condonation_application', 'early_hearing_application',
  'amendment_application', 'substitution_application', 'interim_relief_application'] as const
const APPEAL_IDS = ['first_appeal', 'second_appeal', 'fafo', 'special_appeal'] as const
const CHANGED_IDS = [...APPEAL_IDS, ...APP_IDS, 'replication', 'evidence_affidavit'] as const
const CHOICE_IDS = [...CHANGED_IDS, 'injunction_application'] as const
const UNCHANGED_IDS = ['petition', 'stay', 'rejoinder', 'counter_affidavit', 'notice_tpa_106',
  'notice_ni_138'] as const

const matterFor = (id: string, lang: 'en' | 'hi', over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const def = ALL_DEFINITIONS.find((d) => d.id === id)
  if (def === undefined) throw new Error(`no definition ${id}`)
  const parties: Party[] = [
    { ...party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), description: 'Invented' },
    { ...party('r1', 'respondent', 1, 'Mirel Tandakar'), description: 'Invented' },
    party('pr1', 'proforma_respondent', 1, 'Selin Vorn'),
    ...(def.parties.some((p) => p.role === 'deponent')
      ? [{ ...party('d1', 'deponent', 3, 'Zorvan Quillfeather'), description: 'Invented' }] : []),
  ]
  const sections: Record<string, SectionDraft> = {}
  for (const s of def.sections) if (s.source === 'model') sections[s.key] = sec(s.key, 'Invented text.')
  const fields = APPEAL_DEFINITIONS.find((d) => d.id === id)?.fields
  const fieldValues: Record<string, string> = {}
  for (const f of fields ?? []) fieldValues[f.key] = '100'
  const docAnswers: Record<string, string | boolean> = id === 'injunction_application'
    ? { court: 'Meridianpur Civil Court', suit_number: 'Original Suit No. 17', filed_under: 'Order 39 Rules 1 and 2' }
    : def.questions.some((q) => q.key === 'filed_under') ? { filed_under: 'Section 151' } : {}
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'Invented fact.',
    reliefSought: 'Invented relief.', stay: { sought: false, interimRelief: '' }, parties,
    facts: [], chronology: [], annexures: [], interview: [], sections, questions: [],
    earlierProceedingRefs: [], authorities: [], confirmations: [],
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1',
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'Invented',
      deponent: 'Zorvan Quillfeather', applicationNumber: 'Invented 1', place: 'Invented Town', date: '2030-01-10' },
    docTypeId: id as MatterBodyV1['docTypeId'], draftLanguage: lang, draftNumerals: 'latin', fieldValues, docAnswers,
    ...over,
  } as unknown as MatterBodyV1
}

const buildOf = (m: MatterBodyV1, id: string, template = tpl()): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: id as never, template, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented', labels: paragraphLabels(m, id as never, template.numbering), values: VALUES, now: NOW,
    newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const causeTexts = (m: MatterBodyV1, id: string): string[] => {
  const doc = buildOf(m, id)
  return doc.sections.filter((s) => s.sectionId === 'cause_title' || s.part === 'cause_title')
    .flatMap((s) => s.blocks.flatMap((b) => (b.kind === 'paragraph' ? [b.runs.map((r) => r.text).join('')]
      : b.kind === 'heading' ? [b.runs.map((r) => r.text).join('')] : [])))
}
const memoTexts = (m: MatterBodyV1, id: string): string[] => {
  const doc = buildOf(m, id)
  return doc.sections.filter((s) => s.part === 'memo_of_parties')
    .flatMap((s) => s.blocks.flatMap((b) => (b.kind === 'paragraph' ? [b.runs.map((r) => r.text).join('')] : [])))
}

describe('cause labels: automatic pair for each document type', () => {
  it('maps only the changed types and leaves the others as before', () => {
    const byId = new Map(ALL_DEFINITIONS.map((d) => [d.id, d]))
    for (const id of CHANGED_IDS) expect(followsMainCase(byId.get(id)!), id).toBe(true)
    for (const id of UNCHANGED_IDS) expect(followsMainCase(byId.get(id)!), id).toBe(false)
    // Decision (cause-labels-2): the injunction application still shows the control, because a chosen pair overrides
    // Automatic, but Automatic keeps its old definition labels (Plaintiff, Defendant, …Proforma Respondent(s)).
    expect(followsMainCase(byId.get('injunction_application')!)).toBe(true)
    expect(automaticPartyPair(byId.get('injunction_application')!)).toBeNull()
    // Appeals are appeals, the other applications read High Court as a writ, the replication and evidence affidavit
    // read the district court as a suit.
    for (const id of APPEAL_IDS) expect(automaticPartyPair(byId.get(id)!), id).toBe('appellant_respondent')
    for (const id of APP_IDS) expect(automaticPartyPair(byId.get(id)!), id).toBe('petitioner_respondent')
    expect(automaticPartyPair(byId.get('replication')!)).toBe('plaintiff_defendant')
    expect(automaticPartyPair(byId.get('evidence_affidavit')!)).toBe('plaintiff_defendant')
    for (const id of UNCHANGED_IDS) expect(automaticPartyPair(byId.get(id)!), id).toBeNull()
  })

  it('gives every pair the template dots and bracketed plural', () => {
    expect(partyLabelsOfPair('petitioner_respondent')).toEqual({
      petitioner: '…Petitioner(s)', respondent: '…Respondent(s)', proforma: '…Proforma Respondent(s)',
    })
    expect(partyLabelsOfPair('plaintiff_defendant')).toEqual({
      petitioner: '…Plaintiff(s)', respondent: '…Defendant(s)', proforma: '…Proforma Defendant(s)',
    })
    expect(partyLabelsOfPair('appellant_respondent')).toEqual({
      petitioner: '…Appellant(s)', respondent: '…Respondent(s)', proforma: '…Proforma Respondent(s)',
    })
  })

  it('prints the four appeals with Appellant and Respondent in the cause title and the memo of parties', () => {
    for (const id of APPEAL_IDS) {
      const m = matterFor(id, 'en')
      const cause = causeTexts(m, id)
      const memo = memoTexts(m, id)
      for (const body of [cause, memo]) {
        expect(body, id).toContain('…Appellant(s)')
        expect(body, id).toContain('…Respondent(s)')
        expect(body, id).not.toContain('…Petitioner(s)')
      }
    }
  })

  it('prints an application, replication and evidence affidavit with the main case pair in English', () => {
    for (const id of APP_IDS) {
      const cause = causeTexts(matterFor(id, 'en'), id)
      expect(cause, id).toContain('…Petitioner(s)')
      expect(cause, id).toContain('…Respondent(s)')
      expect(cause, id).not.toContain('…Applicant(s)')
    }
    for (const id of ['replication', 'evidence_affidavit']) {
      const cause = causeTexts(matterFor(id, 'en'), id)
      expect(cause, id).toContain('…Plaintiff(s)')
      expect(cause, id).toContain('…Defendant(s)')
      expect(cause, id).not.toContain('…Petitioner(s)')
    }
  })

  it('prints the injunction application as before with Automatic in both templates and languages', () => {
    // Decision (cause-labels-2): the injunction application prints the definition's own labels without the template
    // dots or bracketed plural (Plaintiff, Defendant, …Proforma Respondent(s)), in both languages and both templates.
    for (const raw of COURT_TEMPLATE_DATA) {
      const template = structuredClone(raw) as CourtTemplateV1
      for (const lang of ['en', 'hi'] as const) {
        const m = matterFor('injunction_application', lang)
        const doc = buildOf(m, 'injunction_application', template)
        const cause = doc.sections.filter((s) => s.sectionId === 'cause_title' || s.part === 'cause_title')
          .flatMap((s) => s.blocks.flatMap((b) => (b.kind === 'paragraph' || b.kind === 'heading'
            ? [b.runs.map((r) => r.text).join('')] : [])))
        expect(cause, `${template.id}/${lang}`).toContain('Plaintiff')
        expect(cause, `${template.id}/${lang}`).toContain('Defendant')
        expect(cause, `${template.id}/${lang}`).toContain('…Proforma Respondent(s)')
        expect(cause.join('\n'), `${template.id}/${lang}`).not.toContain('…Plaintiff(s)')
        expect(cause.join('\n'), `${template.id}/${lang}`).not.toContain('…Defendant(s)')
        expect(cause.join('\n'), `${template.id}/${lang}`).not.toContain('…Proforma Defendant(s)')
        const memo = doc.sections.filter((s) => s.part === 'memo_of_parties')
          .flatMap((s) => s.blocks.flatMap((b) => (b.kind === 'paragraph' ? [b.runs.map((r) => r.text).join('')] : [])))
        if (memo.length > 0) {
          expect(memo, `${template.id}/${lang}`).toContain('Plaintiff')
          expect(memo, `${template.id}/${lang}`).toContain('Defendant')
          expect(memo, `${template.id}/${lang}`).toContain('…Proforma Respondent(s)')
        }
      }
    }
  })

  it('prints proforma respondents under the pair of the main case', () => {
    const injunction = causeTexts(matterFor('injunction_application', 'en'), 'injunction_application')
    expect(injunction).toContain('…Proforma Respondent(s)')
    for (const id of ['first_appeal', 'misc_application']) {
      const cause = causeTexts(matterFor(id, 'en'), id)
      expect(cause, id).toContain('…Proforma Respondent(s)')
    }
    expect(causeTexts(matterFor('replication', 'en'), 'replication')).toContain('…Proforma Defendant(s)')
  })

  it('follows the same pair in Hindi and keeps a pair without an exact Hindi word in English', () => {
    // Petitioner and Respondent have exact Hindi words in the catalogue.
    const app = causeTexts(matterFor('misc_application', 'hi'), 'misc_application')
    expect(app).toContain('…याचिकाकर्ता(गण)')
    expect(app).toContain('…प्रतिवादी(गण)')
    expect(app).not.toContain('Applicant')
    // Plaintiff, Defendant and Appellant have no exact Hindi word, so the whole pair stays English.
    for (const id of ['replication', 'evidence_affidavit']) {
      const cause = causeTexts(matterFor(id, 'hi'), id)
      expect(cause, id).toContain('…Plaintiff(s)')
      expect(cause, id).toContain('…Defendant(s)')
      expect(cause.join('\n'), id).not.toMatch(/वादी|प्रतिवादी/)
    }
    // Decision (cause-labels-2): the injunction application keeps its old English labels in a Hindi draft too.
    const injunctionHi = causeTexts(matterFor('injunction_application', 'hi'), 'injunction_application')
    expect(injunctionHi).toContain('Plaintiff')
    expect(injunctionHi).toContain('Defendant')
    expect(injunctionHi).toContain('…Proforma Respondent(s)')
    expect(injunctionHi).not.toContain('…Plaintiff(s)')
    for (const id of APPEAL_IDS) {
      const cause = causeTexts(matterFor(id, 'hi'), id)
      expect(cause, id).toContain('…Appellant(s)')
      expect(cause, id).toContain('…Respondent(s)')
      expect(cause.join('\n'), id).not.toMatch(/याचिकाकर्ता|अपीलकर्ता/)
    }
  })

  it('keeps the leading dots, bracketed plural and label-by-count choice for every pair in English and Hindi', () => {
    const one = { partyLabelsByCount: true } as PaperChoices
    const pairFor: readonly (readonly [string, string, string])[] = [
      ['petitioner_respondent', '…Petitioner', '…Respondent'],
      ['plaintiff_defendant', '…Plaintiff', '…Defendant'],
      ['appellant_respondent', '…Appellant', '…Respondent'],
    ]
    for (const [choice, singleP, singleR] of pairFor) {
      const single = matterFor('misc_application', 'en', {
        [PAPER_CHOICES_KEY]: { ...one, partyLabels: choice },
      } as Partial<MatterBodyV1>)
      const two = matterFor('misc_application', 'en', {
        [PAPER_CHOICES_KEY]: { ...one, partyLabels: choice },
        parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
          party('p2', 'petitioner', 2, 'Mirel Tandakar'), party('r1', 'respondent', 1, 'Tavish Kordal'),
          party('r2', 'respondent', 2, 'Selin Vorn')],
      } as Partial<MatterBodyV1>)
      expect(causeTexts(single, 'misc_application'), choice).toEqual(expect.arrayContaining([singleP, singleR]))
      expect(causeTexts(two, 'misc_application'), choice).toContain(`${singleP}s`)
      expect(causeTexts(two, 'misc_application'), choice).toContain(`${singleR}s`)
    }
    const hindiOne = matterFor('misc_application', 'hi', {
      [PAPER_CHOICES_KEY]: { ...one, partyLabels: 'petitioner_respondent' },
    } as Partial<MatterBodyV1>)
    expect(causeTexts(hindiOne, 'misc_application')).toEqual(expect.arrayContaining(['…याचिकाकर्ता', '…प्रतिवादी']))
    const hindiTwo = matterFor('misc_application', 'hi', {
      [PAPER_CHOICES_KEY]: { ...one, partyLabels: 'petitioner_respondent' },
      parties: [party('p1', 'petitioner', 1, 'ज़ोरवन'), party('p2', 'petitioner', 2, 'मिरेल'),
        party('r1', 'respondent', 1, 'तविश')],
    } as Partial<MatterBodyV1>)
    expect(causeTexts(hindiTwo, 'misc_application')).toEqual(expect.arrayContaining(['…याचिकाकर्तागण', '…प्रतिवादी']))
  })
})

describe('cause labels: the matter choice overrides automatic and saves with the matter', () => {
  it('offers Automatic and the three pairs, reads a bad value away and keeps the rest', () => {
    expect(PARTY_LABELS_CHOICES).toEqual([
      'automatic', 'petitioner_respondent', 'plaintiff_defendant', 'appellant_respondent',
    ])
    expect(readPaperChoices({ partyLabels: 'plaintiff_defendant', headingBold: true }))
      .toEqual({ partyLabels: 'plaintiff_defendant', headingBold: true })
    expect(readPaperChoices({ partyLabels: 'automatic' })).toEqual({ partyLabels: 'automatic' })
    expect(readPaperChoices({ partyLabels: 'something_else', leadInSplit: false })).toEqual({ leadInSplit: false })
    expect(readPaperChoices({ partyLabels: true })).toEqual({})
  })

  it('lets the matter override the pair of every changed type, in English and Hindi', () => {
    const override = { [PAPER_CHOICES_KEY]: { partyLabels: 'plaintiff_defendant' } } as Partial<MatterBodyV1>
    for (const id of CHOICE_IDS) {
      const cause = causeTexts(matterFor(id, 'en', override), id)
      expect(cause, id).toContain('…Plaintiff(s)')
      expect(cause, id).toContain('…Defendant(s)')
      expect(cause, id).not.toContain('…Petitioner(s)')
      expect(cause, id).not.toContain('…Appellant(s)')
    }
    const hindi = causeTexts(matterFor('first_appeal', 'hi', override), 'first_appeal')
    expect(hindi).toContain('…Plaintiff(s)')
    expect(hindi).toContain('…Defendant(s)')
    const hindiWrit = matterFor('first_appeal', 'hi', {
      [PAPER_CHOICES_KEY]: { partyLabels: 'petitioner_respondent' },
    } as Partial<MatterBodyV1>)
    expect(causeTexts(hindiWrit, 'first_appeal')).toContain('…याचिकाकर्ता(गण)')
    expect(causeTexts(hindiWrit, 'first_appeal')).toContain('…प्रतिवादी(गण)')
  })

  it('leaves every unchanged type byte for byte as before even when a choice is stored', () => {
    const plain = { [PAPER_CHOICES_KEY]: { partyLabels: 'plaintiff_defendant' } } as Partial<MatterBodyV1>
    for (const id of UNCHANGED_IDS) {
      const before = matterFor(id, 'en')
      const after = matterFor(id, 'en', plain)
      const hash = (m: MatterBodyV1) => createHash('sha256').update(JSON.stringify(buildOf(m, id))).digest('hex')
      expect(hash(after), id).toBe(hash(before))
      expect(causeTexts(after, id), id).not.toContain('…Plaintiff(s)')
    }
  })

  it('saves the choice with the matter, reloads it through the parser and keeps it in an encrypted backup', async () => {
    const m = matterFor('misc_application', 'en', {
      [PAPER_CHOICES_KEY]: { partyLabels: 'appellant_respondent', partyLabelsByCount: true },
    } as Partial<MatterBodyV1>)
    const parsed = parseMatterBody(JSON.parse(JSON.stringify(m)) as Record<string, unknown>)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(paperChoicesOf(parsed.matter)).toEqual({ partyLabels: 'appellant_respondent', partyLabelsByCount: true })
    expect(causeTexts(parsed.matter, 'misc_application')).toEqual(expect.arrayContaining(['…Appellant', '…Respondent']))

    const password = 'correct ' + 'horse 1'
    const record = {
      schemaVersion: 1 as const,
      meta: {
        id: 'd1', title: 'Invented application', status: 'in_progress' as const, dueDate: null, urgent: false,
        nextDate: null, orderNote: '', paperSize: 'A4' as const, docType: 'misc_application',
        createdAt: NOW, updatedAt: NOW, versions: { 'dev-a': 1 }, revision: 1, deleted: false,
      },
      body: parsed.matter as unknown as Record<string, unknown>,
    }
    const file = await encryptBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [record] }, password,
      { iterations: 1000 })
    const restored = await decryptBackup(file, password)
    expect(restored.drafts).toHaveLength(1)
    const body = restored.drafts[0]!.body as unknown as MatterBodyV1
    expect(paperChoicesOf(body)).toEqual({ partyLabels: 'appellant_respondent', partyLabelsByCount: true })
    expect(causeTexts(body, 'misc_application')).toEqual(expect.arrayContaining(['…Appellant', '…Respondent']))
  })

  it('does not guess the main case from free text in the matter', () => {
    // A free-text answer naming a suit does not change the automatic pair of a High Court application.
    const m = matterFor('interim_relief_application', 'en', {
      docAnswers: { filed_under: 'Section 151', main_case: 'Original Suit No. 17 of 2031 in the civil court' },
    } as Partial<MatterBodyV1>)
    const cause = causeTexts(m, 'interim_relief_application')
    expect(cause).toContain('…Petitioner(s)')
    expect(cause).not.toContain('…Plaintiff(s)')
  })
})
