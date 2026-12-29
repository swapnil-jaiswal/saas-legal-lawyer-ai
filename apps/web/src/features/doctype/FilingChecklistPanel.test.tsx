// Piece C1-checklist (screen half). The panel of one document type: real checkboxes, the words of the catalogue, a
// keyboard path and no fixed width. The ticks belong to the caller, so every test watches what onChange receives.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { filingChecklistFor } from '@arzi/core/filingChecklist'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { FilingChecklistPanel } from './FilingChecklistPanel'

const words = (key: string): string => UI_CATALOGUE[key]?.en ?? key
const items = filingChecklistFor('petition')
const firstId = items[0]?.id ?? ''

describe('FilingChecklistPanel', () => {
  it('heads the list of a notice Before sending, in both languages, and every other list Before filing', () => {
    for (const type of ['notice_ni_138', 'notice_tpa_106']) {
      const shown = render(<FilingChecklistPanel docTypeId={type} checked={[]} onChange={() => undefined} />)
      expect(screen.getByRole('heading', { name: 'Before sending' })).toBeInTheDocument()
      shown.unmount()
      const hindi = renderHindi(<FilingChecklistPanel docTypeId={type} checked={[]} onChange={() => undefined} />)
      expect(screen.getByRole('heading', { name: 'भेजने से पहले' })).toBeInTheDocument()
      hindi.unmount()
    }
    render(<FilingChecklistPanel docTypeId="counter_affidavit" checked={[]} onChange={() => undefined} />)
    expect(screen.getByRole('heading', { name: 'Before filing' })).toBeInTheDocument()
  })

  it('names the file its ticks belong to when the draft prints more than one', () => {
    render(<FilingChecklistPanel docTypeId="petition" documentName="Stay application" checked={[]} onChange={() => undefined} />)
    expect(screen.getByText('Document: Stay application')).toBeInTheDocument()
  })

  it('gives every point of the type a real checkbox, labelled in the order the list holds', () => {
    render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined} />)
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes).toHaveLength(items.length)
    for (const [index, box] of boxes.entries()) {
      expect(box).toHaveAttribute('type', 'checkbox')
      expect(box).not.toBeChecked()
      const point = items[index]
      expect(screen.getByLabelText(words(point?.labelKey ?? ''))).toBe(box)
    }
  })

  it('says in one line that the list is only a reminder, above the points', () => {
    const { container } = render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined} />)
    const note = screen.getByRole('note')
    expect(note).toHaveTextContent(words('filing.not_checked'))
    // The line comes before the first point, so it is read before the ticks.
    const first = screen.getAllByRole('checkbox')[0]
    expect(note.compareDocumentPosition(first as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('heading', { name: words('filing.heading') })).toBeInTheDocument()
    expect(container.textContent).toContain(words('filing.not_checked'))
  })

  it('ticks the points the matter already holds and nothing else', () => {
    const second = items[1]?.id ?? ''
    render(<FilingChecklistPanel docTypeId="petition" checked={[firstId, second]} onChange={() => undefined} />)
    expect(screen.getAllByRole('checkbox').filter((box) => (box as HTMLInputElement).checked)).toHaveLength(2)
    expect(screen.getByLabelText(words(items[0]?.labelKey ?? ''))).toBeChecked()
    expect(screen.getByLabelText(words(items[1]?.labelKey ?? ''))).toBeChecked()
  })

  it('hands the next list to onChange and leaves the list it was given untouched', async () => {
    const checked = [firstId]
    const onChange = vi.fn()
    render(<FilingChecklistPanel docTypeId="petition" checked={checked} onChange={onChange} />)
    await userEvent.click(screen.getByLabelText(words(items[2]?.labelKey ?? '')))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith([firstId, items[2]?.id])
    expect(checked).toEqual([firstId])
  })

  it('takes a tick back out when its box is clicked a second time', async () => {
    const onChange = vi.fn()
    render(<FilingChecklistPanel docTypeId="petition" checked={[firstId]} onChange={onChange} />)
    await userEvent.click(screen.getByLabelText(words(items[0]?.labelKey ?? '')))
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('works by keyboard: tab reaches the first box and the space bar ticks it', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={onChange} />)
    await user.tab()
    const first = screen.getAllByRole('checkbox')[0]
    expect(document.activeElement).toBe(first)
    await user.keyboard(' ')
    expect(onChange).toHaveBeenCalledWith([firstId])
  })

  it('reads in the interface language: in Hindi no English is left on the screen', () => {
    const { container } = renderHindi(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined} />)
    expect(screen.getByRole('heading').textContent).toBe(UI_CATALOGUE['filing.heading']?.hi)
    for (const point of items) expect(screen.getByLabelText(UI_CATALOGUE[point.labelKey]?.hi ?? '')).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
  })

  it('shows nothing to tick for a type this build does not know, and still says the list is a reminder', () => {
    render(<FilingChecklistPanel docTypeId="a_type_from_a_later_build" checked={[]} onChange={() => undefined} />)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.getByRole('note')).toHaveTextContent(words('filing.not_checked'))
  })

  it('sets no fixed width, so a narrow screen still fits the panel', () => {
    const { container } = render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined} />)
    const holders = [...container.querySelectorAll<HTMLElement>('section, ul, li, label')]
    expect(holders.length).toBeGreaterThan(items.length)
    for (const holder of holders) {
      expect(holder.style.width).toBe('')
      expect(holder.style.maxWidth).toBe('100%')
    }
  })
})
