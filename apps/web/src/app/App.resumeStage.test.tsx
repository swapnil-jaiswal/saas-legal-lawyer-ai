// Follow-up after the phone round, changed on purpose in review 20 (blocker): the stage a draft was last on is kept
// on this device only, in local storage under the account and the draft id, never in the draft's synced meta. After a
// reload the Continue card and a Due row open the draft at that stage, not on Overview. A stage change writes nothing
// to the draft store, moves no version count and asks the sync for nothing. Old drafts, and any stored value that is
// not one of the four stage ids, open at Brief.
// Runs the real App; only the store, Drive, sign-in and the clock are fakes (appFakes.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB, settle } from './appFakes';
import { lastStageKey } from '../storage/lastStages';

const TITLE = 'Invented bail plea';

const approvals = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const renderApp = (fake: ReturnType<typeof fakeStore>, sync = fakeStartSync()) => {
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
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: fakeFetch,
      }}
    />,
  );
};

const nav = async () => screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
const goTo = async (label: string): Promise<void> => {
  await userEvent.click(within(await nav()).getByRole('button', { name: label }));
};
const selectedStage = (): string | null =>
  document.querySelector('.stage-stepper [role="tab"][aria-selected="true"]')?.textContent ?? null;

let scrollTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  scrollTo.mockRestore();
  localStorage.clear();
});

const STAGE_KEY = lastStageKey(sessionA.sub, 'd1');

