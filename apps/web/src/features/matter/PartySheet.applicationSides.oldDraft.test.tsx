// A saved draft of a general application keeps Petitioner and Respondent on the party sheet until a side role is
// chosen there; a new draft shows Applicant and Opposite party. Invented names only.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { emptyMatter } from '@arzi/core/matterOps'
import type { MatterBodyV1, Party } from '@arzi/core/matter'
import { UiLangProvider } from '../../i18n/language'
import { PartyRegister } from './PartyRegister'
import { rememberOpenDraftApplicationSides } from '@arzi/core/causeLabels'
import { useMatterAutosave } from '../../app/useMatterAutosave'
import { DEVICE, NOW, fakeStore, record } from '../../app/appFakes'

const FIVE = ['misc_application', 'condonation_application', 'early_hearing_application',
  'amendment_application', 'substitution_application'] as const
const OLD: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
]

afterEach(() => { cleanup(); rememberOpenDraftApplicationSides(null) })

const body = (over: Partial<MatterBodyV1> = {}) => ({
  ...emptyMatter(), docTypeId: 'misc_application', draftLanguage: 'en', parties: OLD, ...over,
})

/** One open old or new draft, with the party register reading the matter the autosave hook holds. */
const Harness = ({ meta, matter }: { meta: Record<string, unknown>; matter: Record<string, unknown> }) => {
  const opening = record({ id: 'd1', title: 'Invented application', docType: 'misc_application', ...meta }, matter)
  const fake = fakeStore([opening])
  const hook = useMatterAutosave({
    store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: opening, now: () => NOW, newId: () => 'copy-1',
  })
  return (
    <>
      <PartyRegister parties={[...hook.matter.parties]} paper="misc_application"
        onChange={(next) => hook.edit({ ...hook.matter, parties: next })} />
      <span data-testid="mark">{hook.matter.applicationSides ?? 'old'}</span>
    </>
  )
}

describe('the party sheet of an old general application', () => {
  it('keeps Petitioner and Respondent in English and Hindi', () => {
    for (const paper of FIVE) {
      cleanup()
      rememberOpenDraftApplicationSides(false)
      render(<PartyRegister parties={OLD} onChange={() => {}} paper={paper} />)
      expect(screen.getByText('Petitioner 1')).toBeInTheDocument()
      expect(screen.getByText('Respondent 1')).toBeInTheDocument()
      fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!)
      const select = screen.getByLabelText('Choose the role')
      expect(within(select).getAllByRole('option').map((o) => o.textContent))
        .toEqual(['Petitioner', 'Respondent', 'Deponent'])
      cleanup()
      rememberOpenDraftApplicationSides(false)
      render(<UiLangProvider value="hi"><PartyRegister parties={OLD} onChange={() => {}} paper={paper} /></UiLangProvider>)
      expect(screen.getByText('याचिकाकर्ता 1')).toBeInTheDocument()
      expect(screen.getByText('प्रतिवादी 1')).toBeInTheDocument()
    }
  })

  it('shows Applicant and Opposite party on a new draft', () => {
    render(<Harness meta={{ applicationSides: 'applicant' }} matter={body()} />)
    expect(screen.getByText('Applicant 1')).toBeInTheDocument()
    expect(screen.getByText('Opposite party 1')).toBeInTheDocument()
    expect(screen.getByTestId('mark').textContent).toBe('applicant')
  })

  it('keeps the old words for an old draft and switches to the new ones once a side role is chosen', () => {
    render(<Harness meta={{}} matter={body()} />)
    expect(screen.getByText('Petitioner 1')).toBeInTheDocument()
    expect(screen.getByText('Respondent 1')).toBeInTheDocument()
    expect(screen.getByTestId('mark').textContent).toBe('old')
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[1]!)
    fireEvent.change(screen.getByLabelText('Choose the role'), { target: { value: 'petitioner' } })
    expect(screen.getByTestId('mark').textContent).toBe('applicant')
    expect(screen.getByText('Applicant 2')).toBeInTheDocument()
  })
})
