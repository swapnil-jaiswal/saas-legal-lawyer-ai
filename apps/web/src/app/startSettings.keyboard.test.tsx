// Start page and Settings with the keyboard only (piece j12): Tab order follows the order on the screen, every
// control has an accessible name, the focused control is covered by the global focus-visible ring, and Escape closes
// each dialog and gives the focus back to the control that opened it. Invented data only.
import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';
import type { DraftRecord } from '@arzi/core/types';

const approvals = () => createApprovalStore({
  getItem: () => null, setItem: () => undefined, removeItem: () => undefined,
});

const renderApp = (rows: DraftRecord[] = []) => {
  const fake = fakeStore(rows);
  const sync = fakeStartSync();
  return render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvals()}
    />,
  );
};

/** The base selectors of the one focus-visible rule every screen shares, read from global.css. */
const focusRuleBases = (): string[] => {
  const css = fs.readFileSync(`${process.cwd()}/apps/web/src/app/global.css`, 'utf8');
  const start = css.indexOf('/* A visible ring for keyboard users');
  const end = css.indexOf('}', start);
  const rule = css.slice(start, end);
  return [...rule.matchAll(/([^\s,{}]+):focus-visible/g)].map((match) => match[1]!);
};

const hasVisibleFocusRule = (element: Element): boolean =>
  focusRuleBases().some((base) => {
    try {
      return element.matches(base);
    } catch {
      return false;
    }
  });

/** The accessible name of a control from its own label, its labels, or its words (the way the roles read it). */
const controlName = (element: Element): string => {
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy !== null) {
    const words = labelledBy.split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
      .trim();
    if (words !== '') return words;
  }
  const aria = element.getAttribute('aria-label')?.trim() ?? '';
  if (aria !== '') return aria;
  if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement
    || element instanceof HTMLTextAreaElement) {
    const labels = Array.from(element.labels ?? []).map((label) => label.textContent?.trim() ?? '').join(' ').trim();
    if (labels !== '') return labels;
  }
  return (element.textContent ?? '').trim();
};

const describeStop = (element: Element | null): string => {
  if (element === null) return '(none)';
  return `${element.tagName.toLowerCase()} "${controlName(element)}"`;
};

/** Presses Tab until the focused control is the one the predicate names; every stop is in the page's own order. */
const tabTo = async (user: ReturnType<typeof userEvent.setup>, predicate: (element: Element) => boolean,
  max = 200): Promise<HTMLElement> => {
  for (let step = 0; step < max; step += 1) {
    await user.tab();
    const active = document.activeElement;
    if (active !== null && predicate(active)) return active as HTMLElement;
  }
  throw new Error(`Tab never reached the control in ${max} stops; last was ${describeStop(document.activeElement)}`);
};

const byName = (name: string | RegExp) => (element: Element): boolean => {
  const actual = controlName(element);
  return typeof name === 'string' ? actual === name : name.test(actual);
};

const ORIGINAL_MEDIA = window.matchMedia;
const asPhone = (): void => {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('max-width'), media: query, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
    dispatchEvent: () => false,
  }) as unknown as MediaQueryList) as typeof window.matchMedia;
};

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  window.matchMedia = ORIGINAL_MEDIA;
});

