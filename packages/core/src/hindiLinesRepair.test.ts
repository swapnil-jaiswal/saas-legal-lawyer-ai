// Repairs from the reviewer's list for the Hindi fixed lines: each test names one point.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument, counterAffidavitHeadingFor, noticeSubjectLabelFor } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { emptyMatter } from './matterOps'
import { buildPart } from './parts'
import { affidavitVerificationClauseOf } from './sections'
import { hindiFixedLine } from './hindiFixedLines'
import { COURT_TEMPLATE_DATA } from './templateData'
import { buildVakalatnama } from './vakalatnama/build'
import { readVakalatnamaFields } from './vakalatnama/fields'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1 } from './matter'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const build = (m: MatterBodyV1, document: string, hindiLines?: boolean): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: document as never, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented', labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: '2031-04-05T09:00:00.000Z', newId: () => `id-${++n}`,
    ...(hindiLines === undefined ? {} : { hindiLines }),
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? block.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')).join(' | ')).join('\n')
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks.map(textOf))
const underLine = (typed: string, lang: 'en' | 'hi' = 'en'): string | undefined =>
  lines(build({ ...emptyMatter(), draftLanguage: lang, docTypeId: 'misc_application',
    docAnswers: { filed_under: typed } } as unknown as MatterBodyV1, 'misc_application'))
    .find((line) => line === `UNDER ${typed}` || line === `UNDER ${typed.replace(/^under\s+/i, '')}`)
const underLines = (typed: string, lang: 'en' | 'hi' = 'en'): string[] =>
  lines(build({ ...emptyMatter(), draftLanguage: lang, docTypeId: 'misc_application',
    docAnswers: { filed_under: typed } } as unknown as MatterBodyV1, 'misc_application'))
    .filter((line) => /^(?:UNDER\b|U\/|under\b|u\/)/i.test(line))

describe('point 1: the UNDER lookaheads', () => {
  it('keeps U/s answers as typed and never repeats the word', () => {
    expect(underLines('U/s 5 Limitation Act')).toEqual(['U/s 5 Limitation Act'])
    expect(underLines('U/sx 5')).toEqual(['UNDER U/sx 5'])
    expect(underLines('Under the provisions of the Calmere Act')).toEqual(['UNDER the provisions of the Calmere Act'])
    expect(underLines('under धारा 5 of the Calmere Act')).toEqual(['UNDER धारा 5 of the Calmere Act'])
    expect(underLine('U/s 5 Limitation Act')).toBeUndefined()
  })
})

describe('point 2: the injunction default provision line in Hindi', () => {
  const injunction = (hindiLines: boolean): string[] =>
    lines(build({ ...emptyMatter(), draftLanguage: 'hi', docTypeId: 'injunction_application' } as unknown as MatterBodyV1,
      'injunction_application', hindiLines))
  it('prints अन्तर्गत and the whole provision in Hindi with the switch on', () => {
    const all = injunction(true)
    expect(all).toContain('अन्तर्गत आदेश 39 नियम 1 व 2 सपठित धारा 151 सि.प्र.सं.')
    expect(all.some((line) => line.includes('अधीन Order'))).toBe(false)
    expect(all.some((line) => line.includes('Order XXXIX'))).toBe(false)
  })
  it('keeps the English line with the switch off', () => {
    expect(injunction(false)).toContain('UNDER Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908')
  })
})

