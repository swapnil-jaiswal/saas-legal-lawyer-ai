// A letter typed in the Brief and any button of the Brief pressed within 400 ms saves the same draft as the same
// letter and the same button pressed after a pause. Invented data only.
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
  facts: [{ id: 'f1', text: 'The order was passed at Example Town.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: NOW }],
  chronology: [{ id: 'c1', date: '2025-03-03', dateText: '3 March 2025', event: 'Order passed',
    factIds: ['f1'], annexureId: null, quote: null, status: 'confirmed' }],
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('MatterWorkspace: a button of the Brief pressed within 400 ms of typing', () => {
  it('saves the same draft as a slow typist for every button on the Brief', async () => {
    const run = async (index: number, pause: number, labels: string[]): Promise<string> => {
      cleanup();
      made = 0;
      const fake = fakeStore([record({ id: 'd1' }, initial() as unknown as Record<string, unknown>)]);
      mount(fake.store);
      await tick(10);
      const box = screen.getByLabelText('Bare facts') as HTMLTextAreaElement;
      fireEvent.change(box, { target: { value: 'A first line and a letter' } });
      if (pause > 0) await tick(pause);
      const panel = document.getElementById('panel-brief') as HTMLElement;
      const buttons = within(panel).getAllByRole('button');
      if (labels.length === 0) for (const button of buttons) labels.push(button.textContent ?? button.getAttribute('aria-label') ?? '');
      fireEvent.click(buttons[index]!);
      await tick(3000);
      // A row's own id and its creation time are minted by the component and the clock at the press, not from the
      // draft's words: every other part of the saved draft must be the same.
      const saved = JSON.stringify(bodyOf(fake.rows) ?? null, (key, value: unknown) =>
        key === 'id' || key === 'createdAt' ? `<${key}>` : value);
      cleanup();
      return saved;
    };
    const labels: string[] = [];
    await run(0, 0, labels); // the first pass reads the buttons and names them in the report of a mismatch
    expect(labels.length).toBeGreaterThan(0);
    const mismatched: string[] = [];
    for (let index = 0; index < labels.length; index += 1) {
      const fast = await run(index, 0, labels);
      const slow = await run(index, 600, labels);
      if (fast !== slow) mismatched.push(`${index} ${labels[index] ?? ''}`.trim());
    }
    expect(mismatched).toEqual([]);
  }, 200000);
});
