// A role button on the download checks ("Add a respondent", "Yes, respondent") opens the party sheet on Brief: the
// sheet stays open, the keyboard is in the name box of a new party, closing it with nothing typed drops the blank
// row and closing it after a name is typed keeps the row. Wide and narrow layouts, real checks page and real
// MatterWorkspace.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

// Stable functions and arrays, made once: a new one on every render would restart the workspace's effects.
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];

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

const mount = (over: Partial<MatterBodyV1>) => {
  const body = { ...emptyMatter(), ...over } as unknown as Record<string, unknown>;
  const s = fakeStore([record({ id: 'd1', title: 'Invented check repair draft', docType: 'petition' }, body)]);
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

const petitioner: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [],
  description: '' };
const otherPerson: Party = { id: 'p2', role: 'other_person', order: 2, name: 'Mirel Tandakar', aliases: [],
  description: '' };

const partyRows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.party-row')];

// Press a checks button with the keyboard on it, as the advocate does (a real click focuses it first).
const pressCheckButton = async (name: string): Promise<HTMLElement> => {
  fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
  await tick(20);
  // The shorter check screen folds the checks behind "More checks and settings": open the fold to reach a check's button.
  const fold = screen.queryByRole('button', { name: 'More checks and settings' });
  if (fold !== null && fold.getAttribute('aria-expanded') === 'false') fireEvent.click(fold);
  await tick(5);
  const button = screen.getByRole('button', { name });
  button.focus();
  expect(document.activeElement).toBe(button);
  fireEvent.click(button);
  await tick(20);
  return button;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each([['wide', true], ['narrow', false]] as const)(
  'MatterWorkspace %s: a check role button opens the party sheet and it stays open', (label, wide) => {
    it('Add a respondent opens the sheet with the keyboard in the name box and drops the blank row on close', async () => {
      const restore = atWidth(wide);
      try {
        mount({ parties: [petitioner] });
        await tick(20);
        await pressCheckButton('Add a respondent');
        expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveFocus();
        // The sheet is still there after the page has settled (the check panel it was opened from is hidden now).
        await tick(50);
        expect(screen.getByRole('dialog')).toBe(dialog);
        expect(partyRows()).toHaveLength(2);

        fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
        await tick(20);
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(partyRows()).toHaveLength(1);
        expect(partyRows()[0]?.textContent).toContain('Zorvan Quillfeather');
      } finally {
        restore();
      }
    });

    it('Add a respondent: a name typed in the sheet stays in the register when the sheet closes', async () => {
      const restore = atWidth(wide);
      try {
        mount({ parties: [petitioner] });
        await tick(20);
        await pressCheckButton('Add a respondent');
        const dialog = screen.getByRole('dialog');
        fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name' }), { target: { value: 'Mirel Tandakar' } });
        await tick(20);
        fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
        await tick(20);
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(partyRows()).toHaveLength(2);
        expect(partyRows()[1]?.textContent).toContain('Respondent 1');
        expect(partyRows()[1]?.textContent).toContain('Mirel Tandakar');
      } finally {
        restore();
      }
    });

    it('Yes, respondent stays open with the named Other person now the respondent', async () => {
      const restore = atWidth(wide);
      try {
        mount({ parties: [petitioner, otherPerson] });
        await tick(20);
        await pressCheckButton('Yes, respondent');
        expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
        const dialog = screen.getByRole('dialog');
        await tick(50);
        expect(screen.getByRole('dialog')).toBe(dialog);
        expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveValue('Mirel Tandakar');
        expect(within(dialog).getByRole('combobox', { name: 'Choose the role' })).toHaveValue('respondent');
        expect(partyRows()).toHaveLength(2);
        expect(partyRows()[1]?.textContent).toContain('Respondent 1');
      } finally {
        restore();
      }
    });
  },
);