describe('point 4: no slash forms in a sworn line and one or more petitioners', () => {
  const party = (id: string, role: 'petitioner' | 'respondent', order: number, name: string) =>
    ({ id, role, order, name, aliases: [], description: '' })
  const sec = (sectionId: string, text: string) => ({
    sectionId, status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: '2030-01-10T10:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }] }],
  })
  const petition = (petitioners: number): MatterBodyV1 => ({
    ...emptyMatter(), draftLanguage: 'hi', docTypeId: 'petition',
    parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
      ...(petitioners > 1 ? [party('p2', 'petitioner', 2, 'Mirel Tandakar')] : []),
      party('r1', 'respondent', 1, 'Tavish Cordal')],
    sections: { facts: sec('facts', 'काल्पनिक तथ्य।'), prayer: sec('prayer', 'काल्पनिक प्रार्थना।'),
      affidavit: sec('affidavit', 'काल्पनिक बयान।'), verification: sec('verification', 'काल्पनिक सत्यापन।') },
    caseDetails: { court: 'काल्पनिक न्यायालय', place: 'काल्पनिक नगर', date: '2030-01-10', deponent: 'ज़ोरवन क्विलफ़ेदर',
      earlierPetition: 'none_filed' },
  } as unknown as MatterBodyV1)
  it('prints the affidavit opening with the gender-free wording (decision: मेरे, शपथकर्ता … द्वारा निम्नलिखित शपथपूर्वक कथन किया जाता है:)', () => {
    const all = lines(build(petition(2), 'petition', true))
    expect(all.some((line) => line.includes('मेरे, शपथकर्ता') && line.includes('द्वारा निम्नलिखित शपथपूर्वक कथन किया जाता है:'))).toBe(true)
    expect(all.some((line) => /करता|करती/.test(line))).toBe(false)
    expect(all.some((line) => line.includes('मुझ शपथकर्ता'))).toBe(false)
  })
  it('prints one petitioner in the singular and several in the plural', () => {
    const one = lines(build(petition(1), 'petition', true))
    const two = lines(build(petition(2), 'petition', true))
    expect(one.some((line) => line.includes('याची द्वारा'))).toBe(true)
    expect(one.some((line) => line.includes('याचियों द्वारा'))).toBe(false)
    expect(two.some((line) => line.includes('याचियों द्वारा'))).toBe(true)
  })
  it('prints a verification clause with no gender slash', () => {
    const paragraphs = [
      { id: 'a', text: 'one', factIds: [], basis: 'personal_knowledge' },
      { id: 'b', text: 'two', factIds: [], basis: 'legal_advice' },
    ] as never
    const labelOf = (p: { id: string }) => ({ a: '1', b: '2' }[p.id] ?? null)
    const hi = affidavitVerificationClauseOf([{ paragraphs, labelOf }], { language: 'hi', hindiLines: true })
    expect(hi).not.toMatch(/करता\s*\/\s*करती|मानता\s*\/\s*मानती/)
    expect(hi).toContain('मेरे निजी ज्ञान में सत्य है')
  })
})

describe('point 5: the reviewer\'s usual words in the table', () => {
  const on = { language: 'hi' as const, hindiLines: true }
  it('uses the UP office words for the stay title, In re, interim relief, Applicant and Respondent', () => {
    expect(hindiFixedLine('Civil Misc. Stay Application No. {{application_number}}', on))
      .toBe('सिविल प्रकीर्ण स्थगन प्रार्थना पत्र संख्या {{application_number}}')
    expect(hindiFixedLine('In re:', on)).toBe('प्रकरण:')
    expect(hindiFixedLine('APPLICATION FOR INTERIM RELIEF', on)).toBe('अंतरिम राहत के लिए प्रार्थना पत्र')
    expect(hindiFixedLine('Applicant', on)).toBe('प्रार्थी')
    expect(hindiFixedLine('Respondent', on)).toBe('प्रत्यर्थी')
    expect(hindiFixedLine('Defendant', on)).toBe('प्रतिवादी')
  })
  it('says वाद हेतुक and याची, and names the court once in the prayer with कृपा करें', () => {
    const none = 'No earlier petition on this cause has been filed by the petitioners in this Hon\'ble Court or in any other court.'
    expect(hindiFixedLine(none, { ...on, petitioners: 1 })).toBe('इस वाद हेतुक से याची द्वारा इस माननीय न्यायालय या किसी अन्य न्यायालय में कोई पूर्व याचिका दायर नहीं की गई है।')
    const prayer = 'It is, therefore, most respectfully prayed that this Hon\'ble Court may be pleased to:'
    const line = hindiFixedLine(prayer, on)
    expect(line).toBe('अतः माननीय न्यायालय से सविनय प्रार्थना है कि निम्नलिखित आदेश देने की कृपा करें:')
    expect(line.match(/माननीय न्यायालय/g)).toHaveLength(1)
  })
  it('uses प्रस्तर for the paragraphs of the verification', () => {
    expect(hindiFixedLine('verification.paragraphs_one', { ...on, from: '1' })).toBe('प्रस्तर 1 के कथन')
    expect(hindiFixedLine('verification.paragraphs_range', { ...on, from: '1', to: '3' })).toBe('प्रस्तर 1 से 3 के कथन')
  })
})

