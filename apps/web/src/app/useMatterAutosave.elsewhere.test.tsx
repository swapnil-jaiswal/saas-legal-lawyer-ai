// A note beside a party's name, changed on another device, reaches the draft that is open here. The sync code and the
// autosave hook are the real ones: syncDrafts with the real mergeDrafts folds the other device's record into this
// store, and the workspace or the hook must take it up without ever rewriting words being typed here.
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { mergeDrafts } from '@arzi/core/drafts';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftRecord } from '@arzi/core/types';
import type { DraftStore, DriveApi, RemoteDraftFile } from '../contract';
import { syncDrafts } from '../sync/sync';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { useMatterAutosave } from './useMatterAutosave';

// The register row shows the party and its note ("Description") is in the sheet that Edit opens.
const openParties = async (): Promise<void> => {
  const edit = await screen.findByRole('button', { name: translate('en', 'stagesix_parties.edit') });
  if (screen.queryByLabelText(translate('en', 'parties.register.description')) === null) fireEvent.click(edit);
};

const OTHER: string = 'device-test-2';
// One function each, made once: a new `now` on every render would build a new write callback and flush on every
// mount of the effect, which is not what an app does.
const now = (): string => NOW;
const newIdOf = (): string => 'copy-1';

// Invented data only. The note stands beside the name, exactly where the register keeps it.
const party = (description: string): Party =>
  ({ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description });
const matterWith = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 =>
  ({ ...emptyMatter(), parties: [party('a teacher')], ...over });

/** This device's record: its own first save. */
const mine = (over: Partial<MatterBodyV1> = {}): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, matterWith(over) as unknown as Record<string, unknown>);

/** The other device's record: it saw this device's save and one more, and it holds the changed note. */
const theirs = (over: Partial<DraftRecord['meta']> = {}, body: Partial<MatterBodyV1> = {}): DraftRecord =>
  record({
    id: 'd1', versions: { [DEVICE]: 1, [OTHER]: 1 }, revision: 2,
    updatedAt: '2026-12-12T11:00:00.000Z', ...over,
  }, matterWith({ parties: [party('a teacher in the district school')], ...body }) as unknown as Record<string, unknown>);

// Drive files never change: upload creates a file, remove deletes one. One file per record is enough here.
const fakeDrive = (files: { file: RemoteDraftFile; record: DraftRecord }[]) => {
  const remoteOf = (r: DraftRecord, fileId: string): RemoteDraftFile =>
    ({ fileId, draftId: r.meta.id, revision: r.meta.revision, updatedAt: r.meta.updatedAt });
  const drive = {
    listRemote: async () => files.map((x) => x.file),
    download: async (fileId: string) => files.find((x) => x.file.fileId === fileId)?.record ?? null,
    upload: async (r: DraftRecord) => {
      const file = remoteOf(r, `f-${files.length + 1}`);
      files.push({ file, record: r });
      return file;
    },
    remove: async (fileId: string) => {
      const index = files.findIndex((x) => x.file.fileId === fileId);
      if (index >= 0) files.splice(index, 1);
    },
    accountEmail: async () => 'advocate@example.com',
  } satisfies DriveApi;
  return drive;
};

/** One real sync run of this device against Drive, with the real merge. */
const sync = async (store: DraftStore, drive: DriveApi) =>
  syncDrafts(store, drive, mergeDrafts, () => NOW, () => 'new-id-1', { deviceId: DEVICE });

const mountHook = (store: DraftStore, opening: DraftRecord) =>
  renderHook(() => useMatterAutosave({ store, deviceId: DEVICE, draftId: 'd1', initial: opening, now, newId: newIdOf }));

afterEach(() => {
  cleanup();
});

