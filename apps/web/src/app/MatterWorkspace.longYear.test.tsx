// A year typed with one digit too many in an annexure date.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const getIdToken = (): string => 'fake-id-token';
const noop = (): void => undefined;
let ids = 0;
const newId = (): string => `id-${++ids}`;
const now = (): string => NOW;
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];
const view = (store: ReturnType<typeof fakeStore>['store']) => (
  <MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={templates}
    relayBaseUrl="https://relay.example.com" getIdToken={getIdToken} accountKey="sub-0001" fetchImpl={noFetch}
    now={now} newId={newId} onRelayCall={noop} onClose={noop} />
);
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }); });
afterEach(() => { cleanup(); window.localStorage.clear(); vi.useRealTimers(); });
const tick = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

describe('a five-digit year in a date box', () => {
  it('leaves a draft that can still be opened', async () => {
    const body = { ...emptyMatter(), annexures: [{ id: 'a1', label: 'Annexure 1', description: 'Notice',
      date: null, attached: false, scanned: false }] };
    const fake = fakeStore([record({ id: 'd1', title: 'Invented writ' }, body as never)]);
    render(view(fake.store));
    await tick();
    const box = document.querySelector('input[type="date"][id$="-date"]') as HTMLInputElement;
    const li = screen.getAllByDisplayValue('Notice')[0]!.closest('li')!;
    const date = li.querySelector('input[type="date"]') as HTMLInputElement;
    expect(box).not.toBeNull();
    fireEvent.change(date, { target: { value: '20266-03-01' } });
    await tick(6000);
    const stored = fake.rows.get('d1')!.body;
    cleanup();
    render(view(fake.store));
    await tick();
    expect(screen.getAllByDisplayValue('Notice').length).toBeGreaterThan(0);
    const read = parseMatterBody(stored);
    expect(read.ok ? [] : read.errors).toEqual([]);
  });

  it('the same for a date in the list of dates', () => {
    const read = parseMatterBody({ ...emptyMatter(), chronology: [{ id: 'c1', date: '20266-03-01', dateText: '',
      event: 'x', factIds: [], annexureId: null, quote: null, status: 'proposed' }] });
    expect(read.ok ? [] : read.errors).toEqual([]);
  });
});
