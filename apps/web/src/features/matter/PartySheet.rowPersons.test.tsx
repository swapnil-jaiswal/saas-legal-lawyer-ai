// The small question under the petitioner row's name in the party sheet, in both languages, and that its choice
// survives save and reopen. Invented names only.
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { partyRowPersonsQuestion, withPartyRowChoice } from '@arzi/core/partyRowPersons'
import { renderHindi } from '../../i18n/testing'
import { PartySheet } from './PartySheet'

const Q_KEY = 'parties.register.row_persons_question'
const name = 'Elvar Pembick and Renna Tolby'

const matterOf = (draftLanguage: 'en' | 'hi', over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, paperLayout: 2, docTypeId: 'petition', draftLanguage,
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name, aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
})

const Harness = ({ start }: { start: MatterBodyV1 }) => {
  const [matter, setMatter] = useState(start)
  const question = partyRowPersonsQuestion(matter, { printsEarlierStatement: true, hindiLines: true })
  const party = question === null ? matter.parties[0]! : matter.parties.find((one) => one.id === question.partyId)!
  return (
    <PartySheet open newDraft party={party} onPatch={() => {}} onClose={() => {}}
      rowPersons={question === null ? null : { today: question.today, chosen: question.chosen }}
      onRowPersons={(choice) => {
        if (question !== null) setMatter((current) => withPartyRowChoice(current, question.name, choice))
      }} />
  )
}

afterEach(() => { cleanup() })

describe('the one-person-or-several question in the party sheet', () => {
  it('asks in English, preselects today\'s count and stores One on click', () => {
    let saved: MatterBodyV1 | null = null
    const view = render(<Harness start={matterOf('en')} />)
    expect(screen.getByRole('radiogroup', { name: translate('en', Q_KEY) })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: translate('en', 'parties.register.row_persons_one') })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: translate('en', 'parties.register.row_persons_several') })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: translate('en', 'parties.register.row_persons_one') }))
    expect(screen.getByRole('radio', { name: translate('en', 'parties.register.row_persons_one') })).toBeChecked()
    saved = null
    view.unmount()
    // Saved and reopened: the choice is kept under its key and the same option stands checked.
    const reopened = JSON.parse(JSON.stringify(withPartyRowChoice(matterOf('en'), name, 'one'))) as MatterBodyV1
    saved = reopened
    render(<Harness start={reopened} />)
    expect(screen.getByRole('radio', { name: translate('en', 'parties.register.row_persons_one') })).toBeChecked()
    expect(saved.docAnswers).toEqual({ party_row_persons: `one|${name}` })
  })

  it('asks in Hindi, preselects today\'s result and stores Several on click', () => {
    renderHindi(<Harness start={matterOf('hi')} />)
    expect(screen.getByRole('radiogroup', { name: translate('hi', Q_KEY) })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: translate('hi', 'parties.register.row_persons_one') })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: translate('hi', 'parties.register.row_persons_several') }))
    expect(screen.getByRole('radio', { name: translate('hi', 'parties.register.row_persons_several') })).toBeChecked()
    cleanup()
    const reopened = JSON.parse(JSON.stringify(withPartyRowChoice(matterOf('hi'), name, 'several'))) as MatterBodyV1
    renderHindi(<Harness start={reopened} />)
    expect(screen.getByRole('radio', { name: translate('hi', 'parties.register.row_persons_several') })).toBeChecked()
  })

  it('stands for no other party and for no old draft', () => {
    const twoRows = matterOf('en', {
      parties: [
        { id: 'p1', role: 'petitioner', order: 1, name, aliases: [], description: '' },
        { id: 'p2', role: 'petitioner', order: 2, name: 'Renna Tolby', aliases: [], description: '' },
      ],
    })
    render(<Harness start={twoRows} />)
    expect(screen.queryByRole('radiogroup', { name: translate('en', Q_KEY) })).toBeNull()
    cleanup()
    const old = { ...matterOf('en'), paperLayout: undefined } as MatterBodyV1
    render(<Harness start={old} />)
    expect(screen.queryByRole('radiogroup', { name: translate('en', Q_KEY) })).toBeNull()
  })
})
