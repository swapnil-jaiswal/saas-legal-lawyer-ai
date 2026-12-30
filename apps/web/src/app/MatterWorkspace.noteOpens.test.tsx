// A note on Check and download is pressed: the step of the Brief that holds the place opens, with the keyboard on the
// row itself. Invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

vi.setConfig({ testTimeout: 20000 });

const wideLists = new Map<string, MediaQueryList>();
const WIDE = ((query: string): MediaQueryList => {
  const seen = wideLists.get(query);
  if (seen !== undefined) return seen;
  const list = {
    matches: true, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  wideLists.set(query, list);
  return list;
}) as typeof window.matchMedia;
let ownMatchMedia: PropertyDescriptor | undefined;

let ownScroll: PropertyDescriptor | undefined;

let idn = 0;
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
const mount = (store: ReturnType<typeof fakeStore>['store']) => render(
  <MatterWorkspace draftId="d1" store={store} deviceId={DEVICE}
    templates={[DEFAULT_TEMPLATE]} relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'}
    accountKey="sub-0001" fetchImpl={noFetch} now={() => NOW} newId={() => `id-${++idn}`}
    onRelayCall={() => undefined} onClose={() => undefined} />,
);

beforeEach(() => {
  idn = 0;
  ownScroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, writable: true, value: () => {} });
  ownMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: WIDE });
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks();
  if (ownScroll === undefined) Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  else Object.defineProperty(Element.prototype, 'scrollIntoView', ownScroll);
  if (ownMatchMedia === undefined) Reflect.deleteProperty(window, 'matchMedia');
  else Object.defineProperty(window, 'matchMedia', ownMatchMedia);
});

const date = (id: string, iso: string, dateText: string) => ({ id, date: iso, dateText, event: 'A made-up event.',
  factIds: [], annexureId: null, quote: null, status: 'confirmed' as const });
const body = () => ({ ...emptyMatter(), caseDetails: { date: '30 April 2026' },
  impugnedOrder: { text: 'A made-up order.', date: '2026-05-20', authority: '', reference: '' },
  parties: [{ id: 'p-1', role: 'petitioner' as const, order: 1, name: 'Invented Person', aliases: [], description: '' }],
  chronology: [date('c-1', '2026-03-03', '3 March 2026'), date('c-2', '2026-05-09', '9 April 2026')] });

const openNote = async (place: RegExp, held: MatterBodyV1 = body()) => {
  const { store } = fakeStore([record({ id: 'd1', title: 'Invented petition' }, held)]);
  mount(store);
  await waitFor(() => expect(screen.queryByText('Opening draft…')).toBeNull(), { timeout: 10_000 });
  fireEvent.click(await screen.findByRole('tab', { name: 'Check and download' }, { timeout: 10_000 }));
  // The workspace keeps its notes open (notesStayOpen); no notes fold stands in front of a note's button.
  fireEvent.click((await screen.findAllByRole('button', { name: place }))[0]!);
};

describe('the button of a note before the download', () => {
  it.each([
    ['a row of the list of dates', /List of dates, row 2/, 'step-facts', 'chronology-written-c-2'],
    ['the order under challenge', /order under challenge/, 'step-order', 'impugned-order-text'],
  ])('opens the step and puts the keyboard on %s', async (_name, place, step, id) => {
    await openNote(place);
    await waitFor(() => expect(document.activeElement?.id).toBe(id));
    expect(document.getElementById(step)).not.toHaveAttribute('hidden');
    expect(document.activeElement?.closest('[hidden]')).toBeNull();
  });
  it('opens the party sheet, unfolds its details and puts the keyboard in the empty box', async () => {
    await openNote(/Part(y|ies).*row 1/i);
    expect(document.getElementById('step-parties')).not.toHaveAttribute('hidden');
    const box = await screen.findByRole('textbox', { name: 'Address' });
    await waitFor(() => expect(box).toHaveFocus());
    expect(box.closest('[hidden]')).toBeNull();
  });
  it('goes to the first row that waits for Confirm when the whole list is missing', async () => {
    const { chronology, ...rest } = body();
    await openNote(/^Edit List of dates/, { ...rest, chronology: chronology.map((one) => ({ ...one, status: 'proposed' as const, quote: 'A made-up quote.' })) });
    await waitFor(() => expect(document.activeElement?.id).toBe('chronology-written-c-1'));
  });
});
