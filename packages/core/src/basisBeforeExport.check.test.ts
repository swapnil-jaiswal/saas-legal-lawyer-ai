// Safety rule: a petition that prints a sworn Verification must not be downloadable while any paragraph of the
// sections the verification swears to (the sections its definition names in contextFrom: Facts and the rest) has no
// stated basis. Every case builds its state through functions the app really uses (appendRevision, editParagraph,
// takeParagraphIntoSection, mergeDrafts, parseMatterBody, buildSectionRequest) and then runs the real exportGate and
// printedTexts. Each case asserts the RIGHT behaviour, so a version that breaks the rule fails the case.
//
// Two screen actions live inline in apps/web/src/app/MatterWorkspace.tsx (onSelectRevision, onSetBasis) and cannot be
// imported here. They are copied below as selectRevisionLikeScreen and setBasisLikeScreen, line for line; if a later
// version moves them into a function, point these two helpers at it.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { printedTexts } from './printedTexts'
import { appendRevision, buildSectionRequest, revisionInForce } from './sections'
import { editParagraph } from './paragraphEdit'
import { conflictCopiesOf, takeParagraphIntoSection } from './conflictCopies'
import { mergeDrafts } from './drafts'
import { parseMatterBody } from './matterOps'
import { sectionAsksBasis } from './buildDocument'
import { ALL_DEFINITIONS } from './doctypes'
import { messageIn } from './messages'
import type { ExportGate, ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { Basis, DocumentId, MatterBodyV1, Paragraph, SectionId } from './matter'
import type { DraftMeta, DraftRecord } from './types'
import { requiresImpugnedAnnexure } from './indexPlan'

const AT = '2099-01-01T00:00:00Z'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3,
  numbering: { stay_affidavit: { group: 'stay_affidavit', style: 'arabic' } } } as unknown as CourtTemplateV1
const DETAILS = { court: 'Zq Invented Court', bench: 'Zq Invented Bench', caseNumber: 'Zq No. 42',
  advocateName: 'Zq Invented Advocate', advocateEnrolment: 'ENR-9-9', counselFor: 'Zq Invented Side',
  deponent: 'Zorvan Quillfeather', place: 'Zq Invented Town', date: 'Zq 1 of Month, 2030' }
const FACT_WORDS = 'The lock was changed by the landlord Mirel Tandakar.'

const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'Zorvan Quillfeather bare facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', address: 'Invented Address One', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', address: 'Invented Address Two', aliases: [], description: '' }],
  facts: [{ id: 'fact-1', text: FACT_WORDS, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], caseDetails: { ...DETAILS }, ...over,
})

const para = (id: string, basis: Basis | null, text = `${FACT_WORDS} (${id})`): Paragraph =>
  ({ id, text, factIds: ['fact-1'], basis })
const META = { instruction: null, model: 'invented-model', promptVersion: 'p1', at: AT }
// A section stored the way the app stores it: appendRevision is what drafting calls.
const draft = (m: MatterBodyV1, id: SectionId, paragraphs: Paragraph[]): MatterBodyV1 => appendRevision(m, id, paragraphs, META)
const approve = (m: MatterBodyV1, id: SectionId): MatterBodyV1 => {
  const d = m.sections[id]
  if (d === undefined) throw new Error('no section')
  return { ...m, sections: { ...m.sections, [id]: { ...d, status: 'approved' } } }
}

// Copies of the two inline screen actions in MatterWorkspace.tsx.
const selectRevisionLikeScreen = (m: MatterBodyV1, sectionId: SectionId, rev: number): MatterBodyV1 => {
  const d = m.sections[sectionId]
  if (d === undefined) return m
  return { ...m, sections: { ...m.sections, [sectionId]: { ...d, currentRev: rev, status: 'drafted' } } }
}
const setBasisLikeScreen = (m: MatterBodyV1, sectionId: SectionId, paragraphId: string | null, basis: Basis): MatterBodyV1 => {
  const d = m.sections[sectionId]
  if (d === undefined) return m
  return { ...m, sections: { ...m.sections, [sectionId]: { ...d,
    revisions: d.revisions.map((r) => r.rev !== d.currentRev ? r : { ...r,
      paragraphs: r.paragraphs.map((p) =>
        (paragraphId === null ? p.basis === null : p.id === paragraphId) ? { ...p, basis } : p) }) } } }
}