describe('Start page by keyboard only', () => {
  it('walks the start page in the order it is drawn on a phone, names every control and shows its focus ring', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('button', { name: 'Start your first draft' });
    const signOut = screen.getByRole('button', { name: 'Sign out' });
    const start = screen.getByRole('button', { name: 'Start your first draft' });
    const sample = screen.getByRole('button', { name: 'Open a sample case' });
    const connect = await screen.findByRole('button', { name: 'Connect Google Drive' });
    const backUp = screen.getByRole('link', { name: 'Back up' });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const navButtons = within(nav).getAllByRole('button');
    const expected = [signOut, start, sample, connect, backUp, ...navButtons];

    const walked: Element[] = [];
    for (let step = 0; step < expected.length; step += 1) {
      await user.tab();
      const active = document.activeElement;
      expect(active).not.toBeNull();
      walked.push(active!);
      expect(controlName(active!)).not.toBe('');
      expect(hasVisibleFocusRule(active!)).toBe(true);
    }
    expect(walked).toEqual(expected);
    // The phone's bar stands at the foot of the screen, after the page's own controls in the code and on screen.
    expect(walked.indexOf(navButtons[0]!)).toBeGreaterThan(walked.indexOf(backUp));
  }, 30000);

  it('puts the navigation bar before the page on a wide screen, as it stands there', async () => {
    window.matchMedia = ((query: string) => ({
      matches: query.includes('min-width'), media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
    const user = userEvent.setup();
    renderApp();
    const start = await screen.findByRole('button', { name: 'Start your first draft' });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const navButtons = within(nav).getAllByRole('button');
    const walked: Element[] = [];
    for (let step = 0; step < 1 + navButtons.length + 1; step += 1) {
      await user.tab();
      if (document.activeElement !== null) walked.push(document.activeElement);
    }
    expect(walked[0]).toBe(screen.getByRole('button', { name: 'Sign out' }));
    expect(walked.slice(1, 1 + navButtons.length)).toEqual(navButtons);
    expect(walked[1 + navButtons.length]).toBe(start);
  }, 30000);

  it('closes the Dates sheet on Escape and gives the focus back to Change dates', async () => {
    const user = userEvent.setup();
    renderApp([record({ id: 'd1', title: 'Invented dated plea' }, {})]);
    const opener = await tabTo(user, byName('Change dates'));
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Dates: Invented dated plea' });
    expect(dialog).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(opener).toHaveFocus();
  }, 30000);

  it('closes the New draft dialog on Escape and gives the focus back to + New draft', async () => {
    const user = userEvent.setup();
    renderApp([record({ id: 'd1', title: 'Invented dated plea' }, {})]);
    await tabTo(user, byName('+ New draft'));
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'New draft' });
    expect(dialog).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const toggle = screen.getByRole('button', { name: '+ New draft' });
    expect(toggle).toHaveFocus();
  }, 30000);
});

describe('Settings by keyboard only', () => {
  const openSettings = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
    renderApp([record({ id: 'd1', title: 'Invented dated plea' }, {})]);
    await screen.findByRole('button', { name: '+ New draft' });
    const settings = await tabTo(user, (element) => element.tagName === 'BUTTON' && controlName(element) === 'Settings');
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Settings' });
    settings.blur();
  };

  it('walks Settings in the order it is drawn, names every control and shows its focus ring', async () => {
    const user = userEvent.setup();
    await openSettings(user);
    const seen: Element[] = [];
    for (let step = 0; step < 220; step += 1) {
      await user.tab();
      const active = document.activeElement;
      if (active === null || active === document.body) break;
      if (seen.includes(active)) break;
      seen.push(active);
      expect(controlName(active), `a control without a name at stop ${step}: ${describeStop(active)}`).not.toBe('');
      expect(hasVisibleFocusRule(active),
        `focus not visible at stop ${step}: ${describeStop(active)}`).toBe(true);
    }
    const summary = screen.getByText('Court formats (advanced)');
    expect(seen).toContain(summary);
    // The account, the sound key's fold and the settings cards are all in the walk.
    expect(seen.some((element) => controlName(element) === 'Typing in Hindi')).toBe(true);
    expect(seen.some((element) => controlName(element) === 'Add check')).toBe(true);
  }, 60000);

  it('closes the sound key sheet on Escape and gives the focus back to Sound key', async () => {
    asPhone();
    const user = userEvent.setup();
    await openSettings(user);
    const typing = await tabTo(user, byName('Typing in Hindi'));
    await user.keyboard('{Enter}');
    expect(typing).toHaveAttribute('aria-expanded', 'true');
    const options = await tabTo(user, byName('Typing options'));
    await user.keyboard('{Enter}');
    expect(options).toHaveAttribute('aria-expanded', 'true');
    const sound = await tabTo(user, byName('Sound key'));
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sound).toHaveFocus();
  }, 60000);
});
