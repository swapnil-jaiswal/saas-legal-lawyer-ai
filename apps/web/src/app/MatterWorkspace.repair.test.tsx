// Entry repairs (decision 18): a repair link that lands on Brief opens the step that holds the fix (case details,
// import, parties, facts) and puts the keyboard on it: the step heading on a wide screen, the opened fold and its
// first control on a phone. The checks list is stood in for by buttons that call the workspace's repair callback
// with each fold, so every fold is covered whatever the gate can block.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

vi.mock('../features/export/ExportChecks', async (importOriginal) => {
  const real = await importOriginal<typeof import('../features/export/ExportChecks')>();
  const React = await import('react');
  const Fake = ({ onRepair }: { onRepair?(target: string, fold?: string): void }) =>
    React.createElement('div', null,
      ...['case', 'import', 'parties', 'facts'].map((fold) =>
        React.createElement('button', { key: fold, type: 'button', onClick: () => onRepair?.('entry', fold) },
          `repair ${fold}`)),
      React.createElement('button', { type: 'button', onClick: () => onRepair?.('sections') }, 'repair sections'));
  return { ...real, ExportChecks: Fake };
});

// Stable functions and arrays, made once: a new one on every render would restart the workspace's effects.
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];

// The viewport of the test, fixed once per width: matchMedia answers every query with the same answer.
const mediaLists = new Map<string, MediaQueryList>();
const matchMediaFor = (matches: boolean): typeof window.matchMedia => ((query: string): MediaQueryList => {
  const seen = mediaLists.get(`${matches}:${query}`);
  if (seen !== undefined) return seen;
  const list = {
    matches,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  mediaLists.set(`${matches}:${query}`, list);
  return list;
}) as typeof window.matchMedia;

const atWidth = (matches: boolean): (() => void) => {
  const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: matchMediaFor(matches) });
  return () => {
    if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
    else Object.defineProperty(window, 'matchMedia', own);
  };
};

const mount = () => {
  const s = fakeStore([record({ id: 'd1', title: 'Invented repair draft', docType: 'petition' }, { ...emptyMatter() })]);
  render(
    <MatterWorkspace
      draftId="d1"
      store={s.store}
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
    />,
  );
};

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

// On a phone the step's id is the id of its fold body; the fold is the section that holds that body.
const foldOf = (step: string): HTMLElement => {
  const body = document.getElementById(`step-${step}`);
  const fold = body?.closest('section.fold');
  if (!(fold instanceof HTMLElement)) throw new Error(`step ${step} not found`);
  return fold;
};

const foldButtonOf = (step: string): HTMLElement => {
  const button = foldOf(step).querySelector('button.fold__button');
  if (!(button instanceof HTMLElement)) throw new Error(`fold button of ${step} not found`);
  return button;
};

