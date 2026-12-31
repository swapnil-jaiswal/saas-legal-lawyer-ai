// A table of failed saves: two tabs editing the same draft, full browser storage (a quota error), a lost
// connection, and sign-in ending while words wait. In every row the typed words are still on screen or kept for the
// next save, and the advocate is told. A second table runs a failed save on each paper type, and a third checks the
// lines a failed save shows in Hindi. Invented words only.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftRecord } from '@arzi/core/types';
import { openDraftStore } from '../storage/draftStore';
import { showInLang } from '../i18n/language';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import {
  AUTOSAVE_COPY_FAILED, AUTOSAVE_FAILED, AUTOSAVE_UNREADABLE, subscribeAutosaveLost, useMatterAutosave,
} from './useMatterAutosave';
import type { AutosaveLostEvent } from './useMatterAutosave';

const body = (bareFacts: string, docTypeId = 'petition'): Record<string, unknown> =>
  ({ ...emptyMatter(), docTypeId, bareFacts });
const matter = (bareFacts: string, docTypeId = 'petition'): MatterBodyV1 =>
  ({ ...emptyMatter(), docTypeId, bareFacts });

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
        const typedCopy = rows.find((row) => String(row.body.bareFacts) === 'typed first and more');
        expect(typedCopy, 'the newest typed words are kept in a live record').toBeTruthy();
        expect(String((fake.rows.get('d1') as DraftRecord).body.bareFacts)).toBe('the other tab words');
        // The advocate is told: the conflict copy is named, or a notice is shown.
        expect(h.result.current.conflictCopyId !== null || h.result.current.notice !== null).toBe(true);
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

describe('a failed save on every paper type keeps the words and tells the advocate', () => {
  const paperTypes = ['petition', 'first_appeal', 'notice_ni_138', 'counter_affidavit', 'misc_application'];
  it.each(paperTypes)('%s: a full storage keeps the typed words and stores them on the next try',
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
      expect(h.result.current.pending).toBe(true);

      let second: boolean | undefined;
      await act(async () => { second = await h.result.current.flush(); });
      expect(second).toBe(true);
      expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe(typed);
      expect(h.result.current.notice).toBeNull();
    });
});

describe('the lines a failed save shows read in Hindi', () => {
  const lines = [
    ['workspace.msg.autosave_failed', AUTOSAVE_FAILED],
    ['workspace.msg.autosave_copy_failed', AUTOSAVE_COPY_FAILED],
    ['workspace.msg.autosave_unreadable', AUTOSAVE_UNREADABLE],
  ] as const;

  it.each(lines)('%s is the hook line in English and plain Hindi on the screen', (key, englishLine) => {
    const en = translate('en', key);
    const hi = translate('hi', key);
    expect(en).toBe(englishLine);
    expect(hi).toMatch(/[\u0900-\u097F]/);
    expect(hi).not.toBe(en);
    expect(hi).not.toMatch(/[-\u2010-\u2015]/);
    const t = (k: string): string => translate('hi', k);
    expect(showInLang(t, englishLine)).toBe(hi);
  });
});
