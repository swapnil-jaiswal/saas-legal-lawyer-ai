// A table of failed saves: two tabs editing the same draft, full browser storage (a quota error), a lost
// connection, and sign-in ending while words wait. In every row the typed words are still on screen or kept for the
// next save, and the advocate is told. A second table runs a failed save on each paper type, and a third checks the
// lines a failed save shows in Hindi. Invented words only.
import { act, cleanup, render, renderHook, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { translate } from '@arzi/core/i18n';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftRecord } from '@arzi/core/types';
import { openDraftStore } from '../storage/draftStore';
import { showInLang } from '../i18n/language';
import { MatterWorkspace } from './MatterWorkspace';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import {
  AUTOSAVE_COPY_FAILED, AUTOSAVE_FAILED, AUTOSAVE_UNREADABLE, subscribeAutosaveLost, useMatterAutosave,
} from './useMatterAutosave';
import type { AutosaveLostEvent } from './useMatterAutosave';

const body = (bareFacts: string, docTypeId = 'petition'): Record<string, unknown> =>
  ({ ...emptyMatter(), docTypeId, bareFacts });
const matter = (bareFacts: string, docTypeId = 'petition'): MatterBodyV1 =>
  ({ ...emptyMatter(), docTypeId, bareFacts });
const oldBody = (bareFacts: string): Record<string, unknown> =>
  ({ ...emptyMatter(), bareFacts });

const mount = (store: Parameters<typeof useMatterAutosave>[0]['store'], opening: DraftRecord,
  retryMs = 100_000) => {
  let n = 0;
  const options = {
    store, deviceId: DEVICE, draftId: opening.meta.id, initial: opening, now: () => NOW,
    newId: () => `copy-${++n}`, retryMs,
  };
  return renderHook(() => useMatterAutosave(options));
};

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

