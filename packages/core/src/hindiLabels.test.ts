// Hindi drafts print a Hindi word only when the English label they replace means exactly a catalogue word; a pair
// never splits languages. Headings stay English when no single exact Hindi candidate exists, or when the catalogue
// word carries its English in brackets (screen text). DEPONENT and VERIFICATION stay Hindi in the heading, index and
// bookmark. The translator table is checked against every document type built in a Hindi draft.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { translate } from './i18n'
import { ALL_DEFINITIONS } from './doctypes'
import { APPEAL_DEFINITIONS } from './doctypes/appeals'
import { paragraphLabels } from './paragraphLabels'
import {
  catalogueHindi, hindiDocumentTitle, hindiHeading, hindiPartyLabel, printLanguageOf, sameEnglishLabel,
} from './hindiPrint'
import { PAPER_CHOICES_KEY } from './paperChoices'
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
const HINDI_VALUES: PartValues = { advocateName: 'काल्पनिक अधिवक्ता', advocateEnrolment: 'नामांकन-१', place: 'काल्पनिक नगर',
  date: '2030-01-10', caseNumber: 'काल्पनिक वाद १', deponent: 'ज़ोरवन क्विलफ़ेदर' }
const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})
const build = (m: MatterBodyV1, document = 'petition', labels = new Map<string, string>()): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented',
    labels, values: VALUES, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const part = (id: StandardPartId, m: MatterBodyV1, hindiLines?: boolean) => {
  let n = 0
  const ctx: PartContext = { matter: m, template: tpl(), labels: new Map(), values: VALUES,
    ...(hindiLines === undefined ? {} : { hindiLines }) }
  return buildPart(id, ctx, () => `id-${++n}`)
}