// A petition with a sworn affidavit, Facts with a basis on every paragraph, and a Verification with a basis.
const petition = (): MatterBodyV1 => {
  let m = base()
  m = draft(m, 'facts', [para('f-1', 'personal_knowledge'), para('f-2', 'records')])
  m = draft(m, 'grounds', [para('g-1', null)])
  m = draft(m, 'affidavit', [para('a-1', 'personal_knowledge')])
  m = draft(m, 'verification', [para('v-1', 'personal_knowledge', 'I verify that the facts above are true to my personal knowledge.')])
  return approve(m, 'verification')
}

// An appeal must tick its impugned order (n21 review, Opus #4 / Sol #4): the fixture ticks one so the gate reaches the
// sworn_basis item under test; no other item is changed.
const IMPUGNED_ORDER = { id: 'imp', label: 'A-imp', description: 'Impugned order dated 1 January', date: null,
  attached: true, scanned: false, impugned: true }
const gateOf = (m: MatterBodyV1, documentId: DocumentId = 'petition'): ExportGate => {
  const definition = ALL_DEFINITIONS.find((d) => d.id === documentId)
  const dateValues = { ...Object.fromEntries((definition?.dateFields ?? []).map((field) => [field.key, '2026-02-02'])),
    ...m.dateValues }
  const dated = { ...m, dateValues }
  return exportGate({
    matter: requiresImpugnedAnnexure(documentId) ? { ...dated, annexures: [IMPUGNED_ORDER] } : dated, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: { items: [], complete: true }, importPending: false, defects: [], documentId } as ExportGateInput)
}
const itemOf = (g: ExportGate) => g.items.find((i) => i.id === 'sworn_basis')
const printsVerification = (m: MatterBodyV1, documentId: DocumentId = 'petition'): boolean =>
  printedTexts(m, documentId, template).some((t) => t.sectionId === 'verification')
const printedSworn = (m: MatterBodyV1, documentId: DocumentId = 'petition'): boolean => {
  const definition = ALL_DEFINITIONS.find((d) => d.id === documentId)
  return printedTexts(m, documentId, template).some((t) =>
    definition?.sections.some((s) => s.key === t.sectionId && s.sworn) ?? false)
}
const factsMissing = (m: MatterBodyV1): number =>
  (revisionInForce(m.sections.facts)?.paragraphs ?? []).filter((p) => p.basis === null || p.basis === undefined || (p.basis as string) === '').length

// The right behaviour: the sworn_basis item blocks and the download is off.
const expectBlocked = (m: MatterBodyV1, documentId: DocumentId = 'petition'): void => {
  expect(printedSworn(m, documentId), 'a sworn text prints').toBe(true)
  const g = gateOf(m, documentId)
  expect(itemOf(g)?.status, 'sworn_basis').toBe('block')
  expect(g.canExport).toBe(false)
}
const expectAllowed = (m: MatterBodyV1, documentId: DocumentId = 'petition'): void => {
  const g = gateOf(m, documentId)
  expect(itemOf(g)?.status, 'sworn_basis').toBe('pass')
  expect(g.canExport).toBe(true)
}

