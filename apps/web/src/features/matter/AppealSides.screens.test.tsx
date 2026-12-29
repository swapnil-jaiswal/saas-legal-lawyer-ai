// Screens name an appeal's sides Appellant and Respondent, a suit's sides Plaintiff and Defendant, and keep the
// paper's own words where the built paper prints Petitioner and Respondent. Invented names only.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import type { DocTypeDefinition } from '@arzi/core/doctype'
import type { Party } from '@arzi/core/matter'
import type { MaskPreview as Preview } from '@arzi/core/masking'
import { UiLangProvider } from '../../i18n/language'
import { roleLabelKeyFor } from './PartySheet'
import { tokenLabels, MaskPreview } from './MaskPreview'
import { PartyRegister } from './PartyRegister'

afterEach(cleanup)
const en = (key: string): string => translate('en', key)
const hi = (key: string): string => translate('hi', key)
const PARTIES: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
]
const masked = 'Against [[PARTY_1]] and [[PARTY_2]]'
const spanOf = (token: string) => {
  const start = masked.indexOf(token)
  return { start, end: start + token.length, token }
}
const preview: Preview = {
  masked,
  spans: [spanOf('[[PARTY_1]]'), spanOf('[[PARTY_2]]')],
  unmaskedHits: [], warnings: [],
}
const maskProps = {
  preview, suggestedNotInRegister: [], onConfirm: vi.fn(), onCancel: vi.fn(), onAddName: vi.fn(),
  onRefresh: vi.fn(), visibleParts: [], parties: PARTIES, onHidePart: vi.fn(),
}

