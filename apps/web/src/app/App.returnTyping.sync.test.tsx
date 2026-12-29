// The read of Drive when the advocate comes back to an open tab, at app level: the real App, the real sync
// session, the real sync and real draft stores; only Google Drive is simulated. What happens to words typed,
// and to a section approved, while the run's write is already on its way to the store. Invented text only.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftRecord } from '@arzi/core/types';
import { bumpVersion, mergeDrafts } from '@arzi/core/drafts';
import { translate } from '@arzi/core/i18n';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DriveApi } from '../contract';
import type { OneSignIn } from '../contractAuth';
import { openDraftStore } from '../storage/draftStore';
import { syncDrafts } from '../sync/sync';
import { App } from './App';
import { createApprovalStore } from './approval';
import { createSyncSession } from './syncSession';
import { DEVICE, NOW, fakeAuth, fakeRelay, meOk, record, sessionA, settle } from './appFakes';

const advance = async (ms = 30) => { await act(async () => { await settle(ms); }); };

const simDrive = () => {
  const files = new Map<string, DraftRecord>();
  let n = 0;
  const api: DriveApi = {
    listRemote: async () => [...files].map(([fileId, r]) => ({ fileId, draftId: r.meta.id, revision: r.meta.revision, updatedAt: r.meta.updatedAt })),
    download: async (fileId) => structuredClone(files.get(fileId) ?? null),
    upload: async (r) => {
      const fileId = `f${++n}`;
      files.set(fileId, structuredClone(r));
      return { fileId, draftId: r.meta.id, revision: r.meta.revision, updatedAt: r.meta.updatedAt };
    },
    remove: async (fileId) => { files.delete(fileId); },
    accountEmail: async () => 'advocate@example.com',
  };
  return { api, files };
};

const at = (minute: number): string => new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString();

const factsSection = {
  sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at(0), instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'The order was passed on 3 March 2026.', factIds: [], basis: 'records' as const }] }],
};

const bodyWith = (bareFacts: string, drafted = false): Record<string, unknown> =>
  ({ ...emptyMatter(), bareFacts, ...(drafted ? { sections: { facts: factsSection } } : {}) }) as unknown as Record<string, unknown>;

const auth = (): OneSignIn => ({
  ...fakeAuth(sessionA).auth,
  mode: () => 'redirect',
  notice: () => null,
  needsSignIn: () => false,
  onState: () => () => undefined,
  begin: vi.fn(),
  driveGranted: () => true,
  driveTokens: () => ({ getAccessToken: async () => 'fake-token', revoke: () => undefined }),
  disconnectDrive: async () => true,
});

const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;

let n = 0;
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  window.location.hash = '';
});

/**
 * The local store holds d1 with `start`. The other laptop then writes `other` on it and saves to Drive.
 * A slow replaceIf holds the coming-back run's own write until the test lets it go.
 */
const setup = async (o: { start?: string; other?: string; drafted?: boolean } = {}) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(at(1)));
  const start = o.start ?? 'start';
  const other = o.other ?? 'written on the other laptop';
  const drive = simDrive();
  const a = await openDraftStore(`back-a-${++n}`);
  const b = await openDraftStore(`back-b-${n}`);
  const first = record({ id: 'd1', updatedAt: at(0), versions: { devA: 1 } }, bodyWith(start, o.drafted));
  await a.put(first);

  let held = false;
  let reached: () => void = () => undefined;
  const reachedP = new Promise<void>((r) => { reached = r; });
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => { release = r; });
  let arm = false;
  // The store as the app sees it: its replaceIf writes as usual, but the coming-back run's write is held.
  const slowA = {
    ...a,
    replaceIf: async (...args: Parameters<typeof a.replaceIf>) => {
      if (arm && args[1] !== null) {
        arm = false;
        held = true;
        reached();
        await gate;
      }
      return a.replaceIf(...args);
    },
  };

  const rendered = render(
    <App
      auth={auth()}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => slowA}
      deviceIdFor={() => DEVICE}
      startSync={(options) => createSyncSession({
        ...options,
        openDrive: () => ({ drive: drive.api, revoke: () => undefined }),
        syncDrafts,
        merge: mergeDrafts,
        now: () => new Date().toISOString(),
        newId: () => `copy-app-${++n}`,
        deviceId: DEVICE,
      })}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => `new-app-${++n}`}
      approval={createApprovalStore({
        getItem: () => null, setItem: () => undefined, removeItem: () => undefined,
      })}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: noRequest,
      }}
    />,
  );

  // Signed in and the first run uploaded d1 to Drive.
  await vi.waitFor(() => expect(drive.files.size).toBeGreaterThanOrEqual(1), { timeout: 5000 });
  await advance(50);

  // The other laptop takes the draft, writes on and saves to Drive.
  await syncDrafts(b, drive.api, mergeDrafts, () => new Date().toISOString(), () => `copy-b-${++n}`, { deviceId: 'devB' });
  const there = (await b.get('d1')) as DraftRecord;
  await b.replaceIf('d1', there.meta.versions, {
    ...there, meta: bumpVersion(there.meta, 'devB', at(2)), body: bodyWith(other, o.drafted),
  });
  await syncDrafts(b, drive.api, mergeDrafts, () => new Date().toISOString(), () => `copy-b-${++n}`, { deviceId: 'devB' });

  return {
    rendered, drive, a, slowA,
    arm: () => { arm = true; },
    whenHeld: () => reachedP,
    wasHeld: () => held,
    release: () => release(),
    comeBack: () => {
      vi.setSystemTime(new Date(at(60)));
      document.dispatchEvent(new Event('visibilitychange'));
    },
  };
};

