// A new petition keeps its roman grounds rule beside an empty body and writes it into the body with the first typed
// words. Invented data only.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

afterEach(() => cleanup());

describe('the grounds rule of a new petition', () => {
  it('moves from beside the body into it with the first typed words', async () => {
    const opening = record({ groundsNumbering: 'roman' }, {});
    const fake = fakeStore([opening]);
    const h = renderHook(() =>
      useMatterAutosave({
        store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: opening,
        now: () => NOW, newId: () => 'copy-1',
      }),
    );
    expect(h.result.current.matter.groundsNumbering).toBeUndefined();

    act(() => h.result.current.edit({ ...emptyMatter(), bareFacts: 'Invented words.' }));
    expect(h.result.current.matter.groundsNumbering).toBe('roman');
    await act(async () => { expect(await h.result.current.flush()).toBe(true); });

    const stored = fake.rows.get('d1') as DraftRecord;
    expect(stored.body).toMatchObject({ bareFacts: 'Invented words.', groundsNumbering: 'roman' });
  });
});
