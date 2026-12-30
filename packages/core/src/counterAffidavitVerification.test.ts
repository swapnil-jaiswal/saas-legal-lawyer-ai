// The counter affidavit's continuous numbering can make an older typed verification stale. The gate warns, never
// blocks, says which numbers the parts now have, never rewrites the typed text, and leaves other types alone.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { counterAffidavitVerificationWarnings } from './counterAffidavitCheck'
import { exportGate } from './exportGate'
import { messageIn } from './messages'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput } from './export'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const sec = (sectionId: SectionId, texts: string[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, at): Paragraph => ({ id: `${sectionId}-${String(at + 1)}`, text, factIds: [], basis: 'records' })) }],
})
const matter = (verification: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', age: '40',
      parentage: 'son of Invented Father', address: 'Invented Address Two', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Mirel Tandakar', court: 'Invented Court', bench: 'Invented Bench',
    caseNumber: 'Zq 1 of 2030', advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1',
    counselFor: 'respondent', place: 'Invented Town', date: '2030-01-10' },
  sections: {
    preliminary_submissions: sec('preliminary_submissions', ['Invented preliminary one.', 'Invented preliminary two.']),
    para_wise_reply: sec('para_wise_reply', ['Invented reply one.', 'Invented reply two.']),
    verification: sec('verification', [verification]),
  },
  docTypeId: 'counter_affidavit', dateValues: { filing_date: '2026-02-02' }, ...over,
})
const gate = (m: MatterBodyV1, document: DocumentId = 'counter_affidavit') => exportGate({
  matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: document,
} as ExportGateInput)
const item = (g: ReturnType<typeof gate>, id: string) => g.items.find((one) => one.id === id)