const openDraft = async () => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: /^Drafts$/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
  // The workspace has read the draft: its first field stands on screen.
  return (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement;
};
describe('a run on coming back whose write is already on its way', () => {
  it('keeps typed words in a conflict copy, and the other laptop\'s words on the draft', async () => {
    const s = await setup();
    const box = await openDraft();
    expect(box.value).toBe('start');

    s.arm();
    s.comeBack();
    await s.whenHeld();
    expect(s.wasHeld()).toBe(true);

    // The advocate starts typing while the run's write is still on its way.
    fireEvent.input(box, { target: { value: 'typed here' } });
    s.release();
    await advance(50);

    // The screen never drops the typed words for the other text while they wait to be saved.
    expect((screen.getByLabelText('Bare facts') as HTMLTextAreaElement).value).toBe('typed here');

    // Autosave now meets the write that landed: the typed words become a conflict copy.
    window.dispatchEvent(new Event('blur'));
    await vi.waitFor(async () => {
      const rows = await s.a.all();
      expect(rows).toHaveLength(2);
    }, { timeout: 5000 });

    const rows = await s.a.all();
    const copy = rows.find((r) => r.meta.id !== 'd1');
    expect(copy?.body['bareFacts']).toBe('typed here');
    expect(copy?.meta.conflictOf).toBe('d1');
    expect((await s.a.get('d1'))?.body['bareFacts']).toBe('written on the other laptop');
    // The screen names the copy it kept the words in, and goes on with the other laptop's words.
    expect(await screen.findByText(translate('en', 'workspace.changed_elsewhere'))).toBeTruthy();
    expect((screen.getByLabelText('Bare facts') as HTMLTextAreaElement).value).toBe('written on the other laptop');
  }, 30_000);

  it('keeps a pressed approval in a conflict copy when the write lands at that moment', async () => {
    const s = await setup({ drafted: true });
    await openDraft();
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    const approve = await screen.findByRole('button', { name: 'Approve' });

    s.arm();
    s.comeBack();
    await s.whenHeld();
    expect(s.wasHeld()).toBe(true);

    // The approval is a press, not an input event: it does not drop the run.
    fireEvent.click(approve);
    s.release();
    await advance(50);

    window.dispatchEvent(new Event('blur'));
    await vi.waitFor(async () => {
      expect(await s.a.all()).toHaveLength(2);
    }, { timeout: 5000 });

    const rows = await s.a.all();
    const copy = rows.find((r) => r.meta.id !== 'd1');
    const copySections = copy?.body['sections'] as { facts?: { status?: string } } | undefined;
    expect(copySections?.facts?.status).toBe('approved');
    expect((await s.a.get('d1'))?.body['bareFacts']).toBe('written on the other laptop');
    expect(await screen.findByText(translate('en', 'workspace.changed_elsewhere'))).toBeTruthy();
  }, 30_000);
});
