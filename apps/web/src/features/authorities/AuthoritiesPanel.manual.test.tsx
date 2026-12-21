// Q5 manual citation: a manually confirmed authority is marked "Confirmed by advocate" (never as checked by the
// app) and its source link is shown as plain text and as a safe link.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentType } from 'react';
import type { AuthoritiesPanelProps } from '../../contract';
import type { AuthorityEntry } from '@arzi/core/citations';
import { authoritiesWords } from '@arzi/core/i18n-areas/authorities';

const modPath = './AuthoritiesPanel';
const { AuthoritiesPanel } = (await import(/* @vite-ignore */ modPath)) as { AuthoritiesPanel: ComponentType<AuthoritiesPanelProps> };

const AT = '2031-03-14T10:00:00Z';
const URL = 'https://example.com/judgment/1';
const manualEntry: AuthorityEntry = {
  source: 'manual', addedAt: AT, identity: 'not_checked', passages: [],
  authority: { id: 'a-1', ikDocId: '', title: 'Zq v. State', citation: 'Zq citation', court: 'Zq Court', date: null, fetchedAt: AT },
  manualConfirmation: { authorityId: 'a-1', paragraphNumber: '12', sourceUrl: URL,
    passageHash: 'a'.repeat(64), affirmed: true, confirmedAt: AT },
};

