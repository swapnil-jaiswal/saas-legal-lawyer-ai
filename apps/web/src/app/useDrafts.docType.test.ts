// Piece W2-DRAFTS: a new draft is stored with the document type its advocate chose, on the draft's own meta. A draft
// made without a choice (the version 1 form) is stored without the field at all, so a stored record written here is
// exactly what version 1 wrote.
import { repairDraft } from '@arzi/core/draftRepair';
import { readMatter } from './matterBody';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore } from './appFakes';

// Every dependency is built once: useDrafts opens the store in an effect, so a new function on each render would
// reopen it for ever.
const openHook = (store = fakeStore().store) => {
  const sync = fakeStartSync();
  const openStore = async () => store;
  const deviceIdFor = () => DEVICE;
  const now = () => NOW;
  const newId = () => 'new-1';
  const hook = renderHook(() =>
    useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor, startSync: sync.startSync, now, newId }),
  );
  return { hook, store, sync };
};

describe('useDrafts and the document type', () => {
  it('stores the chosen type on the new draft meta', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    await act(() => hook.result.current.createDraft({ title: 'Invented stay', paperSize: 'A4', docType: 'stay' }));

    expect(store.put).toHaveBeenCalledWith(
      expect.objectContaining({ meta: expect.objectContaining({ title: 'Invented stay', docType: 'stay' }) }),
    );
  });

  it('writes no docType key when the form had no type to choose', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    await act(() => hook.result.current.createDraft({ title: 'Invented petition', paperSize: 'A4' }));

    const written = store.put.mock.calls[0]?.[0];
    if (written === undefined) throw new Error('nothing was stored');
    expect(Object.hasOwn(written.meta, 'docType')).toBe(false);
  });

  it('a Hindi draft holds its language, its numerals and its type from its first save', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(() => hook.result.current.createDraft({ title: 'Invented notice', paperSize: 'A4', docType: 'notice_tpa_106',
      draftLanguage: 'hi', draftNumerals: 'devanagari' }));
    const body = store.put.mock.calls[0]?.[0]?.body ?? {};
    expect(body).toMatchObject({ draftLanguage: 'hi', draftNumerals: 'devanagari', docTypeId: 'notice_tpa_106' });
    expect(readMatter(body).ok).toBe(true);
  });

  it('saves the notice Filed under screen default into a new notice draft', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(() => hook.result.current.createDraft({ title: 'Invented notice', paperSize: 'A4', docType: 'notice_ni_138' }));
    const written = store.put.mock.calls[0]?.[0];
    if (written === undefined) throw new Error('nothing was stored');
    expect(written.body).toMatchObject({
      docAnswers: { filed_under: 'Section 138 of the Negotiable Instruments Act, 1881' },
    });
    const repaired = repairDraft(written);
    expect(repaired.body).toMatchObject({
      docAnswers: { filed_under: 'Section 138 of the Negotiable Instruments Act, 1881' },
    });
    expect(readMatter(repaired.body).ok).toBe(true);
  });

  it('an English draft is stored empty, as version 1 stored it', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(() => hook.result.current.createDraft({ title: 'Invented petition', paperSize: 'A4', draftLanguage: 'en',
      draftNumerals: 'devanagari' }));
    expect(store.put.mock.calls[0]?.[0]?.body).toEqual({ paperLayout: 2 });
  });
});