describe('baseline', () => {
  it('a petition with a basis on every Facts paragraph and on the verification prints the verification and may be downloaded', () => {
    const m = petition()
    expect(printsVerification(m)).toBe(true)
    expectAllowed(m)
  })
  it('a verification paragraph with no basis blocks the download', () => {
    const m = draft(petition(), 'verification', [para('v-2', null, 'I verify the above.')])
    expectBlocked(m)
  })
  it('a petition with no verification still blocks when its printed affidavit reads a Facts paragraph with no basis', () => {
    let m = base()
    m = draft(m, 'facts', [para('f-1', null)])
    m = draft(m, 'affidavit', [para('a-1', 'records')])
    expect(printedTexts(m, 'petition', template).some((t) => t.sectionId === 'verification')).toBe(false)
    expect(itemOf(gateOf(m))?.detail).toEqual(['Facts'])
    expectBlocked(m)
  })
  it('a petition that prints no sworn text at all is not blocked by a Facts paragraph with no basis', () => {
    let m = base()
    m = draft(m, 'facts', [para('f-1', null)])
    expect(printedSworn(m)).toBe(false)
    expectAllowed(m)
  })
  it('a blank paragraph asks for no basis, though a real one beside it does', () => {
    let m = base()
    m = draft(m, 'facts', [para('f-1', 'records'), { id: 'f-blank', text: '   ', factIds: [], basis: null }])
    m = draft(m, 'affidavit', [para('a-1', 'records')])
    m = draft(m, 'verification', [para('v-1', 'personal_knowledge', 'I verify.')])
    expect(itemOf(gateOf(m))?.status).toBe('pass')
    expectAllowed(m)
    const bad = draft(m, 'facts', [para('f-1', null), { id: 'f-blank', text: '  ', factIds: [], basis: null }])
    expect(itemOf(gateOf(bad))?.detail).toEqual(['Facts'])
    expectBlocked(bad)
  })
  it('a petition affidavit with no verification is checked on every section it reads, and its card asks for them', () => {
    let m = base()
    m = draft(m, 'facts', [para('f-1', null)])
    m = draft(m, 'affidavit', [para('a-1', 'records')])
    expect(sectionAsksBasis('petition', 'facts')).toBe(true)
    expectBlocked(m)
    const withGrounds = draft(m, 'grounds', [para('g-1', null)])
    expect(sectionAsksBasis('petition', 'grounds')).toBe(false)
    expect(itemOf(gateOf(withGrounds))?.detail).toEqual(['Facts'])
    expectBlocked(withGrounds)
  })
  it('a blank paragraph in a sworn section itself does not block when its other paragraphs have a basis', () => {
    let m = base()
    m = draft(m, 'facts', [para('f-1', 'records')])
    m = draft(m, 'affidavit', [para('a-1', 'records'), { id: 'a-blank', text: '   ', factIds: [], basis: null }])
    m = draft(m, 'verification', [para('v-1', 'personal_knowledge', 'I verify.')])
    expectAllowed(m)
  })
  it('the screen asks for a basis on Facts of a petition (so a block there can be fixed on the card)', () => {
    expect(sectionAsksBasis('petition', 'facts')).toBe(true)
  })
  it('asking the model for a verification already refuses while a Facts paragraph has no basis (the request-time check)', () => {
    const m = draft(petition(), 'facts', [para('f-9', null)])
    expect(() => buildSectionRequest({ m, matterId: 'm', requestId: 'r', sectionId: 'verification',
      instruction: null, passageText: () => null } as Parameters<typeof buildSectionRequest>[0])).toThrow(/basis/)
  })
})

describe('1 an older revision of Facts chosen after the verification was drafted', () => {
  it('choosing an older Facts revision whose paragraph has no basis blocks the download', () => {
    // rev 1: the model draft, no basis. rev 2: the advocate stated the basis. The verification was drafted on rev 2.
    let m = base()
    m = draft(m, 'facts', [para('f-1', null)])
    m = draft(m, 'facts', [para('f-1', 'personal_knowledge')])
    m = draft(m, 'affidavit', [para('a-1', 'personal_knowledge')])
    m = draft(m, 'verification', [para('v-1', 'personal_knowledge', 'I verify the facts above.')])
    expectAllowed(m)
    const older = selectRevisionLikeScreen(m, 'facts', 1)
    expect(factsMissing(older)).toBe(1)
    expectBlocked(older)
  })
  it('choosing an older Facts revision with a basis on every paragraph stays allowed', () => {
    let m = base()
    m = draft(m, 'facts', [para('f-1', 'records')])
    m = draft(m, 'facts', [para('f-1', 'personal_knowledge')])
    m = draft(m, 'verification', [para('v-1', 'personal_knowledge', 'I verify the facts above.')])
    expectAllowed(selectRevisionLikeScreen(m, 'facts', 1))
  })
})

