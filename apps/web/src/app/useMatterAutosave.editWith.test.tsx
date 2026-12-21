// editWith (review 7 Blocker, Save all): changes made one after another in the same turn each build on the newest
// body, so the second never writes over the first, and one flush stores both. An unreadable body answers false, so a
// caller never reports its words as saved.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import { paperChoicesOf } from '@arzi/core/paperChoices';
import type { DraftStore } from '../contract';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';
import { choosePartyLabels } from '../features/doctype/partyLabelsChoice';

const NOW_FN = () => NOW;
const NEW_ID = () => 'copy-1';

const mount = (store: DraftStore, opening: DraftRecord) =>
  renderHook(() => useMatterAutosave({ store, deviceId: DEVICE, draftId: 'd1', initial: opening, now: NOW_FN, newId: NEW_ID }));

afterEach(() => {
  cleanup();
});

describe('editWith builds on the newest body', () => {
  it('two changes in one turn both reach the store', async () => {
    const stored = record({}, { ...emptyMatter() });
    const fake = fakeStore([stored]);
    const h = mount(fake.store, stored);
    let first = false;
    let second = false;
    act(() => {
      // No render between the two: the second must see the first.
      first = h.result.current.editWith((current) => ({ ...current, bareFacts: 'typed first' }));
      second = h.result.current.editWith((current) => ({ ...current, reliefSought: `${current.bareFacts} and second` }));
    });
    expect(first).toBe(true);
    expect(second).toBe(true);
    expect(h.result.current.matter.bareFacts).toBe('typed first');
    expect(h.result.current.matter.reliefSought).toBe('typed first and second');
    let flushed = false;
    await act(async () => {
      flushed = await h.result.current.flush();
    });
    expect(flushed).toBe(true);
    const body = fake.rows.get('d1')?.body as { bareFacts: string; reliefSought: string };
    expect(body.bareFacts).toBe('typed first');
    expect(body.reliefSought).toBe('typed first and second');
  });

  it('answers false on an unreadable body and changes nothing', () => {
    const stored = record({}, { kind: 'matter', version: 2, surveyNote: 'written by a newer build' });
    const fake = fakeStore([stored]);
    const h = mount(fake.store, stored);
    let answered = true;
    let asked = false;
    act(() => {
      answered = h.result.current.editWith((current) => {
        asked = true;
        return { ...current, bareFacts: 'typed anyway' };
      });
    });
    expect(answered).toBe(false);
    expect(asked).toBe(false);
    expect(h.result.current.matter.bareFacts).toBe('');
    expect(fake.rows.get('d1')).toEqual(stored);
  });

  it('writes a party-label choice through editWith and clears the writer on unmount', () => {
    const stored = record({}, { ...emptyMatter() });
    const fake = fakeStore([stored]);
    const h = mount(fake.store, stored);
    let accepted = false;
    act(() => {
      accepted = choosePartyLabels('plaintiff_defendant');
    });
    expect(accepted).toBe(true);
    expect(paperChoicesOf(h.result.current.matter).partyLabels).toBe('plaintiff_defendant');
    h.unmount();
    expect(choosePartyLabels('appellant_respondent')).toBe(false);
  });

  it('refuses a party-label choice on an unreadable body and writes nothing', () => {
    const stored = record({}, { kind: 'matter', version: 2, surveyNote: 'written by a newer build' });
    const fake = fakeStore([stored]);
    mount(fake.store, stored);
    let accepted = true;
    act(() => {
      accepted = choosePartyLabels('plaintiff_defendant');
    });
    expect(accepted).toBe(false);
    expect(fake.rows.get('d1')).toEqual(stored);
  });
});
