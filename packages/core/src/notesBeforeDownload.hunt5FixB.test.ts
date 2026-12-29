// The five faults a reviewer proved in notesBeforeDownload: a digit alone is no date, a paper's own
// application word is quiet only with no earlier application in sight, a bracket is a blank only when
// the whole phrase is a placeholder, and two Hindi order phrases must still be read. Invented words only.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [para(`${sectionId}-1`, text)], instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: MatterBodyV1['parties'][number]['role'], order: number, name: string) => ({
  id, role, order, name, aliases: [], description: '', address: 'Zq 1, Invented Lane, Invented Town',
})
const paper = (document: DocumentId, sections: Record<string, SectionDraft>, extra: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: document, draftLanguage: 'en',
  parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar')],
  sections: sections as MatterBodyV1['sections'],
  caseDetails: { court: 'Zq Court', bench: 'Zq Bench', caseNumber: 'Zq 1', advocateName: 'Zq Advocate',
    advocateEnrolment: 'ENR-1', counselFor: 'Zq Side', deponent: 'Zorvan Quillfeather', place: 'Zq Town', date: '1 June 2030' },
  ...extra,
})
const notes = (m: MatterBodyV1) => notesBeforeDownload({ matter: m, document: m.docTypeId ?? 'petition', template: null, left: [] })
const refs = (m: MatterBodyV1) => notes(m).filter((one) => one.kind === 'reference_undefined').map((one) => one.detail)

describe('notesBeforeDownload: a citation, amount or Order 39 Rule 1 is no date of the decision', () => {
  it('notes an undated impugned order when the facts only report a judgment citation', () => {
    const m = paper('petition', {
      facts: sec('facts', 'The judgment reported in (2019) 3 INV 100 was relied on.'),
      grounds: sec('grounds', 'The impugned order is without reason.'),
    })
    expect(refs(m)).toContain('order')
  })

  it('notes an undated impugned order when the facts only speak of a decree for Rs 50000', () => {
    const m = paper('petition', {
      facts: sec('facts', 'The decree for Rs 50000 was passed.'),
      grounds: sec('grounds', 'The impugned order is without reason.'),
    })
    expect(refs(m)).toContain('order')
  })

  it('notes an undated impugned judgment when the facts only cite Order 39 Rule 1', () => {
    const m = paper('petition', {
      facts: sec('facts', 'Order 39 Rule 1 was applied.'),
      grounds: sec('grounds', 'The impugned judgment is arbitrary.'),
    })
    expect(refs(m)).toContain('judgment')
  })

  it('still reads a Hindi decision word with a citation or rule number as no date', () => {
    const m = paper('petition', {
      facts: sec('facts', 'आदेश 39 नियम 1 लागू हुआ।'),
      grounds: sec('grounds', 'प्रश्नगत आदेश मनमाना है।'),
    }, { draftLanguage: 'hi' })
    expect(refs(m)).toContain('order')
  })
})

describe('notesBeforeDownload: an application word pointing at an earlier application is noted', () => {
  it('notes "the said application" after the applicant had moved the Sessions Court', () => {
    const m = paper('misc_application', {
      application: sec('application', 'The applicant had moved the Sessions Court. The said application was rejected.'),
      application_affidavit: sec('application_affidavit', 'I say on oath that the facts are true.'),
    })
    expect(refs(m)).toContain('application')
  })

  it('notes "the application filed by the applicant before the trial court was rejected"', () => {
    const m = paper('misc_application', {
      application: sec('application', 'The application filed by the applicant before the trial court was rejected.'),
      application_affidavit: sec('application_affidavit', 'I say on oath that the facts are true.'),
    })
    expect(refs(m)).toContain('application')
  })

  it('notes उक्त आवेदन when the Hindi text points at an earlier rejected application', () => {
    const m = paper('misc_application', {
      application: sec('application', 'आवेदक ने सत्र न्यायालय में आवेदन दायर किया था। उक्त आवेदन खारिज कर दिया गया।'),
      application_affidavit: sec('application_affidavit', 'मैं शपथपत्र से कहता हूँ कि तथ्य सत्य हैं।'),
    }, { draftLanguage: 'hi' })
    expect(refs(m)).toContain('application')
  })
})

describe('notesBeforeDownload: an ordinary bracket is not a blank', () => {
  it.each([
    'The rule in [State of Zorvania v. Mirel Tandakar] applies.',
    'नियम [जोरवानिया राज्य बनाम मिरेल तंडाकर] लागू होता है।',
    'The informant is [name withheld] in this paper.',
    'The order was passed by [the District Magistrate].',
    'दस्तावेज़ [अपीलार्थी के पिता] द्वारा हस्ताक्षरित है।',
  ])('gives no blank note for %s', (text) => {
    const m = paper('petition', { facts: sec('facts', text) })
    expect(notes(m).some((one) => one.kind === 'blank_left')).toBe(false)
  })
})

describe('notesBeforeDownload: the Hindi order forms are still read', () => {
  it('notes a real undated order in "आदेश देने में त्रुटि"', () => {
    const m = paper('petition', {
      grounds: sec('grounds', 'अवर न्यायालय ने आदेश देने में त्रुटि की है।'),
    }, { draftLanguage: 'hi' })
    expect(refs(m)).toContain('order')
  })

  it('lets a date on आदेशों identify the plural reference', () => {
    const m = paper('petition', {
      facts: sec('facts', 'आदेशों दिनांक 5 मई 2024 को पारित हुए।'),
      grounds: sec('grounds', 'प्रश्नगत आदेशों मनमाने हैं।'),
    }, { draftLanguage: 'hi' })
    expect(refs(m)).not.toContain('order')
  })

  it('notes a bare undated plural आदेशों', () => {
    const m = paper('petition', {
      grounds: sec('grounds', 'आदेशों मनमाने हैं।'),
    }, { draftLanguage: 'hi' })
    expect(refs(m)).toContain('order')
  })
})
