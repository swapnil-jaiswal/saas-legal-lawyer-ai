// A diary entry the advocate writes on this device is saved with a mark of that save, so when another device wrote
// over the same hearing meanwhile, the join keeps both texts. Entries this device didn't change get no new mark.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { addEntry, changeEntry, readDiary } from '@arzi/core/caseDiary';
import { markDiarySave } from '@arzi/core/diaryWriters';
import { bumpVersion, mergeDrafts } from '@arzi/core/drafts';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftRecord } from '@arzi/core/types';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

const LATER = '2099-01-01T10:00:00.000Z';
const LATEST = '2099-01-01T11:00:00.000Z';
const input = (orderNote: string) => ({ hearingDate: '2031-04-02', orderNote, nextDate: null, courtOrJudge: '', toDo: '' });

afterEach(cleanup);

it('keeps the words saved here when another device wrote over the same hearing', async () => {
  const diary = addEntry(addEntry([], input('First form.'), NOW, () => 'e1'), input('Untouched.'), NOW, () => 'e2');
  const opening = record({}, { ...emptyMatter(), diary });
  const fake = fakeStore([opening]);
  const hook = renderHook(() => useMatterAutosave({
    store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: opening, now: () => LATER, newId: () => 'copy-1',
  }));
  act(() => {
    hook.result.current.editWith((matter) => ({
      ...matter, diary: changeEntry(readDiary(matter.diary), 'e1', { orderNote: 'Written here.' }, LATER) }));
  });
  await act(async () => { await hook.result.current.flush(); });
  const here = fake.rows.get('d1')!;
  expect(Object.keys(here.meta.diaryBy ?? {})).toEqual(['e1']);

  const there: DraftRecord = markDiarySave(opening, { ...opening, meta: bumpVersion(opening.meta, 'other', LATEST),
    body: { ...opening.body, diary: changeEntry(diary, 'e1', { orderNote: 'Written there.' }, LATEST) } }, 'other');
  const merged = mergeDrafts(here, there, LATEST, () => 'copy-2');
  const notes = (draft: DraftRecord | null) => readDiary(draft?.body.diary).map((entry) => entry.orderNote).sort();
  expect(notes(merged.record)).toEqual(['Untouched.', 'Written there.']);
  expect(notes(merged.conflictCopy)).toEqual(['Untouched.', 'Written here.']);
  expect(merged.conflictCopy?.meta.diaryBy).toBeUndefined();
});
