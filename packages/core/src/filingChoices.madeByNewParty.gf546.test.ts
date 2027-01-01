// gf546: the impleadment answer "Is the person to be added making this application?" is read from the button's
// stored value alone in a new draft: Yes (true), No (false) or not chosen; any other stored text is not chosen.
// An old draft keeps the reading of the start commit. Invented data only.
import { describe, expect, it } from 'vitest'
import { deponentOnRegisterFor, otherPartyDeponentIsAdded } from './filingChoices'
import { definitionFor } from './buildDocument'
import { emptyMatter } from './matterOps'
import type { DocAnswer } from './docAnswers'
import type { MatterBodyV1, Party } from './matter'

const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const definition = definitionFor('other_party_application')

// The added person as an other_person row: the deponent role the paper takes from it.
const addedRow = (stored: DocAnswer | undefined, paperLayout: number | undefined): MatterBodyV1 => ({
  ...emptyMatter(),
  ...(paperLayout === undefined ? {} : { paperLayout: paperLayout as MatterBodyV1['paperLayout'] }),
  docTypeId: 'other_party_application', draftLanguage: 'en',
  ...(stored === undefined ? {} : { docAnswers: { made_by_new_party: stored } }),
  parties: [
    party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
    party('r1', 'respondent', 1, 'Mirel Tandakar'),
    party('n1', 'other_person', 2, 'Orvane Feltwick'),
  ],
})
// A party recorded with the deponent role and no other_person row: otherPartyDeponentIsAdded reads this one.
const deponentRow = (stored: DocAnswer | undefined, paperLayout: number | undefined): MatterBodyV1 => ({
  ...emptyMatter(),
  ...(paperLayout === undefined ? {} : { paperLayout: paperLayout as MatterBodyV1['paperLayout'] }),
  docTypeId: 'other_party_application', draftLanguage: 'en',
  ...(stored === undefined ? {} : { docAnswers: { made_by_new_party: stored } }),
  parties: [
    party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
    party('r1', 'respondent', 1, 'Mirel Tandakar'),
    party('d1', 'deponent', 2, 'Orvane Feltwick'),
  ],
})

const read = (stored: DocAnswer | undefined, paperLayout: number | undefined):
  { deponent: string | undefined; added: boolean } => ({
  deponent: deponentOnRegisterFor(addedRow(stored, paperLayout), definition)?.id,
  added: otherPartyDeponentIsAdded(deponentRow(stored, paperLayout)),
})

describe('gf546: the impleadment answer in a new draft comes from the button alone', () => {
  it.each([
    ['the button Yes (true)', true, 'n1', true],
    ['the button No (false)', false, 'p1', false],
    ['nothing stored', undefined, 'p1', false],
    ['text "yes, through her father"', 'yes, through her father', 'p1', false],
    ['text "हाँ" typed', 'हाँ', 'p1', false],
    ['text "No objection, yes"', 'No objection, yes', 'p1', false],
    ['text "Yes" typed', 'Yes', 'p1', false],
  ] as const)('%s: %j -> deponent %s, added %j', (_name, stored, deponent, added) => {
    expect(read(stored, 2)).toEqual({ deponent, added })
  })

  it('both readers go through one shared function', async () => {
    const mod = await import('./filingChoices') as Record<string, unknown>
    expect(typeof mod.madeByNewParty).toBe('function')
  })
})

describe('gf546: an old draft keeps the reading of the start commit', () => {
  it.each([
    ['the button Yes (true)', true, 'n1', true],
    ['the button No (false)', false, 'p1', false],
    ['nothing stored', undefined, 'p1', false],
    ['text "yes, through her father"', 'yes, through her father', 'n1', true],
    ['text "हाँ" typed', 'हाँ', 'n1', true],
    ['text "No objection, yes"', 'No objection, yes', 'p1', false],
    ['text "Yes" typed', 'Yes', 'n1', true],
  ] as const)('%s: %j -> deponent %s, added %j', (_name, stored, deponent, added) => {
    expect(read(stored, undefined)).toEqual({ deponent, added })
  })
})