describe('2 and 6 a Facts paragraph edited, pasted over or undone by hand', () => {
  it('editing the words of a Facts paragraph clears its basis and the download is blocked until a basis is chosen again', () => {
    const out = editParagraph(petition(), { sectionId: 'facts', paragraphId: 'f-1', text: 'Pasted words about the lock and Mirel Tandakar.', at: AT })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(revisionInForce(out.matter.sections.facts)?.paragraphs[0]?.basis).toBeNull()
    expectBlocked(out.matter)
  })
  it('editing only the punctuation of a Facts paragraph keeps its basis and the download stays allowed', () => {
    const m = petition()
    const text = revisionInForce(m.sections.facts)?.paragraphs[0]?.text ?? ''
    const out = editParagraph(m, { sectionId: 'facts', paragraphId: 'f-1', text: `${text}!`, at: AT })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(revisionInForce(out.matter.sections.facts)?.paragraphs[0]?.basis).toBe('personal_knowledge')
    expectAllowed(out.matter)
  })
  it('editing a Facts paragraph that has no basis does not give it one, and the download is blocked', () => {
    const m = draft(petition(), 'facts', [para('f-1', null)])
    const out = editParagraph(m, { sectionId: 'facts', paragraphId: 'f-1', text: 'Typed over words about Mirel Tandakar.', at: AT })
    expect(out.ok).toBe(true)
    if (out.ok) expectBlocked(out.matter)
  })
})

describe('3 a section drafted again', () => {
  it('drafting Facts again (a model paragraph never carries a basis) after the verification was approved blocks the download', () => {
    const m = draft(petition(), 'facts', [para('f-1', null), para('f-2', null)])
    expect(m.sections.verification?.status).toBe('approved')
    expectBlocked(m)
  })
  it('drafting Facts again, then stating a basis on every paragraph, allows the download', () => {
    let m = draft(petition(), 'facts', [para('f-1', null), para('f-2', null)])
    m = setBasisLikeScreen(m, 'facts', null, 'records')
    expectAllowed(m)
  })
  it('drafting Grounds again with no basis does not block (the verification reads Facts and the affidavit only)', () => {
    expectAllowed(draft(petition(), 'grounds', [para('g-9', null)]))
  })
})

describe('4 two devices\' copies of a draft merged', () => {
  const meta = (over: Partial<DraftMeta>): DraftMeta => ({ id: 'd1', title: 'Invented petition', status: 'in_progress',
    dueDate: null, urgent: false, nextDate: null, orderNote: '', paperSize: 'A4', createdAt: AT, updatedAt: AT,
    versions: { devA: 1 }, revision: 1, deleted: false, ...over })
  const record = (m: MatterBodyV1, over: Partial<DraftMeta>): DraftRecord =>
    ({ schemaVersion: 1, meta: meta(over), body: JSON.parse(JSON.stringify(m)) as Record<string, unknown> })
  const NEWER = '2099-02-01T00:00:00Z'

  it('the merged record keeps one side whole: when the winner is the side with Facts that has no basis the download is blocked', () => {
    const good = petition()
    const redrafted = draft(good, 'facts', [para('f-1', null), para('f-2', null)])
    const out = mergeDrafts(record(good, { versions: { devA: 1, devB: 0 } }),
      record(redrafted, { versions: { devA: 1, devB: 1 }, updatedAt: NEWER }), NEWER, () => 'copy-1')
    expect(out.record).not.toBeNull()
    const parsed = parseMatterBody(out.record?.body ?? {})
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expectBlocked(parsed.matter)
  })
  it('two devices that each changed something: whichever side wins, the record that wins is gated as itself', () => {
    const good = petition()
    const redrafted = draft(good, 'facts', [para('f-1', null)])
    const out = mergeDrafts(record(good, { versions: { devA: 2 }, updatedAt: NEWER }),
      record(redrafted, { versions: { devA: 1, devB: 1 }, updatedAt: AT }), NEWER, () => 'copy-1')
    expect(out.winner).toBe('local')
    const parsed = parseMatterBody(out.record?.body ?? {})
    if (parsed.ok) expectAllowed(parsed.matter)
    // the loser is kept as a conflict copy, which is a draft of its own and is gated as itself
    const copy = out.conflictCopy
    expect(copy).not.toBeNull()
    const copyBody = parseMatterBody(copy?.body ?? {})
    if (copyBody.ok) expectBlocked(copyBody.matter)
  })
  it('taking a Facts paragraph that has no basis from a conflict copy into the draft blocks the download', () => {
    const good = petition()
    const copyMatter = draft(good, 'facts', [para('f-1', 'personal_knowledge'), para('f-x', null, 'A fact that only the other device wrote about Mirel Tandakar.')])
    const copyRecord = { ...record(copyMatter, { id: 'd2', title: 'Invented petition (conflict copy)', conflictOf: 'd1' }) }
    const copies = conflictCopiesOf({ id: 'd1', title: 'Invented petition' }, [copyRecord])
    expect(copies).toHaveLength(1)
    const theirs = revisionInForce((copies[0]?.body as unknown as MatterBodyV1).sections.facts)?.paragraphs.find((p) => p.id === 'f-x')
    expect(theirs).toBeDefined()
    if (theirs === undefined) return
    const taken = takeParagraphIntoSection(good, 'facts', theirs, { at: AT }, () => 'new-1')
    expect(factsMissing(taken)).toBe(1)
    expectBlocked(taken)
  })
})

