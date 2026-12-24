// A search held for the name card runs once after the card is answered and its results are shown, with no second
// search spent. The panel is the one that runs the retry. Invented names only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { IkSearchResponse } from '@arzi/core/api';
import type { CasePerson } from '@arzi/core/caseTypes';
import { matterOf, personOf } from '@arzi/core/caseFixtures';
import { withLeave, type PaperLeaves } from '@arzi/core/caseNameDecisions';
import { buildMaskMapFromParties, findUnmasked, maskDeep } from '@arzi/core/masking';
import { propositionFor } from '@arzi/core/checks';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { BuildOutgoing, ChecksCore, IkClient, OutgoingBody } from '../../contract';
import { buildOutgoing } from '../../drafting/outgoing';
import { useAuthorities } from '../../app/useAuthorities';
import type { NameGate } from '../../app/useNameQuestions';
import { AuthoritiesPanel } from './AuthoritiesPanel';

const AT = '2031-03-01T10:00:00.000Z';
const people: CasePerson[] = [personOf('p2', 'Mirel Tandakar')];
const visible = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const matter = matterOf({ docTypeId: 'petition', parties: [visible],
  caseLink: { root: 'c1', sourceDraftId: 'c1' }, caseRegister: { version: 1, state: 'in', links: [] } }) as MatterBodyV1;

const checksCore: ChecksCore = {
  citeOccurrences: () => [], propositionFor,
  identityFromMeta: () => ({ identity: 'found', differingFields: [] }),
  compareQuotation: () => ({ exact: true, firstDifferenceAt: null }),
  extractQuotations: () => [], parseSupportOutput: (raw) => raw as never,
  maskDeep, findUnmasked, buildMaskMapFromParties,
};
const build: BuildOutgoing = (op, request, map) => buildOutgoing(op, request, map);

const okHits = (): { ok: true; data: IkSearchResponse } => ({ ok: true, data: {
  attribution: { text: 'Source attribution', url: 'https://example.com/source' }, costMicroUsd: 1,
  permissions: { allowModelTransfer: true, allowSessionCache: true },
  hits: [{ docId: '1234', title: 'Quillfeather v. State', court: 'Test High Court', date: '2020-01-01', citation: null,
    snippet: 'about transfer' }],
} });

afterEach(cleanup);

describe('search after the name card', () => {
  it('runs once after the answer and shows the results', async () => {
    const search = vi.fn(async (_body: OutgoingBody<'search'>) => okHits());
    const ik = { search, meta: vi.fn(), doc: vi.fn(), fragment: vi.fn() } as unknown as IkClient;
    let leaves: PaperLeaves = {};
    let heldRetry: (() => void) | null = null;
    const gate: NameGate = {
      names: () => ({ choices: null, leaves }),
      ask: (open, retry) => {
        heldRetry = retry;
        // The card is answered Leave for the open words.
        for (const row of open) leaves = withLeave(leaves, row);
        return true;
      },
    };
    const Host = () => {
      const a = useAuthorities({
        matterId: 'm1', matter, ik, model: { call: vi.fn() } as never, build, core: checksCore,
        runChecksFn: vi.fn(async () => []) as never,
        cache: { get: () => undefined, set: () => undefined, clear: () => undefined } as never,
        now: () => AT, newId: () => 'id-1', editWith: () => undefined, people, nameGate: gate,
      });
      return (
        <AuthoritiesPanel entries={a.entries} attribution={a.attribution} registerHasParty
          onSearch={(q, p, c, r) => a.search(q, p, c, r)} searchHold={a.searchHold}
          onAddHit={a.addHit} onAddLink={a.addLink} onRemove={a.removeAuthority} onOpen={a.open} />
      );
    };
    render(<Host />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }), { target: { value: 'Tandakar transfer' } });
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(heldRetry).not.toBeNull());
    expect(search).not.toHaveBeenCalled();
    const again = heldRetry as unknown as () => void;
    again();
    await new Promise((r) => setTimeout(r, 100));
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('Quillfeather v. State')).toBeTruthy());
    expect(search).toHaveBeenCalledTimes(1);
    const sent = JSON.stringify((search.mock.calls[0] as unknown as [unknown] | undefined)?.[0]);
    expect(sent).toBe(JSON.stringify({ op: 'search', json: '{"query":"Tandakar transfer","page":0}' }));
  }, 15000);

  it('the panel passes its retry to the hook and treats the held answer as no error', async () => {
    const onSearch = vi.fn(async (_q: string, _p: number, _c?: string, retry?: () => void) => {
      if (retry !== undefined && onSearch.mock.calls.length === 1) {
        return { ok: false as const, status: 0, code: 'unmasked_name' as const, message: '', retryable: true };
      }
      return okHits();
    });
    render(<AuthoritiesPanel entries={[]} attribution={null} registerHasParty
      onSearch={onSearch} onAddHit={vi.fn(async () => {})} onAddLink={vi.fn(async () => ({ ok: true, message: '' }))}
      onRemove={vi.fn()} onOpen={vi.fn()} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }), { target: { value: 'transfer' } });
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(onSearch).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Remove party names from the search/)).toBeNull();
  });
});
