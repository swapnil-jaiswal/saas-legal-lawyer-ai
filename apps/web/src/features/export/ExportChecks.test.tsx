// The part the two Export screens share, read on its own: the checks with the blocked rows first, then the warnings,
// then one quiet button that unfolds the rows that passed; the one primary Download with its reason directly under it;
// and the paper control, which shows the size the draft's own page values really print on.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ExportGate, ExportGateItem, ExportGateItemId } from '@arzi/core/export'
import { exportGate } from '@arzi/core/exportGate'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import type { PaperSize } from '@arzi/core/types'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { DownloadAction, ExportChecks, ExportLayoutNote, PLACES, PaperField, repairOf, repairsOf } from './ExportChecks'

const ALL_IDS: readonly ExportGateItemId[] = ['citations', 'sworn_basis', 'revision_missing', 'annexures',
  'details_missing', 'party_role_missing', 'sections_missing', 'verification_numbers', 'dates_unconfirmed', 'dates_not_printed', 'format_unconfirmed',
  'required_date_missing',
  'import_pending', 'registry_defects', 'doctype_unknown', 'template_invalid', 'refs_missing', 'token_unknown',
  'placeholder_left',
  // C6b: the two case register items, added at the end of the gate list.
  'register_undecided', 'register_redraft', 'register_unread']
const gateText = (id: ExportGateItemId): string => `Made-up step for ${id.replace(/_/g, ' ')}.`
const item = (id: ExportGateItemId, status: ExportGateItem['status'], detail: readonly string[] = []): ExportGateItem =>
  ({ id, status, detail })
const gateOf = (items: readonly ExportGateItem[]): ExportGate =>
  ({ canExport: items.every((one) => one.status !== 'block'), items, blockedBy: [] })
const nameOf = (id: ExportGateItemId): string => UI_CATALOGUE[`export_panel.check.${id}`]?.en ?? ''
// A fixture predicate: the rule itself lives in the gate, the screen only asks it which details block.
const blocksMembers: (detail: string) => boolean = (detail) =>
  detail === 'court' || detail === 'sender address' || detail === 'deponent age' || detail === 'deponent parentage'
const blocksAll = (): boolean => true
const blocksNone = (): boolean => false

const renderChecks = (gate: ExportGate) => render(<ExportChecks gate={gate} gateText={gateText} />)
/** The row a name stands in, wherever it is: a check that needs something, or one that passed. */
const rowOf = (id: ExportGateItemId): HTMLElement => {
  // The red panel names a blocked check too; the row read here is the one in the checks list, never the verdict.
  const hit = screen.getAllByText(nameOf(id)).find((node) => node.closest('.check-verdict') === null)
  const row = hit?.closest('li')
  if (row === null || row === undefined) throw new Error(`no check row for ${id}`)
  return row as HTMLElement
}

