// Piece PG6-WIRE: a draft made from a default set starts with a copy of that set's values in its body, and a named
// paper in the set is the paper the draft's meta holds (decision 8 of pageFormat.ts). A draft made without page
// settings is stored exactly as before, which the tests beside this one already pin.
import { act, renderHook, waitFor } from '@testing-library/react';
import { emptyMatter } from '@arzi/core/matterOps';
import { describe, expect, it } from 'vitest';
import { draftSettingsFromSet } from '@arzi/core/pageSets';
import { readMatter } from './matterBody';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore } from './appFakes';

const SET = { id: 'set-1', name: 'Invented Forum Pages', values: { topMm: 20, fontSizePt: 12 },
  updatedAt: NOW };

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

const written = (store: ReturnType<typeof fakeStore>['store']) => {
  const record = store.put.mock.calls[0]?.[0];
  if (record === undefined) throw new Error('nothing was stored');
  return record;
};

describe('useDrafts and the page settings of a new draft', () => {
  it("writes a copy of the set's values into the body of an English draft", async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    await act(() => hook.result.current.createDraft({ title: 'Invented pages writ', paperSize: 'A4',
      docType: 'petition', draftLanguage: 'en', pageSettings: draftSettingsFromSet(SET) }));

    const body = written(store).body;
    expect(body).toMatchObject({
      pageSettings: { kind: 'arzi-draft-page', version: 1, setId: 'set-1', setName: 'Invented Forum Pages',
        fromSet: { topMm: 20, fontSizePt: 12 }, own: {} },
      docTypeId: 'petition',
    });
    // The body is still a body this build reads; the copy is an extension field it leaves untouched.
    expect(readMatter(body).ok).toBe(true);
    expect(Object.hasOwn(body, 'draftLanguage')).toBe(false);
  });

  it('keeps the language of a Hindi draft beside the copy', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    await act(() => hook.result.current.createDraft({ title: 'Invented notice', paperSize: 'A4',
      docType: 'notice_tpa_106', draftLanguage: 'hi', draftNumerals: 'devanagari',
      pageSettings: draftSettingsFromSet(SET) }));

    const body = written(store).body;
    expect(body).toMatchObject({ draftLanguage: 'hi', draftNumerals: 'devanagari', docTypeId: 'notice_tpa_106' });
    expect(body).toHaveProperty('pageSettings.fromSet.topMm', 20);
  });

  it('a named paper in the set is the paper the draft is set on', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    await act(() => hook.result.current.createDraft({ title: 'Invented legal writ', paperSize: 'A4',
      pageSettings: draftSettingsFromSet({ ...SET, values: { ...SET.values, paper: { size: 'legal' } } }) }));

    expect(written(store).meta.paperSize).toBe('legal');
  });

  it('a custom paper leaves the paper of the draft as the form asked', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    await act(() => hook.result.current.createDraft({ title: 'Invented custom writ', paperSize: 'A4',
      pageSettings: draftSettingsFromSet({ ...SET, values: { paper: { size: 'custom', widthMm: 210, heightMm: 330 } } }) }));

    expect(written(store).meta.paperSize).toBe('A4');
  });

  it('a draft made without page settings is stored empty, as before', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    await act(() => hook.result.current.createDraft({ title: 'Invented petition', paperSize: 'A4' }));

    expect(written(store).body).toEqual({ ...emptyMatter(), caseDetails: { court: 'Allahabad High Court', bench: 'Lucknow Bench' }, paperLayout: 2 });
    expect(written(store).meta.paperSize).toBe('A4');
  });
});
