// A new draft takes court, bench and the advocate's own details from My details when it is made; nothing else in
// the matter or the request changes.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore } from './appFakes';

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
        myDetails: { court: 'Allahabad High Court', bench: 'Lucknow Bench', name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', place: 'Zentapur' },
      });
    });
    expect(id).toBe('new-7');
    const written = store.put.mock.calls.at(-1)?.[0] as { body: { caseDetails?: Record<string, string>; myDetailsFields?: string[] } };
    expect(written.body.caseDetails).toEqual({
      court: 'Allahabad High Court', bench: 'Lucknow Bench', advocateName: 'Zorvan Quillfeather',
      advocateEnrolment: 'UP/0001/2026', place: 'Zentapur',
    });
    expect(written.body.myDetailsFields).toEqual(['court', 'bench', 'advocateName', 'advocateEnrolment', 'place']);
  });

  it('writes no details when none are given', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    await act(async () => {
      await hook.result.current.createDraft({ title: 'Invented writ', paperSize: 'A4' });
    });
    const written = store.put.mock.calls.at(-1)?.[0] as { body: Record<string, unknown> };
    expect(written.body.caseDetails).toBeUndefined();
    expect(written.body.myDetailsFields).toBeUndefined();
  });
});
