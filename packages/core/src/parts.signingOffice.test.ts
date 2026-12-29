// A guardian, next friend or attorney signs in that office: the signature shows the office in brackets and the
// affidavit carries the authority paragraph. An ordinary signatory prints exactly as before. Invented words only.
import { describe, expect, it } from 'vitest'
import { buildPart } from './parts'
import { parseMatterBody } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'
import type { PartContext, PartValues, StandardPartId } from './export'
import type { DocBlock } from './document'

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
  ['guardian', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }, 'Ram Prakash (guardian of the minor Zorvan Minor)',
    'as guardian of the minor Zorvan Minor.'],
  ['next friend', { signingAs: 'next_friend' }, 'Ram Prakash (next friend)', 'as next friend.'],
  ['attorney', { signingAs: 'attorney' }, 'Ram Prakash (attorney)', 'as attorney.'],
] as const

describe('a signatory who acts in an office', () => {
  it.each(CASES)('prints %s in the signature and the affidavit paragraph', (_name, over, signature, authority) => {
    const m = matter(over)
    expect(texts(run('deponent_signature', m).blocks)).toEqual([signature])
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

  it('keeps the office in Hindi in a Hindi draft', () => {
    const m = matter({ signingAs: 'guardian', signingFor: 'Zorvan Minor' }, { draftLanguage: 'hi' })
    expect(texts(run('deponent_signature', m).blocks)).toEqual(['Ram Prakash (नाबालिग का संरक्षक Zorvan Minor)'])
    const opening = texts(run('affidavit_opening', m).blocks)
    expect(opening[1]).toContain('विधिवत अधिकृत')
    expect(opening[1]).toContain('नाबालिग का संरक्षक Zorvan Minor')
  })

  it('keeps the office fields when the draft body is read again', () => {
    const parsed = parseMatterBody(matter({ signingAs: 'guardian', signingFor: 'Zorvan Minor' }))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const deponent = parsed.matter.parties.find((p) => p.id === 'd1')
    expect(deponent?.signingAs).toBe('guardian')
    expect(deponent?.signingFor).toBe('Zorvan Minor')
  })

  it('prints the office when the petitioner signs through a guardian on an ordinary petition', () => {
    const m: MatterBodyV1 = {
      ...matter(),
      docTypeId: 'petition',
      parties: [
        party('p1', 'petitioner', 1, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
          address: 'Invented Lane', signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
        party('r1', 'respondent', 1, 'Mirel Tandakar'),
      ],
      caseDetails: { deponent: 'Ram Prakash' },
    }
    expect(texts(run('deponent_signature', m).blocks)).toEqual(['Ram Prakash (guardian of the minor Zorvan Minor)'])
    const opening = texts(run('affidavit_opening', m).blocks)
    expect(opening[1]).toContain('as guardian of the minor Zorvan Minor.')
  })

  it.each([
    ['parentage', 'Ram Prakash S/o Invented Father'],
    ['a title', 'Shri Ram Prakash'],
  ])('finds the office when Case Details holds the deponent name with %s', (_kind, printed) => {
    const m: MatterBodyV1 = {
      ...matter({ signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
      caseDetails: { deponent: printed },
    }
    expect(texts(run('deponent_signature', m, { deponent: printed }).blocks))
      .toEqual([`${printed} (guardian of the minor Zorvan Minor)`])
    const opening = texts(run('affidavit_opening', m, { deponent: printed }).blocks)
    expect(opening[1]).toContain('as guardian of the minor Zorvan Minor.')
  })

  it('finds the office when Case Details holds an older spelling kept in the party aliases', () => {
    const m: MatterBodyV1 = {
      ...matter({ signingAs: 'attorney' }),
      parties: [
        party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('r1', 'respondent', 1, 'Mirel Tandakar'),
        party('d1', 'deponent', 2, 'Ram Prakash Verma', { aliases: ['Ram Prakash'],
          signingAs: 'attorney' }),
      ],
      caseDetails: { deponent: 'Ram Prakash' },
    }
    expect(texts(run('deponent_signature', m, { deponent: 'Ram Prakash' }).blocks))
      .toEqual(['Ram Prakash (attorney)'])
  })

  it('prints DEPONENT when no party owns the printed name, even when one party has signingAs set', () => {
    const m: MatterBodyV1 = {
      ...matter({ signingAs: 'next_friend' }),
      caseDetails: { deponent: 'Asha Imaginary' },
    }
    expect(texts(run('deponent_signature', m, { deponent: 'Asha Imaginary' }).blocks)).toEqual(['DEPONENT'])
    const opening = texts(run('affidavit_opening', m, { deponent: 'Asha Imaginary' }).blocks)
    expect(opening).toHaveLength(1)
    expect(opening[0]).not.toContain('duly authorised')
  })

  it('prints DEPONENT when a respondent who owns the printed name signs in an office on a petition', () => {
    const m: MatterBodyV1 = {
      ...matter(),
      docTypeId: 'petition',
      parties: [
        party('p1', 'petitioner', 1, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
          address: 'Invented Lane' }),
        party('r1', 'respondent', 1, 'Asha Imaginary', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
        party('d1', 'deponent', 2, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
          address: 'Invented Lane' }),
      ],
      caseDetails: { deponent: 'Asha Imaginary' },
    }
    expect(texts(run('deponent_signature', m, { deponent: 'Asha Imaginary' }).blocks)).toEqual(['DEPONENT'])
    const opening = texts(run('affidavit_opening', m, { deponent: 'Asha Imaginary' }).blocks)
    expect(opening).toHaveLength(1)
    expect(opening[0]).toContain('I, Asha Imaginary')
    expect(opening[0]).not.toContain('duly authorised')
  })

  it.each(['counter_affidavit', 'interim_order_application'])(
    'prints the office when a respondent who owns the printed name signs on %s', (docTypeId) => {
      const m: MatterBodyV1 = {
        ...matter(),
        docTypeId,
        parties: [
          party('p1', 'petitioner', 1, 'Mirel Tandakar'),
          party('r1', 'respondent', 1, 'Asha Imaginary', { age: '40', parentage: 'son of Invented Father',
            address: 'Invented Lane', signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
        ],
        caseDetails: { deponent: 'Asha Imaginary' },
      }
      expect(texts(run('deponent_signature', m, { deponent: 'Asha Imaginary' }).blocks))
        .toEqual(['Asha Imaginary (guardian of the minor Zorvan Minor)'])
      const opening = texts(run('affidavit_opening', m, { deponent: 'Asha Imaginary' }).blocks)
      expect(opening[1]).toContain('as guardian of the minor Zorvan Minor.')
    })

  it.each([
    ['attorney', { signingAs: 'attorney' }],
    ['guardian', { signingAs: 'guardian', signingFor: 'Zorvan Minor' }],
  ] as const)('does not print another party %s office on a deponent whose own entry signs in person',
    (_name, other) => {
      const m: MatterBodyV1 = {
        ...matter(),
        docTypeId: 'petition',
        parties: [
          party('p1', 'petitioner', 1, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
            address: 'Invented Lane' }),
          party('r1', 'respondent', 1, 'Mirel Tandakar', other),
          party('d1', 'deponent', 2, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
            address: 'Invented Lane' }),
        ],
        caseDetails: { deponent: 'Ram Prakash' },
      }
      expect(texts(run('deponent_signature', m).blocks)).toEqual(['DEPONENT'])
      const opening = texts(run('affidavit_opening', m).blocks)
      expect(opening).toHaveLength(1)
      expect(opening[0]).toContain('I, Ram Prakash, aged about 40 years')
      expect(opening[0]).not.toContain('duly authorised')
    })

  it.each([
    ['a title', 'Shri Ram Prakash'],
    ['a parentage form', 'Ram Prakash S/o Invented Father'],
  ])('takes the deponent own entry when the printed name carries %s and that entry signs in person', (_kind, printed) => {
    const m: MatterBodyV1 = {
      ...matter(),
      docTypeId: 'petition',
      parties: [
        party('p1', 'petitioner', 1, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
          address: 'Invented Lane' }),
        party('r1', 'respondent', 1, 'Mirel Tandakar',
          { signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
        party('d1', 'deponent', 2, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
          address: 'Invented Lane' }),
      ],
      caseDetails: { deponent: printed },
    }
    expect(texts(run('deponent_signature', m, { deponent: printed }).blocks)).toEqual(['DEPONENT'])
    const opening = texts(run('affidavit_opening', m, { deponent: printed }).blocks)
    expect(opening).toHaveLength(1)
    expect(opening[0]).toContain(`I, ${printed}`)
    expect(opening[0]).not.toContain('duly authorised')
  })

  it('prints no office on a printed deponent name that no register entry owns, even when one other party signs in an office', () => {
    const m: MatterBodyV1 = {
      ...matter(),
      docTypeId: 'petition',
      parties: [
        party('p1', 'petitioner', 1, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
          address: 'Invented Lane' }),
        party('r1', 'respondent', 1, 'Mirel Tandakar', { signingAs: 'attorney' }),
        party('d1', 'deponent', 2, 'Ram Prakash', { age: '40', parentage: 'son of Invented Father',
          address: 'Invented Lane' }),
      ],
      caseDetails: { deponent: 'Asha Imaginary' },
    }
    expect(texts(run('deponent_signature', m, { deponent: 'Asha Imaginary' }).blocks)).toEqual(['DEPONENT'])
    const opening = texts(run('affidavit_opening', m, { deponent: 'Asha Imaginary' }).blocks)
    expect(opening).toHaveLength(1)
    expect(opening[0]).toContain('I, Asha Imaginary')
    expect(opening[0]).toContain('the deponent')
    expect(opening[0]).not.toContain('duly authorised')
  })
})