// The full Hindi matter for one shipped document type: every model section has text, both parties and any
// proforma or deponent role the type defines, a chronology row, an annexure, the filed-under provision and the
// appeal particulars. Values are Devanagari so every Latin word left in the built paper is a label or template line.
const matterFor = (id: string, lang: 'en' | 'hi'): MatterBodyV1 => {
  const def = ALL_DEFINITIONS.find((d) => d.id === id)
  if (def === undefined) throw new Error(`no definition ${id}`)
  const parties: Party[] = [
    { ...party('p1', 'petitioner', 1, 'ज़ोरवन क्विलफ़ेदर'), description: 'काल्पनिक' },
    party('p2', 'petitioner', 2, 'मिरेल टंडकर'),
    { ...party('r1', 'respondent', 1, 'तविश कॉर्डल'), description: 'काल्पनिक' },
    ...(def.parties.some((p) => p.role === 'proforma_respondent') ? [party('pr1', 'proforma_respondent', 1, 'सेलिन वोर्न')] : []),
    ...(def.parties.some((p) => p.role === 'deponent')
      ? [{ ...party('d1', 'deponent', 3, 'ज़ोरवन क्विलफ़ेदर'), description: 'काल्पनिक' }] : []),
  ]
  const sections: Record<string, SectionDraft> = {}
  for (const s of def.sections) if (s.source === 'model') sections[s.key] = sec(s.key, 'काल्पनिक पाठ।')
  const fields = APPEAL_DEFINITIONS.find((d) => d.id === id)?.fields
  const fieldValues: Record<string, string> = {}
  for (const f of fields ?? []) fieldValues[f.key] = '१००'
  const docAnswers: Record<string, string | boolean> = id === 'injunction_application'
    ? { court: 'मेरिडियनपुर सिविल न्यायालय', suit_number: 'मूल वाद संख्या १७', filed_under: 'आदेश ३९ नियम १ और २' }
    : id === 'substitution_application'
      ? { filed_under: 'आदेश २२ नियम ४', deceased_party: 'काल्पनिक', legal_representatives: 'काल्पनिक', setting_aside_abatement: true }
      : def.questions.some((q) => q.key === 'filed_under') ? { filed_under: 'धारा १५१' } : {}
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'काल्पनिक तथ्य।',
    reliefSought: 'काल्पनिक राहत।', stay: { sought: false, interimRelief: '' }, parties,
    facts: [], chronology: [{ id: 'c1', dateText: '१ मार्च २०३१', event: 'काल्पनिक घटना', annexureId: 'a1' }],
    annexures: [{ id: 'a1', label: 'अनुलग्नक क', description: 'काल्पनिक दस्तावेज़', date: '१ मार्च २०३१',
      attached: true, scanned: false }],
    interview: [{ key: 'maintainability_alternative_remedy', answer: 'काल्पनिक उत्तर।', notApplicable: false }],
    sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
    caseDetails: { court: 'काल्पनिक न्यायालय', bench: 'काल्पनिक पीठ', caseNumber: 'काल्पनिक वाद 1',
      advocateName: 'काल्पनिक अधिवक्ता', advocateEnrolment: 'नामांकन-१', counselFor: 'काल्पनिक',
      deponent: 'ज़ोरवन क्विलफ़ेदर', applicationNumber: 'काल्पनिक 1', place: 'काल्पनिक नगर', date: '2030-01-10',
      earlierPetition: 'none_filed' },
    docTypeId: id as MatterBodyV1['docTypeId'], draftLanguage: lang, draftNumerals: 'latin', applicationSides: 'applicant', paperLayout: 2, fieldValues, docAnswers,
    dateValues: Object.fromEntries(def.dateFields.map((field) => [field.key, '2026-02-02'])),
  } as unknown as MatterBodyV1
}
const buildMatter = (id: string, m: MatterBodyV1): CaseDocument => {
  const t = tpl()
  let n = 0
  return buildCaseDocument({
    matter: m, document: id as never, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'काल्पनिक', labels: paragraphLabels(m, id as never, t.numbering), values: HINDI_VALUES, now: NOW,
    newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const buildType = (id: string, lang: 'en' | 'hi'): CaseDocument => buildMatter(id, matterFor(id, lang))
const headingsOf = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks.flatMap((b) =>
  (b.kind === 'heading' ? [b.runs.map((r) => r.text).join('')] : [])))
const allTextsOf = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => texts(s.blocks))

describe('Hindi print words', () => {
  it('chooses Hindi only from the draft language, never from the screen', () => {
    expect(printLanguageOf({ draftLanguage: 'hi' })).toBe('hi')
    expect(printLanguageOf({ draftLanguage: 'en' })).toBe('en')
    expect(printLanguageOf({})).toBe('en')
  })

  it('matches a party word to the catalogue only when the English word is exactly the key word', () => {
    const petitioner = translate('hi', 'parties.role.petitioner')
    const respondent = translate('hi', 'parties.role.respondent')
    const proforma = translate('hi', 'parties.role.proforma_respondent')
    // Bracketed, plural and court-format side forms all mean the same catalogue word.
    expect(hindiPartyLabel('Petitioner')).toBe(petitioner)
    expect(hindiPartyLabel('Petitioner(s)')).toBe(`${petitioner}(गण)`)
    expect(hindiPartyLabel('…Petitioner(s)')).toBe(`…${petitioner}(गण)`)
    expect(hindiPartyLabel('Petitioners')).toBe(petitioner)
    expect(hindiPartyLabel('Respondent')).toBe(respondent)
    expect(hindiPartyLabel('…Respondent(s)')).toBe(`…${respondent}(गण)`)
    expect(hindiPartyLabel('Proforma respondent')).toBe(proforma)
    expect(hindiPartyLabel('…Proforma Respondent(s)')).toBe(`…${proforma}(गण)`)
    // The suit papers' side words have exact Hindi words of their own.
    expect(hindiPartyLabel('Plaintiff')).toBe(translate('hi', 'parties.side.plaintiff'))
    expect(hindiPartyLabel('Defendant')).toBe(translate('hi', 'parties.side.defendant'))
    // Words with no exact catalogue key stay English.
    for (const word of ['Sender', 'Addressee', 'Witness']) {
      expect(hindiPartyLabel(word), word).toBeNull()
    }
    // The bail side words come from the existing vakalatnama pair.
    expect(hindiPartyLabel('Applicant')).toBe('आवेदक')
    expect(hindiPartyLabel('Opposite party')).toBe('प्रत्यर्थी')
    expect(hindiPartyLabel('…Applicant(s)')).toBe('…आवेदक(गण)')
    expect(hindiPartyLabel('…Opposite party')).toBe('…प्रत्यर्थी')
    expect(hindiPartyLabel('Appellant')).toBe(translate('hi', 'parties.side.appellant'))
    expect(hindiPartyLabel('…Appellant(s)')).toBe(`…${translate('hi', 'parties.side.appellant')}(गण)`)
    expect(sameEnglishLabel('Petitioner', '…Petitioner(s)')).toBe(true)
    expect(sameEnglishLabel('Applicant', '…Petitioner(s)')).toBe(false)
  })

  it('finds a heading only from its own title or section id, never from the definition screen title', () => {
    expect(hindiHeading('FACTS', 'facts')).toBe(translate('hi', 'sections.title.facts'))
    expect(hindiHeading('VERIFICATION', 'verification')).toBe(translate('hi', 'sections.title.verification'))
    // The template heading means interim relief, not stay: the screen title Application for stay is not used.
    expect(hindiHeading('APPLICATION FOR INTERIM RELIEF', 'stay_application')).toBeNull()
    expect(hindiHeading('APPLICATION FOR INTERIM RELIEF', 'stay_application', 'Application for stay')).toBeNull()
    expect(hindiHeading('Brief facts', 'brief_facts')).toBe(translate('hi', 'sections.title.brief_facts'))
    // Two catalogue keys hold the same heading and the same Hindi: that Hindi prints, so a Hindi counter affidavit
    // keeps its para-wise heading in Hindi.
    expect(hindiHeading('Para-wise reply to the writ petition', 'para_wise_reply'))
      .toBe(translate('hi', 'sections.title.para_wise_reply'))
    expect(hindiHeading('MEMO OF PARTIES')).toBeNull()
  })

  it('refuses a catalogue word that carries its English in brackets for a court paper', () => {
    expect(catalogueHindi('doctype.title.injunction_application')).toBeNull()
    expect(hindiDocumentTitle('injunction_application')).toBe('अस्थायी निषेधाज्ञा आवेदन')
    expect(hindiDocumentTitle('counter_affidavit')).toBeNull()
    expect(catalogueHindi('doctype.title_variant.substitution_application.setting_aside_abatement.yes')).toBeNull()
    // A plain court word without brackets still prints.
    expect(catalogueHindi('sections.title.verification')).toBe(translate('hi', 'sections.title.verification'))
  })
})

describe('Hindi parts', () => {
  it('prints the party labels with their plural bracket, verification heading and deponent label in Hindi', () => {
    const m = matter({ draftLanguage: 'hi' })
    const cause = texts(part('cause_title', m).blocks)
    expect(cause).toContain('…याचिकाकर्ता(गण)')
    expect(cause).toContain('…प्रतिवादी(गण)')
    expect(cause).not.toContain('…याचिकाकर्ता')
    expect(texts(part('verification_block', m).blocks)[0]).toBe(translate('hi', 'sections.title.verification'))
    expect(texts(part('deponent_signature', m).blocks)).toEqual([translate('hi', 'parties.role.deponent')])
  })

  it('keeps the label-by-count choice and the brackets working in Hindi and in English', () => {
    const one = matter({ draftLanguage: 'hi', [PAPER_CHOICES_KEY]: { partyLabelsByCount: true } } as Partial<MatterBodyV1>)
    const two = matter({
      draftLanguage: 'hi', [PAPER_CHOICES_KEY]: { partyLabelsByCount: true },
      parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('p2', 'petitioner', 2, 'Mirel Tandakar'), party('r1', 'respondent', 1, 'Invented Respondent')],
    } as Partial<MatterBodyV1>)
    expect(texts(part('cause_title', one).blocks)).toEqual(expect.arrayContaining(['…याचिकाकर्ता', '…प्रतिवादी']))
    expect(texts(part('cause_title', one).blocks)).not.toContain('…याचिकाकर्तागण')
    expect(texts(part('cause_title', two).blocks)).toEqual(expect.arrayContaining(['…याचिकाकर्तागण', '…प्रतिवादी']))
    const en = matter({ draftLanguage: 'en', [PAPER_CHOICES_KEY]: { partyLabelsByCount: true } } as Partial<MatterBodyV1>)
    expect(texts(part('cause_title', en).blocks)).toEqual(expect.arrayContaining(['…Petitioner', '…Respondent']))
  })

  it('never prints one side in Hindi and the other in English', () => {
    const t = tpl()
    t.causeTitle.partyLayout = {
      ...(t.causeTitle.partyLayout as NonNullable<CourtTemplateV1['causeTitle']['partyLayout']>),
      respondentSide: '…Witness',
    }
    const m = matter({ draftLanguage: 'hi' })
    let n = 0
    const ctx: PartContext = { matter: m, template: t, labels: new Map(), values: VALUES }
    const cause = texts(buildPart('cause_title', ctx, () => `id-${++n}`).blocks)
    expect(cause).toContain('…Petitioner(s)')
    expect(cause).toContain('…Witness')
    expect(cause.join('\n')).not.toMatch(/याचिकाकर्ता|प्रतिवादी|आवेदक|प्रत्यर्थी|वादी/)
  })

  it('prints the fixed template lines in Hindi for a Hindi draft and leaves English unchanged', () => {
    const hi = matter({ draftLanguage: 'hi' })
    expect(texts(part('index', hi, true).blocks)).toEqual(expect.arrayContaining(
      ['अनुक्रमणिका', 'क्रम संख्या', 'विवरण', 'पृष्ठ संख्या']))
    expect(texts(part('index', hi, true).blocks)).not.toContain('Sl. No.')
    expect(texts(part('memo_of_parties', hi, true).blocks)[0]).toBe('पक्षकारों का ज्ञापन')
    expect(texts(part('cause_title', hi, true).blocks)).toContain('बनाम')
    expect(texts(part('advocate_block', hi, true).blocks)).toEqual(expect.arrayContaining(
      ['स्थान: Invented Town', 'दिनांक: 2030-01-10']))
    expect(texts(part('prayer_lead', hi, true).blocks)).toEqual(['अतः माननीय न्यायालय से सविनय प्रार्थना है कि निम्नलिखित आदेश देने की कृपा करें:'])
    const opening = texts(part('affidavit_opening', hi, true).blocks).join('\n')
    expect(opening).toContain('शपथकर्ता')
    expect(opening).not.toContain('do hereby solemnly affirm')
    const en = matter({ draftLanguage: 'en' })
    expect(texts(part('memo_of_parties', en).blocks)[0]).toBe('MEMO OF PARTIES')
    expect(texts(part('prayer_lead', en).blocks))
      .toEqual(["It is, therefore, most respectfully prayed that this Hon'ble Court may be pleased to:"])
  })

  it('keeps the English draft exactly as before', () => {
    const m = matter({ draftLanguage: 'en' })
    expect(texts(part('cause_title', m).blocks)).toContain('…Petitioner(s)')
    expect(texts(part('cause_title', m).blocks)).toContain('…Respondent(s)')
    expect(texts(part('verification_block', m).blocks)[0]).toBe('VERIFICATION')
    expect(texts(part('deponent_signature', m).blocks)).toEqual(['DEPONENT'])
  })
})

