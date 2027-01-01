// Every blocked check of a new draft names its missing thing in both languages and its button lands the keyboard in
// the very field, not only on the step that holds it.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { translate } from '@arzi/core/i18n'
import type { ExportGate, ExportGateItemId } from '@arzi/core/export'
import type { T } from '../../contractNext'
import { ExportChecks, shownLabel } from './ExportChecks'

const gateText = (id: ExportGateItemId): string => `Made-up step for ${id.replace(/_/g, ' ')}.`
const gateOf = (id: ExportGateItemId, detail: readonly string[]): ExportGate =>
  ({ canExport: false, blockedBy: [id], items: [{ id, status: 'block', detail }] })
const tHi = ((k: string, p?: Readonly<Record<string, string | number>>) => translate('hi', k, p)) as T
const nameOf = (id: ExportGateItemId): string => translate('en', `export_panel.check.${id}`)

const fix = async (id: ExportGateItemId): Promise<void> => {
  const row = screen.getAllByText(nameOf(id)).find((node) => node.closest('.check-verdict') === null)?.closest('li')
  await userEvent.click(within(row as HTMLElement).getByRole('button', { name: 'Fix this in Brief' }))
}

describe('a blocked check of a new draft names its missing thing in Hindi', () => {
  it.each([
    'Filed under',
    'Impugned order or decree',
    'Court fee paid on the memo of appeal',
    'sender', 'addressee', 'sender address', 'addressee address', 'plaintiff', 'defendant',
  ])('%s', (label) => {
    const shown = shownLabel('hi', tHi, label)
    expect(shown).not.toBe(label)
    expect(shown).toMatch(/[\u0900-\u097F]/)
    expect(shown).not.toMatch(/[A-Za-z]{2,}/)
  })
})

describe('the repair of a blocked check lands the keyboard in the very field', () => {
  it('focuses the empty court box of the case details', async () => {
    const pane = document.createElement('div')
    pane.id = 'step-court'
    pane.innerHTML = '<label for="cd-court">Court</label><input id="cd-court" value="" />'
    document.body.appendChild(pane)
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf('details_missing', ['court'])} gateText={gateText} onRepair={onRepair} />)
    await fix('details_missing')
    expect(onRepair.mock.calls[0]).toEqual(['entry', 'case', 'cd-court'])
    await waitFor(() => expect(document.getElementById('cd-court')).toHaveFocus())
    pane.remove()
  })

  it('focuses the required court fee box of an appeal', async () => {
    const pane = document.createElement('div')
    pane.id = 'step-court'
    pane.innerHTML = '<label for="ap-fee">Court fee paid on the memo of appeal <span>Required</span></label>'
      + '<textarea id="ap-fee"></textarea>'
    document.body.appendChild(pane)
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf('appeal_particulars', ['Court fee paid on the memo of appeal'])}
      gateText={gateText} onRepair={onRepair} />)
    await fix('appeal_particulars')
    expect(onRepair.mock.calls[0]).toEqual(['entry', 'case', 'ap-fee'])
    await waitFor(() => expect(document.getElementById('ap-fee')).toHaveFocus())
    pane.remove()
  })

  it('focuses the impugned order tick of the annexure list', async () => {
    const pane = document.createElement('div')
    pane.id = 'step-annexures'
    pane.innerHTML = '<input id="an-7-impugned" type="checkbox" /><label for="an-7-impugned">Impugned order</label>'
    document.body.appendChild(pane)
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf('impugned_order_missing', ['Impugned order or decree'])}
      gateText={gateText} onRepair={onRepair} />)
    await fix('impugned_order_missing')
    expect(onRepair.mock.calls[0]).toEqual(['entry', 'annexures', 'an-7-impugned'])
    await waitFor(() => expect(document.getElementById('an-7-impugned')).toHaveFocus())
    pane.remove()
  })

  it('focuses the Attached tick when the impugned order is ticked but no copy is attached', async () => {
    const pane = document.createElement('div')
    pane.id = 'step-annexures'
    pane.innerHTML = '<input id="an-1-impugned" type="checkbox" checked />'
      + '<input id="an-1-attached" type="checkbox" />'
    document.body.appendChild(pane)
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf('impugned_order_missing', ['Impugned order or decree'])}
      gateText={gateText} onRepair={onRepair} />)
    await fix('impugned_order_missing')
    expect(onRepair.mock.calls[0]).toEqual(['entry', 'annexures', 'an-1-attached'])
    await waitFor(() => expect(document.getElementById('an-1-attached')).toHaveFocus())
    pane.remove()
  })

  it('focuses the add-annexure button when the appeal has no annexure row at all', async () => {
    const pane = document.createElement('div')
    pane.id = 'step-annexures'
    pane.innerHTML = '<button id="annexure-add" type="button">Add annexure</button>'
    document.body.appendChild(pane)
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf('impugned_order_missing', ['Impugned order or decree'])}
      gateText={gateText} onRepair={onRepair} />)
    await fix('impugned_order_missing')
    expect(onRepair.mock.calls[0]).toEqual(['entry', 'annexures', 'annexure-add'])
    await waitFor(() => expect(document.getElementById('annexure-add')).toHaveFocus())
    pane.remove()
  })

  it.each([
    ['deponent age', 'party-detail:deponent:age'],
    ['deponent parentage', 'party-detail:deponent:parentage'],
    ['deponent address', 'party-detail:deponent:address'],
    ['sender', 'party-add:petitioner'],
    ['addressee', 'party-add:respondent'],
    ['plaintiff', 'party-add:petitioner'],
    ['defendant', 'party-add:respondent'],
    ['sender address', 'party-detail:petitioner:address'],
    ['addressee address', 'party-detail:respondent:address'],
  ])('names the party box of the case details check for %s', async (detail, field) => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf('details_missing', [detail])} gateText={gateText} onRepair={onRepair} />)
    await fix('details_missing')
    expect(onRepair.mock.calls[0]).toEqual(['entry', 'parties', field])
  })

  it('opens the Case step at the deponent box for a blank deponent', async () => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf('details_missing', ['deponent'])} gateText={gateText} onRepair={onRepair} />)
    await fix('details_missing')
    expect(onRepair.mock.calls[0]).toEqual(['entry', 'case'])
  })
})
