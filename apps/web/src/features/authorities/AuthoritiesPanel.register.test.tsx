// S2-PROBE: the search box when the register holds no party, and the two ways the tab learns about the service.
// A register with no name in it cannot mask a query, so the body builder refuses every search before it is sent. The
// box says that in plain words, in English and Hindi, instead of offering a search that would be refused.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import type { AuthoritiesPanelProps, CallResult } from '../../contract';
import type { IkSearchResponse } from '@arzi/core/api';
import { renderHindi } from '../../i18n/testing';

const modPath = './AuthoritiesPanel';
const { AuthoritiesPanel } = (await import(/* @vite-ignore */ modPath)) as { AuthoritiesPanel: ComponentType<AuthoritiesPanelProps> };

const okSearch = (): CallResult<IkSearchResponse> => ({ ok: true, data: { attribution: { text: 'Source', url: 'https://example.com/' },
  costMicroUsd: 0, permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [] } });

function props(over: Partial<AuthoritiesPanelProps> = {}): AuthoritiesPanelProps {
  return { entries: [], attribution: null, onSearch: vi.fn(async () => okSearch()), onAddHit: vi.fn(async () => {}),
    onAddLink: vi.fn(async () => ({ ok: true, message: '' })), onRemove: vi.fn(), onOpen: vi.fn(), ...over };
}

const PARTY_FIRST = /enter a party in the register first/i;

describe('AuthoritiesPanel: the search box needs a party in the register', () => {
  it('with no party in the register it asks for one instead of offering a search', () => {
    render(<AuthoritiesPanel {...props({ registerHasParty: false })} />);
    // The line is a state of the screen, not an error.
    expect(screen.getByRole('status')).toHaveTextContent(PARTY_FIRST);
    expect(screen.queryByRole('searchbox', { name: 'Search Indian Kanoon' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
    // The rest of the panel is untouched: a link can still be added by hand, and the list is still there.
    expect(screen.getByLabelText('Indian Kanoon link')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Authorities' })).toBeInTheDocument();
  });

  it('with a party in the register the search box is there, exactly as before', () => {
    render(<AuthoritiesPanel {...props({ registerHasParty: true })} />);
    expect(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
    expect(screen.queryByText(PARTY_FIRST)).toBeNull();
  });

  it('says the same in Hindi, and nothing of it in English', () => {
    const view = renderHindi(<AuthoritiesPanel {...props({ registerHasParty: false })} />);
    expect(screen.getByRole('status')).toHaveTextContent(/[ऀ-ॿ]/);
    expect(view.container.textContent ?? '').not.toMatch(PARTY_FIRST);
    expect(screen.queryByRole('searchbox')).toBeNull();
  });
});
