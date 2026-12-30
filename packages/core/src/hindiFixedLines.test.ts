// The Hindi fixed lines (docs/hindi-translator-questions.md): one table, one function, off unless the draft prints
// Hindi and the switch is on. Off, every document type in Hindi and English prints letter for letter as the base.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { ALL_DEFINITIONS } from './doctypes'
import { paragraphLabels } from './paragraphLabels'
import { HINDI_FIXED_LINES, hindiFixedLine } from './hindiFixedLines'
import { INJUNCTION_FILED_UNDER_DEFAULT } from './doctypes/applications'
import { hindiPartyLabel } from './hindiPrint'
import { affidavitVerificationClauseOf } from './sections'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Party, SectionDraft } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const sec = (sectionId: string, text: string, basis: 'records' | 'personal_knowledge' = 'records'): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis }] }],
}) as SectionDraft
const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})
const matter = (lang: 'en' | 'hi', over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p2', 'petitioner', 2, 'Mirel Tandakar'),
    party('r1', 'respondent', 1, 'Tavish Cordal')],
  facts: [], chronology: [], annexures: [], interview: [], sections: {
    facts: sec('facts', 'काल्पनिक तथ्य।'), prayer: sec('prayer', 'काल्पनिक प्रार्थना।'),
    affidavit: sec('affidavit', 'काल्पनिक बयान।'), verification: sec('verification', 'काल्पनिक सत्यापन।'),
  }, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  caseDetails: { court: 'काल्पनिक न्यायालय', bench: 'काल्पनिक पीठ', caseNumber: 'काल्पनिक वाद 1',
    advocateName: 'काल्पनिक अधिवक्ता', advocateEnrolment: 'नामांकन-१', counselFor: 'काल्पनिक',
    deponent: 'ज़ोरवन क्विलफ़ेदर', place: 'काल्पनिक नगर', date: '2030-01-10', earlierPetition: 'none_filed' },
  draftLanguage: lang, draftNumerals: 'latin', ...over,
} as unknown as MatterBodyV1)
const build = (m: MatterBodyV1, document = 'petition', hindiLines?: boolean): CaseDocument => {
  const t = tpl()
  let n = 0
  return buildCaseDocument({
    matter: m, document: document as never, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'काल्पनिक', labels: paragraphLabels(m, document as never, t.numbering),
    values: { advocateName: 'काल्पनिक अधिवक्ता', advocateEnrolment: 'नामांकन-१', place: 'काल्पनिक नगर',
      date: '2030-01-10', caseNumber: 'काल्पनिक वाद 1', deponent: 'ज़ोरवन क्विलफ़ेदर' },
    now: NOW, newId: () => `id-${++n}`, ...(hindiLines === undefined ? {} : { hindiLines }),
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const allText = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => texts(s.blocks))
// Every printed line of a built paper, with the column labels of every table too.
const docText = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks.flatMap((b) => {
  if (b.kind === 'table') {
    return [...b.columns.map((c) => c.label),
      ...b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))];
  }
  return texts([b]);
}))

describe('hindiFixedLine', () => {
  it('is off unless the draft is Hindi and the switch is exactly on', () => {
    const on = { language: 'hi' as const, hindiLines: true }
    expect(hindiFixedLine('VERSUS', on)).toBe('बनाम')
    expect(hindiFixedLine('VERSUS', { language: 'hi', hindiLines: false })).toBe('VERSUS')
    expect(hindiFixedLine('VERSUS', { language: 'hi' })).toBe('VERSUS')
    expect(hindiFixedLine('VERSUS', { language: 'en', hindiLines: true })).toBe('VERSUS')
    expect(hindiFixedLine('A line not in the table', on)).toBe('A line not in the table')
  })

  it('keeps the blank of a template line and carries gender and the number of petitioners', () => {
    const on = { language: 'hi' as const, hindiLines: true }
    expect(hindiFixedLine('Place: {{place}}', on)).toBe('स्थान: {{place}}')
    expect(hindiFixedLine('Date: {{date}}', on)).toBe('दिनांक: {{date}}')
    expect(hindiFixedLine('Civil Misc. Stay Application No. {{application_number}}', on))
      .toBe('सिविल प्रकीर्ण स्थगन प्रार्थना पत्र संख्या {{application_number}}')
    const opening = 'I, {{deponent}}, aged about {{deponent_age}} years, {{deponent_parentage}}, resident of {{deponent_address}}, the deponent, do hereby solemnly affirm and state as under:'
    expect(hindiFixedLine(opening, on)).toContain('शपथपूर्वक कथन है कि निम्नलिखित है')
    expect(hindiFixedLine(opening, on)).not.toMatch(/करता\s*\/\s*करती/)
    const none = 'No earlier petition on this cause has been filed by the petitioners in this Hon\'ble Court or in any other court.'
    expect(hindiFixedLine(none, { ...on, petitioners: 1 })).toContain('याची द्वारा')
    expect(hindiFixedLine(none, { ...on, petitioners: 2 })).toContain('याचियों द्वारा')
  })

  it('keeps the year 1908 in the Hindi injunction filed-under line', () => {
    const on = { language: 'hi' as const, hindiLines: true }
    expect(hindiFixedLine(INJUNCTION_FILED_UNDER_DEFAULT, on))
      .toBe('आदेश 39 नियम 1 व 2 सपठित धारा 151 सि.प्र.सं. 1908')
    expect(hindiFixedLine(INJUNCTION_FILED_UNDER_DEFAULT, { language: 'hi', hindiLines: false }))
      .toBe(INJUNCTION_FILED_UNDER_DEFAULT)
  })

  it('prints the party labels through the same table through hindiPartyLabel', () => {
    // The suit papers' side words (ff3561289 Suit papers: sides, court heading and Hindi words) print without the switch.
    expect(hindiPartyLabel('Plaintiff')).toBe('वादी')
    expect(hindiPartyLabel('Plaintiff', true)).toBe('वादी')
    expect(hindiPartyLabel('…Defendant(s)', true)).toBe('…प्रतिवादी(गण)')
  })

  it('holds a proposed Hindi in Devanagari for every row, with no duplicate English line', () => {
    expect(HINDI_FIXED_LINES.length).toBeGreaterThan(20)
    const seen = new Set<string>()
    for (const row of HINDI_FIXED_LINES) {
      expect(row.en.trim()).not.toBe('')
      expect(/[\u0900-\u097F]/.test(row.hi)).toBe(true)
      expect(seen.has(row.en)).toBe(false)
      seen.add(row.en)
    }
  })
})