describe('a table of failed saves keeps every typed word and tells the advocate', () => {
  const cases: { name: string; run: () => Promise<void> }[] = [
    {
      name: 'two tabs: the newest words typed before a refused save are kept in a named copy',
      run: async () => {
        const opening = record({ id: 'd1', versions: { [DEVICE]: 1 } }, body('start'));
        const fake = fakeStore([opening]);
        const h = mount(fake.store, opening);
        act(() => h.result.current.edit(matter('typed first')));
        // The other tab saves the same draft first, with its own words.
        const cur = fake.rows.get('d1') as DraftRecord;
        fake.rows.set('d1', {
          ...cur,
          meta: { ...cur.meta, versions: { ...cur.meta.versions, 'device-other': 1 } },
          body: body('the other tab words'),
        });
        // The advocate keeps typing here before this tab's save lands.
        act(() => h.result.current.edit(matter('typed first and more')));

        let stored: boolean | undefined;
        await act(async () => { stored = await h.result.current.flush(); });
        expect(stored).toBe(true);

        const rows = await fake.store.all();
        const live = rows.filter((row) => row.meta.deleted === false);
        const typedCopies = live.filter((row) => row.meta.id !== 'd1'
          && String(row.body.bareFacts) === 'typed first and more');
        expect(typedCopies, 'the newest typed words are kept in one live conflict copy').toHaveLength(1);
        const copy = typedCopies[0];
        expect(copy?.meta.deleted).toBe(false);
        expect(String((fake.rows.get('d1') as DraftRecord).body.bareFacts)).toBe('the other tab words');
        // The advocate is told: the conflict copy id names that live record, and the notice is a copy-kept line.
        expect(h.result.current.conflictCopyId).toBe(copy?.meta.id);
        expect(h.result.current.conflictCopyId).not.toBe('d1');
        expect([null, AUTOSAVE_FAILED]).toContain(h.result.current.notice);
      },
    },
    {
      name: 'full storage: a quota error on the copy write keeps the words for the next try',
      run: async () => {
        const store = await openDraftStore('failed-saves-table-quota-copy');
        const opening = record({ id: 'd1', title: 'Invented storage table', versions: { [DEVICE]: 1 } },
          body('base words'));
        await store.put(opening);
        const h = mount(store, (await store.get('d1')) as DraftRecord);
        // Another editor saved the draft meanwhile, so typed words must go to a copy of their own.
        await store.replaceIf('d1', { [DEVICE]: 1 },
          record({ id: 'd1', title: 'Invented storage table', versions: { [DEVICE]: 1, other: 1 } },
            body('other editor words')));
        const typed = 'typed words kept for the next save';
        act(() => h.result.current.edit(matter(typed)));

        // The browser storage is full for the copy's own write.
        const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
          throw new DOMException('invented quota error', 'QuotaExceededError');
        });
        let first: boolean | undefined;
        await act(async () => { first = await h.result.current.flush(); });
        spy.mockRestore();

        expect(first).toBe(false);
        expect(h.result.current.matter.bareFacts).toBe(typed);
        expect(h.result.current.pending).toBe(true);
        expect(h.result.current.notice).toBe(AUTOSAVE_COPY_FAILED);
        expect((await store.all()).filter((row) => row.meta.id !== 'd1')).toHaveLength(0);
        expect((await store.get('d1'))?.body.bareFacts).toBe('other editor words');

        let second: boolean | undefined;
        await act(async () => { second = await h.result.current.flush(); });
        expect(second).toBe(true);
        const copies = (await store.all()).filter((row) => row.meta.id !== 'd1');
        expect(copies).toHaveLength(1);
        expect(copies[0]?.body.bareFacts).toBe(typed);
        expect(h.result.current.notice).toBeNull();
      },
    },
    {
      name: 'lost connection: a failed read on reload keeps the typed words and tells the advocate',
      run: async () => {
        const opening = record({ id: 'd1', versions: { [DEVICE]: 1 } }, body('start'));
        const fake = fakeStore([opening]);
        const h = mount(fake.store, opening);
        const typed = 'typed before the read failed';
        act(() => h.result.current.edit(matter(typed)));
        fake.store.get.mockRejectedValueOnce(new Error('invented connection failure'));

        await act(async () => { await h.result.current.reload(); });
        expect(h.result.current.matter.bareFacts).toBe(typed);
        expect(h.result.current.pending).toBe(true);
        expect(h.result.current.notice).toBe(AUTOSAVE_FAILED);

        let stored: boolean | undefined;
        await act(async () => { stored = await h.result.current.flush(); });
        expect(stored).toBe(true);
        expect(h.result.current.notice).toBeNull();
        expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe(typed);
      },
    },
    {
      name: 'sign-in ended: words waiting when the workspace leaves are tried again and stored',
      run: async () => {
        const opening = record({ id: 'd1', versions: { [DEVICE]: 1 } }, body('start'));
        const fake = fakeStore([opening]);
        // The first try at leaving fails, the next bounded retry stores the words.
        fake.store.replaceIf.mockRejectedValueOnce(new Error('invented connection failure'));
        const events: AutosaveLostEvent[] = [];
        const off = subscribeAutosaveLost((event) => events.push(event));
        try {
          const h = mount(fake.store, opening, 10);
          const typed = 'typed when sign-in ended and then stored';
          act(() => h.result.current.edit(matter(typed)));
          h.unmount();
          await waitFor(async () => {
            expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe(typed);
          }, { timeout: 2000 });
          expect(events).toEqual([]);
        } finally {
          off();
        }
      },
    },
    {
      name: 'Hindi typed words: a quota error keeps the Devanagari words on screen and stores them on the next try',
      run: async () => {
        const typed = 'नमूना शब्द सुरक्षित';
        const opening = record({ id: 'd1', versions: { [DEVICE]: 1 } }, oldBody('आरंभ शब्द'));
        const fake = fakeStore([opening]);
        const h = mount(fake.store, opening);
        fake.store.replaceIf.mockRejectedValueOnce(
          new DOMException('invented quota error', 'QuotaExceededError'));
        act(() => h.result.current.edit({ ...matter(typed), draftLanguage: 'hi' } as MatterBodyV1));

        let first: boolean | undefined;
        await act(async () => { first = await h.result.current.flush(); });
        expect(first).toBe(false);
        expect(h.result.current.notice).toBe(AUTOSAVE_FAILED);
        expect(h.result.current.matter.bareFacts).toBe(typed);
        expect(h.result.current.pending).toBe(true);

        let second: boolean | undefined;
        await act(async () => { second = await h.result.current.flush(); });
        expect(second).toBe(true);
        expect(String((fake.rows.get('d1') as DraftRecord).body.bareFacts)).toBe(typed);
        expect(h.result.current.matter.bareFacts).toBe(typed);
        expect(h.result.current.notice).toBeNull();
      },
    },
    {
      name: 'old draft without a paper type: a quota error keeps its body shape and the retry adds no field',
      run: async () => {
        const typed = 'typed over an old draft';
        const opening = record({ id: 'd1', versions: { [DEVICE]: 1 } }, oldBody('old stored words'));
        expect('docTypeId' in opening.body).toBe(false);
        const fake = fakeStore([opening]);
        const h = mount(fake.store, opening);
        fake.store.replaceIf.mockRejectedValueOnce(
          new DOMException('invented quota error', 'QuotaExceededError'));
        act(() => h.result.current.edit({ ...oldBody(typed) } as unknown as MatterBodyV1));

        let first: boolean | undefined;
        await act(async () => { first = await h.result.current.flush(); });
        expect(first).toBe(false);
        expect(h.result.current.notice).toBe(AUTOSAVE_FAILED);
        expect(h.result.current.matter.bareFacts).toBe(typed);
        expect(h.result.current.pending).toBe(true);

        let second: boolean | undefined;
        await act(async () => { second = await h.result.current.flush(); });
        expect(second).toBe(true);
        const stored = fake.rows.get('d1') as DraftRecord;
        expect(stored.body).toEqual({ ...opening.body, bareFacts: typed });
        expect(Object.keys(stored.body).sort()).toEqual(Object.keys(opening.body).sort());
        expect('docTypeId' in stored.body).toBe(false);
        expect(h.result.current.matter.bareFacts).toBe(typed);
        expect(h.result.current.notice).toBeNull();
      },
    },
    {
      name: 'sign-in ended: words that no try could store are kept in every try and the app is told once',
      run: async () => {
        const opening = record({ id: 'd1', title: 'Invented sign-in ended draft', versions: { [DEVICE]: 1 } },
          body('start'));
        const fake = fakeStore([opening]);
        fake.store.replaceIf.mockRejectedValue(
          new DOMException('invented quota error', 'QuotaExceededError'));
        const events: AutosaveLostEvent[] = [];
        const off = subscribeAutosaveLost((event) => events.push(event));
        try {
          const h = mount(fake.store, opening, 10);
          const typed = 'typed words that no try could store';
          act(() => h.result.current.edit(matter(typed)));
          h.unmount();
          await waitFor(() => expect(events).toHaveLength(1), { timeout: 2000 });
          expect(events[0]).toEqual({
            store: fake.store, draftId: 'd1', title: 'Invented sign-in ended draft',
          });
          const calls = fake.store.replaceIf.mock.calls;
          expect(calls.length).toBeGreaterThanOrEqual(2);
          for (const call of calls) {
            expect(String((call[2] as DraftRecord).body.bareFacts)).toBe(typed);
          }
        } finally {
          off();
        }
      },
    },
  ];

  it.each(cases)('$name', async (entry) => {
    await entry.run();
  });
});

