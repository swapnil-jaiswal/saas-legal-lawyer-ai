// An open substitution draft: its question is on the Questions step, the yes answer is saved with the matter, and
// the Document tab takes the title variant the answer selects.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { translate } from '@arzi/core/i18n';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const SUBSTITUTION = 'substitution_application';
const VARIANT = 'Application for substitution and for setting aside abatement';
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

let idn = 0;
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
const mount = (store: ReturnType<typeof fakeStore>['store']) => render(
  <MatterWorkspace draftId="d1" store={store} deviceId={DEVICE}
    templates={[DEFAULT_TEMPLATE]} relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'}
    accountKey="sub-0001" fetchImpl={noFetch} now={() => NOW} newId={() => `id-${++idn}`}
    onRelayCall={() => undefined} onClose={() => undefined} />,
);

const tick = async (ms = 20) => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); }); };

beforeEach(() => {
  idn = 0;
  ownMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: WIDE });
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks();
  if (ownMatchMedia === undefined) Reflect.deleteProperty(window, 'matchMedia');
  else Object.defineProperty(window, 'matchMedia', ownMatchMedia);
});

describe('document type questions in the workspace', () => {
  it('counts one question asked for two sections once, as the panel shows it', async () => {
    const ask = (id: string, sectionId: 'facts' | 'grounds', text: string) => ({ id, origin: 'model' as const, sectionId, text,
      factKey: null, status: 'open' as const, answer: null, createdAt: NOW, answeredAt: null });
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented petition' }, { ...emptyMatter(), questions: [
      ask('q1', 'facts', 'When was the notice served?'), ask('q2', 'grounds', 'When was the notice served?'),
      ask('q3', 'facts', 'Who signed the order?')] } as never)]);
    mount(store);
    await waitFor(() => expect(screen.queryByText('Opening draft…')).toBeNull());
    fireEvent.click(await screen.findByRole('tab', { name: 'Draft' }));
    await waitFor(() => expect(document.querySelector('.questions-in-draft__head')?.textContent).toMatch(/\b2\b/));
  });

  it('shows the yes/no question, saves the answer and changes the Document tab title', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented substitution', docType: SUBSTITUTION }, { ...emptyMatter() })]);
    mount(store);
    await waitFor(() => expect(screen.queryByText('Opening draft…')).toBeNull());

    const stepButton = await screen.findByRole('button', { name: /Questions about the case/ }, { timeout: 10_000 });
    fireEvent.click(stepButton);
    const labels = await screen.findAllByText('Is setting aside of abatement also sought?');
    const question = labels.find((node) => node.closest('fieldset') !== null)!;
    const field = question.closest('fieldset') as HTMLElement;
    fireEvent.click(within(field).getByRole('radio', { name: 'Yes' }));
    await tick(50);
    fireEvent.blur(screen.getAllByRole('tab')[0]!);
    await tick(300);
    await waitFor(() => expect((rows.get('d1')?.body as Record<string, unknown>).docAnswers)
      .toEqual({ setting_aside_abatement: true }), { timeout: 5000 });

    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await tick(20);
    const editSections = screen.queryByRole('button', { name: 'Edit sections' });
    if (editSections !== null) fireEvent.click(editSections);
    const documents = screen.getByRole('tablist', { name: 'Document' });
    expect(await within(documents).findByRole('tab', { name: VARIANT })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Substitution application' })).toBeNull();
    // The stored record was the one the workspace really wrote, not only a map the test read.
    const stored = await store.get('d1');
    expect(stored).toBeTruthy();
    expect((stored?.body as Record<string, unknown>).docAnswers)
      .toEqual({ setting_aside_abatement: true });

    // Every title surface follows the variant: the draft header and the export tab's Document type line too.
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(20);
    const exportPanel = document.getElementById('panel-check') as HTMLElement;
    expect(await within(exportPanel).findByText(VARIANT)).toBeTruthy();
    expect(within(exportPanel).getByText(/^Document type:/).textContent).toContain(VARIANT);
    expect(screen.getAllByText(VARIANT).length).toBeGreaterThanOrEqual(2);
  });

  it('opens an older draft without the answers field unchanged and shows the plain title', async () => {
    const body = { ...emptyMatter() };
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented older', docType: SUBSTITUTION }, body)]);
    mount(store);
    await waitFor(() => expect(screen.queryByText('Opening draft…')).toBeNull());
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await tick(20);
    const editSections = await screen.findByRole('button', { name: 'Edit sections' });
    fireEvent.click(editSections);
    const documents = screen.getByRole('tablist', { name: 'Document' });
    expect(await within(documents).findByRole('tab', { name: 'Substitution application' })).toBeTruthy();

    // An unrelated edit and a flush save the draft: the old body must not gain an empty docAnswers map.
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
    fireEvent.change(await screen.findByLabelText('Bare facts'), { target: { value: 'Invented typed facts.' } });
    fireEvent.blur(screen.getAllByRole('tab')[0]!);
    await tick(300);
    let storedBody: Record<string, unknown> | undefined;
    await waitFor(async () => {
      const saved = await store.get('d1');
      storedBody = saved?.body as Record<string, unknown> | undefined;
      expect(storedBody?.bareFacts).toBe('Invented typed facts.');
    }, { timeout: 5000 });
    expect(storedBody).toBeTruthy();
    expect(Object.hasOwn(storedBody!, 'docAnswers')).toBe(false);
    for (const [key, value] of Object.entries(body)) {
      if (key === 'bareFacts') continue;
      expect(storedBody![key]).toEqual(value);
    }
  });

  it('asks an interview topic in the words of the paper', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented counter', docType: 'counter_affidavit' }, { ...emptyMatter() })]);
    mount(store);
    fireEvent.click(await screen.findByRole('button', { name: /Questions about the case/ }, { timeout: 10_000 }));
    const asked = translate('en', 'doctype.question.counter_affidavit.deponent_authority');
    fireEvent.click(await screen.findByRole('button', { name: translate('en', 'interview.topic.deponent_authority') }));
    expect(await screen.findByRole('textbox', { name: asked })).toBeInTheDocument();
  });
});