describe('the checks of an export', () => {
  it('puts the blocked row first, then the warnings, then the count of the ones that passed', () => {
    // The gate reports the warning first and the block last: the screen orders the rows itself.
    renderChecks(gateOf([
      item('annexures', 'warn', ['ann-1']),
      item('import_pending', 'pass'),
      item('citations', 'block', ['List of dates, row 3']),
      item('details_missing', 'warn', ['court']),
    ]))
    const rows = [...screen.getByRole('list', { name: 'Export checks' }).children].map((row) => row.textContent ?? '')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('Citations')
    expect(rows[1]).toContain('Annexures')
    expect(rows[2]).toContain('Case details')
    expect(screen.getByRole('button', { name: 'Show 1 passed check' })).toBeInTheDocument()
  })

  it('folds the rows that passed behind the fold until it is pressed, and folds them again', async () => {
    renderChecks(gateOf([
      item('citations', 'block'),
      item('annexures', 'pass'),
      item('details_missing', 'pass'),
      item('registry_defects', 'pass'),
    ]))
    const button = screen.getByRole('button', { name: 'Show 3 passed checks' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveClass('fold__button')
    // Nothing of a passed row is in sight while the fold is closed.
    for (const id of ['annexures', 'details_missing', 'registry_defects'] as const) {
      expect(screen.getByText(nameOf(id))).not.toBeVisible()
    }
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(rowOf('annexures')).toHaveTextContent(nameOf('annexures'))
    expect(within(rowOf('annexures')).getByText('Pass')).toBeVisible()
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText(nameOf('annexures'))).not.toBeVisible()
  })

  it('gives every row words and the status as a word, and a row that passed carries no step to take', async () => {
    renderChecks(gateOf([
      ...ALL_IDS.filter((id) => id !== 'citations' && id !== 'refs_missing').map((id) => item(id, 'pass')),
      item('citations', 'block', ['List of dates, row 3']),
      item('refs_missing', 'warn', ['Grounds: 2 references']),
    ]))
    // A warning says its name, the step to take and the place: three things, each of them words.
    const warning = rowOf('refs_missing')
    expect(within(warning).getByText(nameOf('refs_missing'))).toBeInTheDocument()
    expect(within(warning).getByText(gateText('refs_missing'))).toBeInTheDocument()
    expect(within(warning).getByText('Grounds: 2 references')).toBeInTheDocument()
    expect(within(warning).getByText('Warning')).toHaveClass('export-check-status')
    const blocked = rowOf('citations')
    expect(within(blocked).getByText(nameOf('citations'))).toBeInTheDocument()
    expect(within(blocked).getByText('List of dates, row 3')).toBeInTheDocument()
    expect(within(blocked).getByText('Blocked')).toHaveClass('export-check-status')
    // Every id the gate can report is named in plain words, never by the key it is filed under. The count includes
    // the two case register items of C6b, which passed here and are folded with the rest.
    await userEvent.click(screen.getByRole('button', { name: 'Show 20 passed checks' }))
    for (const id of ALL_IDS) {
      const row = rowOf(id)
      expect(within(row).getByText(nameOf(id)), id).toBeInTheDocument()
      expect(nameOf(id), id).not.toBe(`export_panel.check.${id}`)
    }
    // A passed row says only its name and its status: no step is invented for it.
    expect(rowOf('dates_not_printed')).not.toHaveTextContent(gateText('dates_not_printed'))
  })

  it('says nothing of a count when every check passed, and keeps the one that passed countable', () => {
    renderChecks(gateOf([item('citations', 'pass')]))
    expect(screen.queryByRole('list', { name: 'Export checks' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show 1 passed check' })).toBeInTheDocument()
    expect(screen.getByText('Ready to download.')).toBeInTheDocument()
  })

  it('is never folded while a check blocks the file', () => {
    renderChecks(gateOf([item('citations', 'block'), item('annexures', 'pass')]))
    const blocked = rowOf('citations')
    expect(within(blocked).getByText('Blocked')).toBeInTheDocument()
    expect(screen.getByText(gateText('citations'))).toBeVisible()
  })

  it('puts icon, check name and status on one line, with the explanation below at full width and the name said once', () => {
    renderChecks(gateOf([item('citations', 'block', ['List of dates, row 3'])]))
    const row = rowOf('citations')
    // The name of the check is said once in the row, never repeated beside the explanation.
    expect(within(row).getAllByText(nameOf('citations'))).toHaveLength(1)
    const name = within(row).getByText(nameOf('citations'))
    const status = within(row).getByText('Blocked')
    const head = name.parentElement as HTMLElement
    expect(head.style.display).toBe('flex')
    expect(head).toContainElement(status)
    expect(head.querySelector('svg')).not.toBeNull()
    const explanation = within(row).getByText(gateText('citations'))
    // The explanation stands below the line, not inside it, in a block that takes the full width and wraps anywhere.
    expect(head).not.toContainElement(explanation)
    const body = explanation.parentElement as HTMLElement
    expect(body.style.maxWidth).toBe('100%')
    expect(body.style.minWidth).toBe('0px')
  })
})

describe('the repair link of a blocked check', () => {
  it('leads to the Authorities tab from a blocked citations check', async () => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf([item('citations', 'block', ['List of dates, row 3'])])} gateText={gateText}
      onRepair={onRepair} />)
    const link = within(rowOf('citations')).getByRole('button', { name: 'Fix this in Authorities' })
    // Link-styled and still a full 44 px target with its focus ring left to the browser styles.
    expect(link.style.textDecoration).toBe('underline')
    expect(link.style.minHeight).toBe('44px')
    expect(link.style.border).toBe('0px')
    await userEvent.click(link)
    expect(onRepair).toHaveBeenCalledTimes(1)
    expect(onRepair).toHaveBeenCalledWith('authorities')
  })

  it('leads to Brief and its case details fold from blocked case details, and to Draft from a missing basis', async () => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf([
      item('details_missing', 'block', ['court']),
      item('sworn_basis', 'block', ['Facts']),
    ])} gateText={gateText} onRepair={onRepair} />)
    await userEvent.click(within(rowOf('details_missing')).getByRole('button', { name: 'Fix this in Brief' }))
    await userEvent.click(within(rowOf('sworn_basis')).getByRole('button', { name: 'Fix this in Draft' }))
    expect(onRepair.mock.calls).toEqual([['entry', 'case'], ['sections', undefined, undefined, 'sworn:Facts']])
  })

  it('opens the Questions step of Brief and focuses the first empty required answer', async () => {
    const onRepair = vi.fn()
    const pane = document.createElement('div')
    pane.id = 'step-questions'
    pane.innerHTML = '<div><label for="q-court">Court</label><textarea id="q-court">Invented Court</textarea></div>'
      + '<div><label for="q-suit">Suit number and date of filing</label><textarea id="q-suit"></textarea></div>'
    document.body.appendChild(pane)
    const view = render(<ExportChecks gate={gateOf([item('required_answer_missing', 'block',
      ['Court', 'Suit number and date of filing'])])} gateText={gateText} onRepair={onRepair} />)
    await userEvent.click(within(rowOf('required_answer_missing')).getByRole('button', { name: 'Fix this in Brief' }))
    // Finding 3 (review 2): the repair hands the workspace the exact field to focus, so EntrySteps puts the
    // keyboard there after its reveal instead of on the step heading.
    expect(onRepair.mock.calls).toEqual([['entry', undefined, 'q-suit']])
    await waitFor(() => expect(document.getElementById('q-suit')).toHaveFocus())
    view.unmount()
    pane.remove()
  })

  it('opens the court step of Brief and focuses the first empty required date', async () => {
    const onRepair = vi.fn()
    const pane = document.createElement('div')
    pane.id = 'step-court'
    pane.innerHTML = '<div><label for="d-order">Date of the order</label><input id="d-order" type="date" value=""></div>'
    document.body.appendChild(pane)
    const view = render(<ExportChecks gate={gateOf([item('required_date_missing', 'block',
      ['Date of the order'])])} gateText={gateText} onRepair={onRepair} />)
    await userEvent.click(within(rowOf('required_date_missing')).getByRole('button', { name: 'Fix this in Brief' }))
    expect(onRepair.mock.calls).toEqual([['entry', 'case', 'd-order']])
    await waitFor(() => expect(document.getElementById('d-order')).toHaveFocus())
    view.unmount()
    pane.remove()
  })

  it('counts a shaped non-date as empty for the focus, as the gate does', async () => {
    const onRepair = vi.fn()
    const pane = document.createElement('div')
    pane.id = 'step-court'
    // A box holding 31 February is no date: it takes the focus, not the next box past it.
    pane.innerHTML = '<div><label for="d-order">Date of the order</label><input id="d-order" type="text" value="2030-02-31"></div>'
    document.body.appendChild(pane)
    const view = render(<ExportChecks gate={gateOf([item('required_date_missing', 'block',
      ['Date of the order'])])} gateText={gateText} onRepair={onRepair} />)
    await userEvent.click(within(rowOf('required_date_missing')).getByRole('button', { name: 'Fix this in Brief' }))
    expect(onRepair.mock.calls).toEqual([['entry', 'case', 'd-order']])
    await waitFor(() => expect(document.getElementById('d-order')).toHaveFocus())
    view.unmount()
    pane.remove()
  })

  it('opens the Court step at the deponent box under an unclear mark and focuses it, in English and Hindi', async () => {
    for (const lang of ['en', 'hi'] as const) {
      for (const mark of ['\u200B', '\u0301']) {
        const onRepair = vi.fn()
        const pane = document.createElement('div')
        pane.id = 'step-court'
        const label = lang === 'en' ? 'Deponent' : UI_CATALOGUE['parties.case.deponent']?.hi ?? ''
        pane.innerHTML = `<div><label for="dep-1">${label}</label><input id="dep-1" type="text" value="${mark}"></div>`
        document.body.appendChild(pane)
        const view = lang === 'en'
          ? render(<ExportChecks gate={gateOf([item('details_missing', 'block', ['deponent'])])}
              blocksDetail={() => true} gateText={gateText} onRepair={onRepair} />)
          : renderHindi(<ExportChecks gate={gateOf([item('details_missing', 'block', ['deponent'])])}
              blocksDetail={() => true} gateText={gateText} onRepair={onRepair} />)
        const heading = UI_CATALOGUE['export_panel.check.details_missing']?.[lang] ?? ''
        const row = screen.getAllByText(heading).find((node) => node.closest('.check-verdict') === null)?.closest('li') as HTMLElement
        const fixIn = UI_CATALOGUE['design_x.export.fix_in']?.[lang] ?? ''
        const tab = UI_CATALOGUE['workspace.tab.entry']?.[lang] ?? ''
        await userEvent.click(within(row).getByRole('button', { name: fixIn.replace('{tab}', tab) }))
        expect(onRepair.mock.calls, `${lang} ${mark}`).toEqual([['entry', 'case', 'dep-1']])
        await waitFor(() => expect(document.getElementById('dep-1')).toHaveFocus())
        view.unmount()
        pane.remove()
      }
    }
  })

  it('finds the empty answer while the whole Brief stage is hidden, and opens the step when no box is found', async () => {
    const onRepair = vi.fn()
    const stage = document.createElement('div')
    stage.hidden = true
    stage.innerHTML = '<div id="step-questions" hidden><label for="q-suit">Suit number and date of filing</label>'
      + '<textarea id="q-suit"></textarea></div>'
    document.body.appendChild(stage)
    const view = render(<ExportChecks gate={gateOf([item('required_answer_missing', 'block',
      ['Suit number and date of filing'])])} gateText={gateText} onRepair={onRepair} />)
    const press = () => userEvent.click(within(rowOf('required_answer_missing')).getByRole('button', { name: 'Fix this in Brief' }))
    await press()
    stage.remove()
    await press()
    expect(onRepair.mock.calls).toEqual([['entry', undefined, 'q-suit'], ['entry', 'questions']])
    view.unmount()
  })

  it('names the required date in Hindi and opens the Court step at its field', async () => {
    const onRepair = vi.fn()
    const pane = document.createElement('div')
    pane.id = 'step-court'
    const label = UI_CATALOGUE['doctype.date.decree_date']?.hi ?? ''
    pane.innerHTML = `<div><label for="date-decree">${label}</label><input id="date-decree" type="date" value=""></div>`
    document.body.appendChild(pane)
    const view = renderHindi(<ExportChecks gate={gateOf([item('required_date_missing', 'block',
      ['Date of the decree'])])} gateText={gateText} onRepair={onRepair} />)
    const heading = UI_CATALOGUE['export_panel.check.required_date_missing']?.hi ?? ''
    const row = screen.getAllByText(heading).find((node) => node.closest('.check-verdict') === null)?.closest('li') as HTMLElement
    expect(within(row).getByText(label)).toBeInTheDocument()
    const fixIn = UI_CATALOGUE['design_x.export.fix_in']?.hi ?? ''
    const tab = UI_CATALOGUE['workspace.tab.entry']?.hi ?? ''
    await userEvent.click(within(row).getByRole('button', { name: fixIn.replace('{tab}', tab) }))
    expect(onRepair.mock.calls).toEqual([['entry', 'case', 'date-decree']])
    await waitFor(() => expect(document.getElementById('date-decree')).toHaveFocus())
    view.unmount()
    pane.remove()
  })

  it('finds the date box on a Hindi screen even while its label still reads English', async () => {
    const onRepair = vi.fn()
    const pane = document.createElement('div')
    pane.id = 'step-court'
    pane.innerHTML = '<div><label for="date-filing">Date of filing</label><input id="date-filing" type="date" value=""></div>'
    document.body.appendChild(pane)
    const view = renderHindi(<ExportChecks gate={gateOf([item('required_date_missing', 'block',
      ['Date of filing'])])} gateText={gateText} onRepair={onRepair} />)
    const heading = UI_CATALOGUE['export_panel.check.required_date_missing']?.hi ?? ''
    const row = screen.getAllByText(heading).find((node) => node.closest('.check-verdict') === null)?.closest('li') as HTMLElement
    const fixIn = UI_CATALOGUE['design_x.export.fix_in']?.hi ?? ''
    const tab = UI_CATALOGUE['workspace.tab.entry']?.hi ?? ''
    await userEvent.click(within(row).getByRole('button', { name: fixIn.replace('{tab}', tab) }))
    expect(onRepair.mock.calls).toEqual([['entry', 'case', 'date-filing']])
    await waitFor(() => expect(document.getElementById('date-filing')).toHaveFocus())
    view.unmount()
    pane.remove()
  })

  it('maps the required dates check to its detail label and to the Court step of Brief', () => {
    expect(PLACES.required_date_missing).toBe('export_panel.places.required_date_missing')
    expect(PLACES.notice_side_words).toBe('export_panel.check.notice_side_words')
    expect(repairOf(item('required_date_missing', 'block', ['Date of filing']))).toEqual({ target: 'entry', fold: 'case' })
  })

  it('lists the missing date in English and opens the Court step at its field', async () => {
    const onRepair = vi.fn()
    const pane = document.createElement('div')
    pane.id = 'step-court'
    pane.innerHTML = '<div><label for="date-filing">Date of filing</label><input id="date-filing" type="date" value=""></div>'
    document.body.appendChild(pane)
    const view = render(<ExportChecks gate={gateOf([item('required_date_missing', 'block',
      ['Date of filing'])])} gateText={gateText} onRepair={onRepair} />)
    const row = rowOf('required_date_missing')
    expect(within(row).getByText('Date of filing')).toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: 'Fix this in Brief' }))
    expect(onRepair.mock.calls).toEqual([['entry', 'case', 'date-filing']])
    await waitFor(() => expect(document.getElementById('date-filing')).toHaveFocus())
    view.unmount()
    pane.remove()
  })

  it('shows no repair link on a warning, a passed check or a block with no known screen', async () => {
    render(<ExportChecks gate={gateOf([
      item('details_missing', 'warn', ['court']),
      item('annexures', 'pass'),
      item('template_invalid', 'block'),
    ])} gateText={gateText} onRepair={vi.fn()} />)
    expect(within(rowOf('details_missing')).queryByRole('button')).not.toBeInTheDocument()
    expect(within(rowOf('template_invalid')).queryByRole('button')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show 1 passed check' }))
    expect(within(rowOf('annexures')).queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows no repair link when the screen passes no callback', () => {
    renderChecks(gateOf([item('citations', 'block', ['List of dates, row 3'])]))
    expect(within(rowOf('citations')).queryByRole('button')).not.toBeInTheDocument()
  })

  it('maps every blocking check that has a fixing screen to its stage and Brief step', async () => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf([
      item('revision_missing', 'block', ['Facts']),
      item('placeholder_left', 'block', ['Grounds, paragraph 1']),
      item('import_pending', 'block'),
      item('token_unknown', 'block', ['Party register, row 2, name']),
      item('dates_unconfirmed', 'block', ['1 date not confirmed']),
      item('annexures', 'block', ['an-1']),
      item('citations', 'block', ['List of dates, row 3']),
      item('sworn_basis', 'block', ['Facts']),
    ])} gateText={gateText} onRepair={onRepair} />)
    const fix = async (id: ExportGateItemId, name: string): Promise<void> => {
      await userEvent.click(within(rowOf(id)).getByRole('button', { name: `Fix this in ${name}` }))
    }
    await fix('revision_missing', 'Draft')
    await fix('placeholder_left', 'Draft')
    await fix('import_pending', 'Brief')
    await fix('token_unknown', 'Brief')
    await fix('dates_unconfirmed', 'Brief')
    await fix('annexures', 'Check and download')
    await fix('citations', 'Authorities')
    await fix('sworn_basis', 'Draft')
    // The Entry checks say which fold holds their fix, so the workspace can open it and put the focus there.
    expect(onRepair.mock.calls).toEqual([
      ['sections', undefined, undefined, 'revision:Facts'],
      ['sections', undefined, undefined, 'place:Grounds, paragraph 1'],
      ['entry', 'import'], ['entry', 'parties', undefined, 'place:Party register, row 2, name'], ['entry', 'facts'],
      ['export'], ['authorities'], ['sections', undefined, undefined, 'sworn:Facts'],
    ])
  })

  it('names the target stage in Hindi with no English left', () => {
    const fixIn = UI_CATALOGUE['design_x.export.fix_in']?.hi ?? ''
    const tab = UI_CATALOGUE['workspace.tab.authorities']?.hi ?? ''
    renderHindi(<ExportChecks gate={gateOf([item('citations', 'block', ['List of dates, row 3'])])}
      gateText={gateText} onRepair={vi.fn()} />)
    // One in the red panel that names the blocker and one in the checks row below it, both in Hindi (final design
    // check, item 3: the red panel names the blocker on every screen).
    const repaires = screen.getAllByRole('button', { name: fixIn.replace('{tab}', tab) })
    expect(repaires).toHaveLength(2)
    expect(repaires[0]!.closest('.check-verdict')).not.toBeNull()
    expect(repaires[1]!.closest('li')).not.toBeNull()
  })

  it('lists Choose a role for the party as a blocking repair that opens the Party register, also in Hindi', async () => {
    const onRepair = vi.fn()
    const gate = gateOf([item('party_role_missing', 'block', ['Choose a role for Zorvan Quillfeather'])])
    const view = render(<ExportChecks gate={gate} gateText={gateText} onRepair={onRepair} />)
    const row = rowOf('party_role_missing')
    expect(within(row).getByText('Blocked')).toBeInTheDocument()
    expect(within(row).getByText('Choose a role for Zorvan Quillfeather')).toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: 'Fix this in Brief' }))
    expect(onRepair.mock.calls).toEqual([['entry', 'parties', undefined, 'partyrole:Choose a role for Zorvan Quillfeather']])
    view.unmount()
    // The screen speaks its own words around the party's name.
    const hi = UI_CATALOGUE['design_k3.choose_role_for']?.hi ?? ''
    renderHindi(<ExportChecks gate={gate} gateText={gateText} onRepair={vi.fn()} />)
    expect(screen.getByText(hi.replace('{party}', 'Zorvan Quillfeather'))).toBeInTheDocument()
  })

  it('names the deponent particulars in the party register words on a Hindi screen', () => {
    const detail = ['deponent age', 'deponent parentage', 'deponent address']
    renderHindi(<ExportChecks gate={gateOf([item('details_missing', 'block', detail)])} gateText={gateText} />)
    for (const key of ['parties.register.age', 'parties.register.parentage', 'parties.register.address']) {
      expect(screen.getByText(UI_CATALOGUE[key]?.hi ?? '')).toBeInTheDocument()
    }
    for (const line of detail) expect(screen.queryByText(line)).toBeNull()
  })
})