describe('point 7: the Hindi heading literals are not wrapped in the unreachable English-branch call', () => {
  it('keeps the counter affidavit heading and notice subject in the draft language, whatever the switch', () => {
    const en = { ...emptyMatter(), draftLanguage: 'en', parties: [] } as unknown as MatterBodyV1
    const hi = { ...en, draftLanguage: 'hi' } as unknown as MatterBodyV1
    expect(counterAffidavitHeadingFor(en)).toBe(`COUNTER AFFIDAVIT ON BEHALF OF RESPONDENT NO. ${'__________'}`)
    expect(counterAffidavitHeadingFor(hi)).toContain('प्रतिवादी संख्या')
    expect(noticeSubjectLabelFor(en)).toBe('Subject:')
    expect(noticeSubjectLabelFor(hi)).toBe('विषय:')
  })
})

describe('point 8: the table party labels reach a built paper with the switch on', () => {
  const parties = [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Tavish Cordal', aliases: [], description: '' }]
  it('prints प्रार्थी and विपक्षी in a Hindi criminal application, not the catalogue screen words', () => {
    const all = lines(build({ ...emptyMatter(), draftLanguage: 'hi', docTypeId: 'criminal_application',
      parties } as unknown as MatterBodyV1, 'criminal_application', true))
    expect(all).toContain('…प्रार्थी(गण)')
    expect(all).toContain('…विपक्षी')
    expect(all).not.toContain('…आवेदक(गण)')
    expect(all).not.toContain('…प्रत्यर्थी')
  })
  it('prints प्रत्यर्थी for the respondent of a Hindi petition', () => {
    const all = lines(build({ ...emptyMatter(), draftLanguage: 'hi', docTypeId: 'petition',
      parties } as unknown as MatterBodyV1, 'petition', true))
    expect(all).toContain('…प्रत्यर्थी(गण)')
    expect(all).not.toContain('…प्रतिवादी(गण)')
  })
})

describe('point 3: the counter affidavit heading prints the petition word प्रत्यर्थी with the switch on', () => {
  it('prints प्रत्यर्थी संख्या in the heading and the cause title, never प्रतिवादी', () => {
    const sec = (sectionId: string) => ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: '2030-01-10T10:00:00.000Z', instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: `${sectionId}-1`, text: 'काल्पनिक पाठ।', factIds: [], basis: 'records' }] }] })
    const all = lines(build({ ...emptyMatter(), draftLanguage: 'hi', docTypeId: 'counter_affidavit',
      sections: { preliminary_submissions: sec('preliminary_submissions'), para_wise_reply: sec('para_wise_reply'),
        verification: sec('verification') },
      parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'r1', role: 'respondent', order: 1, name: 'Tavish Cordal', aliases: [], description: '' }] } as unknown as MatterBodyV1,
      'counter_affidavit', true))
    expect(all.some((line) => line.startsWith('प्रत्यर्थी संख्या 1 की ओर से प्रति शपथपत्र'))).toBe(true)
    expect(all).toContain('…प्रत्यर्थी(गण)')
    expect(all.some((line) => line.includes('प्रतिवादी'))).toBe(false)
  })
})

