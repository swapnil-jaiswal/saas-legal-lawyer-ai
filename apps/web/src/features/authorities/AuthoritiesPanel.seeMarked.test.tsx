// "Revise Grounds using this passage" stands once on the page, in the Marked passages list of the judgment viewer.
// The Authorities list offers only a plain link that opens the judgment with its marked passages. Made-up data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import type { AuthorityEntry } from '@arzi/core/citations';
import { translate } from '@arzi/core/i18n';
import { renderHindi } from '../../i18n/testing';
import { AuthoritiesPanel } from './AuthoritiesPanel';

type AuthoritiesPanelProps = ComponentProps<typeof AuthoritiesPanel>;

afterEach(cleanup);

const marked = (id: string): AuthorityEntry => ({ source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'confirmed',
  passages: [{ id: `p-${id}`, text: 'Invented marked words.', markedAt: '2026-01-01T00:00:00.000Z' }],
  authority: { id, ikDocId: '99', title: `Tandakar case ${id}`, citation: 'Test citation', court: 'Test court', date: null,
    fetchedAt: '2026-01-01T00:00:00.000Z' } } as unknown as AuthorityEntry);
const props = (over: Partial<AuthoritiesPanelProps> = {}): AuthoritiesPanelProps => ({ entries: [marked('a1'), marked('a2')],
  attribution: null, onAddHit: vi.fn(async () => {}), onAddLink: vi.fn(async () => ({ ok: true, message: '' })),
  onRemove: vi.fn(), onOpen: vi.fn(), reviseGroundsId: 'a1', onReviseGrounds: vi.fn(), ...over } as AuthoritiesPanelProps);

describe('the Authorities list never repeats the Revise Grounds button', () => {
  it('shows no Revise Grounds button and a See marked passages link only on the judgment not yet used', () => {
    const p = props();
    render(<AuthoritiesPanel {...p} />);
    expect(screen.queryByRole('button', { name: translate('en', 'next_step.revise_grounds') })).toBeNull();
    const items = within(screen.getByRole('list', { name: 'Authorities' })).getAllByRole('listitem');
    const link = within(items[0]!).getByRole('button', { name: 'See marked passages' });
    expect(within(items[1]!).queryByRole('button', { name: 'See marked passages' })).toBeNull();
    fireEvent.click(link);
    expect(p.onOpen).toHaveBeenCalledWith('a1');
    expect(p.onReviseGrounds).not.toHaveBeenCalled();
  });

  it('shows no link when no marked passage waits, or when the workspace offers no revise', () => {
    render(<AuthoritiesPanel {...props({ reviseGroundsId: null })} />);
    expect(screen.queryByRole('button', { name: 'See marked passages' })).toBeNull();
    cleanup();
    render(<AuthoritiesPanel {...props({ onReviseGrounds: undefined })} />);
    expect(screen.queryByRole('button', { name: 'See marked passages' })).toBeNull();
  });

  it('says the link in Hindi on a Hindi screen', () => {
    renderHindi(<AuthoritiesPanel {...props()} />);
    expect(screen.getByRole('button', { name: translate('hi', 'authorities.see_marked_passages') })).toBeTruthy();
    expect(screen.queryByRole('button', { name: translate('hi', 'next_step.revise_grounds') })).toBeNull();
  });
});