describe('a draft resumes at the stage it was last on, kept on this device', () => {
  it('a stage change writes nothing to the draft store, bumps no version and asks no sync', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE, updatedAt: '2026-12-02T10:00:00.000Z' }, {})]);
    const sync = fakeStartSync();
    renderApp(fake, sync);
    await screen.findByRole('heading', { name: 'Dates due' });
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    const before = structuredClone(fake.rows.get('d1')?.meta);
    fake.store.put.mockClear();
    fake.store.replaceIf.mockClear();
    const session = sync.last().session;
    session.noteLocalChange.mockClear();
    session.syncNow.mockClear();

    await userEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    expect(selectedStage()).toBe('Draft');
    await userEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    expect(selectedStage()).toBe('Check and download');
    await waitFor(() => expect(localStorage.getItem(STAGE_KEY)).toBe('check'));

    // The draft itself is untouched: no write, the same versions and revision, no field for the stage.
    expect(fake.store.put).not.toHaveBeenCalled();
    expect(fake.store.replaceIf).not.toHaveBeenCalled();
    const after = fake.rows.get('d1')?.meta;
    expect(after).toEqual(before);
    expect(after?.versions).toEqual(before?.versions);
    expect(after?.revision).toBe(before?.revision);
    expect(Object.keys(after ?? {})).not.toContain('lastStage');
    // Nothing for the sync to upload.
    expect(session.noteLocalChange).not.toHaveBeenCalled();
    expect(session.syncNow).not.toHaveBeenCalled();
  });

  it('Continue opens the draft at the stage kept on this device after a reload', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE, updatedAt: '2026-12-02T10:00:00.000Z' }, {})]);
    const first = renderApp(fake);
    await screen.findByRole('heading', { name: 'Dates due' });
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    await userEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    expect(selectedStage()).toBe('Draft');
    await waitFor(() => expect(localStorage.getItem(STAGE_KEY)).toBe('draft'));
    expect(fake.store.replaceIf).not.toHaveBeenCalled();
    first.unmount();

    // A reload: a fresh App on the same store, opened at the root so it starts on Due, not from the old address.
    window.history.replaceState(null, '', '/');
    renderApp(fake);
    await screen.findByRole('heading', { name: 'Dates due' });
    const go = await screen.findByRole('button', { name: 'Continue · Draft' });
    expect(go).toBeVisible();
    // The card names the draft it opens.
    expect(go).toHaveAccessibleDescription(TITLE);
    await userEvent.click(go);
    await waitFor(() => expect(document.getElementById('workspace-heading')).toBeVisible());
    expect(selectedStage()).toBe('Draft');
  });

  it('opens the draft at its kept stage from its Due row after a reload', async () => {
    localStorage.setItem(STAGE_KEY, 'authorities');
    const fake = fakeStore([record({ id: 'd1', title: TITLE, updatedAt: '2026-12-02T10:00:00.000Z' }, {})]);
    renderApp(fake);
    await screen.findByRole('heading', { name: 'Dates due' });
    expect(await screen.findByRole('button', { name: 'Continue · Authorities' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: TITLE }));
    await waitFor(() => expect(document.getElementById('workspace-heading')).toBeVisible());
    expect(selectedStage()).toBe('Authorities');
  });

  it('opens old drafts with no kept stage at Brief, from Continue and from the Due row, as before', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE, updatedAt: '2026-12-02T10:00:00.000Z' }, {})]);
    renderApp(fake);
    await screen.findByRole('heading', { name: 'Dates due' });
    expect(await screen.findByRole('button', { name: 'Continue · Brief' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    expect(selectedStage()).toBe('Brief');
    // Opening an old draft never writes the draft.
    expect(fake.store.replaceIf).not.toHaveBeenCalled();
    expect(fake.store.put).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Back to Dates due' }));
    await screen.findByRole('heading', { name: 'Dates due' });
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    expect(selectedStage()).toBe('Brief');
  });

  it('opens at Brief for a kept value that is not one of the four stage ids', async () => {
    for (const bad of ['sections', 'export', 'constructor', 'toString', 'Draft']) {
      localStorage.setItem(STAGE_KEY, bad);
      const fake = fakeStore([record({ id: 'd1', title: TITLE, updatedAt: '2026-12-02T10:00:00.000Z' }, {})]);
      const view = renderApp(fake);
      await screen.findByRole('heading', { name: 'Dates due' });
      expect(await screen.findByRole('button', { name: 'Continue · Brief' })).toBeVisible();
      await userEvent.click(screen.getByRole('button', { name: TITLE }));
      await screen.findByLabelText('Bare facts');
      expect(selectedStage()).toBe('Brief');
      view.unmount();
      window.history.replaceState(null, '', '/');
    }
  });

  it('ignores a stage an older build left in the saved meta', async () => {
    const old = record({ id: 'd1', title: TITLE, updatedAt: '2026-12-02T10:00:00.000Z' }, {});
    const fake = fakeStore([{ ...old, meta: { ...old.meta, lastStage: 'check' } as typeof old.meta }]);
    renderApp(fake);
    await screen.findByRole('heading', { name: 'Dates due' });
    expect(await screen.findByRole('button', { name: 'Continue · Brief' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    expect(selectedStage()).toBe('Brief');
  });

  it('keeps a stage chosen from the stage strip of a draft opened from the Drafts list', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE, updatedAt: '2026-12-02T10:00:00.000Z' }, {})]);
    renderApp(fake);
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    await userEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await waitFor(() => expect(localStorage.getItem(STAGE_KEY)).toBe('check'));
    expect(fake.store.replaceIf).not.toHaveBeenCalled();
  });
});

