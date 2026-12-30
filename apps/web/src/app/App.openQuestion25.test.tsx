// Review 25 on the real App with a stubbed workspace that uses the real unsaved-edits guard:
// - a second history move while the history question holds goes through the guard first: it never takes the same-stage
//   shortcut, never releases the held place, and the answer replays the question's own entry, checked by its position
//   in the trail as well as its address, since two entries of the same stage share an address (sol major 1);
// - a draft whose stage cannot be kept on this device (an imported id the key encoder refuses) still opens and moves
//   between stages (sol major 2);
// - a draft opened from the Drafts list resumes the stage kept for it, as Continue and Due do (review 27), and a
//   draft opened on Brief from another list never erases the stage kept for it (opus m1);
// - Forward onto the entry a closed phone sheet left, while the history question holds, is refused by the guard, and
//   the answer still reaches the held entry by position and address (review 27, sol major 1).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';
import { lastStageKey } from '../storage/lastStages';
import { isSheetEntry, pushSheetEntry, sheetBackPending } from './navHistory';

vi.mock('./MatterWorkspace', async () => {
  const React = await import('react');
  const unsaved = await import('./unsavedEdits');
  const entry = { save: () => true, discard: () => undefined };
  const Editor = () => {
    const [typed, setTyped] = React.useState(false);
    unsaved.useReportUnsaved('paragraph:facts:p7', typed ? entry : null, 'Facts, paragraph 7');
    return React.createElement('button', { type: 'button', onClick: () => setTyped(true) }, 'Type in paragraph 7');
  };
  type P = { draftId: string; unsavedGuardRef: React.RefObject<unknown>; onStage: (stage: string) => void;
    onClose: () => void };
  return {
    MatterWorkspace: (p: P) => {
      const { edits, guard, choice } = unsaved.useUnsavedGuard(p.unsavedGuardRef as never);
      return React.createElement('div', null,
        React.createElement('h1', { id: 'workspace-heading', tabIndex: -1 }, `Workspace ${p.draftId}`),
        React.createElement('button', { type: 'button', onClick: () => guard(() => p.onStage('draft')) }, 'Go to Draft'),
        React.createElement('button', { type: 'button', onClick: () => guard(() => p.onStage('authorities')) },
          'Go to Authorities'),
        React.createElement('button', { type: 'button', onClick: () => guard(p.onClose) }, 'Close the draft'),
        React.createElement(unsaved.UnsavedEditsContext.Provider, { value: edits }, React.createElement(Editor)),
        choice);
    },
  };
});

const approvalStore = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const FIRST_TITLE = 'Invented first draft';
const SECOND_TITLE = 'Invented second draft';
const workspaceProps = {
  templates: [DEFAULT_TEMPLATE],
  relayBaseUrl: 'https://relay.example.com',
  getIdToken: () => sessionA.idToken,
  fetchImpl: (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch,
};

const renderApp = (ids: [string, string] = ['d1', 'd2']) => {
  const fake = fakeStore([
    record({ id: ids[0], title: FIRST_TITLE, updatedAt: '2026-12-03T10:00:00.000Z' }, {}),
    record({ id: ids[1], title: SECOND_TITLE, updatedAt: '2026-12-01T10:00:00.000Z' }, {}),
  ]);
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvalStore()}
      workspace={workspaceProps}
    />,
  );
  return fake;
};

async function pop(action: () => void): Promise<void> {
  const fired = new Promise<void>((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
  });
  await act(async () => {
    action();
    await fired;
  });
}
const settle = async (ms = 40): Promise<void> => {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
};
// The position of the history entry the browser is on, as the app's history hook numbers its entries.
const position = (): unknown => (window.history.state as Record<string, unknown> | null)?.arziPos;

