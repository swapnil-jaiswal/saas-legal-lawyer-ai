// Stage 6 fixes in the workspace:
//   - a draft opened again (openNonce) goes back to the Overview step even when its workspace is still mounted;
//   - a step change made by a repair or a link runs inside the unsaved-edits guard, so "Keep editing" leaves the
//     step where it was.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

vi.mock('../features/export/ExportChecks', async (importOriginal) => {
  const real = await importOriginal<typeof import('../features/export/ExportChecks')>();
  const React = await import('react');
  const Fake = ({ onRepair }: { onRepair?(target: string, fold?: string): void }) =>
    React.createElement('div', null,
      ...['case', 'import', 'parties', 'facts'].map((fold) =>
        React.createElement('button', { key: fold, type: 'button', onClick: () => onRepair?.('entry', fold) },
          `repair ${fold}`)));
  return { ...real, ExportChecks: Fake };
});

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];
const factsSection = {
  sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'The order was passed on 3 March 2026.', factIds: [], basis: 'records' as const }] }],
};
const matter = (): MatterBodyV1 => ({ ...emptyMatter(), parties, sections: { facts: factsSection } });

// Stable functions, made once: a new one on every render would restart the workspace's effects.
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];

const wideLists = new Map<string, MediaQueryList>();
const WIDE_MATCH_MEDIA = ((query: string): MediaQueryList => {
  const seen = wideLists.get(query);
  if (seen !== undefined) return seen;
  const list = {
    matches: true,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  wideLists.set(query, list);
  return list;
}) as typeof window.matchMedia;

let restoreMatchMedia: (() => void) | null = null;
const atWide = (): void => {
  const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: WIDE_MATCH_MEDIA });
  restoreMatchMedia = () => {
    if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
    else Object.defineProperty(window, 'matchMedia', own);
  };
};

// One store for every render of the test: a fresh store would reload the draft like a close and reopen.
const store = fakeStore([record({ id: 'd1', title: 'Invented step writ' }, matter())]).store;

const view = (openNonce: number) => (
  <MatterWorkspace
    draftId="d1"
    store={store}
    deviceId={DEVICE}
    templates={templates}
    relayBaseUrl="https://relay.example.com"
    getIdToken={getIdToken}
    accountKey="sub-0001"
    fetchImpl={noFetch}
    now={now}
    newId={newId}
    onRelayCall={noRelayCall}
    onClose={() => undefined}
    openNonce={openNonce}
  />
);

const shownPanes = (): string[] =>
  [...document.querySelectorAll('.entry-steps__pane')].filter((el) => !(el as HTMLElement).hidden)
    .map((el) => el.id);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  restoreMatchMedia?.();
  restoreMatchMedia = null;
});

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe('MatterWorkspace: an explicit open resets the step to Overview', () => {
  it('returns a mounted draft from another step to Overview when openNonce changes', async () => {
    atWide();
    const { rerender } = render(view(0));
    await tick(20);
    expect(shownPanes()).toEqual(['step-overview']);
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    fireEvent.click(within(rail).getByRole('button', { name: /Parties/ }));
    await tick(20);
    expect(shownPanes()).toEqual(['step-parties']);

    // A fresh open from a list or Continue: the same mounted draft goes back to its Overview.
    rerender(view(1));
    await tick(20);
    expect(shownPanes()).toEqual(['step-overview']);

    // A plain redraw with the same nonce leaves the advocate's step alone.
    fireEvent.click(within(rail).getByRole('button', { name: /Parties/ }));
    await tick(20);
    rerender(view(1));
    await tick(20);
    expect(shownPanes()).toEqual(['step-parties']);
  });
});

describe('MatterWorkspace: a repair runs inside the unsaved-edits guard', () => {
  it('leaves the Brief step alone when the advocate picks Keep editing, and changes it on Discard', async () => {
    atWide();
    render(view(0));
    await tick(20);
    expect(shownPanes()).toEqual(['step-overview']);

    // Half-way through rewriting the one paragraph of Facts.
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await tick(20);
    fireEvent.click(screen.getByRole('button', { name: 'Edit sections' }));
    fireEvent.click(within(screen.getByRole('region', { name: 'Facts' })).getByRole('button', { name: 'Edit' }));
    const box = screen.getByLabelText('Paragraph text') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Half-typed words.' } });

    // A repair link to Facts: the guard asks first, and the hidden Brief step must not move while it asks.
    fireEvent.click(screen.getByRole('button', { name: 'repair facts', hidden: true }));
    const choice = screen.getByRole('group', { name: 'You have an unfinished edit.' });
    fireEvent.click(within(choice).getByRole('button', { name: 'Keep editing' }));
    await tick(20);
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');

    // Now leave Draft for Brief and discard: Brief must open on Overview, not on the repair's Facts.
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
    const again = screen.getByRole('group', { name: 'You have an unfinished edit.' });
    await act(async () => {
      fireEvent.click(within(again).getByRole('button', { name: 'Discard changes' }));
    });
    await tick(20);
    expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
    expect(shownPanes()).toEqual(['step-overview']);
  });
});
