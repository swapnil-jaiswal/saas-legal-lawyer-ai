// The shown preview and its tick belong to the register and the hidden words they were made with. A change to either
// ends both: Confirm needs a new preview and a new tick. Invented names only.
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadDocument } from '@arzi/core/reading/contract'
import type { ReadingPanelProps } from '../../contractReading'
import { ReadingPanel } from './ReadingPanel'

const t = (key: string) => key

const doc: ReadDocument = { name: 'notice.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Notice to Harbans Tolwalkar was served.' },
] }

const masked = (text = 'Notice to [[PARTY_1]] was served.') => ({
  pages: [{ ref: { kind: 'page' as const, n: 1 }, text }],
  unmaskedHits: [],
  surnameWords: ['Tolwalkar'],
})

const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t, open: true, onToggle: vi.fn(), maxPages: 150, busy: false, onRun: vi.fn(),
  readFile: vi.fn(async () => ({ ok: true as const, doc })),
  preview: vi.fn(() => masked()),
  ...o,
})

const pick = async (p: ReadingPanelProps): Promise<void> => {
  render(<ReadingPanel {...p} />)
  await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'notice.pdf', { type: 'application/pdf' }))
}

describe('ReadingPanel, a preview that no longer matches its input', () => {
  it('drops the shown preview and its tick when the register changes the preview prop', async () => {
    const p = props()
    const { rerender } = render(<ReadingPanel {...p} />)
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'notice.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    const box = screen.getByRole('checkbox', { name: 'masking.checked' }) as HTMLInputElement
    await userEvent.click(box)
    expect(box.checked).toBe(true)
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(false)

    // The register was corrected in another place: the hook hands down a new preview function.
    const next = vi.fn(() => masked('Notice to Harbans Tolwalkar was served.'))
    rerender(<ReadingPanel {...p} preview={next} />)
    expect(screen.queryByRole('region', { name: 'reading.what_is_sent' })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'masking.checked' })).toBeNull()
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(true)

    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(next).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('region', { name: 'reading.what_is_sent' }).textContent).toContain('Notice to Harbans Tolwalkar was served.')
    const again = screen.getByRole('checkbox', { name: 'masking.checked' }) as HTMLInputElement
    expect(again.checked).toBe(false)
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(true)
    await userEvent.click(again)
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('keeps the preview when its own update changes the preview prop', async () => {
    const Harness = () => {
      const [rev, setRev] = useState(0)
      const first = () => { setRev((was) => was + 1); return masked() }
      const second = () => masked()
      return <ReadingPanel {...props({ preview: rev === 0 ? first : second })} />
    }
    render(<Harness />)
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'notice.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    const region = screen.getByRole('region', { name: 'reading.what_is_sent' })
    expect(region.textContent).toContain('Notice to [[PARTY_1]] was served.')
    const box = screen.getByRole('checkbox', { name: 'masking.checked' }) as HTMLInputElement
    await userEvent.click(box)
    expect(box.checked).toBe(true)
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('shows the new guarded text and waits for a fresh tick when it differs', async () => {
    const Harness = () => {
      const [rev, setRev] = useState(0)
      const first = () => { setRev((was) => was + 1); return masked() }
      const second = () => masked('Notice to [[PARTY_1]] was served at the shop.')
      return <ReadingPanel {...props({ preview: rev === 0 ? first : second })} />
    }
    render(<Harness />)
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'notice.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    const region = screen.getByRole('region', { name: 'reading.what_is_sent' })
    expect(region.textContent).toContain('Notice to [[PARTY_1]] was served at the shop.')
    const box = screen.getByRole('checkbox', { name: 'masking.checked' }) as HTMLInputElement
    expect(box.checked).toBe(false)
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(true)
    await userEvent.click(box)
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('does not bring an old tick back when a hidden word changes and the new preview reads the same', async () => {
    const p = props()
    await pick(p)
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'masking.checked' }))
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(false)
    await userEvent.type(screen.getByLabelText('reading.hide_word'), 'Chandpur')
    await userEvent.click(screen.getByRole('button', { name: 'reading.hide_it' }))
    expect(screen.queryByRole('region', { name: 'reading.what_is_sent' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    const box = screen.getByRole('checkbox', { name: 'masking.checked' }) as HTMLInputElement
    expect(box.checked).toBe(false)
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('ReadingPanel, a preview held by the name questions card', () => {
  it('shows nothing empty while held and comes back with the masked text when the answer reruns it', async () => {
    let retry: (() => void) | null = null;
    let held = true;
    const preview = vi.fn((_doc: unknown, _hidden: unknown, _base?: unknown, _extra?: unknown, again?: () => void) => {
      retry = again ?? null;
      return held ? { pages: [], unmaskedHits: [], held: true } : masked();
    });
    render(<ReadingPanel {...props({ preview: preview as unknown as ReadingPanelProps['preview'] })} />);
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'notice.pdf', { type: 'application/pdf' }));
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }));
    // Held for the card: no preview and never the empty-document sentence for a page with words.
    expect(screen.queryByRole('region', { name: 'reading.what_is_sent' })).toBeNull();
    expect(screen.queryByText('reading.preview_empty')).toBeNull();
    expect(screen.getByText('reading.not_previewed')).toBeTruthy();
    expect(typeof retry).toBe('function');
    // The answer (Hide or Leave) reruns the same press: the masked text is there at once.
    held = false;
    retry!();
    expect(await screen.findByRole('region', { name: 'reading.what_is_sent' })).toBeTruthy();
    expect(screen.queryByText('reading.preview_empty')).toBeNull();
    expect(screen.getByText('Notice to [[PARTY_1]] was served.')).toBeTruthy();
  })

  it('leaves a shown preview as it was while the next one is held (Cancel changes nothing)', async () => {
    let held = false;
    const preview = vi.fn(() => (held ? { pages: [], unmaskedHits: [], held: true } : masked()));
    render(<ReadingPanel {...props({ preview: preview as unknown as ReadingPanelProps['preview'] })} />);
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'notice.pdf', { type: 'application/pdf' }));
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }));
    expect(screen.getByRole('region', { name: 'reading.what_is_sent' }).textContent).toContain('Notice to [[PARTY_1]] was served.');
    held = true;
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }));
    expect(screen.getByRole('region', { name: 'reading.what_is_sent' }).textContent).toContain('Notice to [[PARTY_1]] was served.');
    expect(screen.queryByText('reading.preview_empty')).toBeNull();
  })
})
