// The court template chosen when a new writ petition is made travels with the draft body, like its other stored
// choices. No choice writes no key, so a Lucknow draft and every draft saved before this change are stored as before.
import { readMatter } from './matterBody';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CourtTemplateId } from '@arzi/core/templateData';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1 } from '@arzi/core/matter';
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
    expect(written.body).toEqual({ ...emptyMatter(), caseDetails: { court: 'Allahabad High Court', bench: 'Lucknow Bench' }, paperLayout: 2 });
  });

  it('types the template id as the known court template ids only', () => {
    const known: NewDraftInput = { title: 'Invented Delhi writ', paperSize: 'A4', templateId: 'delhi-hc' };
    const union: CourtTemplateId | undefined = known.templateId;
    expect(union).toBe('delhi-hc');
    // @ts-expect-error a template id outside the shipped catalogue is refused by the type checker
    const unknown: NewDraftInput = { title: 'Invented Delhi writ', paperSize: 'A4', templateId: 'delhi' };
    expect(unknown.templateId).toBe('delhi');
  });

  it('writes the chosen High Court and bench into a new writ at creation', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(() => hook.result.current.createDraft({ title: 'Invented Lucknow writ', paperSize: 'legal', docType: 'petition' }));
    const written = store.put.mock.calls[0]?.[0];
    if (written === undefined) throw new Error('nothing was stored');
    expect(written.body).toMatchObject({
      paperLayout: 2, caseDetails: { court: 'Allahabad High Court', bench: 'Lucknow Bench' },
    });
    expect(readMatter(written.body).ok).toBe(true);
  });

  it('writes only the court of the Delhi High Court template, with no bench', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(() => hook.result.current.createDraft({ title: 'Invented Delhi writ', paperSize: 'A4', docType: 'petition', templateId: 'delhi-hc' }));
    const written = store.put.mock.calls[0]?.[0];
    if (written === undefined) throw new Error('nothing was stored');
    expect(written.body).toMatchObject({ templateId: 'delhi-hc', caseDetails: { court: 'Delhi High Court' } });
    expect((written.body as { caseDetails?: Record<string, string> }).caseDetails).not.toHaveProperty('bench');
  });

  it('writes no bench into a new district paper', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(() => hook.result.current.createDraft({ title: 'Invented injunction', paperSize: 'legal', docType: 'injunction_application' }));
    const written = store.put.mock.calls[0]?.[0];
    if (written === undefined) throw new Error('nothing was stored');
    const details = (written.body as { caseDetails?: Record<string, string> }).caseDetails;
    expect(details).toEqual({ court: 'Allahabad High Court' });
    expect(details).not.toHaveProperty('bench');
  });

  it('never writes over a court or bench the starting body already holds', async () => {
    const typed: MatterBodyV1 = { ...emptyMatter(), caseDetails: { court: 'Invented Forum', bench: 'Invented Bench' },
      bareFacts: 'Invented facts.' };
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(() => hook.result.current.createDraft({ title: 'Invented copy', paperSize: 'legal', docType: 'petition', startBody: typed }));
    const written = store.put.mock.calls[0]?.[0];
    if (written === undefined) throw new Error('nothing was stored');
    expect((written.body as { caseDetails?: unknown }).caseDetails).toEqual({ court: 'Invented Forum', bench: 'Invented Bench' });
  });
});