describe('the verdict line first (decision 6.9)', () => {
  it('says Ready to download on the ok box when no check blocks the file', () => {
    renderChecks(gateOf([item('citations', 'pass'), item('annexures', 'warn', ['ann-1'])]))
    const verdict = screen.getByText('Ready to download.')
    expect(verdict).toHaveClass('check-verdict', 'callout', 'callout--ok')
    // It is the first thing the checks say.
    expect(verdict.parentElement?.firstElementChild).toBe(verdict)
  })

  it('counts the things to look at first in the verdict when the notes are passed', () => {
    render(<ExportChecks gate={gateOf([item('citations', 'pass')])} gateText={gateText} notesCount={4} />)
    expect(screen.getByText('Ready to download. 4 things to look at first.')).toHaveClass('check-verdict', 'callout--ok')
  })

  it('says one thing to look at first in the singular, and no count at all with none', () => {
    const { unmount } = render(<ExportChecks gate={gateOf([item('citations', 'pass')])} gateText={gateText} notesCount={1} />)
    expect(screen.getByText('Ready to download. 1 thing to look at first.')).toBeInTheDocument()
    unmount()
    render(<ExportChecks gate={gateOf([item('citations', 'pass')])} gateText={gateText} notesCount={0} />)
    expect(screen.getByText('Ready to download.')).toBeInTheDocument()
  })

  it('hides the verdict on request, so the export panel can draw it once at the top of the screen', () => {
    const { container } = render(<ExportChecks gate={gateOf([item('citations', 'pass')])} gateText={gateText} hideVerdict />)
    expect(container.querySelector('.check-verdict')).toBeNull()
  })

  it('says one thing to fix before download, in the singular, on the danger box, and names the blocker', () => {
    renderChecks(gateOf([item('citations', 'block', ['List of dates, row 3']), item('annexures', 'pass')]))
    const verdict = screen.getByText('Not ready. 1 thing to fix before download').closest('.check-verdict') as HTMLElement
    expect(verdict).toHaveClass('check-verdict', 'callout', 'callout--danger')
    expect(verdict.parentElement?.firstElementChild).toBe(verdict)
    // The red panel names each blocker on every screen, laptop as on phone (final design check, item 3).
    expect(within(verdict).getByRole('list', { name: 'To fix before Download' }).textContent)
      .toBe(nameOf('citations'))
  })

  it('counts two things to fix before download when two checks block', () => {
    renderChecks(gateOf([
      item('citations', 'block', ['List of dates, row 3']),
      item('details_missing', 'block', ['court']),
      item('annexures', 'warn', ['ann-1']),
    ]))
    const verdict = screen.getByText('Not ready. 2 things to fix before download').closest('.check-verdict') as HTMLElement
    expect(verdict).toHaveClass('check-verdict', 'callout', 'callout--danger')
    const rows = [...within(verdict).getByRole('list', { name: 'To fix before Download' }).children] as HTMLElement[]
    expect(rows.map((row) => row.textContent)).toEqual([nameOf('citations'), nameOf('details_missing')])
  })

  it('keeps warning rows in sight while the passed rows sit folded behind their count', () => {
    renderChecks(gateOf([
      item('citations', 'block'),
      item('annexures', 'warn', ['ann-1']),
      item('details_missing', 'pass'),
      item('registry_defects', 'pass'),
    ]))
    expect(rowOf('citations')).toBeVisible()
    expect(rowOf('annexures')).toBeVisible()
    const fold = screen.getByRole('button', { name: 'Show 2 passed checks' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText(nameOf('details_missing'))).not.toBeVisible()
    expect(screen.getByText(nameOf('registry_defects'))).not.toBeVisible()
  })

  it('never says "Ready to file" anywhere on the screen', () => {
    const { container } = render(<ExportChecks gate={gateOf([
      item('citations', 'pass'), item('annexures', 'warn', ['ann-1']),
    ])} gateText={gateText} />)
    expect(container.textContent ?? '').not.toMatch(/Ready to file/i)
  })

  it('says the verdict in Hindi, with no English left', () => {
    const { container } = renderHindi(<ExportChecks gate={gateOf([item('citations', 'pass')])} gateText={gateText} />)
    expect(screen.getByText('डाउनलोड के लिए तैयार।')).toHaveClass('check-verdict', 'callout--ok')
    expect(screen.getByRole('button', { name: '1 पूरी हुई जाँच दिखाएँ' })).toBeInTheDocument()
    expect(englishLeft(container, [])).toEqual([])
  })
})

describe('the layout note', () => {
  it('says in one sentence that the layout is not confirmed, and offers no button for its settings', () => {
    render(<ExportLayoutNote templateName="Made-up Bench Format" templateRevision={7} />)
    expect(screen.getByText(/has not been confirmed by an advocate yet/)).toBeInTheDocument()
    expect(screen.getByText(/Made-up Bench Format/)).toBeInTheDocument()
    expect(screen.getByText(/revision 7/)).toBeInTheDocument()
    // The settings list stays in Settings: no internal setting name on this page, and no button that offers them.
    expect(screen.queryByText('margins.topMm')).not.toBeInTheDocument()
    expect(screen.queryByText('body.fontFamily')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    // The note is a plain warn callout: no negative margins, no flattened stripe.
    const note = screen.getByText(/has not been confirmed by an advocate yet/).closest('.callout') as HTMLElement
    expect(note).toHaveClass('callout', 'callout--warn')
    expect(note.style.margin).toBe('')
    expect(note.style.marginInline).toBe('')
    expect(note.style.borderLeftWidth).toBe('')
    expect(note.style.padding).toBe('')
  })
})

describe('the Download of an export', () => {
  it('is the one primary button and calls back once', async () => {
    const onExport = vi.fn()
    render(<DownloadAction canExport busy={false} onExport={onExport} />)
    const button = screen.getByRole('button', { name: 'Download Word file' })
    expect(button).toHaveClass('btn-primary')
    expect(button).toBeEnabled()
    expect(button).not.toHaveAttribute('aria-describedby')
    await userEvent.click(button)
    expect(onExport).toHaveBeenCalledTimes(1)
  })

  it('is plain, not the filled button, when the next line has the live main action', () => {
    render(<DownloadAction canExport busy={false} onExport={vi.fn()} linePrimary />)
    const button = screen.getByRole('button', { name: 'Download Word file' })
    expect(button).not.toHaveClass('btn-primary')
  })

  it('says why it is off when a check blocks, in a line the button points at', () => {
    render(<DownloadAction canExport={false} busy={false} onExport={vi.fn()} />)
    const button = screen.getByRole('button', { name: 'Download Word file' })
    expect(button).toBeDisabled()
    const reason = screen.getByText('Download is off until the blocked points above are cleared.')
    expect(button).toHaveAttribute('aria-describedby', reason.id)
    // The reason stands directly under the button.
    expect(button.nextElementSibling).toBe(reason)
  })

  it('shows the file name under the button in 13 px grey, 14 px on a phone (--small-text)', () => {
    render(<DownloadAction canExport busy={false} onExport={vi.fn()} fileName="zorvan-quillfeather-petition.docx" />)
    const name = screen.getByText('zorvan-quillfeather-petition.docx')
    expect(name).toHaveClass('download-file-name')
    expect(name.style.fontSize).toBe('var(--small-text, 13px)')
    expect(name.style.color).toBe('var(--ink-soft)')
  })

  it('says that the file is being made while it is busy', () => {
    render(<DownloadAction canExport busy onExport={vi.fn()} />)
    const button = screen.getByRole('button', { name: 'Download Word file' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    const reason = screen.getByText('The file is being made. Download is off until it is ready.')
    expect(button).toHaveAttribute('aria-describedby', reason.id)
  })
})

describe('the paper control', () => {
  const options = [{ value: 'A4' as PaperSize, label: 'Sheet Alpha' }, { value: 'legal' as PaperSize, label: 'Sheet Beta' }]
  const renderPaper = (over: Partial<Parameters<typeof PaperField>[0]> = {}) =>
    render(<PaperField id="paper-field" label="Paper size" value="A4" options={options} onPaperSize={vi.fn()} {...over} />)

  it('shows the named sizes as they are when the file prints on one of them', () => {
    renderPaper()
    const select = screen.getByRole('combobox', { name: 'Paper size' })
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['Sheet Alpha', 'Sheet Beta'])
    expect((select as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('Sheet Alpha')
  })

  it('shows the size of the draft as the chosen one when the file really prints on a custom size', () => {
    renderPaper({ customPaper: { widthMm: 203, heightMm: 330 } })
    const select = screen.getByRole('combobox', { name: 'Paper size' }) as HTMLSelectElement
    expect(within(select).getAllByRole('option').map((option) => option.textContent))
      .toEqual(['Own size: 203 x 330 mm', 'Sheet Alpha', 'Sheet Beta'])
    // What the reader sees is the paper the file prints on, not a named size beside it.
    expect(select.selectedOptions[0]?.textContent).toBe('Own size: 203 x 330 mm')
  })

  it('still calls back with a named size, and the own size goes once the draft prints on a named one', async () => {
    const onPaperSize = vi.fn()
    const { rerender } = render(<PaperField id="paper-field" label="Paper size" value="A4" options={options}
      customPaper={{ widthMm: 203, heightMm: 330 }} onPaperSize={onPaperSize} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Paper size' }), 'Sheet Beta')
    expect(onPaperSize).toHaveBeenCalledWith('legal')
    // Picking the own size again is not a choice the paper list can carry: nothing is called.
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Paper size' }),
      screen.getByRole('option', { name: 'Own size: 203 x 330 mm' }))
    expect(onPaperSize).toHaveBeenCalledTimes(1)
    rerender(<PaperField id="paper-field" label="Paper size" value="legal" options={options}
      customPaper={null} onPaperSize={onPaperSize} />)
    const select = screen.getByRole('combobox', { name: 'Paper size' })
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['Sheet Alpha', 'Sheet Beta'])
    expect((select as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('Sheet Beta')
  })
})

describe('a section the gate reports by its key', () => {
  it('is named on screen by its heading, never by the key', () => {
    renderChecks(gateOf([item('sections_missing', 'warn',
      ['grounds_of_appeal', 'application_affidavit', 'brief_facts', 'reply', 'Prayer'])]))
    const places = screen.getByRole('list', { name: UI_CATALOGUE['export_panel.places.sections_missing']?.en ?? '' })
    expect([...places.children].map((place) => place.textContent))
      .toEqual(['Grounds of appeal', 'Affidavit in support', 'Brief facts', 'Reply', 'Prayer'])
  })
})

describe('the block on the court fee of an appeal', () => {
  it('offers the way to the Brief step where the fee is typed', async () => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf([item('appeal_particulars', 'block', ['Court fee paid on the memo of appeal'])])}
      gateText={gateText} onRepair={onRepair} />)
    await userEvent.click(within(rowOf('appeal_particulars')).getByRole('button', { name: 'Fix this in Brief' }))
    expect(onRepair.mock.calls).toEqual([['entry', 'case']])
  })
})

describe('the notice demand row buttons (gf230)', () => {
  it('offers the way to the notice body on the missing row when no demand can be added', async () => {
    const onOpen = vi.fn()
    render(<ExportChecks gate={gateOf([item('cheque_demand_missing', 'warn')])} gateText={gateText}
      onOpenDemandParagraph={onOpen} />)
    const row = rowOf('cheque_demand_missing')
    expect(within(row).queryByRole('button', { name: 'Add the demand' })).toBeNull()
    await userEvent.click(within(row).getByRole('button', { name: 'Open the notice body' }))
    expect(onOpen.mock.calls).toHaveLength(1)
  })

  it('shows Add the demand only when the parent says it adds something', async () => {
    const onAdd = vi.fn()
    render(<ExportChecks gate={gateOf([item('cheque_demand_missing', 'warn')])} gateText={gateText}
      onAddDemand={onAdd} onOpenDemandParagraph={vi.fn()} />)
    const row = rowOf('cheque_demand_missing')
    await userEvent.click(within(row).getByRole('button', { name: 'Add the demand' }))
    expect(onAdd.mock.calls).toHaveLength(1)
    expect(within(row).queryByRole('button', { name: 'Open the notice body' })).toBeNull()
  })

  it('never offers Add the demand on the unclear row, where a press adds nothing', () => {
    render(<ExportChecks gate={gateOf([item('cheque_demand_unclear', 'warn')])} gateText={gateText}
      onAddDemand={vi.fn()} onOpenDemandParagraph={vi.fn()} />)
    const row = rowOf('cheque_demand_unclear')
    expect(within(row).queryByRole('button', { name: 'Add the demand' })).toBeNull()
    expect(within(row).getByRole('button', { name: 'Go to the paragraph that names the 15 days' })).toBeInTheDocument()
  })
})

describe('the case details check opens the step that holds the missing detail', () => {
  it.each([
    [['court'], 'case'],
    [['bench'], 'case'],
    [['case number'], 'case'],
    [['advocate name'], 'case'],
    [['sender'], 'parties'],
    [['addressee'], 'parties'],
    [['sender address'], 'parties'],
    [['addressee address'], 'parties'],
    [['plaintiff'], 'parties'],
    [['appellant'], 'parties'],
    [['opposite party'], 'parties'],
    [['deponent'], 'case'],
    [['deponent age'], 'parties'],
    [['deponent parentage'], 'parties'],
    [['deponent address'], 'parties'],
    [['2 parties whose role is not printed'], 'parties'],
  ] as const)('a single blank detail %s opens %s', (detail, fold) => {
    expect(repairOf(item('details_missing', 'block', detail), blocksNone)).toEqual({ target: 'entry', fold })
  })

  it.each([
    [['court', 'sender'], [{ target: 'entry', fold: 'case' }, { target: 'entry', fold: 'parties' }]],
    [['bench', 'addressee address'], [{ target: 'entry', fold: 'case' }, { target: 'entry', fold: 'parties' }]],
    [['sender', 'court'], [{ target: 'entry', fold: 'parties' }, { target: 'entry', fold: 'case' }]],
    [['deponent age', 'court'], [{ target: 'entry', fold: 'parties' }, { target: 'entry', fold: 'case' }]],
  ] as const)('blocking details in two steps %s give one repair each', (detail, repairs) => {
    expect(repairsOf(item('details_missing', 'block', detail), blocksAll)).toEqual(repairs)
  })

  it.each([
    [['case number', 'deponent age'], [{ target: 'entry', fold: 'parties' }]],
    [['advocate name', 'court'], [{ target: 'entry', fold: 'case' }]],
    [['place', 'case number', 'deponent parentage'], [{ target: 'entry', fold: 'parties' }]],
  ] as const)('an advisory detail before a blocking one does not choose the step %s', (detail, repairs) => {
    expect(repairsOf(item('details_missing', 'block', detail), blocksMembers)).toEqual(repairs)
  })

  it('offers no button for a detail the gate does not block', async () => {
    const onRepair = vi.fn()
    const blocks = (detail: string): boolean => detail === 'addressee address'
    const pair = ['bench', 'addressee address']
    expect(repairsOf(item('details_missing', 'block', pair), blocks)).toEqual([{ target: 'entry', fold: 'parties' }])
    render(<ExportChecks gate={gateOf([item('details_missing', 'block', pair)])}
      blocksDetail={blocks} gateText={gateText} onRepair={onRepair} />)
    const row = rowOf('details_missing')
    const button = within(row).getByRole('button', { name: 'Fix this in Brief' })
    expect(within(row).queryByRole('button', { name: /Court and counsel/ })).not.toBeInTheDocument()
    await userEvent.click(button)
    expect(onRepair.mock.calls).toEqual([['entry', 'parties', 'party-detail:respondent:address']])
  })

  it('offers one button for each step when blockers lie in two steps, and names the step in each', async () => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf([item('details_missing', 'block', ['case number', 'sender address', 'court'])])}
      blocksDetail={blocksMembers} gateText={gateText} onRepair={onRepair} />)
    const row = rowOf('details_missing')
    const parties = within(row).getByRole('button', { name: 'Fix this in Brief · Parties' })
    const court = within(row).getByRole('button', { name: 'Fix this in Brief · Court and counsel' })
    expect(parties).not.toBe(court)
    await userEvent.click(parties)
    await userEvent.click(court)
    expect(onRepair.mock.calls).toEqual([['entry', 'parties', 'party-detail:petitioner:address'], ['entry', 'case']])
  })

  it('names the step in each repair button of the red panel when blockers lie in two steps', async () => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf([item('details_missing', 'block', ['court', 'deponent age'])])}
      blocksDetail={blocksMembers} gateText={gateText} onRepair={onRepair} />)
    const panel = document.querySelector('.check-verdict') as HTMLElement
    const court = within(panel).getByRole('button', { name: 'Repair in Brief · Court and counsel' })
    const parties = within(panel).getByRole('button', { name: 'Repair in Brief · Parties' })
    expect(court).not.toBe(parties)
    await userEvent.click(court)
    await userEvent.click(parties)
    expect(onRepair.mock.calls).toEqual([['entry', 'case'], ['entry', 'parties', 'party-detail:deponent:age']])
  })

  it('names the step of each repair button in Hindi when blockers lie in two steps', () => {
    const fixIn = UI_CATALOGUE['design_x.export.fix_in']?.hi ?? ''
    const repairIn = UI_CATALOGUE['design_m.repair_in']?.hi ?? ''
    const brief = UI_CATALOGUE['workspace.tab.entry']?.hi ?? ''
    const parties = UI_CATALOGUE['stagesix_brief.step.parties']?.hi ?? ''
    const court = UI_CATALOGUE['stagesix_brief.step.court']?.hi ?? ''
    renderHindi(<ExportChecks gate={gateOf([item('details_missing', 'block', ['court', 'deponent age'])])}
      blocksDetail={blocksMembers} gateText={gateText} onRepair={vi.fn()} />)
    const heading = UI_CATALOGUE['export_panel.check.details_missing']?.hi ?? ''
    const row = screen.getAllByText(heading).find((node) => node.closest('.check-verdict') === null)?.closest('li') as HTMLElement
    expect(within(row).getByRole('button', { name: fixIn.replace('{tab}', `${brief} · ${parties}`) })).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: fixIn.replace('{tab}', `${brief} · ${court}`) })).toBeInTheDocument()
    const panel = document.querySelector('.check-verdict') as HTMLElement
    expect(within(panel).getByRole('button', { name: repairIn.replace('{tab}', `${brief} · ${parties}`) })).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: repairIn.replace('{tab}', `${brief} · ${court}`) })).toBeInTheDocument()
  })

  it('opens only the Parties step when a party detail blocks and a case detail is advisory', async () => {
    const onRepair = vi.fn()
    render(<ExportChecks gate={gateOf([item('details_missing', 'block', ['case number', 'deponent age'])])}
      blocksDetail={blocksMembers} gateText={gateText} onRepair={onRepair} />)
    const buttons = within(rowOf('details_missing')).getAllByRole('button', { name: 'Fix this in Brief' })
    expect(buttons).toHaveLength(1)
    await userEvent.click(buttons[0]!)
    expect(onRepair.mock.calls).toEqual([['entry', 'parties', 'party-detail:deponent:age']])
  })
})

