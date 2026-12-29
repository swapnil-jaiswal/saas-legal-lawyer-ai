// A hidden stage is not drawn again while it stays hidden, and is right and keeps its open box when shown again.
// Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type * as PS from '../features/sections/PaperSheet';
import type * as SS from '../features/sections/SectionsScreen';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const { drawn } = vi.hoisted(() => ({ drawn: { paper: 0, sections: 0 } }));
vi.mock('../features/sections/PaperSheet', async (original) => {
  const real = await original<typeof PS>();
  const PaperSheet: typeof real.PaperSheet = (props) => { drawn.paper += 1; return real.PaperSheet(props); };
  return { ...real, PaperSheet };
});
vi.mock('../features/sections/SectionsScreen', async (original) => {
  const real = await original<typeof SS>();
  const SectionsScreen: typeof real.SectionsScreen = (props) => { drawn.sections += 1; return real.SectionsScreen(props); };
  return { ...real, SectionsScreen };
});

const now = (): string => NOW;
let made = 0;
const nextId = (): string => `id-${made += 1}`;
const oneToken = (): string => 'fake-id-token';
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;
const nothing = (): undefined => undefined;

const WIDE_MATCH_MEDIA = ((query: string): MediaQueryList => ({
  matches: true, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
} as unknown as MediaQueryList)) as typeof window.matchMedia;
const atWide = (): void => {
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: WIDE_MATCH_MEDIA });
};

const body = (): MatterBodyV1 => ({
  ...emptyMatter(), bareFacts: 'A first line.',
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2025.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: NOW }],
  sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1', text: 'Facts first paragraph.', factIds: ['f1'], basis: null }] }] } },
});

afterEach(cleanup);

describe('MatterWorkspace: a hidden stage', () => {
  it('is not drawn again while hidden, is right when shown, and keeps its open box', async () => {
    atWide();
    const fake = fakeStore([record({ id: 'd1', title: 'Invented petition' }, body() as unknown as Record<string, unknown>)]);
    render(
      <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={oneToken} accountKey="sub-0001"
        fetchImpl={noRequest} now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />,
    );
    const box = await screen.findByLabelText('Bare facts');
    await waitFor(() => expect(drawn.paper).toBeGreaterThan(0));
    // On Brief, typing a letter draws neither the hidden paper nor the hidden cards.
    drawn.paper = 0; drawn.sections = 0;
    fireEvent.change(box, { target: { value: 'A first line and a letter' } });
    expect(drawn.paper).toBe(0);
    expect(drawn.sections).toBe(0);
    // Shown, the stage draws at once with the draft as it stands, and its open editor is there.
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    expect(drawn.paper).toBeGreaterThan(0);
    expect(screen.getAllByText('Facts first paragraph.').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: /^Edit paragraph/ })[0]!);
    const editor = screen.getAllByLabelText('Paragraph text')[0] as HTMLTextAreaElement;
    expect(editor.value).toBe('Facts first paragraph.');
    // Back on Brief, a letter leaves the hidden paper and cards alone; returning keeps the editor open.
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
    drawn.paper = 0; drawn.sections = 0;
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'A first line, another letter' } });
    expect(drawn.paper).toBe(0);
    expect(drawn.sections).toBe(0);
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    expect((screen.getAllByLabelText('Paragraph text')[0] as HTMLTextAreaElement).value).toBe('Facts first paragraph.');
  }, 20000);
});
