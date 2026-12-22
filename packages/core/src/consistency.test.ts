// Expects export findContradictions from './consistency'.
import { describe, expect, it } from 'vitest'
import type * as S from './signatures'
import type { Annexure, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import { DEFAULT_TEMPLATE } from './template'
import type { CourtTemplate } from './template'

const modulePath = './consistency'
const { findContradictions } = (await import(/* @vite-ignore */ modulePath)) as { findContradictions: S.FindContradictionsFn }

const AT = '2030-01-15T12:00:00Z'
const ids = () => { let n = 0; return () => `id-${++n}` }
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({ sectionId, status: 'drafted', currentRev: 1,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }], staleBecause: null })
const annex = (id: string, label: string): Annexure => ({ id, label, description: 'Copy of order', date: null, attached: true, scanned: false })
const matter = (sections: Partial<Record<SectionId, SectionDraft>>, annexures = [annex('x1', 'Annexure No. 1'), annex('x2', 'Annexure No. 2')]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'], description: '' },
    { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [
    { id: 'c1', date: '2021-03-12', dateText: '12 March 2021', event: 'Order passed', factIds: [], annexureId: 'x1', quote: null, status: 'confirmed' },
  ],
  annexures, interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const consistent = () => matter({
  facts: sec('facts', [
    para('f1', 'The petitioner Zorvan Quillfeather received the order dated 12 March 2021, filed as Annexure No. 1.'),
    para('f2', 'The order of 12.03.2021 is challenged; see paragraph {{para:f1}} and Annexure No. 2.'),
  ]),
  grounds: sec('grounds', [para('g1', 'Because Mirel Tandakar, the respondent, ignored the facts in {{para:f2}}.')]),
})

describe('findContradictions', () => {
  it('returns [] for a consistent matter, accepting different date formats', () => {
    expect(findContradictions(consistent(), DEFAULT_TEMPLATE, ids())).toEqual([])
  })

  it('flags a date used in a section but absent from the chronology', () => {
    const m = consistent()
    m.sections.facts!.revisions[0]!.paragraphs.push(para('f3', 'A reply was filed on 15 April 2021.'))
    const r = findContradictions(m, DEFAULT_TEMPLATE, ids())
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ kind: 'date_not_in_chronology', sectionIds: ['facts'], paragraphIds: ['f3'] })
  })

  it('reads the newest of two revisions with the same number', () => {
    const m = consistent()
    m.sections.facts = { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [
      { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [para('f9', 'A reply was filed on 15 April 2021.'), para('f2', 'The order dated 12.03.2021 is challenged.')] },
      { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [para('f1', 'The order dated 12 March 2021 was received.'), para('f2', 'The order dated 12.03.2021 is challenged.')] },
    ] }
    expect(findContradictions(m, DEFAULT_TEMPLATE, ids())).toEqual([])
  })

  it('flags an unknown paragraph reference with its section and paragraph', () => {
    const m = consistent()
    m.sections.grounds!.revisions[0]!.paragraphs.push(para('g2', 'As stated in {{para:ghost}}.'))
    expect(findContradictions(m, DEFAULT_TEMPLATE, ids())).toEqual([
      expect.objectContaining({ kind: 'para_ref_unknown', sectionIds: ['grounds'], paragraphIds: ['g2'] }),
    ])
  })

  it('flags an annexure label that does not exist', () => {
    const m = consistent()
    m.sections.facts!.revisions[0]!.paragraphs.push(para('f3', 'The notice is Annexure No. 3.'))
    expect(findContradictions(m, DEFAULT_TEMPLATE, ids())).toEqual([
      expect.objectContaining({ kind: 'annexure_unknown', sectionIds: ['facts'], paragraphIds: ['f3'] }),
    ])
  })

  it('reads the numbers the annexures carry, not their list positions, after one is removed', () => {
    // The list holds No. 2 and No. 3 after No. 1 was removed: No. 3 is still on the list and No. 1 is gone.
    const m = matter({
      facts: sec('facts', [
        para('f1', 'The order is Annexure No. 3.'),
        para('f2', 'The notice is Annexure No. 1.'),
      ]),
    }, [annex('x2', 'Annexure No. 2'), annex('x3', 'Annexure No. 3')])
    expect(findContradictions(m, DEFAULT_TEMPLATE, ids())).toEqual([
      expect.objectContaining({ kind: 'annexure_unknown', sectionIds: ['facts'], paragraphIds: ['f2'] }),
    ])
  })

  it('takes valid annexure labels from the template formatter, not stored labels', () => {
    const t: CourtTemplate = { ...DEFAULT_TEMPLATE, annexure: { pattern: 'Annexure P-{n}', style: 'upper_alpha' } }
    const m = matter({ facts: sec('facts', [para('f1', 'The order is Annexure P-B.'), para('f2', 'The notice is Annexure P-C.')]) },
      [annex('x1', 'Annexure No. 1'), annex('x2', 'Annexure No. 2')])
    const r = findContradictions(m, t, ids())
    expect(r.map((c) => [c.kind, c.paragraphIds])).toEqual([['annexure_unknown', ['f2']]])
  })

  it('flags a party described in a role that conflicts with the register', () => {
    const m = consistent()
    m.sections.grounds!.revisions[0]!.paragraphs.push(para('g2', 'Because Zorvan Quillfeather, the respondent, had no notice.'))
    expect(findContradictions(m, DEFAULT_TEMPLATE, ids())).toEqual([
      expect.objectContaining({ kind: 'party_role_mismatch', sectionIds: ['grounds'], paragraphIds: ['g2'] }),
    ])
  })

  it('uses newId for ids and is deterministic', () => {
    const m = consistent()
    m.sections.facts!.revisions[0]!.paragraphs.push(para('f3', 'Filed on 15 April 2021 as Annexure No. 7, see {{para:nope}}.'))
    const a = findContradictions(m, DEFAULT_TEMPLATE, ids())
    const b = findContradictions(m, DEFAULT_TEMPLATE, ids())
    expect(a).toEqual(b)
    expect(a.map((c) => c.kind).sort()).toEqual(['annexure_unknown', 'date_not_in_chronology', 'para_ref_unknown'])
    expect(a.map((c) => c.id).sort()).toEqual(['id-1', 'id-2', 'id-3'])
    for (const c of a) expect(c.message.length).toBeGreaterThan(0)
  })

  it('does not change the matter', () => {
    const m = consistent()
    m.sections.facts!.revisions[0]!.paragraphs.push(para('f3', 'Filed on 15 April 2021.'))
    const before = structuredClone(m)
    findContradictions(m, DEFAULT_TEMPLATE, ids())
    expect(m).toEqual(before)
  })
})