describe('a note changed on another device reaches the open draft', () => {
  it('shows the changed note in the open workspace once the sync stored it', async () => {
    const fake = fakeStore([mine()]);
    const drive = fakeDrive([{ file: { fileId: 'f-1', draftId: 'd1', revision: 2, updatedAt: '2026-12-12T11:00:00.000Z' },
      record: theirs() }]);
    const view = (storedVersions: string) => (
      <MatterWorkspace draftId="d1" store={fake.store} storedVersions={storedVersions} deviceId={DEVICE}
        templates={[DEFAULT_TEMPLATE]} relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'}
        accountKey="sub-0001" fetchImpl={(() => { throw new Error('no request in this test'); }) as unknown as typeof fetch}
        now={() => NOW} newId={() => 'id-1'} onRelayCall={() => undefined} onClose={() => undefined} />
    );
    const { rerender } = render(view(JSON.stringify({ [DEVICE]: 1 })));
    // The workspace reads the record from the store before it draws the register.
    await openParties();
    const first = await screen.findAllByLabelText('Description');
    expect((first[0] as HTMLInputElement).value).toBe('a teacher');

    // The other device's note is on Drive; the sync folds it into this store, and the drafts list reports it.
    await act(async () => {
      await sync(fake.store, drive);
    });
    const stored = fake.rows.get('d1');
    expect(stored, 'the sync stored the other device record').toBeTruthy();
    rerender(view(JSON.stringify(stored!.meta.versions)));

    await waitFor(() => expect((screen.getAllByLabelText('Description')[0] as HTMLInputElement).value)
      .toBe('a teacher in the district school'));
    // Taken up, not copied: one record, holding the note, and this editor writes on its versions from now on.
    expect(await fake.store.all()).toHaveLength(1);
  }, 30_000);

  it('takes up a record whose clock is behind: the version vector decides, never the time', async () => {
    const fake = fakeStore([mine()]);
    const drive = fakeDrive([{ file: { fileId: 'f-1', draftId: 'd1', revision: 2, updatedAt: '2026-12-12T11:00:00.000Z' },
      record: theirs({ updatedAt: '2020-01-01T00:00:00.000Z' }) }]);
    const hook = mountHook(fake.store, mine());
    await act(async () => {
      await sync(fake.store, drive);
      await hook.result.current.reload();
    });
    await waitFor(() => expect(hook.result.current.matter.parties[0]?.description)
      .toBe('a teacher in the district school'));
  });

  it('keeps the words typed here exactly and says the draft moved on, and loses no word when the save goes', async () => {
    const fake = fakeStore([mine()]);
    const hook = mountHook(fake.store, mine());
    // A word is typed here, so a write is waiting.
    act(() => hook.result.current.editWith((current) => ({ ...current, reliefSought: 'Words typed here' })));
    // The other device's note lands in the store meanwhile, and the workspace asks for it.
    fake.rows.set('d1', theirs());
    await act(async () => {
      await hook.result.current.reload();
    });
    // Nothing was written and nothing was taken up while the words waited: they are still on screen, word for word,
    // and the register here is the one this editor holds. The line says the draft moved on.
    expect(hook.result.current.matter.reliefSought).toBe('Words typed here');
    expect(hook.result.current.matter.parties[0]?.description).toBe('a teacher');
    expect(hook.result.current.notice).toContain('changed on another device');
    expect((fake.rows.get('d1')?.body as unknown as MatterBodyV1).reliefSought, 'nothing written yet').toBe('');

    await act(async () => {
      expect(await hook.result.current.flush()).toBe(true);
    });
    // The save meets the change and follows the rule for a refused save: the words typed here are kept, whole, in
    // exactly one copy, and the draft holds the other device's note.
    const all = await fake.store.all();
    expect(all).toHaveLength(2);
    const main = all.find((r) => r.meta.id === 'd1')!;
    expect((main.body as unknown as MatterBodyV1).parties[0]?.description).toBe('a teacher in the district school');
    const copy = all.find((r) => r.meta.id !== 'd1')!;
    expect((copy.body as unknown as MatterBodyV1).reliefSought).toBe('Words typed here');
    // The screen shows the record that is stored, so nothing looks lost; the editor made that copy.
    expect(hook.result.current.matter.parties[0]?.description).toBe('a teacher in the district school');
    expect(hook.result.current.conflictCopyId).toBe(copy.meta.id);
  });

  it('keeps both texts when the same field moved on both sides: one copy, nothing lost', async () => {
    const fake = fakeStore([mine()]);
    const hook = mountHook(fake.store, mine());
    act(() => hook.result.current.editWith((current) => ({
      ...current, parties: [party('a note typed here')],
    })));
    fake.rows.set('d1', theirs());
    await act(async () => {
      expect(await hook.result.current.flush()).toBe(true);
    });
    const all = await fake.store.all();
    expect(all, 'the other text is kept as one copy').toHaveLength(2);
    const kept = all.find((r) => r.meta.id !== 'd1');
    expect(kept, 'a copy of the words typed here').toBeTruthy();
    expect((kept!.body as unknown as MatterBodyV1).parties[0]?.description).toBe('a note typed here');
    // The stored draft keeps the other device's note and this editor goes on with it.
    expect((fake.rows.get('d1')!.body as unknown as MatterBodyV1).parties[0]?.description)
      .toBe('a teacher in the district school');
    expect(hook.result.current.matter.parties[0]?.description).toBe('a teacher in the district school');
  });

  it('writes nothing when the record cannot be read, and keeps the words on screen', async () => {
    const fake = fakeStore([mine()]);
    const hook = mountHook(fake.store, mine());
    act(() => hook.result.current.editWith((current) => ({ ...current, reliefSought: 'Words typed here' })));
    // A body this build cannot read was stored elsewhere.
    fake.rows.set('d1', record({ id: 'd1', versions: { [DEVICE]: 1, [OTHER]: 1 }, revision: 2 },
      { kind: 'matter', version: 99 }));
    await act(async () => {
      expect(await hook.result.current.flush()).toBe(false);
    });
    expect(hook.result.current.matter.reliefSought).toBe('Words typed here');
    // The copy holding this editor's words is the only thing written, and the unreadable record is untouched.
    expect((fake.rows.get('d1')!.body as { version: number }).version).toBe(99);
    const copy = (await fake.store.all()).find((r) => r.meta.id !== 'd1');
    expect((copy!.body as unknown as MatterBodyV1).reliefSought).toBe('Words typed here');
  });

  it('takes the note up again after a store that failed to read', async () => {
    const fake = fakeStore([mine()]);
    const reads: boolean[] = [];
    const failing = {
      ...fake.store,
      get: async (id: string) => {
        if (reads.length === 0) {
          reads.push(true);
          throw new Error('storage refused');
        }
        return fake.store.get(id);
      },
    };
    const hook = mountHook(failing, mine());
    fake.rows.set('d1', theirs());
    await act(async () => {
      await hook.result.current.reload();
    });
    // A failed read takes nothing up and overwrites nothing.
    expect(hook.result.current.matter.parties[0]?.description).toBe('a teacher');
    await act(async () => {
      await hook.result.current.reload();
    });
    await waitFor(() => expect(hook.result.current.matter.parties[0]?.description)
      .toBe('a teacher in the district school'));
  });

  it('never takes up a record its own words were already written into, twice in a row', async () => {
    const fake = fakeStore([mine()]);
    const hook = mountHook(fake.store, mine());
    fake.rows.set('d1', theirs());
    await act(async () => {
      await hook.result.current.reload();
      await hook.result.current.reload();
    });
    expect(hook.result.current.matter.parties[0]?.description).toBe('a teacher in the district school');
    expect(await fake.store.all()).toHaveLength(1);
    expect(hook.result.current.saving).toBe(false);
  });
});

describe('words typed while the other version is being taken up', () => {
  it('stay on the screen and are not written over', async () => {
    const fake = fakeStore([mine()]);
    const { result } = mountHook(fake.store, mine());
    fake.rows.set('d1', theirs());
    const readAll = fake.store.all.getMockImplementation()!;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    fake.store.all.mockImplementationOnce(async () => { await held; return readAll(); });
    let reading: Promise<void> = Promise.resolve();
    await act(async () => {
      reading = result.current.reload();
      await waitFor(() => expect(fake.store.all).toHaveBeenCalled());
      result.current.edit({ ...result.current.matter, bareFacts: 'Typed while the drafts were read.' });
      release();
      await reading;
    });
    expect(result.current.matter.bareFacts).toBe('Typed while the drafts were read.');
  });
});
