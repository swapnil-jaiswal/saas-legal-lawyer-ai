// The first-send step opens the drafting "What will be sent" preview, never the extraction sheet; only typed words
// with no fact brought back yet belong on the extraction sheet.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];

const withFacts = (): MatterBodyV1 => ({
  ...emptyMatter(),
  parties,
  bareFacts: 'The order was passed on 3 March 2026.',
  docTypeId: 'petition',
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: NOW }],
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('The first-send line step', () => {
  it('opens the drafting "What will be sent" preview, not the extraction sheet', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented send writ' }, withFacts())]);
    render(
      <MatterWorkspace
        draftId="d1"
        store={store}
        deviceId={DEVICE}
        templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com"
        getIdToken={() => 'fake-id-token'}
        accountKey="sub-0001"
        fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
        now={() => NOW}
        newId={() => 'id-1'}
        onRelayCall={() => undefined}
        onClose={() => undefined}
      />,
    );
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    expect(screen.getByRole('heading', { level: 1, name: 'Invented send writ' })).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Review before sending' });
    fireEvent.click(button);
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    expect(screen.queryByText('This is what will be sent')).toBeNull();
    expect(screen.getByText('What will be sent')).toBeInTheDocument();
  });
});