// ---- Hindi: a date or a role word written in Hindi is checked as strictly as one written in English. ----

describe('findContradictions Hindi dates', () => {
  const oneParagraph = (text: string): MatterBodyV1 => matter({ facts: sec('facts', [para('f1', text)]) })
  const DATE_MISSING = [expect.objectContaining({ kind: 'date_not_in_chronology', paragraphIds: ['f1'] })]

  it('reads a Hindi date against an English chronology entry', () => {
    expect(findContradictions(oneParagraph('यह आदेश १२ मार्च २०२१ को पारित हुआ।'), DEFAULT_TEMPLATE, ids())).toEqual([])
    expect(findContradictions(oneParagraph('यह आदेश १२ मार्च २०२१ को पारित हुआ।'.replace('१२', '१५')),
      DEFAULT_TEMPLATE, ids())).toEqual(DATE_MISSING)
  })

  it('reads an English date against a Hindi chronology entry', () => {
    const hindiChronology = (m: MatterBodyV1): MatterBodyV1 => {
      m.chronology[0]!.dateText = '१२ मार्च २०२१'
      m.chronology[0]!.date = null
      return m
    }
    expect(findContradictions(hindiChronology(oneParagraph('The order dated 12 March 2021 was received.')),
      DEFAULT_TEMPLATE, ids())).toEqual([])
    expect(findContradictions(hindiChronology(oneParagraph('The order dated 15 March 2021 was received.')),
      DEFAULT_TEMPLATE, ids())).toEqual(DATE_MISSING)
    expect(findContradictions(hindiChronology(oneParagraph('The order dated १२.०३.२०२१ was received.')),
      DEFAULT_TEMPLATE, ids())).toEqual([])
  })
})

describe('findContradictions Hindi party roles', () => {
  // Four parties: a petitioner, a respondent, a proforma respondent and the deponent.
  const register = (text: string): MatterBodyV1 => {
    const m = matter({ facts: sec('facts', [para('f1', text)]) })
    m.parties.push(
      { id: 'pc', role: 'proforma_respondent', order: 3, name: 'Nayeli Frostquill', aliases: [], description: '' },
      { id: 'pd', role: 'deponent', order: 4, name: 'Orwin Halloway', aliases: [], description: '' },
    )
    return m
  }
  const kinds = (text: string): string[] =>
    findContradictions(register(text), DEFAULT_TEMPLATE, ids()).map((c) => c.kind)

  it('accepts every Hindi word for the role the register gives', () => {
    for (const text of [
      '[[PARTY_1]], याची, ने आदेश प्राप्त किया।',
      '[[PARTY_1]], याचिकाकर्ता, ने आदेश प्राप्त किया।',
      '[[PARTY_1]], प्रार्थी, ने आदेश प्राप्त किया।',
      '[[PARTY_2]], प्रतिवादी, ने उत्तर दिया।',
      '[[PARTY_2]], विपक्षी, ने उत्तर दिया।',
      '[[PARTY_3]], औपचारिक प्रतिवादी, को सूचना दी गई।',
      '[[PARTY_4]], शपथकर्ता, ने शपथ पत्र पर हस्ताक्षर किए।',
      '[[PARTY_4]], शपथी, ने शपथ पत्र पर हस्ताक्षर किए।',
    ]) expect({ text, kinds: kinds(text) }).toEqual({ text, kinds: [] })
  })

  it('flags a Hindi role word that contradicts the register', () => {
    for (const text of [
      '[[PARTY_1]], प्रतिवादी, ने उत्तर दिया।',
      '[[PARTY_2]], याची, ने आदेश प्राप्त किया।',
      '[[PARTY_3]], प्रतिवादी, को सूचना दी गई।',
      '[[PARTY_1]], शपथी, ने शपथ पत्र पर हस्ताक्षर किए।',
      '[[PARTY_4]], याचिकाकर्ता, ने आदेश प्राप्त किया।',
    ]) expect({ text, kinds: kinds(text) }).toEqual({ text, kinds: ['party_role_mismatch'] })
  })

  it('still reads the English words exactly as before', () => {
    expect(kinds('[[PARTY_1]], the petitioner, received the order.')).toEqual([])
    expect(kinds('[[PARTY_1]], the respondent, received the order.')).toEqual(['party_role_mismatch'])
    expect(kinds('[[PARTY_3]], the proforma respondent, was informed.')).toEqual([])
    expect(kinds('[[PARTY_4]], the deponent, signed the affidavit.')).toEqual([])
  })
})
