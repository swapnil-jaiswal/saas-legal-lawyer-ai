// Coming back to a tab while a paid answer for the open paper is on its way: another laptop changed that paper on
// Drive meanwhile. The real workspace, the real autosave, the real sync session and sync, a fake Drive and two fake
// stores. The reply the advocate paid for is kept, and the other laptop's words are kept too; the read waits for
// the last answer. Invented text only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import { bumpVersion, mergeDrafts } from '@arzi/core/drafts';
import { emptyMatter } from '@arzi/core/matterOps';
import type { Party } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DriveApi } from '../contract';
import { syncDrafts } from '../sync/sync';
import { MatterWorkspace } from './MatterWorkspace';
import { clearAnswerOnWay, markAnswerOnWay } from './useMatterAutosave';
import { createSyncSession } from './syncSession';
import { NOW, fakeStore, meOk, record } from './appFakes';

const ANSWER = 'A new ground that the notice was not given.';
const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const parties: Party[] = [
  { id: 'pa', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' },
  { id: 'pb', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: 'the employer' },
];
const at = (minute: number): string => new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString();
const groundsSection = (text: string) => ({
  sectionId: 'grounds' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at(0), instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text, factIds: [] as string[], basis: 'records' as const }] }],
});
const bodyOf = (o: { bareFacts?: string; grounds?: string } = {}): Record<string, unknown> => ({
  ...emptyMatter(), parties, bareFacts: o.bareFacts ?? 'start',
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: NOW }],
  ...(o.grounds === undefined ? {} : { sections: { grounds: groundsSection(o.grounds) } }),
}) as unknown as Record<string, unknown>;

const simDrive = () => {
  const files = new Map<string, DraftRecord>();
  let n = 0;
  const api: DriveApi = {
    listRemote: async () => [...files].map(([fileId, r]) => ({ fileId, draftId: r.meta.id, revision: r.meta.revision,
      updatedAt: r.meta.updatedAt })),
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

type HeldModel = { task: string; requestId: string; respond: (r: Response) => void };
const holdFetch = () => {
  const held: HeldModel[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify(meOk), { status: 200 });
    if (!url.endsWith('/v1/model')) return new Response('{}', { status: 404 });
    const body = JSON.parse(String(init?.body)) as { task: string; requestId: string };
    return new Promise<Response>((resolve) => {
      held.push({ task: body.task, requestId: body.requestId, respond: resolve });
    });
  });
  return { impl: impl as unknown as typeof fetch, held };
};
const modelAnswer = (h: HeldModel): Response =>
  new Response(JSON.stringify({ task: h.task, requestId: h.requestId, truncated: false,
    usage: { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
    drafts: { used: 1, limit: 10, remaining: 9 },
    output: { paragraphs: [{ id: 'm1', text: ANSWER, factIds: ['f1'] }], questions: [] } }), { status: 200 });
const modelFailure = (_h: HeldModel): Response =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'generic', retryable: true } }), { status: 500 });

const tick = async (ms = 20): Promise<void> => {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
};

afterEach(() => {
  cleanup();
  clearAnswerOnWay('d1', 'test-second-request');
  vi.useRealTimers();
  localStorage.clear();
});

/**
 * The laptop A store holds d1 (and d2) as `start`. The other laptop wrote `other` on them and saved to Drive.
 * A real sync session runs the read when the tab is shown again, and `onSynced` hands the workspace the new
 * versions of the open paper as App does.
 */
