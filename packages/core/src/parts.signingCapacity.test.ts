// A guardian, next friend or attorney signs in that capacity: the signature shows the capacity in brackets and the
// affidavit carries the authority paragraph. The capacity comes only from the deponent-role party's signingAs and
// signingFor fields. An ordinary signatory prints exactly as before. Invented words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument, definitionFor, printsDeponentSignature } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { emptyMatter, parseMatterBody } from './matterOps'
import { ALL_DEFINITIONS } from './doctypes'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocTypeDefinition } from './doctype'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Party, SectionDraft } from './matter'
import type { PartContext, PartValues, StandardPartId } from './export'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Ram Prakash' }
const matter = (deponent: Partial<Party> = {}, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    party('p1', 'petitioner', 1, 'Ram Prakash'),
    party('r1', 'respondent', 1, 'Mirel Tandakar'),
    party('d1', 'deponent', 2, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
      address: 'Invented Lane', ...deponent }),
  ],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
})
const run = (id: StandardPartId, m: MatterBodyV1, values: Partial<PartValues> = {}) => {
  let n = 0
  const ctx: PartContext = { matter: m, template: tpl(), labels: new Map(), values: { ...VALUES, ...values } }
  return buildPart(id, ctx, () => `id-${++n}`)
}
const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})

const CASES = [
  ['guardian', { signingAs: 'guardian', signingFor: 'Zorvan Minor' },
    ['DEPONENT', 'Ram Prakash (guardian of the minor Zorvan Minor)'],
    'as guardian of the minor Zorvan Minor.'],
  ['next friend', { signingAs: 'next_friend' }, ['DEPONENT', 'Ram Prakash (next friend)'], 'as next friend.'],
  ['attorney', { signingAs: 'attorney' }, ['DEPONENT', 'Ram Prakash (attorney)'], 'as attorney.'],
] as const

