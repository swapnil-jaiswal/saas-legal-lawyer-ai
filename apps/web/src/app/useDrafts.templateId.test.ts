// The court template chosen when a new writ petition is made travels with the draft body, like its other stored
// choices. No choice writes no key, so a Lucknow draft and every draft saved before this change are stored as before.
import { readMatter } from './matterBody';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CourtTemplateId } from '@arzi/core/templateData';
import { useDrafts } from './useDrafts';
import type { NewDraftInput } from './useDrafts';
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
  return { hook, store, sync };
};

describe('useDrafts and the chosen court template', () => {
  it('stores the chosen template id in the new draft body', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    await act(() => hook.result.current.createDraft({
      title: 'Invented Delhi writ', paperSize: 'A4', docType: 'petition', templateId: 'delhi-hc',
    }));

    const written = store.put.mock.calls[0]?.[0];
    if (written === undefined) throw new Error('nothing was stored');
    expect(written.body).toMatchObject({ templateId: 'delhi-hc', docTypeId: 'petition' });
    expect(readMatter(written.body).ok).toBe(true);
  });

  it('writes no templateId key when the default court is used', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    await act(() => hook.result.current.createDraft({
      title: 'Invented Lucknow writ', paperSize: 'A4', docType: 'petition',
    }));

    const written = store.put.mock.calls[0]?.[0];
    if (written === undefined) throw new Error('nothing was stored');
    expect(Object.hasOwn(written.body, 'templateId')).toBe(false);
    expect(written.body).toEqual({ groundsNumbering: 'roman' });
  });

  it('types the template id as the known court template ids only', () => {
    const known: NewDraftInput = { title: 'Invented Delhi writ', paperSize: 'A4', templateId: 'delhi-hc' };
    const union: CourtTemplateId | undefined = known.templateId;
    expect(union).toBe('delhi-hc');
    // @ts-expect-error a template id outside the shipped catalogue is refused by the type checker
    const unknown: NewDraftInput = { title: 'Invented Delhi writ', paperSize: 'A4', templateId: 'delhi' };
    expect(unknown.templateId).toBe('delhi');
  });
});