describe('Hindi buildDocument', () => {
  it('prints the same Hindi word for DEPONENT and VERIFICATION in the heading, index and every place it prints', () => {
    const sections = { facts: sec('facts', 'Invented fact.'), verification: sec('verification', 'Invented verification.') }
    const doc = build(matter({ draftLanguage: 'hi', sections }))
    const headingOfSection = (s: CaseDocument['sections'][number]): string => {
      const block = s.blocks.find((b) => b.kind === 'heading')
      return block !== undefined && block.kind === 'heading' ? block.runs.map((r) => r.text).join('') : ''
    }
    const verification = doc.sections.find((s) => headingOfSection(s) === 'सत्यापन')
    expect(verification).toBeDefined()
    const heading = verification?.blocks.find((b) => b.kind === 'heading')
    const headingText = heading !== undefined && heading.kind === 'heading'
      ? heading.runs.map((r) => r.text).join('') : ''
    expect(headingText).toBe(translate('hi', 'sections.title.verification'))
    expect(headingText).toBe('सत्यापन')
    // The index row takes the printed heading word, and the bookmark names it through that heading block.
    const indexRow = buildIndexPlan(doc.sections, matter({ draftLanguage: 'hi', sections }), tpl(), 'petition')
      .rows.find((row) => row.description === headingText)
    expect(indexRow).toBeDefined()
    expect(verification?.blocks.some((b) => b.kind === 'heading' && b.bookmark !== null)).toBe(true)
    // The deponent signature word is the same Hindi word in the signature line.
    const allTexts = allTextsOf(doc)
    expect(allTexts).toContain(translate('hi', 'parties.role.deponent'))
    expect(allTexts).toContain('सत्यापन')
    // The download check reads the same printed heading word.
    const en = build(matter({ draftLanguage: 'en', sections }))
    expect(allTextsOf(en)).toContain('VERIFICATION')
    expect(allTextsOf(en)).toContain('DEPONENT')
  })

  it('keeps the APPLICATION FOR INTERIM RELIEF heading English and the document title without its screen bracket', () => {
    const stay = buildType('stay', 'hi')
    expect(headingsOf(stay)).toContain('APPLICATION FOR INTERIM RELIEF')
    expect(headingsOf(stay)).not.toContain(translate('hi', 'sections.title.application_for_stay'))
    const injunction = buildType('injunction_application', 'hi')
    expect(headingsOf(injunction)).toContain('अस्थायी निषेधाज्ञा आवेदन')
    expect(headingsOf(injunction)).not.toContain('Application for temporary injunction')
    expect(headingsOf(injunction)).not.toContain(translate('hi', 'doctype.title.injunction_application'))
    expect(allTextsOf(injunction).join('\n')).not.toContain('(Application for temporary injunction)')
  })

  const EXPECTED_HEADINGS: Readonly<Record<string, readonly string[]>> = {
    petition: ['INDEX', 'तारीखों की सूची', 'संक्षेप', 'MEMO OF PARTIES', 'तथ्य', 'आधार', 'प्रार्थना', 'शपथपत्र', 'सत्यापन'],
    stay: ['INDEX', 'APPLICATION FOR INTERIM RELIEF', 'शपथपत्र', 'सत्यापन'],
    misc_application: ['विविध आवेदन', 'आवेदन', 'समर्थन में शपथपत्र', 'सत्यापन'],
    condonation_application: ['विलंब की क्षमा', 'आवेदन', 'समर्थन में शपथपत्र', 'सत्यापन'],
    early_hearing_application: ['शीघ्र सुनवाई आवेदन', 'आवेदन', 'समर्थन में शपथपत्र', 'सत्यापन'],
    amendment_application: ['संशोधन आवेदन', 'आवेदन', 'समर्थन में शपथपत्र', 'सत्यापन'],
    substitution_application: ['प्रतिस्थापन और अभिहिति को अपास्त करने का आवेदन', 'आवेदन', 'समर्थन में शपथपत्र', 'सत्यापन'],
    interim_relief_application: ['अंतरिम राहत आवेदन', 'आवेदन', 'प्रार्थना', 'समर्थन में शपथपत्र', 'सत्यापन'],
    other_party_application: ['Application for impleadment', 'आवेदन', 'प्रार्थना', 'समर्थन में शपथपत्र', 'सत्यापन'],
    interim_order_application: ['Application to vacate the interim order', 'आवेदन', 'प्रार्थना', 'समर्थन में शपथपत्र', 'सत्यापन'],
    criminal_application: ['Bail application', 'आवेदन', 'प्रार्थना', 'समर्थन में शपथपत्र', 'सत्यापन'],
    injunction_application: ['अस्थायी निषेधाज्ञा आवेदन', 'संक्षिप्त तथ्य', 'प्रथम दृष्टया मामला',
      'सुविधा का संतुलन', 'अपूरणीय क्षति', 'तात्कालिकता और एकपक्षीय राहत', 'प्रार्थना', 'समर्थन में शपथपत्र', 'सत्यापन'],
    notice_tpa_106: ['विधिक नोटिस'],
    notice_ni_138: ['विधिक नोटिस'],
    replication: ['लिखित कथन का उत्तर', 'सत्यापन'],
    rejoinder: ['प्रत्युत्तर का उत्तर', 'पुनः उत्तर के समर्थन में शपथपत्र', 'सत्यापन'],
    // gf40: the evidence affidavit prints its title heading (English until a translator confirms a Hindi one).
    evidence_affidavit: ['EVIDENCE AFFIDAVIT', 'शपथकर्ता और उसका विवरण', 'शपथकर्ता का कथन', 'जिन दस्तावेज़ों पर भरोसा है',
      'शपथपत्र का समापन', 'सत्यापन'],
    first_appeal: ['INDEX', 'MEMO OF PARTIES', 'अपील का ज्ञापन', 'तथ्य', 'अपील के आधार', 'प्रार्थना'],
    second_appeal: ['INDEX', 'MEMO OF PARTIES', 'अपील का ज्ञापन', 'तथ्य', 'विधि के प्रश्न', 'अपील के आधार', 'प्रार्थना'],
    fafo: ['INDEX', 'MEMO OF PARTIES', 'अपील का ज्ञापन', 'तथ्य', 'अपील के आधार', 'प्रार्थना'],
    special_appeal: ['INDEX', 'MEMO OF PARTIES', 'अपील का ज्ञापन', 'तथ्य', 'अपील के आधार', 'प्रार्थना'],
    // Decision: two catalogue entries hold the same Hindi for the para-wise heading, so a Hindi counter affidavit
    // prints that Hindi heading.
    counter_affidavit: ['प्रतिवादी संख्या 1 की ओर से प्रति शपथपत्र', 'प्रारंभिक प्रस्तुतियाँ', 'रिट याचिका का पैरा-वार उत्तर', 'सत्यापन'],
    writ_rejoinder_affidavit: ['Rejoinder affidavit', 'प्रारंभिक प्रस्तुतियों का उत्तर',
      'प्रति शपथपत्र का पैरा-वार उत्तर', 'सत्यापन'],
  }

  const EXPECTED_PARTY_LABELS: Readonly<Record<string, readonly string[]>> = {
    petition: ['…याचिकाकर्ता(गण)', '…प्रतिवादी(गण)', '…प्रपत्र प्रतिवादी(गण)'],
    stay: ['…याचिकाकर्ता(गण)', '…प्रतिवादी(गण)', '…प्रपत्र प्रतिवादी(गण)'],
    misc_application: ['…आवेदक(गण)', '…प्रत्यर्थी(गण)'],
    condonation_application: ['…आवेदक(गण)', '…प्रत्यर्थी(गण)'],
    early_hearing_application: ['…आवेदक(गण)', '…प्रत्यर्थी(गण)'],
    amendment_application: ['…आवेदक(गण)', '…प्रत्यर्थी(गण)'],
    substitution_application: ['…आवेदक(गण)', '…प्रत्यर्थी(गण)'],
    interim_relief_application: ['…याचिकाकर्ता(गण)', '…प्रतिवादी(गण)'],
    other_party_application: ['…याचिकाकर्ता(गण)', '…प्रतिवादी(गण)'],
    interim_order_application: ['…याचिकाकर्ता(गण)', '…प्रतिवादी(गण)'],
    criminal_application: ['…आवेदक(गण)', '…प्रत्यर्थी'],
    injunction_application: ['वादी', 'प्रतिवादी'],
    notice_tpa_106: [],
    notice_ni_138: [],
    replication: ['…वादी(गण)', '…प्रतिवादी(गण)'],
    rejoinder: ['…याचिकाकर्ता(गण)', '…प्रतिवादी(गण)'],
    evidence_affidavit: ['वादी', 'प्रतिवादी'],
    first_appeal: ['…अपीलार्थी(गण)', '…प्रतिवादी(गण)'],
    second_appeal: ['…अपीलार्थी(गण)', '…प्रतिवादी(गण)'],
    fafo: ['…अपीलार्थी(गण)', '…प्रतिवादी(गण)'],
    special_appeal: ['…अपीलार्थी(गण)', '…प्रतिवादी(गण)'],
    counter_affidavit: ['…याचिकाकर्ता(गण)', '…प्रतिवादी(गण)'],
    writ_rejoinder_affidavit: ['…याचिकाकर्ता(गण)', '…प्रतिवादी(गण)'],
  }

  it('prints the exact Hindi headings and party labels for every document type', () => {
    expect(Object.keys(EXPECTED_HEADINGS).sort()).toEqual(ALL_DEFINITIONS.map((d) => d.id).sort())
    expect(Object.keys(EXPECTED_PARTY_LABELS).sort()).toEqual(ALL_DEFINITIONS.map((d) => d.id).sort())
    const wrongSideWords = ['…याचिकाकर्ता(गण)', '…प्रतिवादी(गण)', '…प्रपत्र प्रतिवादी(गण)']
    for (const def of ALL_DEFINITIONS) {
      const doc = buildType(def.id, 'hi')
      expect(headingsOf(doc), def.id).toEqual([...EXPECTED_HEADINGS[def.id]!])
      const body = allTextsOf(doc)
      for (const label of EXPECTED_PARTY_LABELS[def.id]!) {
        expect(body, `${def.id} party label ${label}`).toContain(label)
      }
      const expectedHindiSides = EXPECTED_PARTY_LABELS[def.id]!.some((label) => /[\u0900-\u097F]/.test(label))
      if (!expectedHindiSides) {
        for (const wrong of wrongSideWords) expect(body, `${def.id} has no ${wrong}`).not.toContain(wrong)
      }
    }
  })

  it('decides the language of every side label from the document type, not from which party has a name', () => {
    const variants: Readonly<Record<string, Party[]>> = {
      'both sides': [party('p1', 'petitioner', 1, 'ज़ोरवन क्विलफ़ेदर'),
        party('r1', 'respondent', 2, 'तविश कॉर्डल')],
      'only petitioner': [party('p1', 'petitioner', 1, 'ज़ोरवन क्विलफ़ेदर')],
      'only respondent': [party('r1', 'respondent', 1, 'तविश कॉर्डल')],
      'only proforma': [party('pr1', 'proforma_respondent', 1, 'सेलिन वोर्न')],
      'no party': [],
    }
    const englishSideLabels = new Set([
      'Petitioner', 'Respondent', 'Proforma respondent', '…Petitioner', '…Respondent', '…Proforma Respondent',
      '…Petitioner(s)', '…Respondent(s)', '…Proforma Respondent(s)', 'Applicant', 'Opposite party',
      '…Applicant(s)', '…Opposite party', '…Opposite party(ies)', 'Plaintiff', 'Defendant', 'Appellant', 'Sender', 'Addressee',
    ])
    const hindiSideLine = /…?(?:याचिकाकर्ता|अपीलार्थी|प्रतिवादी|प्रपत्र प्रतिवादी|आवेदक|प्रत्यर्थी|वादी)/
    for (const def of ALL_DEFINITIONS) {
      const expected = EXPECTED_PARTY_LABELS[def.id]!
      const expectedHindi = expected.some((label) => /[\u0900-\u097F]/.test(label))
      for (const [variant, parties] of Object.entries(variants)) {
        const doc = buildMatter(def.id, { ...matterFor(def.id, 'hi'), parties })
        const lines = allTextsOf(doc)
        const where = `${def.id} / ${variant}`
        if (expectedHindi) {
          for (const line of lines) expect(englishSideLabels.has(line.trim()), `${where}: ${line}`).toBe(false)
          if (parties.length > 0) expect(lines.some((line) => hindiSideLine.test(line)), where).toBe(true)
        } else {
          for (const line of lines) expect(hindiSideLine.test(line), `${where}: ${line}`).toBe(false)
          if (parties.length > 0 && expected.length > 0) {
            expect(lines.some((line) => englishSideLabels.has(line.trim())), where).toBe(true)
          }
        }
      }
    }
  })

  it('keeps every English draft byte for byte as before for every document type', () => {
    // Re-taken for the wider annexure columns of the index and the list of dates: with the old widths put back every
    // digest was the old one.
    // Retaken for the paper layout mark a new draft's document now carries (paperLayout 2): nothing printed changed,
    // only the document object holds the mark the Word file reads to keep its old text rule for an old draft.
    // Retaken at the 1580b join: both the join's paper and L1's pasted-text rule are in the merged build.
    // Retaken again with S68 (compare-open): a new draft with no stored date style prints its own Date line in the
    // words form, so every new-layout type that prints a date line changed.
    const EXPECTED: Readonly<Record<string, string>> = {
      // petition: L1's paperLayout mark (4b21c5a1e) and S68's new-draft date line default; retaken at this join.
      petition: '9dfa8fc9110acc15d4be5b935f5751a75f6d2f2a8a9361348d97781871569109',
      // stay: L1's paperLayout mark (4b21c5a1e) and S68's new-draft date line default; retaken at this join.
      stay: 'bfe3c47a1f380b8f965c065d5ebf82d0a0bdeccf9849c1663dfde95b0c0a3f39',
      // misc_application: L1's paperLayout mark (4b21c5a1e) and S68's new-draft date line default; retaken at this join.
      misc_application: 'a1588fb21744dc49ea50f80918bb66b799ae29165e820abfe4576cce6315632f',
      // The six general applications print their own title heading (187a831c) and, except interim relief, name their
      // sides Applicant and Opposite party (96bacaf1, fd04bf36): the later change in each is the title heading.
      condonation_application: 'a6b4a38518a4c3b7ee670ef2c6c14b006f758e2e176c3ba36a68584e387be3f5',
      early_hearing_application: '9ba2bd9c4f310f9ccd726654a4c00df1b1eb3ddb890ca1e042673cf17350134a',
      amendment_application: 'c29816f464764dc45e3225f176fa70cf085b2d9ff9bf5e6172113d72549a4749',
      substitution_application: '33a7334f7aa708c4903e643d18b9e39491a32184346b40702b874b36f404c291',
      interim_relief_application: 'c6b57d14fb6e47ff11ebf34ccef2834d59fb92cc6f67a95399a6ccaec56c13da',
      other_party_application: 'f180ef307ef8fe3052ceddc2ea721fba6743b874d3ab37f4a29785afdd3661bc',
      interim_order_application: '47eed9588b62a1967fd601ed2e6fa3eaeeab1015aa91d576d0ef52f5d313148c',
      criminal_application: 'ded048ddcc56ac7b2ebd8df3438888a9f451bd40e2cb2afad8ce08ba226691b5',
      // Retaken after the bench-line rule for a new draft (5cbcefb0, aad33e01): a district-court paper prints no
      // bench line, as the English draft of the injunction application.
      // Retaken at the join: the paragraph numbering full stop from the next line (definition numbering) now prints
      // on the new-layout English draft; the court heading stays the stripped typed court.
      // injunction_application: L1's paperLayout mark (4b21c5a1e) and S68's new-draft date line default; retaken at this join.
      injunction_application: '863f73f7366fe65560181f0601ad1f1dbe84243987d22546b1b030f868c9fa64',
      // The notice prints one date line, the Dated line at the head of its opening block; the signature Date line
      // of the advocate's block at the foot is no longer printed (decision on the date-line rule).
      // Retaken for a new draft (paperLayout 2): the notice prints its opening blocks and one date line (bf67d9c5).
      notice_tpa_106: 'a2cdcbc83a4cc7fb159decac54b61f9b9e33243fd03c12d0db57705af3e6b3ff',
      notice_ni_138: '789ffe2e1b51ae918ceab2e85338c3cc17f125d7fa13a697b05c07690240f4cd',
      // Joined pieces: the verification is a clause without a number in the three pleadings, and a link to a
      // verification paragraph prints the blank and blocks the download (verification references).
      // Retaken after 8ea01015c: the printed lines of the new-layout replication moved only where the probe diff
      // of the two commits shows — the empty paragraph (U+200B) between DEPONENT and the advocate block is gone,
      // and the two Date lines read "Date: 10 January 2030" (words form, 79a2ea467) instead of "Date: 2030-01-10".
      replication: 'a14c7da1dea7bf37906e7fb7cb4d1c4944ccbcc2edcfc8464384b3fbea8fab9a',
      // rejoinder: L1's paperLayout mark (4b21c5a1e) and S68's new-draft date line default; retaken at this join.
      rejoinder: 'd423e49f0ea8eb545d2f8d01be302007b6fa0753283f600dfae85ee6998e95bb',
      // evidence_affidavit: L1's paperLayout mark (4b21c5a1e) and S68's new-draft date line default; retaken at this join.
      evidence_affidavit: '8f7ab97452451d57d3b0705d69629fc9acdcfff963d87d69d5f9b539b4db92ce',
      // Retaken at the join: next's appeal grounds heading and letter numbering and release's copy dates combine.
      // first_appeal: L1's paperLayout mark (4b21c5a1e) and S68's new-draft date line default; retaken at this join.
      first_appeal: 'd4386e033f48e63aa5a5a16e64b58365aed8074542751fb1679ed3d57bf0020d',
      // second_appeal: L1's paperLayout mark (4b21c5a1e) and S68's new-draft date line default; retaken at this join.
      second_appeal: '000d402dfd72709186036e685c84e3aa2480a6dbff12de159a4c3754f50dbd45',
      // Retaken at the join: next's appeal grounds heading and letter numbering and release's copy dates combine.
      // fafo: L1's paperLayout mark (4b21c5a1e) and S68's new-draft date line default; retaken at this join.
      fafo: 'cc615be898efaee4c57c24e12f3bcf36b9d6f1a9945187e35a4a5a14b94ddc20',
      // special_appeal: L1's paperLayout mark (4b21c5a1e) and S68's new-draft date line default; retaken at this join.
      special_appeal: '7907ac4593440e363da528bfe5bb490958415e5d13daac1a8cfb08856d0459ba',
      // Decision (counter-oath): the counter affidavit's deponent opening stands above the first reply section, as
      // the rejoinder's does. Retaken at the join: next's full stop on reply numbering with release's unnumbered
      // verification clause.
      // counter_affidavit: L1's paperLayout mark (4b21c5a1e) and S68's new-draft date line default; retaken at this join.
      counter_affidavit: '9ff8807b669158b788da5565f279195fc4dcd8481fc18833771741548189764a',
      // Decision (rj-oath): the deponent's opening stands above the first section that prints, its heading included.
      writ_rejoinder_affidavit: 'b30dc90f287d07352ac850e49e65a2c1a3b257750425fccc2a98ecd6454f4dbb',
    }
    expect(Object.keys(EXPECTED).sort()).toEqual(ALL_DEFINITIONS.map((d) => d.id).sort())
    for (const def of ALL_DEFINITIONS) {
      const hash = createHash('sha256').update(JSON.stringify(buildType(def.id, 'en'))).digest('hex')
      expect(hash, def.id).toBe(EXPECTED[def.id])
    }
  })

  it('lists every English label still printed in a Hindi draft of every document type in the translator table', () => {
    const doc = readFileSync(new URL('../../../docs/hindi-translator-questions.md', import.meta.url), 'utf8')
    const tableLines = doc.split('\n')
    const start = tableLines.findIndex((line) => line.startsWith('| English term |'))
    expect(start).toBeGreaterThan(-1)
    const terms: string[] = []
    for (const line of tableLines.slice(start + 2)) {
      if (!line.startsWith('|')) break
      const cells = line.split('|').slice(1, -1).map((c) => c.trim())
      if (cells[0] !== undefined && cells[0] !== '') terms.push(cells[0])
    }
    // The three questions already asked, and the headings that stay English, are in the table.
    for (const term of ['Counter affidavit', 'Interim relief application', 'Para-wise reply to the writ petition',
      'APPLICATION FOR INTERIM RELIEF', 'Application for temporary injunction', 'Plaintiff', 'Defendant', 'Applicant',
      'Opposite party', 'Appellant', 'Sender', 'Addressee']) {
      expect(terms, term).toContain(term)
    }
    // No file path or code word in the translator table itself.
    const tableText = tableLines.slice(start).join('\n').split('\n\n')[0] ?? ''
    expect(tableText).not.toMatch(/packages\/|\/src\/|\.ts\b|\.json\b|doctype\.|sections\.title|parts\.|\{\{|`/)
    for (const def of ALL_DEFINITIONS) {
      const body = allTextsOf(buildType(def.id, 'hi'))
      for (const raw of body) {
        if (!/[A-Za-z]/.test(raw)) continue
        const line = raw.replace(/[\u0900-\u097F]+(?:\s+[\u0900-\u097F]+)*/g, '…')
          .replace(/_+/g, '…').replace(/\s+/g, ' ').trim()
        const covered = terms.some((term) => line.includes(term))
        expect(covered, `${def.id}: ${raw}`).toBe(true)
      }
    }
    expect(doc).not.toContain('## No Hindi word, or two candidates')
  })
})
