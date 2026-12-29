// "Move it up to its place" beside the note on a row of the list of dates that stands below a later date. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

vi.setConfig({ testTimeout: 20000 });

let ownScroll: PropertyDescriptor | undefined;
let idn = 0;
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;

const WIDE = ((query: string) => ({ matches: true, media: query, onchange: null, addListener: () => {},
  removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })) as
  unknown as typeof window.matchMedia;

beforeEach(() => {
  vi.stubGlobal('matchMedia', WIDE);
  idn = 0;
  ownScroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, writable: true, value: () => {} });
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  if (ownScroll === undefined) Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  else Object.defineProperty(Element.prototype, 'scrollIntoView', ownScroll);
});

const date = (id: string, iso: string, dateText: string) => ({ id, date: iso, dateText, event: `Event ${id}.`,
  factIds: [], annexureId: null, quote: null, status: 'confirmed' as const });

describe('a row of the list of dates that is earlier than the row above it', () => {
  it('moves up on one press, from the keyboard, and the keyboard stays on the line that says so', async () => {
    const body = { ...emptyMatter(), caseDetails: { date: '30 April 2026' },
      parties: [{ id: 'p-1', role: 'petitioner' as const, order: 1, name: 'Invented Person', aliases: [], description: '' }],
      chronology: [date('c-1', '2026-03-03', '3 March 2026'), date('c-2', '2026-04-09', '9 April 2026'),
        date('c-3', '2025-01-05', '5 January 2025')] };
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented petition' }, body)]);
    render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      fetchImpl={noFetch} now={() => NOW} newId={() => `id-${++idn}`} onRelayCall={() => undefined}
      onClose={() => undefined} />);
    await waitFor(() => expect(screen.queryByText('Opening draft…')).toBeNull(), { timeout: 10_000 });
    fireEvent.click(await screen.findByRole('tab', { name: 'Check and download' }, { timeout: 10_000 }));
    // The notes of the shorter screen are folded behind their count: open the fold before pressing the note's button.
    const fold = await screen.findByRole('button', { name: /^\d+ notes?$/ }, { timeout: 10_000 });
    if (fold.getAttribute('aria-expanded') === 'false') fireEvent.click(fold);
    const button = (await screen.findAllByRole('button', { name: 'Move it up to its place' }, { timeout: 10_000 }))[0]!;
    button.focus();
    fireEvent.click(button, { detail: 0 });
    fireEvent.click(button, { detail: 0 });
    const line = await screen.findByText('The row was moved up. It is now row 1 of the list of dates.');
    await waitFor(() => expect(document.activeElement).toBe(line));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Move it up to its place' })).toBeNull());
  });
});