describe('a failed save on every paper type keeps the words, the paper type and tells the advocate', () => {
  const shipped = ALL_DEFINITIONS.map((definition) => definition.id);

  it('covers every shipped paper type', () => {
    expect(shipped).toHaveLength(23);
  });

  it.each(shipped)('%s: a full storage keeps the typed words and paper type and stores them on the next try',
    async (docTypeId) => {
      const opening = record({ id: 'd1', versions: { [DEVICE]: 1 } }, body('stored start', docTypeId));
      const fake = fakeStore([opening]);
      const h = mount(fake.store, opening);
      const typed = `typed words for ${docTypeId}`;
      fake.store.replaceIf.mockRejectedValueOnce(
        new DOMException('invented quota error', 'QuotaExceededError'));
      act(() => h.result.current.edit(matter(typed, docTypeId)));

      let first: boolean | undefined;
      await act(async () => { first = await h.result.current.flush(); });
      expect(first).toBe(false);
      expect(h.result.current.notice).toBe(AUTOSAVE_FAILED);
      expect(h.result.current.matter.bareFacts).toBe(typed);
      expect(h.result.current.matter.docTypeId).toBe(docTypeId);
      expect(h.result.current.pending).toBe(true);

      let second: boolean | undefined;
      await act(async () => { second = await h.result.current.flush(); });
      expect(second).toBe(true);
      const stored = fake.rows.get('d1') as DraftRecord;
      expect(stored.body.bareFacts).toBe(typed);
      expect(stored.body.docTypeId).toBe(docTypeId);
      expect(h.result.current.matter.docTypeId).toBe(docTypeId);
      expect(h.result.current.notice).toBeNull();
    });
});

