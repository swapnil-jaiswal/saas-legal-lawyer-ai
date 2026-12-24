// Finding 1.3: a search that still shows part of a party's name or a number waits for the tick for that exact text;
// changing the text takes the tick away. The plain warning names what is still visible.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { AuthoritiesPanelProps, CallResult } from '../../contract';
import type { IkSearchResponse } from '@arzi/core/api';
import type { HeldText } from './heldText';
import { heldTicket } from '../../app/useAuthorities';

type HeldProps = AuthoritiesPanelProps & {
  searchHold?: (query: string) => HeldText | null;
  onSearch(q: string, page: number, checked?: string, retry?: () => void): Promise<CallResult<IkSearchResponse>>;
};
const modPath = './AuthoritiesPanel';
const { AuthoritiesPanel } = (await import(/* @vite-ignore */ modPath)) as { AuthoritiesPanel: ComponentType<HeldProps> };

const attribution = { text: 'Results from a test source', url: 'https://example.com/terms' };
const okSearch: CallResult<IkSearchResponse> = { ok: true, data: { attribution, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [] } };
const HELD: HeldText = { names: ['Qoshelle'], numbers: [] };
const PHONE = ['98765', '43210'].join(' ');

const setup = (over: Partial<HeldProps> = {}) => {
  const onSearch = vi.fn(async () => okSearch);
  const props: HeldProps = { entries: [], attribution: null, onSearch, onAddHit: vi.fn(async () => {}),
    onAddLink: vi.fn(async () => ({ ok: true, message: '' })), onRemove: vi.fn(), onOpen: vi.fn(),
    searchHold: (text: string) => (text.includes('Qoshelle') ? HELD : null), ...over };
  render(<AuthoritiesPanel {...props} />);
  return props;
};
const box = () => screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }) as HTMLInputElement;

describe('AuthoritiesPanel: a held search waits for the tick of that exact text', () => {
  it('shows the warning, keeps Search disabled until the tick, then sends the exact text', async () => {
    const p = setup();
    fireEvent.change(box(), { target: { value: 'Qoshelle possession dispute' } });
    expect(screen.getByText(/Qoshelle/)).toBeInTheDocument();
    const search = screen.getByRole('button', { name: 'Search' });
    expect(search).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: 'I have checked this' }));
    expect(search).not.toBeDisabled();
    await userEvent.click(search);
    expect(p.onSearch).toHaveBeenCalledWith('Qoshelle possession dispute', 0,
      heldTicket(HELD, ['Qoshelle possession dispute']), expect.any(Function));
  });

  it('takes the tick away when a new warning appears for the same query', async () => {
    const onSearch = vi.fn(async () => okSearch);
    const props = (hold: HeldText | null): HeldProps => ({ entries: [], attribution: null, onSearch,
      onAddHit: vi.fn(async () => {}), onAddLink: vi.fn(async () => ({ ok: true, message: '' })),
      onRemove: vi.fn(), onOpen: vi.fn(), searchHold: () => hold });
    const { rerender } = render(<AuthoritiesPanel {...props({ names: [], numbers: ['phone'] })} />);
    fireEvent.change(box(), { target: { value: `Qoshelle possession ${PHONE}` } });
    await userEvent.click(screen.getByRole('checkbox', { name: 'I have checked this' }));
    expect(screen.getByRole('button', { name: 'Search' })).not.toBeDisabled();
    rerender(<AuthoritiesPanel {...props({ names: ['Qoshelle'], numbers: ['phone'] })} />);
    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'I have checked this' })).not.toBeChecked();
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('takes the tick away when the text changes', async () => {
    const p = setup();
    fireEvent.change(box(), { target: { value: 'Qoshelle possession dispute' } });
    await userEvent.click(screen.getByRole('checkbox', { name: 'I have checked this' }));
    fireEvent.change(box(), { target: { value: 'Qoshelle land' } });
    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'I have checked this' })).not.toBeChecked();
    expect(p.onSearch).not.toHaveBeenCalled();
  });

  it('does not bring the tick back when the old query returns', async () => {
    const p = setup();
    fireEvent.change(box(), { target: { value: 'Qoshelle possession dispute' } });
    await userEvent.click(screen.getByRole('checkbox', { name: 'I have checked this' }));
    expect(screen.getByRole('button', { name: 'Search' })).not.toBeDisabled();
    fireEvent.change(box(), { target: { value: 'Qoshelle land' } });
    fireEvent.change(box(), { target: { value: 'Qoshelle possession dispute' } });
    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'I have checked this' })).not.toBeChecked();
    expect(p.onSearch).not.toHaveBeenCalled();
  });

  it('shows the number warning and leaves an ordinary search touchable', () => {
    setup({ searchHold: (text: string) => (text.includes('98765') ? { names: [], numbers: ['phone'] } : null) });
    fireEvent.change(box(), { target: { value: `cheque bounce ${PHONE}` } });
    expect(screen.getByText(/Phone number/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled();
    fireEvent.change(box(), { target: { value: '2024 SCC 123' } });
    expect(screen.queryByRole('checkbox', { name: 'I have checked this' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search' })).not.toBeDisabled();
  });
});