describe('AuthoritiesPanel manual confirmation', () => {
  it('marks the authority Confirmed by advocate and shows the source link safely', () => {
    render(<AuthoritiesPanel entries={[manualEntry]} attribution={null} onSearch={vi.fn(async () => ({ ok: true as const,
      data: { attribution: { text: 't', url: 'https://example.com/terms' }, costMicroUsd: 0,
        permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [] } }))}
      onAddHit={vi.fn(async () => {})} onAddLink={vi.fn(async () => ({ ok: true, message: '' }))}
      onRemove={vi.fn()} onOpen={vi.fn()} onManualConfirm={vi.fn()} />);
    const item = within(screen.getByRole('list', { name: 'Authorities' }));
    expect(item.getByText(authoritiesWords['authorities.manual.badge_confirmed']!.en)).toBeInTheDocument();
    expect(screen.queryByText(/checked by arzi/i)).not.toBeInTheDocument();
    expect(item.getByText(URL)).toBeInTheDocument();
    const link = item.getByRole('link', { name: authoritiesWords['authorities.manual.source_open']!.en });
    expect(link).toHaveAttribute('href', URL);
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(link).toHaveAttribute('rel', expect.stringContaining('noreferrer'));
    // A manually confirmed judgment has no Indian Kanoon text, so Open is not offered for it.
    expect(item.queryByRole('button', { name: authoritiesWords['authorities.open']!.en })).not.toBeInTheDocument();
  });

  it('shows the normal Indian Kanoon state when the gate does not accept the manual record', () => {
    // Review recheck-q5: a legacy manual record on an entry the export gate refuses (an Indian Kanoon entry, or a
    // non-manual source) is not shown as Confirmed by advocate; the panel shows the same state as without it.
    const ikAuthority = manualEntry.authority;
    const legacyIk: AuthorityEntry = { ...manualEntry, source: 'search', identity: 'found',
      authority: { ...ikAuthority, id: 'a-ik', ikDocId: '777' },
      manualConfirmation: { ...manualEntry.manualConfirmation!, authorityId: 'a-ik' } };
    const legacyNotManual: AuthorityEntry = { ...manualEntry, source: 'link', identity: 'found',
      authority: { ...ikAuthority, id: 'a-link', ikDocId: '' },
      manualConfirmation: { ...manualEntry.manualConfirmation!, authorityId: 'a-link' } };
    render(<AuthoritiesPanel entries={[legacyIk, legacyNotManual]} attribution={null} onSearch={vi.fn()}
      onAddHit={vi.fn(async () => {})} onAddLink={vi.fn(async () => ({ ok: true, message: '' }))}
      onRemove={vi.fn()} onOpen={vi.fn()} onManualConfirm={vi.fn()} />);
    const item = within(screen.getByRole('list', { name: 'Authorities' }));
    expect(item.queryAllByText(authoritiesWords['authorities.manual.badge_confirmed']!.en)).toHaveLength(0);
    expect(item.getAllByText(authoritiesWords['authorities.identity.found']!.en)).toHaveLength(2);
    expect(item.getAllByRole('button', { name: authoritiesWords['authorities.open']!.en })).toHaveLength(2);
    expect(screen.queryByText(URL)).not.toBeInTheDocument();
  });

  it('shows the refusal message when the citation belongs to an Indian Kanoon entry', async () => {
    const onManualConfirm = vi.fn(async () => ({ ok: false as const, code: 'ik_listed' as const }));
    render(<AuthoritiesPanel entries={[]} attribution={null} onSearch={vi.fn()}
      onAddHit={vi.fn(async () => {})} onAddLink={vi.fn(async () => ({ ok: true, message: '' }))}
      onRemove={vi.fn()} onOpen={vi.fn()} onManualConfirm={onManualConfirm} />);
    fireEvent.click(screen.getByRole('button', { name: authoritiesWords['authorities.manual.open']!.en }));
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.citation']!.en), { target: { value: 'Zq citation' } });
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.passage']!.en), { target: { value: 'Zq passage text.' } });
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.paragraph']!.en), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.source']!.en), { target: { value: URL } });
    fireEvent.click(screen.getByRole('checkbox', { name: authoritiesWords['authorities.manual.affirm']!.en }));
    fireEvent.click(screen.getByRole('button', { name: authoritiesWords['authorities.manual.save']!.en }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(
      authoritiesWords['authorities.manual.problem.ik_listed']!.en));
    expect(onManualConfirm).toHaveBeenCalledTimes(1);
  });

  it('shows a visible failure when the confirmation could not be hashed or saved', async () => {
    const onManualConfirm = vi.fn(async () => ({ ok: false as const, code: 'failed' as const }));
    render(<AuthoritiesPanel entries={[]} attribution={null} onSearch={vi.fn()}
      onAddHit={vi.fn(async () => {})} onAddLink={vi.fn(async () => ({ ok: true, message: '' }))}
      onRemove={vi.fn()} onOpen={vi.fn()} onManualConfirm={onManualConfirm} />);
    fireEvent.click(screen.getByRole('button', { name: authoritiesWords['authorities.manual.open']!.en }));
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.citation']!.en), { target: { value: 'Zq citation' } });
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.passage']!.en), { target: { value: 'Zq passage text.' } });
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.paragraph']!.en), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.source']!.en), { target: { value: URL } });
    fireEvent.click(screen.getByRole('checkbox', { name: authoritiesWords['authorities.manual.affirm']!.en }));
    fireEvent.click(screen.getByRole('button', { name: authoritiesWords['authorities.manual.save']!.en }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(
      authoritiesWords['authorities.manual.problem.failed']!.en));
    expect(screen.getByRole('button', { name: authoritiesWords['authorities.manual.save']!.en })).toBeInTheDocument();
  });

  it('opens the manual form and reports the entry', async () => {
    const onManualConfirm = vi.fn(async () => ({ ok: true as const }));
    render(<AuthoritiesPanel entries={[]} attribution={null} onSearch={vi.fn()}
      onAddHit={vi.fn(async () => {})} onAddLink={vi.fn(async () => ({ ok: true, message: '' }))}
      onRemove={vi.fn()} onOpen={vi.fn()} onManualConfirm={onManualConfirm} />);
    const open = screen.getByRole('button', { name: authoritiesWords['authorities.manual.open']!.en });
    expect(screen.queryByRole('region', { name: authoritiesWords['authorities.manual.open']!.en }))
      .not.toBeInTheDocument();
    fireEvent.click(open);
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.citation']!.en), { target: { value: 'Zq citation' } });
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.passage']!.en), { target: { value: 'Zq passage text.' } });
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.paragraph']!.en), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText(authoritiesWords['authorities.manual.source']!.en), { target: { value: URL } });
    fireEvent.click(screen.getByRole('checkbox', { name: authoritiesWords['authorities.manual.affirm']!.en }));
    fireEvent.click(screen.getByRole('button', { name: authoritiesWords['authorities.manual.save']!.en }));
    await waitFor(() => expect(onManualConfirm).toHaveBeenCalledWith('Zq citation', {
      passage: 'Zq passage text.', paragraphNumber: '12', sourceUrl: URL, affirmed: true,
    }));
    await waitFor(() => expect(screen.queryByRole('button', { name: authoritiesWords['authorities.manual.save']!.en }))
      .not.toBeInTheDocument());
  });
});
