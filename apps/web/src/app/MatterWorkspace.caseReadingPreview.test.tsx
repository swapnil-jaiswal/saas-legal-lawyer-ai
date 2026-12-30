// The reading preview of a linked paper stays on screen while the advocate types elsewhere, and is still cleared
// when the register changes. Invented names only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Party } from '@arzi/core/matter';
import { caseRecordOf, matterOf, personOf } from '@arzi/core/caseFixtures';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, meOk, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import type { OpenCaseHost } from './caseHost/useCaseHost';

const PARTY: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'a teacher' };
const PAGE_TEXT = 'Notice to Zorvan Quillfeather was served at the house.';

afterEach(() => {
  cleanup();
});

describe('MatterWorkspace: the linked reading preview while typing elsewhere', () => {
  it('keeps the preview shown while the facts box is typed in', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v1/me')) {
        return new Response(JSON.stringify(meOk), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ error: { code: 'internal', message: 'generic' } }), { status: 500 });
    }) as unknown as typeof fetch;
    const body = { ...matterOf({ docTypeId: 'petition', parties: [PARTY], bareFacts: 'The notice was served.' }),
      caseLink: { root: 'c1', sourceDraftId: 'c1' },
      caseRegister: { version: 1 as const, state: 'in' as const, links: [] } } as unknown as Record<string, unknown>;
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented petition' }, body)]);
    const recordValue = caseRecordOf({ id: 'c1', people: [personOf('p2', 'Mirel Tandakar')] });
    const host: OpenCaseHost = {
      t: (key) => key,
      today: '2031-03-02', deviceId: 'dev-a', now: () => NOW, newId: () => 'id-1', caseId: 'c1',
      state: { record: recordValue, papers: [], lastSyncedAt: null, busy: false, error: null, change: async () => false },
      reload: vi.fn(), openPaper: vi.fn(),
      withStore: async () => { throw new Error('not used'); },
      readDrafts: async () => [], writeDraft: async () => false, filed: false,
    };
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
        caseHost={host}
      />,
    );
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Brief' })).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Summarise a document' }));
    const file = new File([PAGE_TEXT], 'notice.txt', { type: 'text/plain' });
    await userEvent.upload(screen.getByLabelText('Document to read'), file);
    await userEvent.click(await screen.findByRole('button', { name: 'See what will be sent' }));
    expect(screen.getByRole('region', { name: 'What will be sent' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'The notice was served on 2 March.' } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByRole('region', { name: 'What will be sent' })).toBeInTheDocument();
  }, 15000);
});