describe('5 a backup restored, or an older stored draft opened', () => {
  // A draft stored before the basis field existed holds paragraphs with no basis key at all; the parser reads that as
  // null. A backup restore and a normal open both go through parseMatterBody (restoreBackup.ts, matterBody.ts).
  it('an older stored draft whose Facts paragraphs have no basis key opens with them blocked at the download', () => {
    const stored = JSON.parse(JSON.stringify(petition())) as MatterBodyV1
    for (const r of stored.sections.facts?.revisions ?? []) for (const p of r.paragraphs) delete (p as Partial<Paragraph>).basis
    const parsed = parseMatterBody(stored as unknown as Record<string, unknown>)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) { expect(factsMissing(parsed.matter)).toBeGreaterThan(0); expectBlocked(parsed.matter) }
  })
  it('a draft that was saved and read back unchanged stays allowed', () => {
    const parsed = parseMatterBody(JSON.parse(JSON.stringify(petition())) as Record<string, unknown>)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expectAllowed(parsed.matter)
  })
  it('a stored draft whose current revision number names an older Facts revision is gated on that older text', () => {
    let m = base()
    m = draft(m, 'facts', [para('f-1', null)])
    m = draft(m, 'facts', [para('f-1', 'records')])
    m = draft(m, 'verification', [para('v-1', 'personal_knowledge', 'I verify.')])
    const stored = JSON.parse(JSON.stringify(m)) as MatterBodyV1
    if (stored.sections.facts !== undefined) stored.sections.facts.currentRev = 1
    const parsed = parseMatterBody(stored as unknown as Record<string, unknown>)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expectBlocked(parsed.matter)
  })
})

describe('7 a verification drafted before Facts, or approved and left while Facts changed', () => {
  it('a verification drafted first, then Facts drafted with no basis, blocks the download', () => {
    let m = base()
    m = draft(m, 'affidavit', [para('a-1', 'personal_knowledge')])
    m = draft(m, 'verification', [para('v-1', 'personal_knowledge', 'I verify the facts above.')])
    expectAllowed(m) // no Facts yet, so there is nothing to swear to without a basis
    m = draft(m, 'facts', [para('f-1', null)])
    expectBlocked(m)
  })
  it('a verification approved, Facts then redrafted and the verification left approved, blocks the download', () => {
    const m = draft(petition(), 'facts', [para('f-1', null)])
    expect(m.sections.verification?.status).toBe('approved')
    expectBlocked(m)
  })
})