// Review 23 (major 4): the stage is kept only for the account and store generation that own the open workspace. A
// switch to another account whose store holds a draft with the same id never writes the old draft's stage under the
// new account's key.
describe('the kept stage belongs to the account that opened the draft', () => {
  it('an account switch with the same draft id leaves the new account\'s kept stage as it was', async () => {
    const storeA = fakeStore([record({ id: 'd1', title: TITLE, updatedAt: '2026-12-02T10:00:00.000Z' }, {})]);
    const storeB = fakeStore([record({ id: 'd1', title: 'Invented B plea', updatedAt: '2026-12-02T10:00:00.000Z' }, {})]);
    const keyB = lastStageKey(sessionB.sub, 'd1');
    localStorage.setItem(keyB, 'authorities');
    const { auth, emit } = fakeAuth(sessionA);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');
    try {
      render(
        <App
          auth={auth}
          relay={fakeRelay({ ok: true, data: meOk })}
          openStore={async (key: string) => (key === sessionB.sub ? storeB.store : storeA.store)}
          deviceIdFor={() => DEVICE}
          startSync={fakeStartSync().startSync}
          clientId="test-client-id"
          today={() => '2026-12-12'}
          now={() => NOW}
          newId={() => 'new-1'}
          approval={approvals()}
          workspace={{
            templates: [DEFAULT_TEMPLATE],
            relayBaseUrl: 'https://relay.example.com',
            getIdToken: () => auth.current()?.idToken ?? null,
            fetchImpl: fakeFetch,
          }}
        />,
      );
      await goTo('Drafts');
      await userEvent.click(await screen.findByRole('button', { name: TITLE }));
      await screen.findByLabelText('Bare facts');
      await userEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
      await waitFor(() => expect(localStorage.getItem(STAGE_KEY)).toBe('check'));
      setItem.mockClear();
      removeItem.mockClear();

      // A switches straight to B, with A's draft d1 open on Check.
      await act(async () => {
        emit(sessionB);
        await settle(60);
      });
      // B's own list is in front, with B's draft d1.
      expect(await screen.findByText('Invented B plea')).toBeInTheDocument();
      await act(async () => { await settle(60); });
      // B's kept stage for its own d1 is untouched, and nothing was written or removed under B's key.
      expect(localStorage.getItem(keyB)).toBe('authorities');
      expect(setItem.mock.calls.filter(([key]) => key === keyB)).toHaveLength(0);
      expect(removeItem.mock.calls.filter(([key]) => key === keyB)).toHaveLength(0);
      // A's own kept stage is as A left it.
      expect(localStorage.getItem(STAGE_KEY)).toBe('check');
      // B's Continue card resumes B's d1 where B left it.
      await goTo('Dates due');
      expect(await screen.findByRole('button', { name: 'Continue · Authorities' })).toBeVisible();
      expect(localStorage.getItem(keyB)).toBe('authorities');
    } finally {
      setItem.mockRestore();
      removeItem.mockRestore();
    }
  });
});

// Review 23 (minor): a deleted draft keeps nothing behind on this device, its kept stage included.
describe('deleting a draft drops its kept stage', () => {
  it('removes the stage key of the deleted draft and only that one', async () => {
    const fake = fakeStore([
      record({ id: 'd1', title: TITLE, updatedAt: '2026-12-02T10:00:00.000Z' }, {}),
      record({ id: 'd2', title: 'Invented other plea', updatedAt: '2026-12-01T10:00:00.000Z' }, {}),
    ]);
    const otherKey = lastStageKey(sessionA.sub, 'd2');
    localStorage.setItem(otherKey, 'draft');
    renderApp(fake);
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    await userEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await waitFor(() => expect(localStorage.getItem(STAGE_KEY)).toBe('check'));

    if (screen.queryByRole('button', { name: 'Delete this draft' }) === null) {
      await userEvent.click(await screen.findByRole('button', { name: 'More' }));
    }
    await userEvent.click(await screen.findByRole('button', { name: 'Delete this draft' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    await waitFor(() => expect(fake.rows.get('d1')?.meta.deleted).toBe(true));
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    await waitFor(() => expect(localStorage.getItem(STAGE_KEY)).toBeNull());
    // Another draft's kept stage stays.
    expect(localStorage.getItem(otherKey)).toBe('draft');
  });
});

// 4bee2263e: the Continue card opens the place its stored next-step line names. The button must name the stage the
// press really opens; a kept stage the press does not open must not be written on the button.
describe('the Continue card names the stage its stored next-step line opens', () => {
  it('follows the stored summary stage and not a different kept stage', async () => {
    localStorage.setItem(STAGE_KEY, 'draft');
    const nextSummary = { docKind: 'petition' as const, count: 1, place: 'order' as const, stage: 'brief' as const,
      focus: 'order', key: 'next_step.first_visit', params: {} };
    const fake = fakeStore([
      record({ id: 'd1', title: TITLE, updatedAt: '2026-12-02T10:00:00.000Z', nextSummary }, {}),
    ]);
    renderApp(fake);
    await screen.findByRole('heading', { name: 'Dates due' });
    const go = await screen.findByRole('button', { name: 'Continue · Brief' });
    expect(screen.queryByRole('button', { name: 'Continue · Draft' })).not.toBeInTheDocument();
    await userEvent.click(go);
    await waitFor(() => expect(document.getElementById('workspace-heading')).toBeVisible());
    expect(selectedStage()).toBe('Brief');
  });
});