describe('built paper with the switch on', () => {
  it('prints the proposed Hindi for versus, place, date, the opening lines and the clause', () => {
    const all = allText(build(matter('hi'), 'petition', true))
    expect(all).toContain('बनाम')
    expect(all.some((line) => line.startsWith('स्थान:'))).toBe(true)
    expect(all.some((line) => line.startsWith('दिनांक:'))).toBe(true)
    expect(all.some((line) => line.includes('शपथपूर्वक कथन है कि निम्नलिखित है'))).toBe(true)
    expect(all.some((line) => line.startsWith('अतः माननीय न्यायालय से सविनय प्रार्थना है कि'))).toBe(true)
    expect(all.some((line) => line.includes('याचियों द्वारा'))).toBe(true)
    expect(all).not.toContain('VERSUS')
  })

  it('builds the verification clause in Hindi for one paragraph or a range, man, woman or unknown', () => {
    const paragraphs = [
      { id: 'a', text: 'one', factIds: [], basis: 'personal_knowledge' },
      { id: 'b', text: 'two', factIds: [], basis: 'records' },
      { id: 'c', text: 'three', factIds: [], basis: 'records' },
    ] as never
    const labelOf = (p: { id: string }) => ({ a: '1', b: '2', c: '3' }[p.id] ?? null)
    const hi = affidavitVerificationClauseOf([{ paragraphs, labelOf }], { language: 'hi', hindiLines: true })
    expect(hi).toContain('मेरे द्वारा, उपर्युक्त शपथकर्ता, एतद्द्वारा सत्यापित किया जाता है कि')
    expect(hi).toContain('प्रस्तर 1 के कथन मेरे निजी ज्ञान में सत्य हैं')
    expect(hi).toContain('प्रस्तर 2 से 3 के कथन अभिलेखों के अनुसार सत्य हैं')
    expect(hi).not.toMatch(/करता\s*\/\s*करती|मानता\s*\/\s*मानती/)
    expect(affidavitVerificationClauseOf([{ paragraphs, labelOf }], { language: 'hi', hindiLines: false }))
      .toBe('I, the deponent above named, do hereby verify that the contents of paragraph 1 are true to my personal knowledge and that the contents of paragraphs 2 to 3 are true as per records.')
  })

  it('turns off completely when the switch is off or the draft is English, for every document type', () => {
    for (const def of ALL_DEFINITIONS) {
      for (const lang of ['hi', 'en'] as const) {
        const m = matter(lang)
        const base = JSON.stringify(build(m, def.id))
        expect(JSON.stringify(build(m, def.id, false))).toBe(base)
        // An English draft is the same paper with the switch on as with it off.
        if (lang === 'en') expect(JSON.stringify(build(m, def.id, true))).toBe(base)
      }
    }
  })

  it('is the switch that changes a Hindi paper, and only for the lines the table holds', () => {
    const off = JSON.stringify(build(matter('hi'), 'petition'))
    const on = JSON.stringify(build(matter('hi'), 'petition', true))
    expect(on).not.toBe(off)
    expect(allText(build(matter('hi'), 'petition'))).toContain('VERSUS')
    expect(allText(build(matter('hi'), 'petition'))).not.toContain('बनाम')
  })
})

