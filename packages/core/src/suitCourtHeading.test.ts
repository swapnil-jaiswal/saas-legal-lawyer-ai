// A suit's first page names its civil court: BEFORE THE COURT OF, one of the four civil courts, and the court
// number when there is one. The paper in a suit that prints its own court line is the injunction application.
// Invented data only.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { causeTitleContextFor } from './causeTitleContext'
import { formatSuitCourtAnswer } from './civilCourts'
import { buildPart } from './parts'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { MatterBodyV1 } from './matter'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocParagraph, DocBlock } from './document'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const definition = (id: string) => {
  const found = ALL_DEFINITIONS.find((d) => d.id === id)
  if (found === undefined) throw new Error(`no definition ${id}`)
  return found
}
const VALUES = { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', place: 'Lucknow',
  date: '2031-04-05', caseNumber: 'Invented Case No. 1 of 2031', deponent: 'Zorvan Quillfeather' }

const courtLinesOf = (id: string, m: MatterBodyV1): string[] => {
  const def = definition(id)
  const template = tpl()
  let n = 0
  const built = buildPart('cause_title', {
    matter: m, template, labels: new Map(), values: VALUES, ...causeTitleContextFor(def, m),
  }, () => `id-${++n}`)
  return built.blocks.flatMap((block: DocBlock) => {
    if (block.kind === 'heading' || block.kind === 'paragraph') {
      return [block.runs.map((r: DocParagraph['runs'][number]) => r.text).join('')]
    }
    return []
  })
}

const matter = (court: string, extra: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'injunction_application', draftLanguage: 'en', paperLayout: 2,
  docAnswers: { court, suit_number: 'Original Suit No. 17 of 2031' },
  ...extra,
} as MatterBodyV1)

describe('a suit cause title names its civil court', () => {
  const courts: readonly [string, string, string][] = [
    ['Civil Judge (Senior Division)', 'BEFORE THE COURT OF Civil Judge (Senior Division)',
      'सिविल जज (सीनियर डिवीजन) के न्यायालय के समक्ष'],
    ['Civil Judge (Junior Division)', 'BEFORE THE COURT OF Civil Judge (Junior Division)',
      'सिविल जज (जूनियर डिवीजन) के न्यायालय के समक्ष'],
    ['Additional District Judge', 'BEFORE THE COURT OF Additional District Judge',
      'अपर जिला जज के न्यायालय के समक्ष'],
    ['District Judge', 'BEFORE THE COURT OF District Judge',
      'जिला जज के न्यायालय के समक्ष'],
    ['Judge, Small Causes Court', 'BEFORE THE COURT OF Judge, Small Causes Court',
      'जज, लघुवाद न्यायालय के न्यायालय के समक्ष'],
    ['Family Court', 'BEFORE THE COURT OF Family Court',
      'परिवार न्यायालय के न्यायालय के समक्ष'],
  ]
  for (const [court, en, hi] of courts) {
    it(`English: ${court}, with and without a court number`, () => {
      expect(courtLinesOf('injunction_application', matter(formatSuitCourtAnswer(court, '')))).toContain(en)
      expect(courtLinesOf('injunction_application', matter(formatSuitCourtAnswer(court, '3'))))
        .toContain(`${en}, Court No. 3`)
    })
    it(`Hindi: ${court}, with and without a court number`, () => {
      const base = { draftLanguage: 'hi' as const }
      expect(courtLinesOf('injunction_application', matter(formatSuitCourtAnswer(court, ''), base))).toContain(hi)
      expect(courtLinesOf('injunction_application', matter(formatSuitCourtAnswer(court, '3'), base)))
        .toContain(hi.replace(' के न्यायालय के समक्ष', ', कोर्ट नंबर 3 के न्यायालय के समक्ष'))
    })
  }

  it('prints a place or district beside the chosen court and its court number', () => {
    const answer = formatSuitCourtAnswer('District Judge', '3', 'Sampurnagar')
    expect(courtLinesOf('injunction_application', matter(answer)))
      .toContain('BEFORE THE COURT OF District Judge, Sampurnagar, Court No. 3')
    expect(courtLinesOf('injunction_application', matter(answer, { draftLanguage: 'hi' })))
      .toContain('जिला जज, Sampurnagar, कोर्ट नंबर 3 के न्यायालय के समक्ष')
  })

  it('prints a place and court number trimmed when the stored answer keeps typed spaces', () => {
    const answer = formatSuitCourtAnswer('District Judge', ' 3 A ', ' Sant Kabir Nagar ')
    expect(answer).toBe('suit-court:district_judge| 3 A | Sant Kabir Nagar ')
    expect(courtLinesOf('injunction_application', matter(answer)))
      .toContain('BEFORE THE COURT OF District Judge, Sant Kabir Nagar, Court No. 3 A')
    expect(courtLinesOf('injunction_application', matter(answer, { draftLanguage: 'hi' })))
      .toContain('जिला जज, Sant Kabir Nagar, कोर्ट नंबर 3 A के न्यायालय के समक्ष')
  })

  it('keeps a court line typed before this change exactly as typed', () => {
    const typed = 'In the Court of the Civil Judge (Senior Division), Lucknow'
    expect(courtLinesOf('injunction_application', matter(typed))).toContain(typed)
  })

  it('builds a heading for a plain stored court name in English and Hindi', () => {
    for (const [typed, en, hi] of [
      ['District Judge', 'BEFORE THE COURT OF District Judge', 'जिला जज के न्यायालय के समक्ष'],
      ['District Judge, Court No. 3', 'BEFORE THE COURT OF District Judge, Court No. 3',
        'जिला जज, कोर्ट नंबर 3 के न्यायालय के समक्ष'],
      ['District Judge, court no 3', 'BEFORE THE COURT OF District Judge, Court No. 3',
        'जिला जज, कोर्ट नंबर 3 के न्यायालय के समक्ष'],
      ['District Judge, Sampurnagar, Court No. 3', 'BEFORE THE COURT OF District Judge, Sampurnagar, Court No. 3',
        'जिला जज, Sampurnagar, कोर्ट नंबर 3 के न्यायालय के समक्ष'],
    ] as const) {
      expect(courtLinesOf('injunction_application', matter(typed)), typed).toContain(en)
      expect(courtLinesOf('injunction_application', matter(typed, { draftLanguage: 'hi' })), `hi: ${typed}`)
        .toContain(hi)
    }
  })

  it('leaves writ petitions and appeals on the template court heading in both languages', () => {
    const details = { caseDetails: { court: 'Invented High Court', bench: 'Invented Bench',
      caseNumber: 'Invented Case No. 1 of 2031' } } as Partial<MatterBodyV1>
    const ids = ALL_DEFINITIONS.filter((d) => d.id === 'petition' || d.family === 'appeal').map((d) => d.id)
    expect(ids).toContain('petition')
    expect(ids).toContain('first_appeal')
    expect(ids).toContain('second_appeal')
    for (const id of ids) {
      for (const draftLanguage of ['en', 'hi'] as const) {
        const lines = courtLinesOf(id, { ...emptyMatter(), docTypeId: id, draftLanguage, ...details } as MatterBodyV1)
        expect(lines.slice(0, 3), `${id}/${draftLanguage}`)
          .toEqual(['Invented High Court', 'Invented Bench', 'Invented Case No. 1 of 2031'])
        expect(lines.join('\n'), `${id}/${draftLanguage}`).not.toContain('BEFORE THE COURT OF')
      }
    }
  })
})
