// Screens name an appeal's sides Appellant and Respondent and a suit paper's sides Plaintiff and Defendant, in
// English and in Hindi, as the built paper prints them. Invented names only.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import type { DocTypeDefinition } from '@arzi/core/doctype'
import type { Party } from '@arzi/core/matter'
import type { MaskPreview as Preview } from '@arzi/core/masking'
import { UiLangProvider } from '../../i18n/language'
import { PartySheet, roleLabelKeyFor } from './PartySheet'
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
  it('names an appeal Appellant and Respondent, a replication and a suit paper Plaintiff and Defendant in English and Hindi', () => {
    for (const id of ['first_appeal', 'second_appeal', 'fafo', 'special_appeal']) {
      expect(en(roleLabelKeyFor('petitioner', id)), id).toBe('Appellant')
      expect(en(roleLabelKeyFor('respondent', id)), id).toBe('Respondent')
      expect(hi(roleLabelKeyFor('petitioner', id)), id).toBe('अपीलार्थी')
      expect(hi(roleLabelKeyFor('respondent', id)), id).toBe('प्रतिवादी')
    }
    for (const id of ['replication', 'evidence_affidavit', 'injunction_application']) {
      expect(en(roleLabelKeyFor('petitioner', id)), id).toBe('Plaintiff')
      expect(en(roleLabelKeyFor('respondent', id)), id).toBe('Defendant')
      expect(hi(roleLabelKeyFor('petitioner', id)), id).toBe('वादी')
      expect(hi(roleLabelKeyFor('respondent', id)), id).toBe('प्रतिवादी')
    }
    expect(en(roleLabelKeyFor('petitioner', 'replication'))).toBe('Plaintiff')
    expect(en(roleLabelKeyFor('respondent', 'replication'))).toBe('Defendant')
    expect(hi(roleLabelKeyFor('petitioner', 'replication'))).toBe('वादी')
    expect(hi(roleLabelKeyFor('respondent', 'replication'))).toBe('प्रतिवादी')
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

  it('names a suit\'s proforma side Proforma defendant in English and Hindi', () => {
    for (const id of ['replication', 'evidence_affidavit', 'injunction_application']) {
      expect(en(roleLabelKeyFor('proforma_respondent', id)), id).toBe('Proforma defendant')
      expect(hi(roleLabelKeyFor('proforma_respondent', id)), id).toBe('प्रपत्र प्रतिवादी')
    }
    expect(en(roleLabelKeyFor('proforma_respondent', 'petition'))).toBe('Proforma respondent')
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
    expect(hi(roleLabelKeyFor('petitioner', revision))).toBe('पुनरीक्षणकर्ता')
    expect(hi(roleLabelKeyFor('respondent', revision))).toBe('प्रत्यर्थी')
  })

  it('names the impleadment third side Person to be added in the role picker and party screens, in English and Hindi', () => {
    expect(en(roleLabelKeyFor('other_person', 'other_party_application'))).toBe('Person to be added')
    expect(hi(roleLabelKeyFor('other_person', 'other_party_application'))).toBe('जोड़ा जाने वाला व्यक्ति')
    expect(en(roleLabelKeyFor('other_person', 'petition'))).toBe('Other person')
    expect(hi(roleLabelKeyFor('other_person', 'petition'))).toBe('अन्य व्यक्ति')

    const added: Party = { id: 'n1', role: 'other_person', order: 3, name: 'Invented Trust', aliases: [], description: '' }
    const record = render(<PartyRegister parties={[added]} onChange={() => undefined} paper="other_party_application" />)
    expect(screen.getByText('Person to be added 1')).toBeInTheDocument()
    record.unmount()
    render(
      <UiLangProvider value="hi">
        <PartyRegister parties={[added]} onChange={() => undefined} paper="other_party_application" />
      </UiLangProvider>,
    )
    expect(screen.getByText('जोड़ा जाने वाला व्यक्ति 1')).toBeInTheDocument()
    cleanup()
    render(<PartySheet open paper="other_party_application" party={PARTIES[0]!} onPatch={() => undefined} onClose={() => undefined} />)
    const picker = screen.getByLabelText('Choose the role')
    const options = within(picker).getAllByRole('option') as HTMLOptionElement[]
    expect(options.find((option) => option.value === 'other_person')?.textContent).toBe('Person to be added')
    cleanup()
    const chips = tokenLabels([added], en, 'other_party_application')
    expect(chips.get('[[PARTY_1]]')).toBe('Person to be added 1')
    const chipsHi = tokenLabels([added], hi, 'other_party_application')
    expect(chipsHi.get('[[PARTY_1]]')).toBe('जोड़ा जाने वाला व्यक्ति 1')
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
      ['replication', 'वादी 1', 'प्रतिवादी 1'],
      ['evidence_affidavit', 'वादी 1', 'प्रतिवादी 1'],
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
})
