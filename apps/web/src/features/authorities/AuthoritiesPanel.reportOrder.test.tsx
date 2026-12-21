// Authorities' citations are shown in the saved order of law reports when one judgment carries more than one citation.
// Citations are built at run time from invented parts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { ComponentType } from 'react';
import type { AuthoritiesPanelProps } from '../../contract';
import type { AuthorityEntry } from '@arzi/core/citations';
import { REPORT_ORDER_STORAGE_KEY } from '../settings/reportOrderStore';

const modPath = './AuthoritiesPanel';
const { AuthoritiesPanel } = (await import(/* @vite-ignore */ modPath)) as { AuthoritiesPanel: ComponentType<AuthoritiesPanelProps> };

const join = (...parts: (string | number)[]): string => parts.map(String).join(' ');
const scc = join('(2031)', 5, 'SCC', 123);
const air = join('AIR', 2032, 'SC', 597);
const liveLaw = join(2033, 'LiveLaw', '(SC)', 123);

const entry = (citation: string): AuthorityEntry => ({
  source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found', passages: [],
  authority: { id: 'a1', ikDocId: '99', title: 'Quillfeather v. State', citation, court: 'Test Court', date: null,
    fetchedAt: '2026-01-01T00:00:00.000Z' },
});

function setup(citation: string): void {
  const props: AuthoritiesPanelProps = {
    entries: [entry(citation)], attribution: null, onSearch: vi.fn(), onAddHit: vi.fn(),
    onAddLink: vi.fn(), onRemove: vi.fn(), onOpen: vi.fn(),
  };
  render(<AuthoritiesPanel {...props} />);
}

afterEach(() => {
  window.localStorage.clear();
});

describe('AuthoritiesPanel report order', () => {
  it('shows several citations of one judgment in the default order', () => {
    setup(`${air}; ${liveLaw}; ${scc}`);
    const list = screen.getByRole('list', { name: 'Authorities' });
    expect(within(list).getByText(`${scc}; ${liveLaw}; ${air} · Test Court`)).toBeInTheDocument();
  });

  it('follows the saved order of law reports', () => {
    window.localStorage.setItem(REPORT_ORDER_STORAGE_KEY, JSON.stringify(['LiveLaw', 'SCC', 'neutral', 'AIR',
      'SCC OnLine', 'ADJ', 'ACJ', 'RD', 'ARC']));
    setup(`${air}; ${scc}; ${liveLaw}`);
    const list = screen.getByRole('list', { name: 'Authorities' });
    expect(within(list).getByText(`${liveLaw}; ${scc}; ${air} · Test Court`)).toBeInTheDocument();
  });
});