describe('point 9: the index and memo of parties headings print in Hindi on a built paper', () => {
  it('prints the index title, its column labels and the memo heading in Hindi with the switch on', () => {
    const all = lines(build({ ...emptyMatter(), draftLanguage: 'hi', docTypeId: 'petition',
      parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }] } as unknown as MatterBodyV1,
      'petition', true))
    expect(all).toContain('अनुक्रमणिका')
    expect(all.some((line) => line.includes('क्रम संख्या | विवरण | पृष्ठ संख्या'))).toBe(true)
    expect(all).toContain('पक्षकारों का ज्ञापन')
    expect(all.join('\n')).not.toContain('INDEX')
    expect(all.join('\n')).not.toContain('MEMO OF PARTIES')
  })
  it('keeps the English headings with the switch off', () => {
    const all = lines(build({ ...emptyMatter(), draftLanguage: 'hi', docTypeId: 'petition',
      parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }] } as unknown as MatterBodyV1,
      'petition'))
    expect(all).toContain('INDEX')
    expect(all).toContain('MEMO OF PARTIES')
  })
})

describe('point 10: the affidavit opening carries no gender slash', () => {
  it('prints the gender-free opening line of a Hindi petition with the switch on', () => {
    const all = lines(build({ ...emptyMatter(), draftLanguage: 'hi', docTypeId: 'petition',
      caseDetails: { court: 'काल्पनिक न्यायालय', place: 'काल्पनिक नगर', date: '2030-01-10', deponent: 'ज़ोरवन क्विलफ़ेदर' },
      sections: {
        facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
          revisions: [{ rev: 1, createdAt: '2030-01-10T10:00:00.000Z', instruction: null, model: null, promptVersion: null,
            paragraphs: [{ id: 'facts-1', text: 'काल्पनिक तथ्य।', factIds: [], basis: 'records' }] }] },
        affidavit: { sectionId: 'affidavit', status: 'approved', currentRev: 1, staleBecause: null,
          revisions: [{ rev: 1, createdAt: '2030-01-10T10:00:00.000Z', instruction: null, model: null, promptVersion: null,
            paragraphs: [{ id: 'affidavit-1', text: 'काल्पनिक बयान।', factIds: [], basis: 'records' }] }] },
        verification: { sectionId: 'verification', status: 'approved', currentRev: 1, staleBecause: null,
          revisions: [{ rev: 1, createdAt: '2030-01-10T10:00:00.000Z', instruction: null, model: null, promptVersion: null,
            paragraphs: [{ id: 'verification-1', text: 'काल्पनिक सत्यापन।', factIds: [], basis: 'records' }] }] },
      },
      parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }] } as unknown as MatterBodyV1,
      'petition', true))
    const opening = all.find((line) => line.includes('द्वारा निम्नलिखित शपथपूर्वक कथन किया जाता है:'))
    expect(opening).toBeDefined()
    expect(opening).toContain('मेरे, शपथकर्ता')
    expect(opening).not.toMatch(/करता|करती/)
    expect(opening).not.toContain('मैं,')
  })
})

describe('point 6: the vakalatnama follows the switch for its side labels', () => {
  const party = (id: string, role: 'petitioner' | 'respondent', order: number, name: string) =>
    ({ id, role, order, name, aliases: [], description: '' })
  const lines = (hindiLines?: boolean): string[] => {
    const m = { ...emptyMatter(), draftLanguage: 'hi', docTypeId: 'injunction_application',
      parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Tavish Cordal')] } as unknown as MatterBodyV1
    let n = 0
    const doc = buildVakalatnama({ matter: m, document: 'injunction_application' as never, template: template(),
      usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented', labels: new Map(),
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
      now: '2031-04-05T09:00:00.000Z', newId: () => `id-${++n}`,
      ...(hindiLines === undefined ? {} : { hindiLines }) },
      { ...readVakalatnamaFields(m), clients: ['p1', 'r1'] }, buildPart)
    return doc.sections.flatMap((s) => s.blocks.map(textOf))
  }
  it('prints वादी and प्रतिवादी with the switch on', () => {
    const all = lines(true)
    expect(all).toContain('वादी')
    expect(all).toContain('प्रतिवादी')
  })
  it('keeps the English labels with the switch off', () => {
    const all = lines(undefined)
    expect(all.some((line) => line.includes('Plaintiff'))).toBe(true)
  })
})
