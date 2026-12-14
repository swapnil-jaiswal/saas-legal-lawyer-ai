// The preview says when a phone or an Aadhaar-like number stands in the pages that will be sent. The number itself
// is never repeated in the warning. Invented numbers only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingPanelProps } from '../../contractReading'
import type { T } from '../../contractNext'
import type { ReadDocument } from '@arzi/core/reading/contract'
import { readingWords } from '@arzi/core/i18n-areas/reading'
import { ReadingPanel } from './ReadingPanel'

const fill = (text: string, params?: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (whole: string, name: string) =>
    params !== undefined && Object.hasOwn(params, name) ? String(params[name]) : whole,
  )

const tEn: T = (key, params) => {
  const entry = readingWords[key]
  return entry === undefined ? key : fill(entry.en, params)
}

const phone = ['98', '765', '43210'].join('')
const aadhaar = ['2345', '6789', '0123'].join(' ')

const doc: ReadDocument = {
  name: 'order.pdf', source: 'pdf', pages: [
    { ref: { kind: 'page', n: 1 }, status: 'read', text: `Call on ${phone}.` },
    { ref: { kind: 'page', n: 2 }, status: 'read', text: 'No number stands here.' },
    { ref: { kind: 'page', n: 3 }, status: 'read', text: `ID ${aadhaar}.` },
  ],
}

const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t: tEn,
  open: true,
  onToggle: vi.fn(),
  maxPages: 150,
  readFile: vi.fn(async () => ({ ok: true as const, doc })),
  preview: vi.fn(() => ({
    pages: [
      { ref: { kind: 'page' as const, n: 1 }, text: `Call on ${phone}.` },
      { ref: { kind: 'page' as const, n: 2 }, text: 'No number stands here.' },
      { ref: { kind: 'page' as const, n: 3 }, text: `ID ${aadhaar}.` },
    ],
    unmaskedHits: [],
  })),
  onRun: vi.fn(),
  busy: false,
  ...o,
})

const openPreview = async (p: ReadingPanelProps): Promise<void> => {
  render(<ReadingPanel {...p} />)
  await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'order.pdf', { type: 'application/pdf' }))
  await userEvent.click(await screen.findByRole('button', { name: tEn('reading.preview') }))
}

describe('ReadingPanel, numbers in the pages that will be sent', () => {
  it('warns about a phone and an Aadhaar-like number, names the pages and never repeats the number', async () => {
    await openPreview(props())
    const warning = screen.getByRole('group', { name: tEn('reading.number_warning_heading') })
    expect(warning.textContent).toContain('Phone number on Page 1.')
    expect(warning.textContent).toContain('Aadhaar-like number on Page 3.')
    expect(warning.textContent).not.toContain(phone)
    expect(warning.textContent).not.toContain(aadhaar)
    expect(warning.textContent).not.toMatch(/\d{6,}/)
    // The "not hidden by themselves" sentence stands in every preview, and it names names and addresses too.
    const preview = screen.getByRole('region', { name: tEn('reading.what_is_sent') })
    expect(preview.textContent).toContain('not hidden by themselves')
    expect(preview.textContent).toContain('word box')
    expect(preview.textContent).toContain('not in the register')
    expect(preview.textContent).toContain('addresses')
  })

  it('says the names and addresses sentence even when no such number stands in the pages', async () => {
    const clean = [{ ref: { kind: 'page' as const, n: 1 }, text: 'A plain page.' }]
    await openPreview(props({ preview: vi.fn(() => ({ pages: clean, unmaskedHits: [] })) }))
    expect(screen.queryByRole('group', { name: tEn('reading.number_warning_heading') })).toBeNull()
    const preview = screen.getByRole('region', { name: tEn('reading.what_is_sent') })
    expect(preview.textContent).toContain('not hidden by themselves')
    expect(preview.textContent).toContain('not in the register')
    expect(preview.textContent).toContain('addresses')
  })

  it('warns about the end of a hidden landline through the map the hook hands with the preview', async () => {
    const page = { ref: { kind: 'page' as const, n: 1 }, text: 'The line was 345678.' }
    const withMap = {
      pages: [page], unmaskedHits: [],
      maskMap: { entries: [{ original: '05222345678', token: '[[PARTY_2]]', hidden: true as const }] },
    }
    // Without the map the bare end is no phone on its own: no warning and Confirm stays on.
    const view = render(<ReadingPanel {...props({ preview: vi.fn(() => ({ pages: [page], unmaskedHits: [] })) })} />)
    await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'order.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: tEn('reading.preview') }))
    expect((screen.getByRole('button', { name: tEn('reading.confirm') }) as HTMLButtonElement).disabled).toBe(false)
    view.rerender(<ReadingPanel {...props({ preview: vi.fn(() => withMap) })} />)
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.preview') }))
    expect(screen.getByRole('group', { name: tEn('reading.number_warning_heading') }).textContent)
      .toContain('Phone number on Page 1.')
    expect((screen.getByRole('button', { name: tEn('reading.confirm') }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('checkbox', { name: tEn('masking.checked') }) as HTMLInputElement).checked).toBe(false)
  })
})
