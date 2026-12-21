// Hindi drafts print the Hindi heading, party label, verification heading and deponent label through the catalogue
// key; English drafts and headings with no single Hindi candidate keep their English.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { translate } from './i18n'
import { hindiDocumentTitle, hindiHeading, printLanguageOf } from './hindiPrint'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Party, SectionDraft, SectionId } from './matter'
import type { PartContext, PartValues, StandardPartId } from './export'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar')],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
})
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }] }],
})
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' }
const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})
const build = (m: MatterBodyV1, document = 'petition'): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented',
    labels: new Map(), values: VALUES, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const part = (id: StandardPartId, m: MatterBodyV1) => {
  let n = 0
  const ctx: PartContext = { matter: m, template: tpl(), labels: new Map(), values: VALUES }
  return buildPart(id, ctx, () => `id-${++n}`)
}

describe('Hindi print words', () => {
  it('chooses Hindi only from the draft language, never from the screen', () => {
    expect(printLanguageOf({ draftLanguage: 'hi' })).toBe('hi')
    expect(printLanguageOf({ draftLanguage: 'en' })).toBe('en')
    expect(printLanguageOf({})).toBe('en')
  })

  it('finds a heading by its catalogue key, falls back for the stay application, and refuses two candidates', () => {
    expect(hindiHeading('FACTS', 'facts')).toBe(translate('hi', 'sections.title.facts'))
    expect(hindiHeading('VERIFICATION', 'verification')).toBe(translate('hi', 'sections.title.verification'))
    expect(hindiHeading('APPLICATION FOR INTERIM RELIEF', 'stay_application', 'Application for stay'))
      .toBe(translate('hi', 'sections.title.application_for_stay'))
    expect(hindiHeading('Brief facts', 'brief_facts')).toBe(translate('hi', 'sections.title.brief_facts'))
    // Two catalogue keys hold the same heading: no choice is made here, so the English stays.
    expect(hindiHeading('Para-wise reply to the writ petition', 'para_wise_reply')).toBeNull()
    expect(hindiHeading('MEMO OF PARTIES')).toBeNull()
  })

  it('reads the document title from the doctype title key', () => {
    expect(hindiDocumentTitle('injunction_application')).toBe(translate('hi', 'doctype.title.injunction_application'))
  })
})

describe('Hindi parts', () => {
  it('prints the party labels, verification heading and deponent label in Hindi for a Hindi draft', () => {
    const m = matter({ draftLanguage: 'hi' })
    const cause = texts(part('cause_title', m).blocks)
    expect(cause).toContain(translate('hi', 'parties.role.petitioner'))
    expect(cause).toContain(translate('hi', 'parties.role.respondent'))
    expect(texts(part('verification_block', m).blocks)[0]).toBe(translate('hi', 'sections.title.verification'))
    expect(texts(part('deponent_signature', m).blocks)).toEqual([translate('hi', 'parties.role.deponent')])
  })

  it('keeps the English draft exactly as before', () => {
    const m = matter({ draftLanguage: 'en' })
    expect(texts(part('cause_title', m).blocks)).toContain('…Petitioner(s)')
    expect(texts(part('verification_block', m).blocks)[0]).toBe('VERIFICATION')
    expect(texts(part('deponent_signature', m).blocks)).toEqual(['DEPONENT'])
  })
})

describe('Hindi buildDocument headings', () => {
  it('prints Hindi section headings and party labels in a Hindi petition, and keeps English in an English one', () => {
    const sections = { facts: sec('facts', 'Invented fact.'), grounds: sec('grounds', 'Invented ground.'),
      prayer: sec('prayer', 'Invented prayer.'), affidavit: sec('affidavit', 'Invented affidavit.'),
      verification: sec('verification', 'Invented verification.') }
    const hi = build(matter({ draftLanguage: 'hi', sections }))
    const hiTexts = hi.sections.flatMap((s) => texts(s.blocks))
    for (const title of ['Facts', 'Grounds', 'Prayer', 'Affidavit', 'Verification']) {
      expect(hiTexts).toContain(translate('hi', `sections.title.${title.toLowerCase()}`))
    }
    expect(hiTexts).toContain(translate('hi', 'parties.role.petitioner'))
    expect(hiTexts).toContain(translate('hi', 'parties.role.deponent'))
    const en = build(matter({ draftLanguage: 'en', sections }))
    const enTexts = en.sections.flatMap((s) => texts(s.blocks))
    expect(enTexts).toContain('FACTS')
    expect(enTexts).toContain('VERIFICATION')
    expect(enTexts).toContain('DEPONENT')
  })

  it('keeps the English heading when two catalogue candidates exist', () => {
    const d: MatterBodyV1 = {
      ...matter({ draftLanguage: 'hi', docTypeId: 'counter_affidavit' as MatterBodyV1['docTypeId'] }),
      sections: { preliminary_submissions: sec('preliminary_submissions', 'Invented one.'),
        para_wise_reply: sec('para_wise_reply', 'Invented two.'),
        verification: sec('verification', 'Invented three.') },
    }
    const doc = build(d, 'counter_affidavit')
    const docTexts = doc.sections.flatMap((s) => texts(s.blocks))
    expect(docTexts).toContain(translate('hi', 'sections.title.preliminary_submissions'))
    expect(docTexts).toContain('Para-wise reply to the writ petition')
  })
})
