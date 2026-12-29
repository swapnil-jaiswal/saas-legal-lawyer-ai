// The editor's own conflict copy keeps an unknown top-level field of the record it was made from, the same way
// mergeDrafts' conflict copy does. Invented content only.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftStore } from '../contract';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

const body = (bareFacts: string): Record<string, unknown> => ({ ...emptyMatter(), bareFacts });

const mount = (store: DraftStore, opening: DraftRecord) => {
  let n = 0;
  const options = { store, deviceId: DEVICE, draftId: 'd1', initial: opening,
    now: () => NOW, newId: () => `copy-${++n}`, retryMs: 100_000 };
  return renderHook(() => useMatterAutosave(options));
};

afterEach(cleanup);

it('keeps an unknown top-level record field on the conflict copy the editor makes', async () => {
  const opening: DraftRecord = { ...record({}, body('start')), futureRecordField: { seal: 'kept' } } as DraftRecord;
  const fake = fakeStore([opening]);
  const h = mount(fake.store, opening);
  act(() => h.result.current.edit({ ...emptyMatter(), bareFacts: 'typed here' }));
  const cur = fake.rows.get('d1') as DraftRecord;
  const seen = cur.meta.versions['device-other'] ?? 0;
  fake.rows.set('d1', { ...cur, meta: { ...cur.meta, versions: { ...cur.meta.versions, 'device-other': seen + 1 } },
    body: body('theirs') } as DraftRecord);

  await act(async () => { await h.result.current.flush(); });

  const copy = fake.rows.get('copy-1') as (DraftRecord & { futureRecordField?: unknown }) | undefined;
  expect(copy?.body.bareFacts).toBe('typed here');
  expect(copy?.futureRecordField).toEqual({ seal: 'kept' });
});