describe('counter affidavit verification paragraph numbers', () => {
  it('warns when a range stops before the last printed paragraph, in the counter and the rejoinder affidavit', () => {
    for (const text of ['The contents of paragraphs 1 to 3 are true.', 'The contents of paras 1 to 2 are true.',
      'अनुच्छेद १ से ३ सही हैं।'])
      expect(item(gate(matter(text)), 'verification_numbers')?.status, text).toBe('warn')
    const rejoinder = (text: string) => matter(text, {
      sections: {
        rejoinder_preliminary: sec('rejoinder_preliminary', ['Invented rejoinder one.', 'Invented rejoinder two.']),
        rejoinder_para_wise: sec('rejoinder_para_wise', ['Invented rejoinder three.', 'Invented rejoinder four.']),
        verification: sec('verification', [text]),
      },
    })
    for (const text of ['The contents of paragraphs 1 to 3 are true.', 'The contents of paras 1 to 2 are true.'])
      expect(item(gate(rejoinder(text), 'writ_rejoinder_affidavit'), 'verification_numbers')?.status, text).toBe('warn')
    expect(item(gate(matter('The contents of paragraphs 1 to 4 are true.')), 'verification_numbers')?.status)
      .toBe('pass')
  })

  it('warns, never blocks, when a typed verification names a paragraph outside the para-wise reply', () => {
    const m = matter('I verify paragraph 1 of the para-wise reply and the contents of the reply.')
    const before = JSON.stringify(m)
    const g = gate(m)
    expect(item(g, 'verification_numbers')).toEqual({ id: 'verification_numbers', status: 'warn',
      detail: ['Preliminary submissions: 1-2', 'Para-wise reply to the writ petition: 3-4'] })
    expect(g.blockedBy).not.toContain('verification_numbers')
    expect(g.canExport).toBe(true)
    // The typed text is never changed.
    expect(JSON.stringify(m)).toBe(before)
  })

  it('warns for a stale range, saying which numbers the parts now have', () => {
    const g = gate(matter('The contents of paras 1 to 5 are true to my knowledge.'))
    expect(item(g, 'verification_numbers')?.status).toBe('warn')
    expect(item(g, 'verification_numbers')?.detail).toEqual([
      'Preliminary submissions: 1-2', 'Para-wise reply to the writ petition: 3-4'])
  })

  it('accepts a correct verification, a correct para-wise number and a verification with no numbers', () => {
    for (const text of ['The contents of paragraphs 1 to 4 are true.', 'I verify paragraph 3 of the para-wise reply.',
      'I verify paragraphs Nos. 2 and 4.', 'I verify para 3-4 of the para-wise reply.',
      'I verify the contents of this counter affidavit.'])
      expect(item(gate(matter(text)), 'verification_numbers')?.status, text).toBe('pass')
  })

  it('reads Latin and Devanagari digits, the paragraph words and the ranges with to, dash and and', () => {
    const stale = [
      'The contents of paras 1 to 5 are true.',
      'The contents of paras 1-5 are true.',
      'The contents of paragraphs 1 and 5 are true.',
      'The contents of paras Nos. 1 to 5 are true.',
      'अनुच्छेद १ to ५ सही हैं।',
      'पैरा १-५ देखें।',
      'पैरा 1 और 5 सही हैं।',
      'paragraph 9 is true.',
      'para 9 of the para-wise reply is true.',
    ]
    for (const text of stale) expect(item(gate(matter(text)), 'verification_numbers')?.status, text).toBe('warn')
    const fine = [
      'The contents of paras 1 to 4 are true.',
      'अनुच्छेद १ to ४ सही हैं।',
      'पैरा ३-४ देखें।',
      'para 3 of the para-wise reply is true.',
      'para-wise reply paragraph 3 is true.',
    ]
    for (const text of fine) expect(item(gate(matter(text)), 'verification_numbers')?.status, text).toBe('pass')
  })

  it('counts only paragraphs that print, so an invisible paragraph takes no number', () => {
    // Decision (gate-refs): the invisible paragraph takes no label or number, so the only printed paragraph of the
    // preliminary submissions is number 1 and the verification naming paragraph 1 is correct.
    const m = matter('I verify paragraph 1 of the preliminary submissions is true.', {
      sections: {
        preliminary_submissions: sec('preliminary_submissions', ['\u200D', 'Invented preliminary two.']),
        para_wise_reply: sec('para_wise_reply', ['Invented reply one.', 'Invented reply two.']),
        verification: sec('verification', ['I verify paragraph 1 of the preliminary submissions is true.']),
      },
    });
    expect(item(gate(m), 'verification_numbers')?.status).toBe('pass');
    expect(item(gate(m), 'verification_numbers')?.detail).toEqual([]);
  });

  it('reads an Oxford-comma list and its Hindi equivalent, naming the stale number', () => {
    for (const text of ['The contents of paragraphs 1, 2, and 5 are true.',
      'पैरा 1, 2, और 5 सही हैं।']) {
      const g = gate(matter(text));
      expect(item(g, 'verification_numbers')?.status, text).toBe('warn');
      expect(item(g, 'verification_numbers')?.detail, text).toEqual([
        'Preliminary submissions: 1-2', 'Para-wise reply to the writ petition: 3-4']);
    }
  });

  it('does not warn for a paragraph of another pleading or order, in English and Hindi, but still checks this one', () => {
    for (const text of [
      'The contents of paragraph 5 of the writ petition are denied.',
      'The contents of paragraph 5 of the plaint are denied.',
      'The contents of paragraph 5 of the complaint are denied.',
      'The contents of paragraph 5 of the suit are denied.',
      'The contents of paragraph 5 of the written statement are denied.',
      'The contents of paragraph 5 of the order are denied.',
      'The contents of paragraph 5 of the judgment are denied.',
      'रिट याचिका के अनुच्छेद 5 का खंडन किया गया है।',
      'याचिका के पैराग्राफ 5 का खंडन किया गया है।',
      'वाद पत्र के अनुच्छेद 5 का खंडन किया गया है।',
      'परिवाद के पैराग्राफ 5 का खंडन किया गया है।',
      'आदेश के अनुच्छेद 5 का खंडन किया गया है।',
      'निर्णय के पैराग्राफ 5 का खंडन किया गया है।',
    ]) expect(item(gate(matter(text)), 'verification_numbers')?.status, text).toBe('pass');
    for (const text of [
      'The contents of paragraph 5 of the writ petition and paragraph 9 of this affidavit are denied.',
      'रिट याचिका के अनुच्छेद 5 और इस शपथपत्र के अनुच्छेद 9 का खंडन किया गया है।',
    ]) expect(item(gate(matter(text)), 'verification_numbers')?.status, text).toBe('warn');
  });

  it('reads Hindi part qualifiers with के, का, की, oblique plural अनुच्छेदों and nuqta पैराग्राफ़', () => {
    const stale = [
      'पैरा-वार उत्तर के पैरा १ सही है।',
      'पैरा-वार उत्तर का पैरा १ सही है।',
      'पैरा-वार उत्तर की पैरा १ सही है।',
      'प्रारंभिक बातों के पैरा ३ सही है।',
      'प्रारंभिक बातों का पैरा ३ सही है।',
      'प्रारंभिक बातें की पैरा ३ सही है।',
      'अनुच्छेदों ९ सही हैं।',
      'अनुच्छेदों 9 सही हैं।',
      // नुकता: फ + ़ (decomposed) and the precomposed फ़ letter.
      '\u092a\u0948\u0930\u093e\u0917\u094d\u0930\u093e\u092b\u093c ९ सही है।',
      '\u092a\u0948\u0930\u093e\u0917\u094d\u0930\u093e\u095e ९ सही है।',
    ]
    for (const text of stale) expect(item(gate(matter(text)), 'verification_numbers')?.status, text).toBe('warn')
    const fine = [
      'पैरा-वार उत्तर के पैरा ३ सही है।',
      'पैरा-वार उत्तर का पैरा ४ सही है।',
      'पैरा-वार उत्तर की पैरा ३ सही है।',
      'प्रारंभिक बातों के पैरा १ सही है।',
      'प्रारंभिक बातों का पैरा २ सही है।',
      'प्रारंभिक बातें की पैरा १ सही है।',
      'अनुच्छेदों ३ सही हैं।',
      'अनुच्छेदों 2 सही हैं।',
      '\u092a\u0948\u0930\u093e\u0917\u094d\u0930\u093e\u092b\u093c २ सही है।',
      '\u092a\u0948\u0930\u093e\u0917\u094d\u0930\u093e\u095e २ सही है।',
    ]
    for (const text of fine) expect(item(gate(matter(text)), 'verification_numbers')?.status, text).toBe('pass')
  })

  it('leaves paragraphs of a notice or नोटिस alone in English and Hindi', () => {
    for (const text of [
      'The contents of paragraph 9 of the notice are denied.',
      'The contents of paragraphs 5 to 9 of the notice are denied.',
      'नोटिस के अनुच्छेद ९ का खंडन किया गया है।',
      'नोटिस के अनुच्छेदों ९ का खंडन किया गया है।',
      'नोटिस के पैराग्राफ़ ९ का खंडन किया गया है।',
      'नोटिस की पैरा ९ सही नहीं है।',
    ]) expect(item(gate(matter(text)), 'verification_numbers')?.status, text).toBe('pass')
    for (const text of [
      'The contents of paragraph 9 of the notice and paragraph 9 of this affidavit are denied.',
      'नोटिस के अनुच्छेद 9 और इस शपथपत्र के अनुच्छेद 9 का खंडन किया गया है।',
    ]) expect(item(gate(matter(text)), 'verification_numbers')?.status, text).toBe('warn')
  })

  it('answers a long Hindi text with nuqta and oblique plurals fast', () => {
    const text = `${'पैराग्राफ़ ९ '.repeat(12000)}${'अनुच्छेदों ९ '.repeat(6000)}`
    const started = Date.now()
    expect(item(gate(matter(text)), 'verification_numbers')?.status).toBe('warn')
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('does not warn for a number of an Act, a date or an annexure', () => {
    for (const text of ['Section 138 of the Act and Act No. 5 of 2020.',
      'The notice is dated 13.10.2026 and Annexure No. 5 is filed.',
      'Paragraph 9 of the Act is not this paragraph.',
      'Paragraph 2 of Annexure 5 is annexed.',
      'Under article 226, no paragraph number is named.'])
      expect(item(gate(matter(text)), 'verification_numbers')?.status, text).toBe('pass')
  })

  it('leaves another document type alone and never rewrites the verification', () => {
    const m = matter('I verify paragraph 9 and paras 1 to 5.', {
      docTypeId: 'notice_tpa_106',
      sections: {
        notice_subject: sec('notice_subject', ['Invented subject.']),
        notice_body: sec('notice_body', ['I verify paragraph 9 and paras 1 to 5.']),
      },
    })
    const g = gate(m, 'notice_tpa_106')
    expect(item(g, 'verification_numbers')?.status).toBe('pass')
    expect(counterAffidavitVerificationWarnings(m, 'notice_tpa_106', tpl())).toEqual([])
    const counter = matter('I verify paragraph 9.')
    const built = buildCaseDocument({
      matter: counter, document: 'counter_affidavit', template: tpl(), usedFallback: false, unconfirmed: [],
      paperSize: 'A4', title: 'Invented filing', labels: paragraphLabels(counter, 'counter_affidavit', tpl().numbering),
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
      now: AT, newId: (() => { let n = 0; return () => `id-${++n}` })(),
    }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
    const verification = built.sections.find((section) => section.part === 'verification_block')
    const texts = (verification?.blocks ?? []).flatMap((block) => (block.kind === 'paragraph' || block.kind === 'heading'
      ? [block.runs.map((run) => run.text).join('')] : []))
    expect(texts).toContain('I verify paragraph 9.')
  })

  it('has an English and a Hindi message for the warning, both naming what to check', () => {
    const en = messageIn('en', 'verification_numbers')
    const hi = messageIn('hi', 'verification_numbers')
    expect(en).toMatch(/[A-Za-z]/)
    expect(hi).toMatch(/[\u0900-\u097F]/)
    expect(hi).not.toBe(en)
  })

  it('answers a hostile long text fast and without throwing', () => {
    const text = `${'para 1 '.repeat(20000)} paragraph 99`
    const started = Date.now()
    const g = gate(matter(text))
    expect(Date.now() - started).toBeLessThan(2000)
    expect(item(g, 'verification_numbers')?.status).toBe('warn')
    expect(counterAffidavitVerificationWarnings(matter('x'.repeat(100000)), 'counter_affidavit', tpl())).toEqual([])
  })
})
