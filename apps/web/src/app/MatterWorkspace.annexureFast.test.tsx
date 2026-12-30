// Typing in the Brief and pressing "Add annexure" within 400 ms must number the new annexure past the one the freshly
// typed sentence names: nothing the list shows or saves comes from held words. Invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const now = (): string => NOW;
let made = 0;
const nextId = (): string => `id-${made += 1}`;
const oneToken = (): string => 'fake-id-token';
const fakeFetch = (): typeof fetch => (async () => new Response(JSON.stringify({ error: { code: 'internal',
  message: 'generic', retryable: false } }), { status: 500, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
const nothing = (): undefined => undefined;
const bodyOf = (rows: Map<string, DraftRecord>, id = 'd1') => rows.get(id)?.body as MatterBodyV1 | undefined;

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const mount = (store: ReturnType<typeof fakeStore>['store']) =>
  render(
    <MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={oneToken} accountKey="sub-0001"
      fetchImpl={fakeFetch()} now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />,
  );

const initial = (): MatterBodyV1 => ({
  ...emptyMatter(), bareFacts: 'A first line.',
  annexures: [{ id: 'a1', label: '', description: 'Order', date: null, attached: false, scanned: false }],
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('MatterWorkspace: a press within 400 ms of typing saves the same draft as a slow typist', () => {
  it('numbers the new annexure past the one the freshly typed sentence names', async () => {
    const fake = fakeStore([record({ id: 'd1' }, initial() as unknown as Record<string, unknown>)]);
    mount(fake.store);
    await tick(10);
    const box = screen.getByLabelText('Bare facts') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'A first line. See Annexure No. 2.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add annexure' }));
    await tick(2000);
    const saved = bodyOf(fake.rows);
    // 73dfa0d1: a completed blank label takes the next number no row carries, past removed numbers only; a number
    // only a sentence names is not reserved (the row completed may be the annexure that sentence names). The freshly
    // typed "Annexure No. 2" is read from the present draft, so the new row is numbered past it, 3.
    expect(saved?.annexures.map((annexure) => annexure.label)).toEqual(['Annexure No. 1', 'Annexure No. 3']);
    expect(saved?.bareFacts).toBe('A first line. See Annexure No. 2.');
    const panel = document.getElementById('panel-brief') as HTMLElement;
    expect(within(panel).getByText('Annexure No. 1')).toBeTruthy();
    expect(within(panel).getByText('Annexure No. 3')).toBeTruthy();
    expect(within(panel).queryByText('Annexure No. 4')).toBeNull();
  }, 20000);
});