describe('the index and the printed titles, switch off', () => {
  it('prints the five reuse words in Hindi and keeps the eleven new words English', () => {
    const off = { language: 'hi' as const, hindiLines: false }
    expect(hindiFixedLine('INDEX', off)).toBe('अनुक्रमणिका')
    expect(hindiFixedLine('Annexure', off)).toBe('अनुलग्नक')
    expect(hindiFixedLine('Date', off)).toBe('दिनांक')
    expect(hindiFixedLine('Event', off)).toBe('घटना')
    expect(hindiFixedLine('Application for temporary injunction', off)).toBe('अस्थायी निषेधाज्ञा आवेदन')
    for (const line of ['Sl. No.', 'Particulars', 'Page No.', 'MEMO OF PARTIES', 'Annexure No. 1',
      'Application for substitution and for setting aside abatement', 'Application for impleadment',
      'Application to vacate the interim order', 'Bail application', 'Application for anticipatory bail',
      'Rejoinder affidavit']) {
      expect(hindiFixedLine(line, off), line).toBe(line)
    }
  })

  it('builds a Hindi petition with only the reused words changed from the base', () => {
    const m = matter('hi', {
      chronology: [{ id: 'c1', dateText: '2030-01-10', event: 'काल्पनिक घटना', annexureId: 'a1' }],
      annexures: [{ id: 'a1', label: 'Annexure No. 1', description: 'काल्पनिक दस्तावेज़', date: null,
        attached: true, scanned: false }],
    } as Partial<MatterBodyV1>)
    const all = docText(build(m, 'petition'))
    expect(all).toContain('अनुक्रमणिका')
    expect(all).not.toContain('INDEX')
    expect(all).toContain('Sl. No.')
    expect(all).toContain('Particulars')
    expect(all).toContain('Page No.')
    expect(all).toContain('MEMO OF PARTIES')
    expect(all).toContain('Annexure No. 1')
    expect(all).toContain('दिनांक')
    expect(all).toContain('घटना')
    expect(all).toContain('अनुलग्नक')
  })
})

describe('the index and the printed titles, switch on', () => {
  it('prints the eleven new words in Hindi and leaves a typed annexure label as typed', () => {
    const m = matter('hi', {
      chronology: [{ id: 'c1', dateText: '2030-01-10', event: 'काल्पनिक घटना', annexureId: 'a1' }],
      annexures: [{ id: 'a1', label: 'Annexure No. 1', description: 'काल्पनिक दस्तावेज़', date: null,
        attached: true, scanned: false }],
    } as Partial<MatterBodyV1>)
    const all = docText(build(m, 'petition', true))
    expect(all).toContain('अनुक्रमणिका')
    for (const word of ['क्रम संख्या', 'विवरण', 'अनुलग्नक', 'पृष्ठ संख्या', 'दिनांक', 'घटना',
      'अनुलग्नक संख्या 1', 'पक्षकारों का ज्ञापन']) {
      expect(all, word).toContain(word)
    }
    for (const english of ['INDEX', 'Sl. No.', 'Particulars', 'Page No.', 'MEMO OF PARTIES', 'Annexure No. 1']) {
      expect(all, english).not.toContain(english)
    }
    const typed = matter('hi', {
      chronology: [{ id: 'c1', dateText: '2030-01-10', event: 'काल्पनिक घटना', annexureId: 'a1' }],
      annexures: [{ id: 'a1', label: 'Exhibit Z', description: 'काल्पनिक दस्तावेज़', date: null,
        attached: true, scanned: false }],
    } as Partial<MatterBodyV1>)
    const typedAll = docText(build(typed, 'petition', true))
    expect(typedAll).toContain('Exhibit Z')
    expect(typedAll).not.toContain('अनुलग्नक संख्या Z')
  })

  it('prints every printed title heading in Hindi when the switch is on', () => {
    const headingOf = (document: string, over: Partial<MatterBodyV1> = {}): string[] =>
      docText(build(matter('hi', over), document, true))
    expect(headingOf('injunction_application')).toContain('अस्थायी निषेधाज्ञा आवेदन')
    expect(headingOf('substitution_application', { docAnswers: { setting_aside_abatement: true } }))
      .toContain('प्रतिस्थापन और अभिहिति को अपास्त करने का आवेदन')
    expect(headingOf('other_party_application')).toContain('पक्षकार बनाए जाने हेतु आवेदन')
    expect(headingOf('interim_order_application')).toContain('अंतरिम आदेश निरस्त करने हेतु आवेदन')
    expect(headingOf('criminal_application')).toContain('ज़मानत आवेदन')
    expect(headingOf('criminal_application', { docAnswers: { before_arrest: true } }))
      .toContain('अग्रिम ज़मानत हेतु आवेदन')
    expect(headingOf('writ_rejoinder_affidavit')).toContain('प्रत्युत्तर शपथपत्र')
  })

  it('keeps every English draft exact with the switch on or off for every document type', () => {
    for (const def of ALL_DEFINITIONS) {
      const base = JSON.stringify(build(matter('en'), def.id))
      expect(JSON.stringify(build(matter('en'), def.id, true)), def.id).toBe(base)
      expect(JSON.stringify(build(matter('en'), def.id, false)), def.id).toBe(base)
    }
  })
})