describe('the lines a failed save shows read in Hindi on the screen', () => {
  const now = (): string => NOW;
  const nextId = (): string => 'id-1';
  const oneToken = (): string => 'fake-id-token';
  const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;
  const nothing = (): undefined => undefined;
  const view = (store: ReturnType<typeof fakeStore>['store'], storedVersions: string) => (
    <MatterWorkspace draftId="d1" store={store} storedVersions={storedVersions} deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]} relayBaseUrl="https://relay.example.com" getIdToken={oneToken}
      accountKey="sub-0001" fetchImpl={noRequest}
      now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} uiLang="hi" />
  );
  const lines = [
    ['workspace.msg.autosave_failed', AUTOSAVE_FAILED],
    ['workspace.msg.autosave_copy_failed', AUTOSAVE_COPY_FAILED],
    ['workspace.msg.autosave_unreadable', AUTOSAVE_UNREADABLE],
  ] as const;

  it.each(lines)('%s is the hook line in English and plain Hindi', (key, englishLine) => {
    const en = translate('en', key);
    const hi = translate('hi', key);
    expect(en).toBe(englishLine);
    expect(hi).toMatch(/[\u0900-\u097F]/);
    expect(hi).not.toBe(en);
    expect(hi).not.toMatch(/[-\u2010-\u2015]/);
    const t = (k: string): string => translate('hi', k);
    expect(showInLang(t, englishLine)).toBe(hi);
  });

  it('shows the failed-save line in Hindi, not the English constant', async () => {
    const opening = record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, body('start words'));
    const fake = fakeStore([opening]);
    fake.store.replaceIf.mockRejectedValue(
      new DOMException('invented quota error', 'QuotaExceededError'));
    render(view(fake.store, JSON.stringify({ [DEVICE]: 1 })));
    const box = (await screen.findAllByRole('textbox') as HTMLTextAreaElement[])
      .find((one) => one.value === 'start words');
    expect(box, 'the bare facts box is on the Entry tab').toBeTruthy();
    fireEvent.change(box as HTMLTextAreaElement, { target: { value: 'typed words in Hindi screen' } });
    const line = await screen.findByText(translate('hi', 'workspace.msg.autosave_failed'), {}, { timeout: 5000 });
    expect(line.textContent).toBe(translate('hi', 'workspace.msg.autosave_failed'));
    expect(screen.queryByText(AUTOSAVE_FAILED)).toBeNull();
  }, 30_000);

  it('shows the conflict-copy-failed line in Hindi, not the English constant', async () => {
    const opening = record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, body('start words'));
    const fake = fakeStore([opening]);
    render(view(fake.store, JSON.stringify({ [DEVICE]: 1 })));
    const box = (await screen.findAllByRole('textbox') as HTMLTextAreaElement[])
      .find((one) => one.value === 'start words');
    expect(box, 'the bare facts box is on the Entry tab').toBeTruthy();
    await act(async () => {
      await new Promise((done) => setTimeout(done, 30));
    });
    fireEvent.change(box as HTMLTextAreaElement, { target: { value: 'typed words for a copy' } });
    const cur = fake.rows.get('d1') as DraftRecord;
    fake.rows.set('d1', {
      ...cur,
      meta: { ...cur.meta, versions: { ...cur.meta.versions, other: 1 }, revision: cur.meta.revision + 1 },
      body: body('other editor words'),
    });
    fake.store.put.mockRejectedValue(
      new DOMException('invented quota error', 'QuotaExceededError'));
    const line = await screen.findByText(translate('hi', 'workspace.msg.autosave_copy_failed'), {}, { timeout: 5000 });
    expect(line.textContent).toBe(translate('hi', 'workspace.msg.autosave_copy_failed'));
    expect(screen.queryByText(AUTOSAVE_COPY_FAILED)).toBeNull();
  }, 30_000);

  it('shows the unreadable-draft line in Hindi, not the English constant', async () => {
    const opening = record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, { kind: 'matter', version: 2 });
    const fake = fakeStore([opening]);
    render(view(fake.store, JSON.stringify({ [DEVICE]: 1 })));
    const line = await screen.findByText(translate('hi', 'workspace.unreadable'));
    expect(line.textContent).toBe(translate('hi', 'workspace.unreadable'));
    expect(screen.queryByText(translate('en', 'workspace.unreadable'))).toBeNull();
    expect(screen.queryByText(AUTOSAVE_UNREADABLE)).toBeNull();
  }, 30_000);
});
