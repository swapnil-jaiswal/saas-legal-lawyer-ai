// A new writ petition stores the rule that its grounds are numbered (i), (ii), (iii); a draft made before it
// carries no key and keeps its letters. A stay application stores none. Invented data only.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore } from './appFakes';

const openHook = (store = fakeStore().store) => {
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

describe('a new draft and its grounds numbering', () => {
  it('keeps the roman grounds rule beside an empty body on a new writ petition', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(() => hook.result.current.createDraft({ title: 'Invented writ', paperSize: 'A4', docType: 'petition' }));
    const written = store.put.mock.calls[0]?.[0];
    if (written === undefined) throw new Error('nothing was stored');
    expect(written.body).toEqual({ ...emptyMatter(), caseDetails: { court: 'Allahabad High Court', bench: 'Lucknow Bench' }, paperLayout: 2 });
    expect(written.meta.groundsNumbering).toBe('roman');
  });

  it('stores no grounds rule on a stay application', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(() => hook.result.current.createDraft({ title: 'Invented stay', paperSize: 'A4', docType: 'stay' }));
    const written = store.put.mock.calls[0]?.[0];
    if (written === undefined) throw new Error('nothing was stored');
    expect(Object.hasOwn(written.body, 'groundsNumbering')).toBe(false);
  });

  it('gives a new paper from an old lettered draft the new rule and drops the old one from a stay', async () => {
    const source = { ...emptyMatter(), groundsNumbering: 'letters' as const,
      sections: { grounds: { sectionId: 'grounds' as const, status: 'drafted' as const, currentRev: 1,
        staleBecause: null, revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'g1', text: 'Invented ground.', factIds: [], basis: null }] }] } } };
    const first = openHook();
    await waitFor(() => expect(first.hook.result.current.drafts).not.toBeNull());
    await act(() => first.hook.result.current.createDraft({ title: 'Invented new petition', paperSize: 'A4', docType: 'petition', startBody: source }));
    expect(first.store.put.mock.calls[0]?.[0]?.body).toMatchObject({ groundsNumbering: 'roman' });
    const second = openHook();
    await waitFor(() => expect(second.hook.result.current.drafts).not.toBeNull());
    await act(() => second.hook.result.current.createDraft({ title: 'Invented stay from paper', paperSize: 'A4', docType: 'stay', startBody: source }));
    expect(Object.hasOwn(second.store.put.mock.calls[0]?.[0]?.body ?? {}, 'groundsNumbering')).toBe(false);
  });
});
