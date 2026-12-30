// A new draft takes the advocate's own name, enrolment and place from My details when it is made; the court and
// bench come from the template. Nothing else in the matter or the request changes.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { saveMyDetails } from '../features/settings/myDetails';
import type { DraftRecord } from '@arzi/core/types';
import { repairDraft } from '@arzi/core/draftRepair';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

const openHook = (store = fakeStore().store) => {
  const sync = fakeStartSync();
  const openStore = async () => store;
  const deviceIdFor = () => DEVICE;
  const now = () => NOW;
  const newId = () => 'new-7';
  const hook = renderHook(() =>
    useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor, startSync: sync.startSync, now, newId }),
  );
  return { hook, store };
};

describe('a new draft and My details', () => {
  it('takes the details into the draft it writes and marks them', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    let id: string | null = null;
    await act(async () => {
      id = await hook.result.current.createDraft({
        title: 'Invented writ', paperSize: 'A4',
        myDetails: { name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', place: 'Zentapur' },
      });
    });
    expect(id).toBe('new-7');
    const written = store.put.mock.calls.at(-1)?.[0] as { body: { caseDetails?: Record<string, string>; myDetailsFields?: string[] } };
    expect(written.body.caseDetails).toEqual({
      court: 'Allahabad High Court', bench: 'Lucknow Bench',
      advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0001/2026', place: 'Zentapur',
    });
    expect(written.body.myDetailsFields).toEqual(['advocateName', 'advocateEnrolment', 'place']);
  });

  it('writes no details when none are given', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(async () => {
      await hook.result.current.createDraft({ title: 'Invented writ', paperSize: 'A4' });
    });
    const written = store.put.mock.calls.at(-1)?.[0] as { body: Record<string, unknown> };
    expect(written.body.caseDetails).toEqual({ court: 'Allahabad High Court', bench: 'Lucknow Bench' });
    expect(written.body.myDetailsFields).toBeUndefined();
  });
});

describe('a new draft takes the saved My details of the signed-in account', () => {
  afterEach(() => window.localStorage.clear());

  it('fills the paper address and mobile that the caller did not pass', async () => {
    saveMyDetails('sub-0001', {
      name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', address: '1 Invented Lane, Zentapur',
      place: 'Zentapur', phone: '0000000000', court: '', bench: '',
    });
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(async () => {
      await hook.result.current.createDraft({
        title: 'Invented writ', paperSize: 'legal', docType: 'petition',
        myDetails: { name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', place: 'Zentapur' },
      });
    });
    const written = store.put.mock.calls.at(-1)?.[0] as { body: Record<string, unknown> };
    expect(written.body).toMatchObject({
      caseDetails: { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0001/2026', place: 'Zentapur' },
      fieldValues: { 'vakalatnama.address': '1 Invented Lane, Zentapur', 'vakalatnama.mobile': '0000000000' },
    });
  });

  it('fills only the paper fields when only the address and phone are saved', async () => {
    saveMyDetails('sub-0001', {
      name: '', enrolment: '', address: '1 Invented Lane, Zentapur', place: '', phone: '0000000000',
      court: '', bench: '',
    });
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(async () => {
      await hook.result.current.createDraft({ title: 'Invented writ', paperSize: 'legal', docType: 'petition' });
    });
    const written = store.put.mock.calls.at(-1)?.[0] as { body: Record<string, unknown> };
    expect(written.body.fieldValues).toEqual({
      'vakalatnama.address': '1 Invented Lane, Zentapur', 'vakalatnama.mobile': '0000000000',
    });
    expect(written.body.myDetailsFields).toBeUndefined();
  });
});

describe('a new draft, My details and the paper fields that print them', () => {
  it('fills the vakalatnama address and mobile from My details', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(async () => {
      await hook.result.current.createDraft({
        title: 'Invented writ', paperSize: 'legal', docType: 'petition',
        myDetails: { name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', address: '1 Invented Lane, Zentapur',
          place: 'Zentapur', phone: '0000000000' },
      });
    });
    const written = store.put.mock.calls.at(-1)?.[0] as { body: Record<string, unknown> };
    expect(written.body).toMatchObject({
      caseDetails: { court: 'Allahabad High Court', bench: 'Lucknow Bench', advocateName: 'Zorvan Quillfeather',
        advocateEnrolment: 'UP/0001/2026', place: 'Zentapur' },
      fieldValues: { 'vakalatnama.address': '1 Invented Lane, Zentapur', 'vakalatnama.mobile': '0000000000' },
      myDetailsFields: ['advocateName', 'advocateEnrolment', 'place'],
    });
  });

  it('leaves the papers fields empty when My details is empty', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(async () => {
      await hook.result.current.createDraft({ title: 'Invented writ', paperSize: 'legal', docType: 'petition',
        myDetails: { name: '', enrolment: '', address: '', place: '', phone: '' } });
    });
    const written = store.put.mock.calls.at(-1)?.[0] as { body: Record<string, unknown> };
    expect(written.body).not.toHaveProperty('fieldValues');
    expect(written.body).not.toHaveProperty('myDetailsFields');
    expect((written.body as { caseDetails?: Record<string, string> }).caseDetails)
      .toEqual({ court: 'Allahabad High Court', bench: 'Lucknow Bench' });
  });

  it('keeps the filled values through a save, a reload and a save again without a conflict copy', async () => {
    const fake = fakeStore();
    const { hook, store } = openHook(fake.store);
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    let id: string | null = null;
    await act(async () => {
      id = await hook.result.current.createDraft({
        title: 'Invented writ', paperSize: 'legal', docType: 'petition',
        myDetails: { name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', address: '1 Invented Lane, Zentapur',
          place: 'Zentapur', phone: '0000000000' },
      });
    });
    expect(id).toBe('new-7');
    const first = fake.rows.get('new-7') as DraftRecord;
    // The store hands every record back through its repair, as the real one does on reload.
    fake.rows.set('new-7', repairDraft(first));
    const opening = fake.rows.get('new-7') as DraftRecord;
    const h = renderHook(() => useMatterAutosave({ store, deviceId: DEVICE, draftId: 'new-7', initial: opening,
      now: () => NOW, newId: () => 'copy-1' }));
    act(() => h.result.current.edit({ ...h.result.current.matter, bareFacts: 'Invented facts.' }));
    await act(async () => { expect(await h.result.current.flush()).toBe(true); });
    fake.rows.set('new-7', repairDraft(fake.rows.get('new-7') as DraftRecord));
    const second = fake.rows.get('new-7') as DraftRecord;
    expect(second.body).toMatchObject({
      caseDetails: { court: 'Allahabad High Court', bench: 'Lucknow Bench', advocateName: 'Zorvan Quillfeather',
        advocateEnrolment: 'UP/0001/2026', place: 'Zentapur' },
      fieldValues: { 'vakalatnama.address': '1 Invented Lane, Zentapur', 'vakalatnama.mobile': '0000000000' },
      myDetailsFields: ['advocateName', 'advocateEnrolment', 'place'],
    });
    expect(h.result.current.conflictCopyId).toBeNull();
    expect([...fake.rows.keys()]).toEqual(['new-7']);
  });
});
