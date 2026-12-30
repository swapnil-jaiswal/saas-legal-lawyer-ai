// A draft created now carries the mark of the new paper layout in its saved body; an old draft has none and is read
// as old unless the mark is exactly 2. Invented data only.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { isNewPaperLayout, NEW_PAPER_LAYOUT } from '../../../../packages/core/src/paperLayout';
import { parseMatterBody, emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { useDrafts } from './useDrafts';
import type { NewDraftInput } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore } from './appFakes';
import { readMatter } from './matterBody';

const make = async (over: Partial<NewDraftInput>) => {
  const store = fakeStore().store;
  const sync = fakeStartSync();
  const openStore = async () => store;
  const deviceIdFor = () => DEVICE;
  const now = () => NOW;
  const newId = () => 'new-1';
  const hook = renderHook(() =>
    useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor,
      startSync: sync.startSync, now, newId }),
  );
  await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
  await act(async () => { await hook.result.current.createDraft({ title: 'Invented paper', paperSize: 'A4', ...over }); });
  const written = store.put.mock.calls[0]?.[0];
  if (written === undefined) throw new Error('nothing was stored');
  return written as { body: Record<string, unknown> };
};

describe('the mark of a new draft', () => {
  it('is written in the saved body by the function that creates a draft', async () => {
    const notice = await make({ docType: 'notice_tpa_106' });
    expect(notice.body.paperLayout).toBe(NEW_PAPER_LAYOUT);
    const plain = await make({});
    expect(plain.body.paperLayout).toBe(NEW_PAPER_LAYOUT);
  });

  it('is kept when the saved body is read back', async () => {
    const { body } = await make({ docType: 'notice_ni_138', draftLanguage: 'hi' });
    const read = parseMatterBody(body);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.matter.paperLayout).toBe(NEW_PAPER_LAYOUT);
    expect(isNewPaperLayout(read.matter)).toBe(true);
  });

  it('writes a complete valid body for every mixture of details, template, page set, start body and language', async () => {
    const pageSettings = { kind: 'arzi-draft-page', version: 1, setId: 'set-1', setName: 'Invented Forum Pages'
    } as unknown as NewDraftInput['pageSettings'];
    const details = { name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', place: 'Zentapur' };
    for (const myDetails of [undefined, details]) {
      for (const templateId of [undefined, 'delhi-hc' as const]) {
        for (const page of [undefined, pageSettings]) {
          for (const startBody of [undefined, emptyMatter()]) {
            for (const draftLanguage of ['en', 'hi'] as const) {
              const written = await make({
                docType: 'notice_ni_138', draftLanguage,
                ...(myDetails === undefined ? {} : { myDetails }),
                ...(templateId === undefined ? {} : { templateId }),
                ...(page === undefined ? {} : { pageSettings: page }),
                ...(startBody === undefined ? {} : { startBody }),
              });
              const read = parseMatterBody(written.body);
              expect(read.ok, JSON.stringify({ myDetails: myDetails !== undefined, templateId, page: page !== undefined,
                startBody: startBody !== undefined, draftLanguage })).toBe(true);
              if (read.ok) expect(read.matter.paperLayout).toBe(NEW_PAPER_LAYOUT);
            }
          }
        }
      }
    }
  });

  it('opens a stored body that holds only the paper-layout mark', () => {
    const read = parseMatterBody({ paperLayout: NEW_PAPER_LAYOUT });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.matter.paperLayout).toBe(NEW_PAPER_LAYOUT);
    expect(read.matter.kind).toBe('matter');
  });

  it('is kept when a new draft is saved, closed and opened again, in English and in Hindi', async () => {
    for (const draftLanguage of ['en', 'hi'] as const) {
      const shared = fakeStore();
      const sync = fakeStartSync();
      const openStore = async () => shared.store;
      const deviceIdFor = () => DEVICE;
      const now = () => NOW;
      const newId = () => `new-${draftLanguage}`;
      const hook = renderHook(() => useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore,
        deviceIdFor, startSync: sync.startSync, now, newId }));
      await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
      let id: string | null = null;
      await act(async () => {
        id = await hook.result.current.createDraft({ title: 'Invented paper', paperSize: 'A4', docType: 'notice_ni_138', draftLanguage });
      });
      expect(id).toBe(`new-${draftLanguage}`);
      if (id === null) return;
      let saved = false;
      await act(async () => { saved = await hook.result.current.updateMeta(id as string, { orderNote: 'Invented saved note' }); });
      expect(saved).toBe(true);
      act(() => hook.result.current.open(null));
      expect(hook.result.current.openId).toBeNull();
      act(() => hook.result.current.open(id));
      expect(hook.result.current.openId).toBe(id);
      const row = shared.rows.get(id as string);
      expect(row?.meta.orderNote).toBe('Invented saved note');
      const read = readMatter(row?.body);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.matter.paperLayout).toBe(NEW_PAPER_LAYOUT);
      expect(isNewPaperLayout(read.matter)).toBe(true);
      expect(read.matter.draftLanguage ?? 'en').toBe(draftLanguage);
      hook.unmount();
    }
  });

  it('is read strictly: no mark, another number or text is an old draft', () => {
    const base = { kind: 'matter', version: 1 } as unknown as MatterBodyV1;
    expect(isNewPaperLayout(base)).toBe(false);
    expect(isNewPaperLayout({ ...base, paperLayout: 1 })).toBe(false);
    expect(isNewPaperLayout({ ...base, paperLayout: 3 })).toBe(false);
    expect(isNewPaperLayout({ ...base, paperLayout: '2' as unknown as number })).toBe(false);
    expect(isNewPaperLayout({ ...base, paperLayout: NEW_PAPER_LAYOUT })).toBe(true);
  });
});