const CHOICE = 'You have an unfinished edit.';
const FIRST = 'Answer the open question first.';
const LINE = '[data-open-question-first]';
const nav = () => screen.getByRole('navigation', { name: 'Main' });
const workspaceOf = (id: string) => screen.queryByRole('heading', { level: 1, name: `Workspace ${id}`, hidden: true });
const rowButton = async (title: string) => screen.findByRole('button', { name: title });

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('a second history move while the history question holds (review 25, sol major 1)', () => {
  it('a jump to an older entry of the same stage is refused; Discard reaches the held entry by position', async () => {
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    // The trail: Brief, Authorities, Draft, Authorities. The two Authorities entries share an address.
    fireEvent.click(screen.getByRole('button', { name: 'Go to Authorities' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/authorities'));
    const olderAuthorities = position();
    fireEvent.click(screen.getByRole('button', { name: 'Go to Draft' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    const draftEntry = position();
    fireEvent.click(screen.getByRole('button', { name: 'Go to Authorities' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/authorities'));
    const shownEntry = position();
    expect(new Set([olderAuthorities, draftEntry, shownEntry]).size).toBe(3);
    const entries = window.history.length;
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));

    // Back asks to go to Draft: the question holds that move and the browser returns to the shown Authorities entry.
    await pop(() => window.history.back());
    await screen.findByRole('group', { name: CHOICE });
    await waitFor(() => expect(position()).toBe(shownEntry));
    await settle();

    // Two entries back, onto the older Authorities entry (the same stage as shown): refused through the guard, the
    // hold stays, and the browser returns to the shown entry, not merely to an entry with the same address.
    await pop(() => window.history.go(-2));
    await waitFor(() => expect(position()).toBe(shownEntry));
    await settle();
    expect(window.location.hash).toBe('#/draft/d1/authorities');
    expect(screen.getAllByRole('group', { name: CHOICE })).toHaveLength(1);
    expect(screen.getByText(FIRST, { selector: LINE })).toBeVisible();

    // Discard answers the first question: the browser lands on the Draft entry it held, by position and address.
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(position()).toBe(draftEntry));
    await settle();
    expect(window.location.hash).toBe('#/draft/d1/draft');
    expect(position()).toBe(draftEntry);
    expect(screen.queryByRole('group', { name: CHOICE })).toBeNull();
    // No entry was written: Forward still reaches the shown Authorities entry, Back the older one.
    expect(window.history.length).toBe(entries);
    await pop(() => window.history.forward());
    await waitFor(() => expect(position()).toBe(shownEntry));
    expect(window.location.hash).toBe('#/draft/d1/authorities');
    await settle();
    await pop(() => window.history.go(-2));
    await waitFor(() => expect(position()).toBe(olderAuthorities));
    expect(window.location.hash).toBe('#/draft/d1/authorities');
    expect(window.history.length).toBe(entries);
  });

  it('a second move to another draft while the question holds closes nothing and opens nothing', async () => {
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(SECOND_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d2/brief'));
    const secondEntry = position();
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Draft' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    const shownEntry = position();
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));

    await pop(() => window.history.back());
    await screen.findByRole('group', { name: CHOICE });
    await waitFor(() => expect(position()).toBe(shownEntry));
    await settle();

    // Back to the second draft's entry while the question is open: refused, the first draft stays open and held.
    await pop(() => window.history.go(-(Number(shownEntry) - Number(secondEntry))));
    await waitFor(() => expect(position()).toBe(shownEntry));
    await settle();
    expect(workspaceOf('d1')).not.toBeNull();
    expect(workspaceOf('d2')).toBeNull();
    expect(screen.getAllByRole('group', { name: CHOICE })).toHaveLength(1);

    // Keep editing: still on the first draft's Draft stage, on its own entry.
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await settle();
    expect(window.location.hash).toBe('#/draft/d1/draft');
    expect(position()).toBe(shownEntry);
    expect(workspaceOf('d2')).toBeNull();
  });
});

describe('a draft whose stage cannot be kept still opens (review 25, sol major 2)', () => {
  it('opens a record whose id holds a lone surrogate and moves between its stages', async () => {
    const odd = 'd\uD800x';
    renderApp([odd, 'd2']);
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(workspaceOf(odd)).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Go to Authorities' }));
    await settle();
    // Still on screen, nothing kept for it on this device, and the other drafts still open.
    expect(workspaceOf(odd)).not.toBeNull();
    expect(Object.keys(window.localStorage).filter((key) => key.startsWith('arzi.lastStage.'))).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Close the draft' }));
    fireEvent.click(await rowButton(SECOND_TITLE));
    await waitFor(() => expect(workspaceOf('d2')).not.toBeNull());
  });
});

describe('a draft opened from the Drafts list keeps its kept stage (review 25, opus m1; review 27)', () => {
  // The Drafts list resumes a draft on the stage it was left on, as Continue and Due do (review 27). The stage kept on
  // this device stays as it was, and Continue still resumes there.
  it('opens on the stage kept on this device and leaves it kept; Continue still resumes there', async () => {
    const key = lastStageKey(sessionA.sub, 'd1');
    window.localStorage.setItem(key, 'authorities');
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/authorities'));
    await settle();
    expect(workspaceOf('d1')).not.toBeNull();
    expect(window.localStorage.getItem(key)).toBe('authorities');
    fireEvent.click(screen.getByRole('button', { name: 'Close the draft' }));
    fireEvent.click(within(nav()).getByRole('button', { name: /^Dates due$/ }));
    const go = await screen.findByRole('button', { name: 'Continue · Authorities' });
    expect(go).toHaveAccessibleDescription(FIRST_TITLE);
    fireEvent.click(go);
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/authorities'));
  });

  it('reopening from Drafts in the same session resumes the stage; a stage chosen after it is kept', async () => {
    const key = lastStageKey(sessionA.sub, 'd1');
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Draft' }));
    await waitFor(() => expect(window.localStorage.getItem(key)).toBe('draft'));
    fireEvent.click(screen.getByRole('button', { name: 'Close the draft' }));
    fireEvent.click(await rowButton(SECOND_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d2/brief'));
    fireEvent.click(screen.getByRole('button', { name: 'Close the draft' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    await settle();
    expect(window.localStorage.getItem(key)).toBe('draft');
    // Continue, with the draft closed, names the kept stage in this session too.
    fireEvent.click(screen.getByRole('button', { name: 'Close the draft' }));
    fireEvent.click(within(nav()).getByRole('button', { name: /^Dates due$/ }));
    expect(await screen.findByRole('button', { name: 'Continue · Draft' })).toBeVisible();
    // A stage the advocate then picks is kept as before.
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Authorities' }));
    await waitFor(() => expect(window.localStorage.getItem(key)).toBe('authorities'));
  });

  it('pressing the row of the draft still open keeps the stage it is on', async () => {
    const key = lastStageKey(sessionA.sub, 'd1');
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Draft' }));
    await waitFor(() => expect(window.localStorage.getItem(key)).toBe('draft'));
    // The Drafts view in front, the draft still open behind it: its own row brings it back on Draft.
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    await settle();
    expect(workspaceOf('d1')).not.toBeNull();
    expect(window.localStorage.getItem(key)).toBe('draft');
  });

  it('a press the question kept from opening leaves no glance: the draft later opened on Brief keeps Brief', async () => {
    const key = lastStageKey(sessionA.sub, 'd2');
    window.localStorage.setItem(key, 'authorities');
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tracker' }));
    // The Tracker opens on Brief, a glance: the stage kept for the second draft stays.
    fireEvent.click(await rowButton(SECOND_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d2/brief'));
    const secondBrief = position();
    await settle();
    expect(window.localStorage.getItem(key)).toBe('authorities');
    fireEvent.click(screen.getByRole('button', { name: 'Close the draft' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Draft' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    const shownEntry = position();
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));
    // A Tracker press on the second draft asks first; Keep editing: the second draft never opened.
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(SECOND_TITLE));
    await screen.findByRole('group', { name: CHOICE });
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await settle();
    expect(workspaceOf('d2')).toBeNull();
    expect(window.localStorage.getItem(key)).toBe('authorities');
    // A deliberate move back to the second draft's Brief entry, answered with Discard: Brief is now its stage.
    const here = position();
    expect(Number(here)).toBeGreaterThanOrEqual(Number(shownEntry));
    await pop(() => window.history.go(Number(secondBrief) - Number(here)));
    await screen.findByRole('group', { name: CHOICE });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(workspaceOf('d2')).not.toBeNull());
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d2/brief'));
    expect(position()).toBe(secondBrief);
    // Brief is kept as no entry at all (storage/lastStages.ts): the older Authorities is gone.
    await waitFor(() => expect(window.localStorage.getItem(key)).toBeNull());
  });
});

describe('Forward onto a closed phone sheet entry while the history question holds (review 27, sol major 1)', () => {
  afterEach(async () => {
    await waitFor(() => expect(sheetBackPending()).toBe(false));
  });

  it('is refused by the guard, and Discard still lands on the original Brief entry by position and address', async () => {
    renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav()).getByRole('button', { name: 'Drafts' }));
    fireEvent.click(await rowButton(FIRST_TITLE));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    const briefEntry = position();
    fireEvent.click(screen.getByRole('button', { name: 'Go to Draft' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    const draftEntry = position();
    expect(draftEntry).not.toBe(briefEntry);

    // A phone sheet opens on Draft (its own entry, same address and position) and closes by its button: the browser
    // steps back over that entry, which stays in the trail after Draft.
    let release: () => void = () => undefined;
    act(() => { release = pushSheetEntry(() => undefined); });
    expect(isSheetEntry(window.history.state)).toBe(true);
    const entries = window.history.length;
    act(() => { release(); });
    await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(false));
    await waitFor(() => expect(sheetBackPending()).toBe(false));
    expect(window.location.hash).toBe('#/draft/d1/draft');
    expect(position()).toBe(draftEntry);
    fireEvent.click(screen.getByRole('button', { name: 'Type in paragraph 7' }));

    // Back asks to go to Brief: the question holds that move and the browser returns to the Draft entry.
    await pop(() => window.history.back());
    await screen.findByRole('group', { name: CHOICE });
    await waitFor(() => expect(position()).toBe(draftEntry));
    await settle();
    expect(isSheetEntry(window.history.state)).toBe(false);
    expect(screen.queryByText(FIRST, { selector: LINE })).toBeNull();

    // Forward onto the closed sheet's entry (Draft's address and position): the guard sees it and refuses it.
    await pop(() => window.history.forward());
    await settle();
    expect(isSheetEntry(window.history.state)).toBe(true);
    expect(window.location.hash).toBe('#/draft/d1/draft');
    expect(screen.getAllByRole('group', { name: CHOICE })).toHaveLength(1);
    expect(screen.getByText(FIRST, { selector: LINE })).toBeVisible();

    // Discard answers the first question: the browser lands on the original Brief entry, by position and address.
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(position()).toBe(briefEntry));
    await settle();
    expect(window.location.hash).toBe('#/draft/d1/brief');
    expect(position()).toBe(briefEntry);
    expect(isSheetEntry(window.history.state)).toBe(false);
    expect(screen.queryByRole('group', { name: CHOICE })).toBeNull();
    expect(workspaceOf('d1')).not.toBeNull();
    // No entry was written: Forward still reaches Draft and then the sheet's entry.
    expect(window.history.length).toBe(entries);
    await pop(() => window.history.forward());
    await waitFor(() => expect(position()).toBe(draftEntry));
    expect(window.location.hash).toBe('#/draft/d1/draft');
  });
});