// Screens name an appeal's sides Appellant and Respondent, and a suit's sides Plaintiff and Defendant.
// Invented names only.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import { roleLabelKeyFor } from './PartySheet'
import { tokenLabels } from './MaskPreview'

afterEach(cleanup)
const en = (key: string): string => translate('en', key)
const hi = (key: string): string => translate('hi', key)

describe('side words on the screens', () => {
  it('names an appeal Appellant and Respondent, and a suit Plaintiff and Defendant', () => {
    for (const id of ['first_appeal', 'second_appeal', 'fafo', 'special_appeal']) {
      expect(en(roleLabelKeyFor('petitioner', id)), id).toBe('Appellant')
      expect(en(roleLabelKeyFor('respondent', id)), id).toBe('Respondent')
      expect(hi(roleLabelKeyFor('petitioner', id)), id).toBe('अपीलार्थी')
      expect(hi(roleLabelKeyFor('respondent', id)), id).toBe('प्रतिवादी')
    }
    for (const id of ['replication', 'evidence_affidavit', 'injunction_application']) {
      expect(en(roleLabelKeyFor('petitioner', id)), id).toBe('Plaintiff')
      expect(en(roleLabelKeyFor('respondent', id)), id).toBe('Defendant')
    }
    expect(en(roleLabelKeyFor('petitioner', 'petition'))).toBe('Petitioner')
    expect(en(roleLabelKeyFor('respondent', 'petition'))).toBe('Respondent')
  })

  it('labels a masked party chip of an appeal as its own side', () => {
    const parties = [
      { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [] },
      { id: 'r1', role: 'respondent' as const, order: 2, name: 'Mirel Tandakar', aliases: [] },
    ]
    const labels = tokenLabels(parties, en, 'first_appeal')
    expect(labels.get('[[PARTY_1]]')).toBe('Appellant 1')
    expect(labels.get('[[PARTY_2]]')).toBe('Respondent 1')
    const petition = tokenLabels(parties, en, 'petition')
    expect(petition.get('[[PARTY_1]]')).toBe('Petitioner 1')
  })
})