describe('8 the same in Hindi', () => {
  const hindi = (m: MatterBodyV1): MatterBodyV1 => ({ ...m, draftLanguage: 'hi' })
  it('a Hindi draft whose Facts were drafted again with no basis blocks the download', () => {
    const m = hindi(draft(petition(), 'facts', [para('f-1', null, 'तालाला मकान मालिक ने बदला।')]))
    expectBlocked(m)
  })
  it('a Hindi draft with an older Facts revision chosen blocks the download', () => {
    let m = hindi(base())
    m = draft(m, 'facts', [para('f-1', null, 'तालाला मकान मालिक ने बदला।')])
    m = draft(m, 'facts', [para('f-1', 'records', 'तालाला मकान मालिक ने बदला।')])
    m = draft(m, 'verification', [para('v-1', 'personal_knowledge', 'मैं सत्यापित करता हूँ।')])
    expectBlocked(selectRevisionLikeScreen(m, 'facts', 1))
  })
  it('the sworn_basis message exists in English and Hindi', () => {
    expect(messageIn('hi', 'sworn_basis')).not.toBe(messageIn('en', 'sworn_basis'))
  })
})

describe('9 every document type: what a printed sworn text reads, and what its card asks', () => {
  for (const definition of ALL_DEFINITIONS) {
    const document = definition.id as DocumentId
    const swornModels = definition.sections.filter((s) => s.source === 'model' && s.sworn)
    it(`${document}: every section whose card asks a basis blocks when its paragraph has none`, () => {
      const allWithBasis = (over: Record<string, Basis | null> = {}): MatterBodyV1 => {
        // Decision (review r21): an appeal states its court fee before export, so a clean appeal here carries one.
        // Decision (p2-filed-under): every application, appeal and notice asks the provision it is filed under, so a
        // clean matter of those kinds carries that answer as well as the court fee of an appeal.
        // Decision (injunction application): a document type's required questions block the gate when empty, so a
        // clean matter of any type carries an invented answer to each required question.
        const requiredAnswers = Object.fromEntries(definition.questions
          .filter((q) => q.required === true)
          .map((q) => [q.key, q.kind === 'yes_no' ? true : `Invented ${q.label}`]))
        // A required date blocks the download when it is empty, so a clean matter carries a date in each required field.
        const dateValues = Object.fromEntries(definition.dateFields.filter((field) => field.required === true)
          .map((field) => [field.key, '2031-05-06']))
        let m = base({ docAnswers: requiredAnswers, dateValues,
          interview: [{ key: 'filed_under', answer: 'Section 1 of the Made-up Act',
          notApplicable: false, answeredAt: AT }],
          ...(definition.family === 'appeal' ? { fieldValues: { court_fee: 'Rs 5,000' } } : {}) })
        for (const s of definition.sections) {
          if (s.source !== 'model') continue
          const basis = Object.hasOwn(over, s.key) ? over[s.key] ?? null : 'records'
          m = draft(m, s.key as SectionId, [para(`${s.key}-1`, basis,
            definition.id === 'condonation_application' ? `${FACT_WORDS} (${s.key}) Dated 6 May 2031 and 2 February 2026.` : `${FACT_WORDS} (${s.key})`)])
        }
        return m
      }
      const full = allWithBasis()
      if (swornModels.length === 0) {
        expect(printedSworn(full, document)).toBe(false)
        expectAllowed(full, document)
      } else {
        expect(printedSworn(full, document), 'a sworn text prints').toBe(true)
        expectAllowed(full, document)
      }
      for (const section of definition.sections) {
        const one = allWithBasis({ [section.key]: null })
        if (sectionAsksBasis(document, section.key)) {
          expect(itemOf(gateOf(one, document))?.detail, `${document}: ${section.key}`).toContain(section.title)
          expectBlocked(one, document)
        } else {
          expect(itemOf(gateOf(one, document))?.status, `${document}: ${section.key}`).toBe('pass')
          expectAllowed(one, document)
        }
      }
    })
  }
  it('stay application with its affidavit: its own affidavit paragraph with no basis blocks the download', () => {
    let m = base()
    m = draft(m, 'stay_application', [para('s-1', 'records')])
    m = draft(m, 'stay_affidavit', [para('sa-1', null)])
    expect(itemOf(gateOf(m, 'stay'))?.detail).toEqual(['Affidavit in support of the stay application'])
    expectBlocked(m, 'stay')
  })
  it('stay application with its affidavit: the application paragraph needs a basis too, and its card asks for it', () => {
    let m = base()
    m = draft(m, 'stay_application', [para('s-1', null)])
    m = draft(m, 'stay_affidavit', [para('sa-1', 'records')])
    expect(sectionAsksBasis('stay', 'stay_application')).toBe(true)
    expect(itemOf(gateOf(m, 'stay'))?.detail).toEqual(['Application for stay'])
    expectBlocked(m, 'stay')
  })
  it('every application type asks a basis on its application section, and its affidavit reads it', () => {
    for (const id of ['misc_application', 'condonation_application', 'early_hearing_application',
      'amendment_application', 'substitution_application', 'interim_relief_application'] as const) {
      expect(sectionAsksBasis(id, 'application'), id).toBe(true)
    }
    let m = base()
    m = draft(m, 'application', [para('ap-1', null)])
    m = draft(m, 'application_affidavit', [para('aa-1', 'records')])
    expect(itemOf(gateOf(m, 'misc_application'))?.detail).toEqual(['Application'])
    expectBlocked(m, 'misc_application')
  })
  it('the sworn sections of another document of the same matter do not block this file', () => {
    let p = petition()
    p = draft(p, 'stay_application', [para('sa-app', 'records')])
    p = draft(p, 'stay_affidavit', [para('sa-1', null)])
    expectAllowed(p, 'petition')
    let stay = base()
    stay = draft(stay, 'stay_application', [para('s-1', 'records')])
    stay = draft(stay, 'stay_affidavit', [para('sa-1', 'records')])
    stay = draft(stay, 'verification', [para('v-1', null, 'I verify.')])
    stay = draft(stay, 'affidavit', [para('a-1', null, 'I swear.')])
    expect(itemOf(gateOf(stay, 'stay'))?.status).toBe('pass')
    expectAllowed(stay, 'stay')
  })
  it('the stay affidavit swears to the Facts of its petition, so those need a basis in the stay file too', () => {
    let stay = base()
    stay = draft(stay, 'stay_application', [para('s-1', 'records')])
    stay = draft(stay, 'stay_affidavit', [para('sa-1', 'records')])
    expectAllowed(draft(stay, 'facts', [para('f-1', 'records'), para('f-2', null, ' ')]), 'stay')
    expectAllowed(draft(draft(stay, 'facts', [para('f-1', 'records')]), 'grounds', [para('g-1', null)]), 'stay')
    const open = draft(stay, 'facts', [para('f-1', null)])
    expect(sectionAsksBasis('petition', 'facts')).toBe(true)
    expect(itemOf(gateOf(open, 'stay'))?.detail).toEqual(['Facts'])
    expectBlocked(open, 'stay')
  })
  it('a Hindi application whose application paragraph has no basis blocks the download', () => {
    const m: MatterBodyV1 = { ...base(), draftLanguage: 'hi' }
    const hindi = draft(draft(m, 'application', [para('ap-1', null, 'आवेदन का अनुच्छेद।')]),
      'application_affidavit', [para('aa-1', 'records', 'शपथपत्र।')])
    expectBlocked(hindi, 'misc_application')
  })
})

describe('10 a basis chosen and then taken away', () => {
  it('choosing "not set" again on a Facts paragraph (the card sends an empty value) blocks the download', () => {
    // SectionCard: <option value="">not set</option> with onChange -> onSetBasis(paragraph.id, event.target.value as Basis)
    const m = setBasisLikeScreen(petition(), 'facts', 'f-1', '' as Basis)
    expect(revisionInForce(m.sections.facts)?.paragraphs[0]?.basis === null || (revisionInForce(m.sections.facts)?.paragraphs[0]?.basis as string) === '').toBe(true)
    expectBlocked(m)
  })
  it('a draft holding an empty basis can still be opened again', () => {
    const m = setBasisLikeScreen(petition(), 'facts', 'f-1', '' as Basis)
    const parsed = parseMatterBody(JSON.parse(JSON.stringify(m)) as Record<string, unknown>)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expectBlocked(parsed.matter)
  })
  it('choosing a basis for every paragraph at once, then the old Facts revision back, ends allowed', () => {
    let m = draft(petition(), 'facts', [para('f-1', null), para('f-2', null)])
    m = setBasisLikeScreen(m, 'facts', null, 'legal_advice')
    expectAllowed(m)
  })
})
