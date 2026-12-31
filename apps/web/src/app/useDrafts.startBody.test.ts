// F1: a draft that starts with a body made from another case. What the form and the settings decide always wins over the
// starting body, and a draft made without one is stored exactly as before. Invented data only.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { filedUnderAnswer } from '@arzi/core/filedUnder';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { useDrafts } from './useDrafts';
import type { NewDraftInput } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore } from './appFakes';
import { readMatter } from './matterBody';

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

const START: MatterBodyV1 = { ...emptyMatter(), bareFacts: 'दुकान बंद है।', caseDetails: { court: 'Invented High Court' },
  parties: [{ id: 'a', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'h', role: 'other_person', order: 2, name: 'Zentapur School', aliases: [], description: '', hidden: true }] };
const make = async (over: Partial<NewDraftInput>) => {
  const { hook, store } = openHook();
  await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
  let id: string | null = null;
  await act(async () => { id = await hook.result.current.createDraft({ title: 'Invented paper', paperSize: 'A4', docType: 'stay', ...over }); });
  const written = store.put.mock.calls[0]?.[0];
  if (written === undefined) throw new Error('nothing was stored');
  expect(store.put).toHaveBeenCalledOnce();
  return { id, written };
};

describe('createDraft with a starting body', () => {
  it('stores the body in the first save, under a new id, with the type of the form', async () => {
    const { id, written } = await make({ startBody: START });
    expect(id).toBe('new-1');
    expect(written.meta).toMatchObject({ id: 'new-1', docType: 'stay', revision: 1, status: 'in_progress', dueDate: null, nextDate: null });
    expect(written.body).toEqual({ ...START, docTypeId: 'stay', paperLayout: 2 });
    expect(readMatter(written.body)).toEqual({ ok: true, matter: written.body });
  });

  it('adds the language, the numerals, the template and the page values of the form', async () => {
    const { written } = await make({ startBody: START, docType: 'petition', draftLanguage: 'hi', draftNumerals: 'devanagari', templateId: 'delhi-hc' });
    expect(written.body).toEqual({ ...START, docTypeId: 'petition', templateId: 'delhi-hc', draftLanguage: 'hi', draftNumerals: 'devanagari', groundsNumbering: 'roman', paperLayout: 2 });
  });

  it('keeps no type, template, language or numerals that only the starting body holds', async () => {
    const stray: MatterBodyV1 = { ...START, docTypeId: 'petition', templateId: 'delhi-hc', draftLanguage: 'hi', draftNumerals: 'devanagari' };
    expect((await make({ startBody: stray, draftLanguage: 'en' })).written.body).toEqual({ ...START, docTypeId: 'stay', paperLayout: 2 });
  });

  it('never changes the starting body', async () => {
    const before = structuredClone(START);
    const { written } = await make({ startBody: START, draftLanguage: 'hi' });
    expect(written.body).toMatchObject({ bareFacts: START.bareFacts, draftLanguage: 'hi' });
    expect(START).toEqual(before);
  });

  it('keeps an old notice draft Filed under answer in its legacy interview over the screen default', async () => {
    const startBody: MatterBodyV1 = {
      ...emptyMatter(),
      docTypeId: 'notice_ni_138',
      interview: [{ key: 'filed_under', answer: 'Invented old provision', notApplicable: false, answeredAt: NOW }],
    };
    const { written } = await make({ startBody, docType: 'notice_ni_138' });
    const read = readMatter(written.body);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(filedUnderAnswer(read.matter, definitionFor('notice_ni_138')!)).toBe('Invented old provision');
  });
});
