// The same draft changed on two devices while one was offline. Sync keeps this device's text as a conflict copy and
// folds the other device's text into the draft; the open editor takes that text up and must say where its own words
// went instead of changing the text on screen with no word about it. Real syncDrafts and real mergeDrafts; invented
// names, sentences and data only.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mergeDrafts } from '@arzi/core/drafts';
import { translate } from '@arzi/core/i18n';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftMeta, DraftRecord } from '@arzi/core/types';
import type { DriveApi, RemoteDraftFile } from '../contract';
import { syncDrafts } from '../sync/sync';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

const OTHER = 'device-test-2';
const now = () => NOW;
const newIdOf = () => 'copy-1';
const matter = (text: string): MatterBodyV1 => ({ ...emptyMatter(), bareFacts: text });
const draft = (versions: Record<string, number>, text: string, at: string): DraftRecord =>
  record({ id: 'd1', versions, revision: Object.values(versions).reduce((a, b) => a + b, 0), updatedAt: at },
    matter(text) as unknown as Record<string, unknown>);
const draftOn = (over: Partial<DraftMeta>, versions: Record<string, number>, text: string, at: string): DraftRecord =>
  record({ ...over, id: 'd1', versions, revision: Object.values(versions).reduce((a, b) => a + b, 0), updatedAt: at },
    matter(text) as unknown as Record<string, unknown>);

/** An on-memory Drive with one file per record given; an upload adds another file. */
const driveOf = (records: DraftRecord[]) => {
  const files: { file: RemoteDraftFile; record: DraftRecord }[] = records.map((r, i) => ({
    file: { fileId: `f-${i + 1}`, draftId: r.meta.id, revision: r.meta.revision, updatedAt: r.meta.updatedAt }, record: r,
  }));
  const drive: DriveApi = {
    listRemote: async () => files.map((x) => x.file),
    download: async (fileId) => files.find((x) => x.file.fileId === fileId)?.record ?? null,
    upload: async (r) => {
      const file = { fileId: `f-${files.length + 1}`, draftId: r.meta.id, revision: r.meta.revision, updatedAt: r.meta.updatedAt };
      files.push({ file, record: r });
      return file;
    },
    remove: async (fileId) => { const i = files.findIndex((x) => x.file.fileId === fileId); if (i >= 0) files.splice(i, 1); },
    accountEmail: async () => 'advocate@example.com',
  };
  return { drive, files };
};

afterEach(cleanup);

describe('an offline device returns to a draft it changed', () => {
  it('keeps the words of this device in a copy and says so when the other text is taken up', async () => {
    // Both devices held this draft at {DEVICE: 1}. Offline, this device saved its own text (a save of its own) and
    // the other device saved another text later; only the other device has synced.
    const mine = draft({ [DEVICE]: 2 }, 'text typed on this device', NOW);
    const theirs = draft({ [DEVICE]: 1, [OTHER]: 1 }, 'text typed on the other device', '2026-12-31T23:00:00.000Z');
    const fake = fakeStore([mine]);
    const hook = renderHook(() => useMatterAutosave({
      store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: mine, now, newId: newIdOf,
    }));
    expect(hook.result.current.matter.bareFacts).toBe('text typed on this device');

    const { drive } = driveOf([theirs]);
    let copies: string[] = [];
    await act(async () => {
      copies = (await syncDrafts(fake.store, drive, mergeDrafts, () => NOW, newIdOf, { deviceId: DEVICE })).conflictCopies;
    });
    expect(copies).toEqual(['copy-1']);

    // The drafts list reports the new versions of the open draft, and the editor takes the stored record up.
    await act(async () => { await hook.result.current.reload(); });

    expect(hook.result.current.matter.bareFacts).toBe('text typed on the other device');
    expect(hook.result.current.conflictCopyId).toBe('copy-1');
    // The line the app shows for the id names a conflict copy, in English and in Hindi.
    expect(translate('en', 'workspace.changed_elsewhere')).toMatch(/conflict copy/i);
    expect(translate('hi', 'workspace.changed_elsewhere')).toContain('टकराव की प्रतिलिपि');
    const copy = await fake.store.get('copy-1');
    expect((copy?.body as unknown as MatterBodyV1).bareFacts).toBe('text typed on this device');
  });

  it('names the conflict copy when only the fields beside the words differed', async () => {
    // Both devices hold the same words. This device saved a title of its own while offline; the other device saved
    // another title later. Sync keeps this device's record (title and words) as a conflict copy and the other
    // title wins, so the copy holds this editor's own record and the line must name it.
    const mine = draftOn({ title: 'My own title' }, { [DEVICE]: 2 }, 'same words', NOW);
    const theirs = draftOn({ title: 'Their title' }, { [DEVICE]: 1, [OTHER]: 1 }, 'same words', '2026-12-31T23:00:00.000Z');
    const fake = fakeStore([mine]);
    const hook = renderHook(() => useMatterAutosave({
      store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: mine, now, newId: newIdOf,
    }));
    const { drive } = driveOf([theirs]);
    let copies: string[] = [];
    await act(async () => {
      copies = (await syncDrafts(fake.store, drive, mergeDrafts, () => NOW, newIdOf, { deviceId: DEVICE })).conflictCopies;
    });
    expect(copies).toEqual(['copy-1']);

    await act(async () => { await hook.result.current.reload(); });

    expect(String(hook.result.current.matter.bareFacts)).toBe('same words');
    expect(hook.result.current.conflictCopyId).toBe('copy-1');
    const copy = await fake.store.get('copy-1');
    expect(copy?.meta.title).toBe('My own title (conflict copy)');
  });

  it('clears the copy line when a later take-up brings words with no copy of them', async () => {
    // First take-up: the other device's text wins and this device's saved text goes to copy-1, and the line names it.
    const mine = draft({ [DEVICE]: 2 }, 'text typed on this device', NOW);
    const theirs = draft({ [DEVICE]: 1, [OTHER]: 1 }, 'text typed on the other device', '2026-12-31T23:00:00.000Z');
    const fake = fakeStore([mine]);
    const hook = renderHook(() => useMatterAutosave({
      store: fake.store, deviceId: DEVICE, draftId: 'd1', initial: mine, now, newId: newIdOf,
    }));
    const first = driveOf([theirs]);
    await act(async () => {
      await syncDrafts(fake.store, first.drive, mergeDrafts, () => NOW, newIdOf, { deviceId: DEVICE });
    });
    await act(async () => { await hook.result.current.reload(); });
    expect(String(hook.result.current.matter.bareFacts)).toBe('text typed on the other device');
    expect(hook.result.current.conflictCopyId).toBe('copy-1');

    // Later the other device saves again, strictly ahead: the on-screen text is taken up with no copy made of it.
    const third = draft({ [DEVICE]: 2, [OTHER]: 2 }, 'third text from the other device', '2027-01-01T00:00:00.000Z');
    const second = driveOf([third]);
    let copies: string[] = [];
    await act(async () => {
      copies = (await syncDrafts(fake.store, second.drive, mergeDrafts, () => NOW, newIdOf, { deviceId: DEVICE })).conflictCopies;
    });
    expect(copies).toEqual([]);
    await act(async () => { await hook.result.current.reload(); });

    expect(String(hook.result.current.matter.bareFacts)).toBe('third text from the other device');
    // copy-1 still holds this device's first text, not the words that were on screen; the line must not name it.
    expect(hook.result.current.conflictCopyId).toBeNull();
  });
});