/** Opens the checks fold of the shorter Check and download screen, which holds the stubbed repair buttons. */
const openChecks = (): void => {
  const stub = screen.getByRole('button', { name: 'repair case', hidden: true });
  const button = stub.closest('section.fold')?.querySelector('button.fold__button');
  if (!(button instanceof HTMLElement)) throw new Error('no checks fold');
  if (button.getAttribute('aria-expanded') === 'false') fireEvent.click(button);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('MatterWorkspace: an Entry repair opens the right step and focuses it', () => {
  // The old Entry folds are steps of Brief now; a fold name from the checks (case, import, parties, facts) maps to
  // the step that holds that fix. The wide layout shows a step rail and one pane at a time.
  const STEPS: readonly (readonly [string, string])[] = [
    ['case', 'court'],
    ['import', 'order'],
    ['parties', 'parties'],
    ['facts', 'facts'],
  ];

  for (const [fold, step] of STEPS) {
    it(`opens the ${fold} repair on its step and focuses the step heading`, async () => {
      const restore = atWidth(true);
      try {
        mount();
        await tick(20);
        fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
        await tick(20);
        openChecks();
        fireEvent.click(screen.getByRole('button', { name: `repair ${fold}` }));
        await tick(20);

        expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
        // One step pane is shown, and it is the step that holds the fix.
        const shown = [...document.querySelectorAll('.entry-steps__pane')].filter((el) => !(el as HTMLElement).hidden);
        expect(shown.map((el) => el.id)).toEqual([`step-${step}`]);
        const pane = document.getElementById(`step-${step}`) as HTMLElement;
        expect(pane.closest('[hidden]')).toBeNull();
        // A step change moves the keyboard to the new pane's heading (EntrySteps).
        const heading = document.getElementById(`step-${step}-heading`);
        expect(heading).not.toBeNull();
        expect(document.activeElement).toBe(heading);
      } finally {
        restore();
      }
    });
  }

  it('a repair to the step already shown still puts the keyboard back on its heading', async () => {
    const restore = atWidth(true);
    try {
      mount();
      await tick(20);
      fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
      await tick(20);
      openChecks();
      fireEvent.click(screen.getByRole('button', { name: 'repair facts' }));
      await tick(20);
      const heading = document.getElementById('step-facts-heading') as HTMLElement;
      expect(document.activeElement).toBe(heading);
      // Move the keyboard away, go back to the checks and ask for the same repair again: the step is unchanged.
      heading.blur();
      expect(document.activeElement).not.toBe(heading);
      fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
      await tick(20);
      openChecks();
      fireEvent.click(screen.getByRole('button', { name: 'repair facts' }));
      await tick(20);
      expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
      expect(document.activeElement).toBe(heading);
    } finally {
      restore();
    }
  });

  it('offers the quiet way back to the checks on the tab the repair opened', async () => {
    const restore = atWidth(true);
    try {
      mount();
      await tick(20);
      fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
      await tick(20);
      openChecks();
      fireEvent.click(screen.getByRole('button', { name: 'repair case' }));
      await tick(20);
      expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
      const back = screen.getByRole('button', { name: 'Return to checks' });
      expect(back.className).toContain('btn-quiet');
      fireEvent.click(back);
      await tick(20);
      expect(screen.getByRole('tab', { name: 'Check and download' }).getAttribute('aria-selected')).toBe('true');
      expect(screen.queryByRole('button', { name: 'Return to checks' })).toBeNull();
    } finally {
      restore();
    }
  });
});

describe('MatterWorkspace on a phone: an Entry repair opens the fold and focuses its first control', () => {
  const STEPS: readonly (readonly [string, string])[] = [
    ['case', 'court'],
    ['import', 'order'],
    ['parties', 'parties'],
    ['facts', 'facts'],
  ];

  for (const [fold, step] of STEPS) {
    it(`opens the ${fold} fold and focuses its first control`, async () => {
      const restore = atWidth(false);
      try {
        mount();
        await tick(20);
        expect(screen.getByRole('heading', { level: 2, name: /Check facts and dates/ })).toBeInTheDocument();
        // Every fold is open at first: close the one the repair will ask for.
        if (foldButtonOf(step).getAttribute('aria-expanded') === 'true') fireEvent.click(foldButtonOf(step));
        expect(foldButtonOf(step).getAttribute('aria-expanded')).toBe('false');

        fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
        await tick(20);
        openChecks();
        fireEvent.click(screen.getByRole('button', { name: `repair ${fold}` }));
        await tick(20);

        expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
        expect(foldButtonOf(step).getAttribute('aria-expanded')).toBe('true');
        const body = foldOf(step).querySelector('.fold__body');
        expect(body).not.toBeNull();
        expect(body).not.toHaveAttribute('hidden');
        expect((body as HTMLElement).closest('[hidden]')).toBeNull();
        const first = (body as HTMLElement).querySelector('input, select, textarea, button');
        expect(first).not.toBeNull();
        expect(document.activeElement).toBe(first);
      } finally {
        restore();
      }
    });
  }
});