describe('side words on the screens', () => {
  it('names an appeal Appellant and Respondent, a suit Plaintiff and Defendant, and keeps a replication paper’s pair', () => {
    for (const id of ['first_appeal', 'second_appeal', 'fafo', 'special_appeal']) {
      expect(en(roleLabelKeyFor('petitioner', id)), id).toBe('Appellant')
      expect(en(roleLabelKeyFor('respondent', id)), id).toBe('Respondent')
      expect(hi(roleLabelKeyFor('petitioner', id)), id).toBe('अपीलार्थी')
      expect(hi(roleLabelKeyFor('respondent', id)), id).toBe('प्रतिवादी')
    }
    for (const id of ['replication', 'evidence_affidavit']) {
      expect(en(roleLabelKeyFor('petitioner', id)), id).toBe('Petitioner')
      expect(en(roleLabelKeyFor('respondent', id)), id).toBe('Respondent')
      expect(hi(roleLabelKeyFor('petitioner', id)), id).toBe('याचिकाकर्ता')
      expect(hi(roleLabelKeyFor('respondent', id)), id).toBe('प्रतिवादी')
    }
    expect(en(roleLabelKeyFor('petitioner', 'injunction_application'))).toBe('Plaintiff')
    expect(en(roleLabelKeyFor('respondent', 'injunction_application'))).toBe('Defendant')
    expect(hi(roleLabelKeyFor('petitioner', 'injunction_application'))).toBe('वादी')
    expect(hi(roleLabelKeyFor('respondent', 'injunction_application'))).toBe('प्रतिवादी')
    expect(en(roleLabelKeyFor('petitioner', 'criminal_application'))).toBe('Applicant')
    expect(en(roleLabelKeyFor('respondent', 'criminal_application'))).toBe('Opposite party')
    expect(hi(roleLabelKeyFor('petitioner', 'criminal_application'))).toBe('आवेदक')
    expect(hi(roleLabelKeyFor('respondent', 'criminal_application'))).toBe('प्रत्यर्थी')
    expect(en(roleLabelKeyFor('petitioner', 'petition'))).toBe('Petitioner')
    expect(en(roleLabelKeyFor('respondent', 'petition'))).toBe('Respondent')
  })

  it('names a revision’s sides in English and Hindi', () => {
    const revision = {
      kind: 'arzi-doctype', version: 1, id: 'revision_petition', title: 'Revision', family: 'application',
      forum: 'district_court', confirmed: false, parent: null,
      parties: [{ role: 'petitioner', label: 'Revisionist' }, { role: 'respondent', label: 'Opposite party' }],
      sections: [], layout: [], questions: [], dateFields: [], limitationCheck: false, numbering: {},
    } as unknown as DocTypeDefinition
    expect(en(roleLabelKeyFor('petitioner', revision))).toBe('Revisionist')
    expect(en(roleLabelKeyFor('respondent', revision))).toBe('Opposite party')
    expect(hi(roleLabelKeyFor('petitioner', revision))).toBe('पुनर्विलोकनार्थी')
    expect(hi(roleLabelKeyFor('respondent', revision))).toBe('प्रत्यर्थी')
  })

  it('labels a masked party chip of an appeal as its own side', () => {
    const labels = tokenLabels(PARTIES, en, 'first_appeal')
    expect(labels.get('[[PARTY_1]]')).toBe('Appellant 1')
    expect(labels.get('[[PARTY_2]]')).toBe('Respondent 1')
    const petition = tokenLabels(PARTIES, en, 'petition')
    expect(petition.get('[[PARTY_1]]')).toBe('Petitioner 1')
  })

  it('renders the MaskPreview side sheet with an appeal’s own chip words in English and Hindi', () => {
    const view = render(<MaskPreview {...maskProps} docType="first_appeal" />)
    expect(screen.getByText('Appellant 1')).toBeInTheDocument()
    expect(screen.getByText('Respondent 1')).toBeInTheDocument()
    view.unmount()
    render(
      <UiLangProvider value="hi">
        <MaskPreview {...maskProps} docType="first_appeal" />
      </UiLangProvider>,
    )
    expect(screen.getByText('अपीलार्थी 1')).toBeInTheDocument()
    expect(screen.getByText('प्रतिवादी 1')).toBeInTheDocument()
  })

  it('renders the party register in Hindi without an English side word for a replication, evidence affidavit or injunction', () => {
    for (const [id, first, second] of [
      ['replication', 'याचिकाकर्ता 1', 'प्रतिवादी 1'],
      ['evidence_affidavit', 'याचिकाकर्ता 1', 'प्रतिवादी 1'],
      ['injunction_application', 'वादी 1', 'प्रतिवादी 1'],
    ] as const) {
      const view = render(
        <UiLangProvider value="hi">
          <PartyRegister parties={PARTIES} onChange={() => undefined} paper={id} />
        </UiLangProvider>,
      )
      expect(screen.getByText(first), id).toBeInTheDocument()
      expect(screen.getByText(second), id).toBeInTheDocument()
      expect(view.container.textContent, id).not.toMatch(/Plaintiff|Defendant|Petitioner|Respondent/)
      view.unmount()
    }
  })

  it('names the impleadment’s third side Person to be added on the screens in English and Hindi', () => {
    expect(en(roleLabelKeyFor('other_person', 'other_party_application'))).toBe('Person to be added')
    expect(hi(roleLabelKeyFor('other_person', 'other_party_application'))).toBe('जोड़ा जाने वाला व्यक्ति')
    const withAdded: Party[] = [
      ...PARTIES,
      { id: 'n1', role: 'other_person', order: 3, name: 'Kestrel Ambrewood', aliases: [], description: '' },
    ]
    expect(tokenLabels(withAdded, en, 'other_party_application').get('[[PARTY_3]]')).toBe('Person to be added 1')
    const view = render(
      <UiLangProvider value="hi">
        <PartyRegister parties={withAdded} onChange={() => undefined} paper="other_party_application" />
      </UiLangProvider>,
    )
    expect(screen.getByText('जोड़ा जाने वाला व्यक्ति 1')).toBeInTheDocument()
    expect(screen.queryByText('अन्य व्यक्ति 1')).not.toBeInTheDocument()
    view.unmount()
  })
})
