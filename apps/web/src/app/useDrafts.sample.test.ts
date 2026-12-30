// The sample case is not for filing: a write that would mark the sample Filed is refused, and another status still
// goes through. Invented data only.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore } from './appFakes';

const sampleRecord: DraftRecord = {
  schemaVersion: 1,
  meta: {
    id: 's1', title: 'Sample: writ petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'legal', createdAt: NOW, updatedAt: NOW, versions: { [DEVICE]: 1 }, revision: 1,
    deleted: false, sample: true,
  },
  body: { sample: true },
};

const openHook = (store = fakeStore([sampleRecord]).store) => {
  const sync = fakeStartSync();
  const openStore = async () => store;
  const deviceIdFor = () => DEVICE;
  const now = () => NOW;
  const newId = () => 'new-1';
  const hook = renderHook(() =>
    useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor, startSync: sync.startSync, now, newId }),
  );
  return { hook, store };
};

describe('updateMeta on the sample case', () => {
  it('refuses to mark the sample Filed, and still writes another status', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    let refused: boolean | undefined;
    await act(async () => { refused = await hook.result.current.updateMeta('s1', { status: 'filed' }); });
    expect(refused).toBe(false);
    expect(store.replaceIf).not.toHaveBeenCalled();
    expect((await store.get('s1'))?.meta.status).toBe('in_progress');

    let written: boolean | undefined;
    await act(async () => { written = await hook.result.current.updateMeta('s1', { status: 'ready' }); });
    expect(written).toBe(true);
    expect((await store.get('s1'))?.meta.status).toBe('ready');
  });
});

describe('createDraft and the sample mark', () => {
  const bodyWithMark = () => ({ sample: true, kind: 'matter', version: 1 });

  it('writes the sample mark in the meta and the body for the sample itself', async () => {
    const { hook, store } = openHook(fakeStore().store);
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    let id: string | null = null;
    await act(async () => {
      id = await hook.result.current.createDraft({ title: 'Sample: writ petition', paperSize: 'legal', docType: 'petition',
        startBody: bodyWithMark() as never, sample: true });
    });
    expect(id).toBe('new-1');
    const written = store.put.mock.calls[0]?.[0];
    expect(written?.meta.sample).toBe(true);
    expect((written?.body as { sample?: unknown }).sample).toBe(true);
  });

  it('writes the sample mark in the meta and the body for a paper made from the sample', async () => {
    const { hook, store } = openHook(fakeStore().store);
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    let id: string | null = null;
    await act(async () => {
      id = await hook.result.current.createDraft({ title: 'Invented stay application', paperSize: 'legal', docType: 'stay',
        startBody: bodyWithMark() as never });
    });
    expect(id).toBe('new-1');
    const written = store.put.mock.calls[0]?.[0];
    expect(written?.meta.sample).toBe(true);
    expect((written?.body as { sample?: unknown }).sample).toBe(true);
  });
});
