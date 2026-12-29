// A saved draft of a general application keeps Petitioner and Respondent on the party sheet and in the paper until
// the draft carries the stored side-words answer; a new draft shows Applicant and Opposite party. Adding, editing or
// removing a party never changes the side words of an old draft. Invented names only.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { emptyMatter } from '@arzi/core/matterOps'
import type { MatterBodyV1, Party } from '@arzi/core/matter'
import { causeSideLabelsFor } from '@arzi/core/causeLabels'
import { definitionFor } from '@arzi/core/buildDocument'
import { UiLangProvider } from '../../i18n/language'
import { PartyRegister } from './PartyRegister'
import { useMatterAutosave } from '../../app/useMatterAutosave'
import { DEVICE, NOW, fakeStore, record } from '../../app/appFakes'

const FIVE = ['misc_application', 'condonation_application', 'early_hearing_application',
  'amendment_application', 'substitution_application'] as const
const OLD: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
]

afterEach(cleanup)

const body = (over: Partial<MatterBodyV1> = {}) => ({
  ...emptyMatter(), docTypeId: 'misc_application', draftLanguage: 'en', parties: OLD, ...over,
})

/** The side word the paper prints for the first side, as the built cause title reads it. */
const paperSide = (matter: MatterBodyV1): string => {
  const definition = definitionFor('misc_application')!
  const labels = causeSideLabelsFor(definition, matter)
  return labels === undefined ? 'Petitioner' : labels.petitioner
}

/** One open old or new draft, with the party register reading the matter the autosave hook holds. */
const Harness = ({ meta, matter, id = 'd1' }: { meta: Record<string, unknown>; matter: Record<string, unknown>; id?: string }) => {
  const opening = record({ id, title: 'Invented application', docType: 'misc_application', ...meta }, matter)
  const fake = fakeStore([opening])
  const hook = useMatterAutosave({
    store: fake.store, deviceId: DEVICE, draftId: id, initial: opening, now: () => NOW, newId: () => 'copy-1',
  })
  return (
    <>
      <PartyRegister parties={[...hook.matter.parties]} paper="misc_application"
        onChange={(next) => hook.edit({ ...hook.matter, parties: next })} />
      <span data-testid="mark">{hook.matter.applicationSides ?? 'old'}</span>
      <span data-testid="paper-side">{paperSide(hook.matter)}</span>
    </>
  )
}

describe('the party sheet of an old general application', () => {
  it('keeps Petitioner and Respondent in English and Hindi', () => {
    for (const paper of FIVE) {
      cleanup()
      render(<PartyRegister parties={OLD} onChange={() => {}} paper={paper} applicationSides={false} />)
      expect(screen.getByText('Petitioner 1')).toBeInTheDocument()
      expect(screen.getByText('Respondent 1')).toBeInTheDocument()
      fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!)
      const select = screen.getByLabelText('Choose the role')
      expect(within(select).getAllByRole('option').map((o) => o.textContent))
        .toEqual(['Petitioner', 'Respondent', 'Deponent'])
      cleanup()
      render(<UiLangProvider value="hi"><PartyRegister parties={OLD} onChange={() => {}} paper={paper}
        applicationSides={false} /></UiLangProvider>)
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

  it('keeps the old words when a party is added with role Respondent', () => {
    render(<Harness meta={{}} matter={body()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add party' }))
    fireEvent.change(screen.getByLabelText('Choose the role'), { target: { value: 'respondent' } })
    expect(screen.getByTestId('mark').textContent).toBe('old')
    expect(screen.getByTestId('paper-side').textContent).toBe('Petitioner')
    expect(screen.getByText('Petitioner 1')).toBeInTheDocument()
    expect(screen.getByText('Respondent 2')).toBeInTheDocument()
    expect(within(screen.getByLabelText('Choose the role')).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['Petitioner', 'Respondent', 'Deponent'])
  })

  it('keeps the old words when a party is edited to a side role', () => {
    render(<Harness meta={{}} matter={body()} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!)
    fireEvent.change(screen.getByLabelText('Choose the role'), { target: { value: 'respondent' } })
    expect(screen.getByTestId('mark').textContent).toBe('old')
    expect(screen.getByTestId('paper-side').textContent).toBe('Petitioner')
    expect(screen.getByText('Respondent 1')).toBeInTheDocument()
    expect(screen.getByText('Respondent 2')).toBeInTheDocument()
  })

  it('keeps the old words when a party is removed', async () => {
    render(<Harness meta={{}} matter={body()} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!)
    const sheet = screen.getByRole('dialog')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Remove' }))
    await userEvent.click(within(sheet).getByRole('button', { name: 'Remove' }))
    expect(screen.getByTestId('mark').textContent).toBe('old')
    expect(screen.getByTestId('paper-side').textContent).toBe('Petitioner')
    expect(screen.getByText('Respondent 1')).toBeInTheDocument()
  })

  it('shows Petitioner and Respondent when an old draft opens straight after a new one', () => {
    const { rerender } = render(
      <Harness key="a" id="a" meta={{ applicationSides: 'applicant' }} matter={body()} />,
    )
    expect(screen.getByText('Applicant 1')).toBeInTheDocument()
    rerender(<Harness key="b" id="b" meta={{}} matter={body()} />)
    expect(screen.getByText('Petitioner 1')).toBeInTheDocument()
    expect(screen.getByText('Respondent 1')).toBeInTheDocument()
    expect(screen.getByTestId('paper-side').textContent).toBe('Petitioner')
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!)
    expect(within(screen.getByLabelText('Choose the role')).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['Petitioner', 'Respondent', 'Deponent'])
  })
})