describe('a signatory who acts in a capacity', () => {
  it.each(CASES)('keeps DEPONENT with the capacity for %s in the signature and the affidavit paragraph', (_name, over, signature, authority) => {
    const m = matter(over)
    expect(texts(run('deponent_signature', m).blocks)).toEqual([...signature])
    const opening = texts(run('affidavit_opening', m).blocks)
    expect(opening).toHaveLength(2)
    expect(opening[0]).toContain('I, Ram Prakash, aged about 40 years')
    expect(opening[1]).toContain('duly authorised')
    expect(opening[1]).toContain(authority)
  })

  it('prints an ordinary deponent exactly as before', () => {
    const m = matter()
    expect(texts(run('deponent_signature', m).blocks)).toEqual(['DEPONENT'])
    expect(texts(run('affidavit_opening', m).blocks)).toEqual([
      'I, Ram Prakash, aged about 40 years, son of Invented Father, resident of Invented Lane, the deponent, '
      + 'do hereby solemnly affirm and state as under:',
    ])
  })

  it('keeps the capacity in Hindi in a Hindi draft', () => {
    const m = matter({ signingAs: 'guardian', signingFor: 'Zorvan Minor' }, { draftLanguage: 'hi' })
    expect(texts(run('deponent_signature', m).blocks))
      .toEqual(['शपथकर्ता', 'नाबालिग Zorvan Minor के संरक्षक Ram Prakash'])
    const opening = texts(run('affidavit_opening', m).blocks)
    expect(opening[1]).toContain('विधिवत अधिकृत')
    expect(opening[1]).toContain('नाबालिग Zorvan Minor के संरक्षक')
  })

  it('prints next friend and attorney in Hindi with the capacity before the name', () => {
    const nextFriend = matter({ signingAs: 'next_friend' }, { draftLanguage: 'hi' })
    expect(texts(run('deponent_signature', nextFriend).blocks)).toEqual(['शपथकर्ता', 'निकट मित्र Ram Prakash'])
    const attorney = matter({ signingAs: 'attorney' }, { draftLanguage: 'hi' })
    expect(texts(run('deponent_signature', attorney).blocks)).toEqual(['शपथकर्ता', 'मुख्तार Ram Prakash'])
  })

  it('names the person a next friend signs for in the signature and the affidavit paragraph', () => {
    const m = matter({ signingAs: 'next_friend', signingFor: 'Zorvan' })
    expect(texts(run('deponent_signature', m).blocks))
      .toEqual(['DEPONENT', 'Ram Prakash (next friend of Zorvan)'])
    const opening = texts(run('affidavit_opening', m).blocks)
    expect(opening).toHaveLength(2)
    expect(opening[1]).toContain('as next friend of Zorvan.')
  })

  it('names the person a next friend signs for in Hindi', () => {
    const m = matter({ signingAs: 'next_friend', signingFor: 'Zorvan' }, { draftLanguage: 'hi' })
    expect(texts(run('deponent_signature', m).blocks))
      .toEqual(['शपथकर्ता', 'Zorvan के निकट मित्र Ram Prakash'])
    const opening = texts(run('affidavit_opening', m).blocks)
    expect(opening[1]).toContain('Zorvan के निकट मित्र')
  })

  it('keeps the capacity fields when the draft body is read again', () => {
    const parsed = parseMatterBody(matter({ signingAs: 'guardian', signingFor: 'Zorvan Minor' }))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const deponent = parsed.matter.parties.find((p) => p.id === 'd1')
    expect(deponent?.signingAs).toBe('guardian')
    expect(deponent?.signingFor).toBe('Zorvan Minor')
  })

  it('prints no capacity when the printed deponent is not the party that has signingAs', () => {
    const m: MatterBodyV1 = {
      ...matter(),
      docTypeId: 'petition',
      parties: [
        party('p1', 'petitioner', 1, 'Sita Devi'),
        party('d1', 'deponent', 1, 'Ram Prakash', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
      ],
      caseDetails: { deponent: 'Asha Imaginary' },
    }
    expect(texts(run('deponent_signature', m, { deponent: 'Asha Imaginary' }).blocks)).toEqual(['DEPONENT'])
    const opening = texts(run('affidavit_opening', m, { deponent: 'Asha Imaginary' }).blocks)
    expect(opening).toHaveLength(1)
    expect(opening[0]).toContain('I, Asha Imaginary')
    expect(opening[0]).not.toContain('duly authorised')
  })

  it('takes the capacity of the deponent printed in the paper, not of another party', () => {
    const m: MatterBodyV1 = {
      ...matter(),
      docTypeId: 'petition',
      parties: [
        party('p1', 'petitioner', 1, 'Sita Devi'),
        party('d1', 'deponent', 1, 'Dev Raj'),
        party('d2', 'deponent', 2, 'Esh Raj', { signingAs: 'guardian', signingFor: 'Zorvan' }),
      ],
    }
    expect(texts(run('deponent_signature', m, { deponent: '' }).blocks)).toEqual(['DEPONENT'])
    const opening = texts(run('affidavit_opening', m, { deponent: '' }).blocks)
    expect(opening).toHaveLength(1)
    expect(opening[0]).toContain('I, Dev Raj')
    expect(opening[0]).not.toContain('as guardian')
  })

  it('prints DEPONENT when only a non-deponent petitioner signs in a capacity', () => {
    const m: MatterBodyV1 = {
      ...matter(),
      docTypeId: 'petition',
      parties: [
        party('p1', 'petitioner', 1, 'Sita Devi W/o Invented Father', { signingAs: 'attorney' }),
        party('r1', 'respondent', 1, 'Mirel Tandakar'),
      ],
      caseDetails: { deponent: 'Invented Father' },
    }
    expect(texts(run('deponent_signature', m, { deponent: 'Invented Father' }).blocks)).toEqual(['DEPONENT'])
    const opening = texts(run('affidavit_opening', m, { deponent: 'Invented Father' }).blocks)
    expect(opening).toHaveLength(1)
    expect(opening[0]).toContain('I, Invented Father')
    expect(opening[0]).not.toContain('duly authorised')
  })

  it.each(['petition', 'counter_affidavit'] as const)(
    'never prints a non-deponent party capacity on a %s', (docTypeId) => {
      const m: MatterBodyV1 = {
        ...matter(),
        docTypeId,
        parties: [
          party('p1', 'petitioner', 1, 'Mirel Tandakar'),
          party('r1', 'respondent', 1, 'Asha Imaginary',
            { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
          party('d1', 'deponent', 2, 'Ram Prakash'),
        ],
        caseDetails: { deponent: 'Asha Imaginary' },
      }
      expect(texts(run('deponent_signature', m, { deponent: 'Asha Imaginary' }).blocks)).toEqual(['DEPONENT'])
      const opening = texts(run('affidavit_opening', m, { deponent: 'Asha Imaginary' }).blocks)
      expect(opening).toHaveLength(1)
      expect(opening[0]).toContain('I, Asha Imaginary')
      expect(opening[0]).not.toContain('duly authorised')
    })

  it('prints DEPONENT when more than one deponent-role party has signingAs', () => {
    const m: MatterBodyV1 = {
      ...matter(),
      docTypeId: 'petition',
      parties: [
        party('p1', 'petitioner', 1, 'Sita Devi'),
        party('d1', 'deponent', 1, 'Ram Prakash', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
        party('d2', 'deponent', 2, 'Sita Devi', { signingAs: 'next_friend' }),
      ],
      caseDetails: { deponent: 'Ram Prakash' },
    }
    expect(texts(run('deponent_signature', m).blocks)).toEqual(['DEPONENT'])
    const opening = texts(run('affidavit_opening', m).blocks)
    expect(opening).toHaveLength(1)
    expect(opening[0]).toContain('I, Ram Prakash')
    expect(opening[0]).not.toContain('duly authorised')
  })
})

describe('the papers whose layout prints a deponent signature', () => {
  const prints = (id: string): boolean => {
    const definition = definitionFor(id)
    return definition !== null && printsDeponentSignature(definition)
  }

  it.each(['misc_application', 'petition', 'counter_affidavit'])('%s prints one', (id) => {
    expect(prints(id)).toBe(true)
  })

  it.each(['first_appeal', 'second_appeal', 'fafo', 'special_appeal', 'notice_tpa_106', 'notice_ni_138'])(
    '%s prints none', (id) => {
      expect(prints(id)).toBe(false)
    })

  const GUARDIAN_SIGNATURE = 'Ram Prakash (guardian of the minor Zorvan Minor)'

  const guardianPaper = (definition: DocTypeDefinition): CaseDocument => {
    const labels = new Map<string, string>()
    const sections: Record<string, SectionDraft> = {}
    definition.sections.filter((s) => s.source === 'model').forEach((s, at) => {
      const id = `${s.key}-p1`
      labels.set(id, String(at + 1))
      sections[s.key] = {
        sectionId: s.key, status: 'approved', currentRev: 1, staleBecause: null,
        revisions: [{ rev: 1, createdAt: '2030-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id, text: `Invented paragraph ${at + 1}.`, factIds: [], basis: 'records' }] }],
      }
    })
    const matter: MatterBodyV1 = {
      ...emptyMatter(),
      docTypeId: definition.id,
      parties: [
        party('p1', 'petitioner', 1, 'Zorvan Minor'),
        party('r1', 'respondent', 1, 'Mirel Tandakar'),
        party('p2', 'deponent', 2, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
          address: 'Invented Lane', signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
      ],
      caseDetails: { deponent: 'Ram Prakash' },
      sections: sections as MatterBodyV1['sections'],
    }
    let n = 0
    return buildCaseDocument({
      matter, document: definition.id, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
      title: 'Invented filing', labels, values: VALUES, now: '2030-01-10T09:00:00.000Z', newId: () => `id-${++n}`,
    }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  }

  it.each(ALL_DEFINITIONS.map((definition) => [definition.id, definition] as const))(
    '%s: printsDeponentSignature is true exactly when the built paper prints the capacity on the signature',
    (_id, definition) => {
      const doc = guardianPaper(definition)
      const printed = doc.sections.some((section) => texts(section.blocks).includes(GUARDIAN_SIGNATURE))
      expect(printsDeponentSignature(definition)).toBe(printed)
    })
})
