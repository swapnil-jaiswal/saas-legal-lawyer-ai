// The title-variant answer a paper carries is kept beside the body, so the drafts list names the paper as it is.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { repairDraft } from '@arzi/core/draftRepair';
import { calendarCaseOfMeta } from '../features/calendar/draftsCalendar';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

afterEach(() => cleanup());

const bail = (beforeArrest: boolean, bareFacts = 'Invented facts.'): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'criminal_application', docAnswers: { before_arrest: beforeArrest }, bareFacts,
});

describe('the title variant beside the body', () => {
  it('keeps the choice across save, reload and save, and names the paper from the drafts list', async () => {
    const opening = record({ docType: 'criminal_application' }, {});
    const fake = fakeStore([opening]);
    const h = renderHook(() => useMatterAutosave({
      store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: opening, now: () => NOW, newId: () => 'copy-1',
    }));
    act(() => h.result.current.edit(bail(true)));
    await act(async () => { expect(await h.result.current.flush()).toBe(true); });
    fake.rows.set('d1', repairDraft(fake.rows.get('d1') as DraftRecord));
    expect(fake.rows.get('d1')?.meta.titleVariant).toEqual({ question: 'before_arrest', answer: true });
    expect(calendarCaseOfMeta(fake.rows.get('d1')!.meta).reference)
      .toBe('Application for anticipatory bail, case number not entered');
    h.unmount();

    const reloaded = fake.rows.get('d1') as DraftRecord;
    const h2 = renderHook(() => useMatterAutosave({
      store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: reloaded, now: () => NOW, newId: () => 'copy-2',
    }));
    act(() => h2.result.current.edit({ ...reloaded.body, bareFacts: 'Other invented facts.' } as unknown as MatterBodyV1));
    await act(async () => { expect(await h2.result.current.flush()).toBe(true); });
    expect([...fake.rows.keys()]).toEqual(['d1']);
    expect(fake.rows.get('d1')?.meta.titleVariant).toEqual({ question: 'before_arrest', answer: true });

    act(() => h2.result.current.edit(bail(false, 'Other invented facts.')));
    await act(async () => { expect(await h2.result.current.flush()).toBe(true); });
    expect(fake.rows.get('d1')?.meta.titleVariant).toBeUndefined();
    expect(calendarCaseOfMeta(fake.rows.get('d1')!.meta).reference).toBe('Bail application, case number not entered');
  });
});
