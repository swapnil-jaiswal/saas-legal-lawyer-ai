// The exact steps of F2: a document read in the real workspace, and another device adds a party to the stored draft
// before Confirm. Nothing is posted to /v1/reading; the fresh preview opens in the workspace's own words.
// Invented names only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, meOk, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const PARTY_A: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'a teacher' };
const PARTY_B: Party = { id: 'p2', role: 'respondent', order: 2, name: 'Tavrin Zentapur', aliases: [], description: 'a neighbour' };
const PAGE_TEXT = 'Notice to Tavrin Zentapur was served at the house.';
const REGISTER_MOVED = 'Nothing was sent. Names or hidden words were changed on another device, or this draft could not be read. Check the preview and send again.';

afterEach(() => {
  cleanup();
});

describe('MatterWorkspace: the stored register changed before a reading was confirmed', () => {
  it('sends nothing and opens the fresh preview with the new name masked', async () => {
    const readingPosts: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/v1/me')) {
        return new Response(JSON.stringify(meOk), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.endsWith('/v1/reading')) {
        readingPosts.push(typeof init?.body === 'string' ? init.body : '');
        return new Response(JSON.stringify({ error: { code: 'internal', message: 'unexpected' } }), { status: 500 });
      }
      return new Response(JSON.stringify({ error: { code: 'internal', message: 'generic' } }), { status: 500 });
    }) as unknown as typeof fetch;

    const body = { ...emptyMatter(), parties: [PARTY_A], bareFacts: 'The notice was served.' } as unknown as Record<string, unknown>;
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented petition' }, body)]);
    let idn = 0;
    render(
      <MatterWorkspace
        draftId="d1"
        store={store}
        deviceId={DEVICE}
        templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com"
        getIdToken={() => 'fake-id-token'}
        accountKey="sub-0001"
        fetchImpl={fetchImpl}
        now={() => NOW}
        newId={() => `id-${++idn}`}
        onRelayCall={() => undefined}
        onClose={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Brief' })).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Summarise a document' }));
    const file = new File([PAGE_TEXT], 'notice.txt', { type: 'text/plain' });
    await userEvent.upload(screen.getByLabelText('Document to read'), file);
    await userEvent.click(await screen.findByRole('button', { name: 'See what will be sent' }));
    expect(screen.getByRole('button', { name: 'Confirm and send' })).toBeEnabled();

    // Another device stores the second party in the draft record; this tab gets no sync notice.
    const other = record({ id: 'd1', versions: { [DEVICE]: 2 }, revision: 2,
      updatedAt: '2026-12-12T11:00:00.000Z' },
    { ...body, parties: [PARTY_A, PARTY_B] });
    rows.set('d1', other);

    await userEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
    await waitFor(() => expect(screen.getByText(REGISTER_MOVED)).toBeInTheDocument());
    expect(readingPosts).toHaveLength(0);
    // The fresh preview is shown with the newly registered name masked, never as typed.
    const preview = await screen.findByRole('region', { name: 'What will be sent' });
    expect(preview.textContent).toContain('[[PARTY_2]]');
    expect(preview.textContent).not.toContain('Tavrin');
  }, 15000);
});