const setup = async (o: { aBody?: Record<string, unknown>; bBody?: Record<string, unknown>; secondPaper?: boolean } = {}) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(at(1)));
  const drive = simDrive();
  const fakeA = fakeStore([
    record({ id: 'd1', title: 'Invented bail plea', updatedAt: at(0), createdAt: at(0), versions: { devA: 1 } },
      o.aBody ?? bodyOf()),
    ...(o.secondPaper === true
      ? [record({ id: 'd2', title: 'Invented second paper', updatedAt: at(0), createdAt: at(0), versions: { devA: 1 } },
        bodyOf({ bareFacts: 'second start' }))]
      : []),
  ]);
  const fakeB = fakeStore();
  const fetch = holdFetch();
  let copies = 0;
  let ids = 0;
  const modelFetch = fetch.impl;
  let view: ReturnType<typeof render> | null = null;
  let element: (over: { storedVersions?: string }) => ReactElement = () => null as unknown as ReactElement;
  const showStored = (): void => {
    if (view === null) return;
    const cur = fakeA.rows.get('d1');
    if (cur === undefined) return;
    view.rerender(element({ storedVersions: JSON.stringify(cur.meta.versions) }));
  };
  const session = createSyncSession({
    store: fakeA.store, email: 'advocate@example.com',
    openDrive: () => ({ drive: drive.api, revoke: () => undefined }),
    syncDrafts, merge: mergeDrafts, now: () => new Date().toISOString(), newId: () => `copy-a-${++copies}`,
    deviceId: 'devA', onChange: () => undefined, onSynced: showStored,
  });
  await act(async () => { await session.connect(); });
  // The other laptop takes both papers, writes on them and saves to Drive.
  await syncDrafts(fakeB.store, drive.api, mergeDrafts, () => new Date().toISOString(), () => `copy-b-${++copies}`,
    { deviceId: 'devB' });
  for (const id of ['d1', ...(o.secondPaper === true ? ['d2'] : [])]) {
    const there = (await fakeB.store.get(id)) as DraftRecord;
    await fakeB.store.replaceIf(id, there.meta.versions, {
      ...there, meta: bumpVersion(there.meta, 'devB', at(2)),
      body: id === 'd1'
        ? (o.bBody ?? bodyOf({ bareFacts: 'written on the other laptop' }))
        : bodyOf({ bareFacts: 'second from the other laptop' }),
    });
  }
  await syncDrafts(fakeB.store, drive.api, mergeDrafts, () => new Date().toISOString(), () => `copy-b-${++copies}`,
    { deviceId: 'devB' });
  // The advocate asks for the section a minute or so before coming back to the tab.
  vi.setSystemTime(new Date(at(58)));

  element = (over) => (
    <MatterWorkspace draftId="d1" store={fakeA.store} deviceId="devA" templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      fetchImpl={modelFetch} now={() => at(10)} newId={() => `new-${++ids}`} onRelayCall={() => undefined}
      onClose={() => undefined} {...over} />
  );
  view = render(element({ storedVersions: JSON.stringify(fakeA.rows.get('d1')?.meta.versions ?? {}) }));

  const openSections = async (): Promise<void> => {
    await tick();
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
      await new Promise((r) => setTimeout(r, 20));
    });
  };
  /** Asks for the Grounds section on laptop A and confirms: the paid request is now on its way. */
  const askGrounds = async (): Promise<HeldModel> => {
    await openSections();
    const grounds = screen.getByRole('region', { name: 'Grounds' });
    fireEvent.click(within(grounds).getByRole('button', { name: /^Draft this section / }));
    await screen.findByRole('region', { name: 'What will be sent' });
    const ahead = screen.queryByRole('button', { name: 'Go ahead' });
    if (ahead !== null) fireEvent.click(ahead);
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 30));
    });
    const held = fetch.held.at(-1);
    if (held === undefined) throw new Error('the request did not go out');
    return held;
  };
  /** The advocate comes back to this tab five minutes or more after the last run. */
  const comeBack = async (): Promise<void> => {
    act(() => {
      vi.setSystemTime(new Date(at(60)));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await tick(80);
  };
  const stored = async (id = 'd1'): Promise<DraftRecord | undefined> => (await fakeA.store.all()).find((r) => r.meta.id === id);
  const live = async (): Promise<DraftRecord[]> => (await fakeA.store.all()).filter((r) => !r.meta.deleted);
  const says = (record: DraftRecord, text: string): boolean => JSON.stringify(record.body).includes(text);
  return { drive, fakeA, fakeB, session, fetch, view, openSections, askGrounds, comeBack, stored, live, says, modelFetch };
};

const waitForIt = async (check: () => Promise<void> | void, timeout = 10_000): Promise<void> => {
  await waitFor(async () => { await check(); }, { timeout });
};

describe('an answer on its way for the open paper when Drive is read on coming back', () => {
  it('keeps the paid reply and the other laptop\'s words when only the facts changed there', async () => {
    const s = await setup({ secondPaper: true });
    const held = await s.askGrounds();
    await s.comeBack();

    // While the answer is on its way the open paper is left alone: the other laptop's body is not taken up.
    expect((await s.stored('d1'))?.body['bareFacts']).toBe('start');
    // Another paper of the list is synced as ever.
    expect((await s.stored('d2'))?.body['bareFacts']).toBe('second from the other laptop');

    // The reply comes back and loses nothing.
    await act(async () => { held.respond(modelAnswer(held)); await new Promise((r) => setTimeout(r, 30)); });
    window.dispatchEvent(new Event('blur'));
    await waitForIt(async () => {
      const rows = await s.live();
      expect(rows.some((r) => s.says(r, ANSWER))).toBe(true);
      expect(rows.some((r) => r.body['bareFacts'] === 'written on the other laptop')).toBe(true);
    });
    expect(screen.queryByText(/answer was not added/i)).toBeNull();
  }, 30_000);

  it('keeps both when the same section was changed on the other laptop', async () => {
    const THEIR_GROUNDS = 'The ground written on the other laptop.';
    const s = await setup({
      aBody: bodyOf({ grounds: 'The old ground drafted here.' }),
      bBody: bodyOf({ grounds: THEIR_GROUNDS }),
    });
    const held = await s.askGrounds();
    await s.comeBack();
    expect((await s.stored('d1'))?.body['bareFacts']).toBe('start');
    expect(s.says((await s.stored('d1')) as DraftRecord, 'The old ground drafted here.')).toBe(true);

    await act(async () => { held.respond(modelAnswer(held)); await new Promise((r) => setTimeout(r, 30)); });
    window.dispatchEvent(new Event('blur'));
    await waitForIt(async () => {
      const rows = await s.live();
      expect(rows.some((r) => s.says(r, ANSWER))).toBe(true);
      expect(rows.some((r) => s.says(r, THEIR_GROUNDS))).toBe(true);
    });
    expect(screen.queryByText(/answer was not added/i)).toBeNull();
  }, 30_000);

  it('reads the stored version once the answer has failed', async () => {
    const s = await setup();
    const held = await s.askGrounds();
    await s.comeBack();
    expect((await s.stored('d1'))?.body['bareFacts']).toBe('start');

    await act(async () => { held.respond(modelFailure(held)); await new Promise((r) => setTimeout(r, 30)); });
    await waitForIt(async () => {
      expect((await s.stored('d1'))?.body['bareFacts']).toBe('written on the other laptop');
    });
    // Nothing was typed or added here, so nothing is copied: the paper alone is read.
    expect((await s.live()).some((r) => s.says(r, ANSWER))).toBe(false);
  }, 30_000);

  it('waits for the last of two answers on its way, then reads once', async () => {
    const s = await setup();
    const held = await s.askGrounds();
    // A second request of the same paper is on its way as well (a document reading or a check).
    markAnswerOnWay('d1', 'test-second-request');
    await s.comeBack();
    expect((await s.stored('d1'))?.body['bareFacts']).toBe('start');

    await act(async () => { held.respond(modelAnswer(held)); await new Promise((r) => setTimeout(r, 30)); });
    await tick(120);
    // One answer has landed, the other is still on its way: the other laptop's body is still not taken up.
    expect((await s.stored('d1'))?.body['bareFacts']).toBe('start');

    act(() => { clearAnswerOnWay('d1', 'test-second-request'); });
    await waitForIt(async () => {
      const rows = await s.live();
      expect(rows.some((r) => s.says(r, ANSWER))).toBe(true);
      expect(rows.some((r) => r.body['bareFacts'] === 'written on the other laptop')).toBe(true);
    });
  }, 30_000);

  it('reads the other laptop\'s words as before when no answer is on its way', async () => {
    const s = await setup();
    await s.comeBack();
    await waitForIt(async () => {
      expect((await s.stored('d1'))?.body['bareFacts']).toBe('written on the other laptop');
    });
    await waitForIt(() => {
      expect((screen.getByLabelText('Bare facts') as HTMLTextAreaElement).value).toBe('written on the other laptop');
    });
  }, 30_000);
});
