// The person to be added on the impleadment application is the deponent its affidavit swears, so the party sheet
// shows that party's particulars without hiding them behind the fold. Invented words only.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { Party } from '@arzi/core/matter'
import { PartySheet } from './PartySheet'

const added: Party = { id: 'n1', role: 'other_person', order: 2, name: 'Orvane Feltwick', aliases: [], description: '' }

describe('the party sheet on the impleadment application', () => {
  it('shows the added party particulars on the first screen', () => {
    render(<PartySheet open paper="other_party_application" party={added} onPatch={() => {}} onClose={() => {}} />)
    expect(screen.getByRole('textbox', { name: 'Age' })).toBeVisible()
    expect(screen.getByRole('textbox', { name: /Parentage/ })).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Address' })).toBeVisible()
  })
})