describe('the notice court words row on the checks screen links to its paragraph', () => {
  // The real gate of a new notice, built from an invented matter, read on the export checks screen itself.
  const noticeGate = (text: string, old = false) => {
    const matter: Record<string, unknown> = {
      kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, docTypeId: 'notice_ni_138', draftLanguage: 'en',
      caseDetails: { advocateName: 'Invented Advocate' },
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      ],
      facts: [], chronology: [], annexures: [], interview: [],
      sections: {
        notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null,
          revisions: [{ rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
            paragraphs: [{ id: 'ns-1', text: 'Invented subject.', factIds: [], basis: null }] }] },
        notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null,
          revisions: [{ rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
            paragraphs: [{ id: 'nb-1', text, factIds: [], basis: null },
              { id: 'nb-2', text: 'My client wrote twice.', factIds: [], basis: null }] }] },
      },
      questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
      docAnswers: { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' },
      ...(old ? {} : { paperLayout: 2 }),
    }
    return exportGate({ matter: matter as never, template: structuredClone(COURT_TEMPLATE_DATA[0]) as never,
      unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: 'notice_ni_138' })
  }
  const linkName = UI_CATALOGUE['export_panel.action.open_paragraph']?.en ?? ''
  const warningName = UI_CATALOGUE['export_panel.check.notice_court_words']?.en ?? ''

  for (const [label, text, word] of [
    ['a straight apostrophe', "My client will approach this Hon'ble Court if you do not pay.", "this Hon'ble Court"],
    ['a curly apostrophe', 'My client will approach this Hon\u2019ble Court if you do not pay.', 'this Hon\u2019ble Court'],
  ] as const) {
    it(`shows the row, names the words and leads to the paragraph with ${label}`, async () => {
      const gate = noticeGate(text)
      const onOpenParagraph = vi.fn()
      render(<ExportChecks gate={gate} gateText={gateText} onOpenParagraph={onOpenParagraph} />)
      const row = rowOf('notice_court_words')
      expect(within(row).getByText(warningName)).toBeInTheDocument()
      expect(within(row).getByText(word)).toBeInTheDocument()
      expect(gate.blockedBy).not.toContain('notice_court_words')
      expect(gate.items.find((one) => one.id === 'notice_court_words')?.status).toBe('warn')
      await userEvent.click(within(row).getByRole('button', { name: linkName }))
      expect(onOpenParagraph.mock.calls).toEqual([['notice_body', 'nb-1']])
    })
  }

  it('shows no such row on an old draft', () => {
    const gate = noticeGate("My client will approach this Hon'ble Court if you do not pay.", true)
    expect(gate.items.find((one) => one.id === 'notice_court_words')).toBeUndefined()
    render(<ExportChecks gate={gate} gateText={gateText} onOpenParagraph={vi.fn()} />)
    expect(screen.queryByText(warningName)).not.toBeInTheDocument()
  })

  it('links the side words row to its paragraph the same way', async () => {
    const gate = noticeGate('The petitioner issued this notice.', false)
    const onOpenParagraph = vi.fn()
    render(<ExportChecks gate={gate} gateText={gateText} onOpenParagraph={onOpenParagraph} />)
    await userEvent.click(within(rowOf('notice_side_words')).getByRole('button', { name: linkName }))
    expect(onOpenParagraph.mock.calls).toEqual([['notice_body', 'nb-1']])
  })
})
