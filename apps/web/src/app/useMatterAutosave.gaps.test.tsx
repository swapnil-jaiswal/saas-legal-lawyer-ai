// Words typed in a draft that another tab changed or deleted meanwhile. What the code should do: the words on screen
// stay on screen, they are stored in a live record of their own, and a save that is said to have landed holds them.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftStore } from '../contract';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { AUTOSAVE_ELSEWHERE, subscribeAutosaveLost, useMatterAutosave } from './useMatterAutosave';
import type { AutosaveLostEvent } from './useMatterAutosave';

const body = (bareFacts: string): Record<string, unknown> => ({ ...emptyMatter(), bareFacts });
const matterOf = (bareFacts: string) => ({ ...emptyMatter(), bareFacts });
type Fake = ReturnType<typeof fakeStore>;

// The options are made once per mount, outside the render callback: a new `now` or `newId` on every render would
// build a new write callback and flush the pending words on every render.
const mount = (store: DraftStore, opening: DraftRecord, retryMs = 100_000) => {
  let n = 0;
  const options = { store, deviceId: DEVICE, draftId: 'd1', initial: opening,
    now: () => NOW, newId: () => `copy-${++n}`, retryMs };
  return renderHook(() => useMatterAutosave(options));
};
/** Another tab writes one record: its versions move and its words change. */
const elsewhere = (fake: Fake, id: string, text: string): void => {
  const cur = fake.rows.get(id) as DraftRecord;
  const seen = cur.meta.versions['device-other'] ?? 0;
  fake.rows.set(id, { ...cur, meta: { ...cur.meta, versions: { ...cur.meta.versions, 'device-other': seen + 1 } }, body: body(text) });
};
const remove = (fake: Fake, id: string): void => {
  const cur = fake.rows.get(id) as DraftRecord;
  fake.rows.set(id, { ...cur, meta: { ...cur.meta, deleted: true, versions: { ...cur.meta.versions, 'device-other': 99 } } });
};
const live = (fake: Fake): string[] => ([...fake.rows.values()] as DraftRecord[])
  .filter((row) => !row.meta.deleted).map((row) => String(row.body.bareFacts));

afterEach(cleanup);

describe('words typed while another tab changes the draft', () => {
  it('keeps the typed words on screen, says the draft moved on, and stores them in a copy on the next save', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    act(() => h.result.current.edit(matterOf('typed here')));
    elsewhere(fake, 'd1', 'theirs');

    await act(async () => { await h.result.current.reload(); });

    expect(h.result.current.notice).toBe(AUTOSAVE_ELSEWHERE);
    expect(h.result.current.matter.bareFacts).toBe('typed here');
    await act(async () => { await h.result.current.flush(); });
    expect(live(fake)).toEqual(expect.arrayContaining(['typed here', 'theirs']));
  });

  it('keeps the typed words on screen when the draft was deleted in another tab, and stores them in a copy', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    act(() => h.result.current.edit(matterOf('typed after the delete')));
    remove(fake, 'd1');

    await act(async () => { await h.result.current.reload(); });

    expect(h.result.current.notice).toBe(AUTOSAVE_ELSEWHERE);
    expect(h.result.current.matter.bareFacts).toBe('typed after the delete');
    await act(async () => { await h.result.current.flush(); });
    expect(live(fake)).toContain('typed after the delete');
  });
});

describe('words that never reach the store after the workspace closes', () => {
  it('tells the app the last change was lost once the store has refused every try after the workspace closed', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    fake.store.replaceIf.mockImplementation(async () => false);
    fake.store.put.mockRejectedValue(new Error('store offline'));
    const events: AutosaveLostEvent[] = [];
    const off = subscribeAutosaveLost((event) => events.push(event));
    try {
      const h = mount(fake.store, opening, 1);
      act(() => h.result.current.edit(matterOf('typed and never stored')));
      h.unmount();

      await waitFor(() => expect(events).toHaveLength(1));
      expect(events[0]?.draftId).toBe('d1');
    } finally {
      off();
    }
  });
});
