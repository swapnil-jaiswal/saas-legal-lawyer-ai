// A new petition keeps its roman grounds rule beside an empty body and writes it into the body with the first typed
// words. Invented data only.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { repairDraft } from '@arzi/core/draftRepair';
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

  it('keeps the rule beside a fresh petition whose body holds only a page set', async () => {
    const pageSettings = {
      kind: 'arzi-draft-page', version: 1, setId: 's1', setName: 'Invented set',
      fromSet: { alignment: 'justify', fontFamily: 'Times New Roman', paper: { size: 'A4' } }, own: {},
    };
    const opening = record({ groundsNumbering: 'roman' }, { ...emptyMatter(), docTypeId: 'petition', pageSettings });
    const fake = fakeStore([opening]);
    const h = renderHook(() =>
      useMatterAutosave({
        store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: opening,
        now: () => NOW, newId: () => 'copy-1',
      }),
    );
    expect(h.result.current.matter.groundsNumbering).toBeUndefined();

    act(() => h.result.current.edit({ ...emptyMatter(), pageSettings } as unknown as MatterBodyV1));
    expect(h.result.current.matter.groundsNumbering).toBeUndefined();
    await act(async () => { expect(await h.result.current.flush()).toBe(true); });

    const stored = fake.rows.get('d1') as DraftRecord;
    expect(stored.body).not.toHaveProperty('groundsNumbering');
    expect(stored.body).toEqual({ ...emptyMatter(), pageSettings });
  });

  it('leaves the body when the words are cleared, so the next save meets no other editor, and comes back with them', async () => {
    const opening = record({ groundsNumbering: 'roman' }, {});
    const fake = fakeStore([opening]);
    const h = renderHook(() =>
      useMatterAutosave({
        store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: opening,
        now: () => NOW, newId: () => 'copy-1',
      }),
    );
    const type = async (bareFacts: string): Promise<void> => {
      act(() => h.result.current.edit({ ...h.result.current.matter, bareFacts }));
      await act(async () => { expect(await h.result.current.flush()).toBe(true); });
      // The store hands every record back through its repair, as the real one does.
      fake.rows.set('d1', repairDraft(fake.rows.get('d1') as DraftRecord));
    };
    await type('Invented words.');
    await type('');
    expect(fake.rows.get('d1')?.body).not.toHaveProperty('groundsNumbering');
    await type('Other invented words.');
    expect(fake.rows.get('d1')?.body).toMatchObject({ bareFacts: 'Other invented words.', groundsNumbering: 'roman' });
    expect(h.result.current.conflictCopyId).toBeNull();
    expect([...fake.rows.keys()]).toEqual(['d1']);
  });
});
