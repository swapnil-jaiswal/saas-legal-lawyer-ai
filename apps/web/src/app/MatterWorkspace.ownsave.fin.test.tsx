// Piece JA-FIN2. The drafts list hands the open draft's versions to the workspace, and the app's own autosave moves
// that value too: the body write, and the fields patched beside it (onSaved, patchMeta). A value that holds nothing
// this editor has not already got is not another device: no line, no take-up, no copy, no lost word and no cursor
// moved. A record that holds words this editor has not met is another device, whether it was written by another
// device or by a second tab of this browser, and that one gets the line once and is taken up once.
// The hook, the store rules and the workspace are the real ones; only the drafts list is stood in for, by the
// `storedVersions` value it passes.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftRecord } from '@arzi/core/types';
import type { DraftStore } from '../contract';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { AUTOSAVE_ELSEWHERE } from './useMatterAutosave';

const OTHER = 'device-test-2';
const tEn = (key: string): string => translate('en', key);
const FACTS = tEn('facts.bare_facts');

// One function each, made once: a new `now` or `newId` on every render would build new callbacks for the workspace's
// effects, which is not what the app does.
const now = (): string => NOW;
const nextId = (): string => 'copy-1';
const oneToken = (): string => 'fake-id-token';
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;
const nothing = (): undefined => undefined;

// Invented data only. The note stands beside the name, exactly where the register keeps it.
const party = (description: string): Party =>
  ({ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description });
/** A draft that names its own type in the body, so the fields beside the body are written on the first save. */
const matterWith = (over: Partial<MatterBodyV1> = {}): Record<string, unknown> =>
  ({ ...emptyMatter(), docTypeId: 'petition', parties: [party('a teacher')],
    bareFacts: 'Zorvan Quillfeather was evicted.', ...over }) as unknown as Record<string, unknown>;
/** The same matter with no type of its own: the app patches no field beside this body, so only its saves move it. */
const plainMatter = (over: Partial<MatterBodyV1> = {}): Record<string, unknown> =>
  ({ ...emptyMatter(), parties: [party('a teacher')],
    bareFacts: 'Zorvan Quillfeather was evicted.', ...over }) as unknown as Record<string, unknown>;
const bodyOfRecord = (r: DraftRecord | undefined): Record<string, unknown> =>
  (r === undefined ? {} : r.body as Record<string, unknown>);
const factsIn = (r: DraftRecord | undefined): unknown => bodyOfRecord(r).bareFacts;

/** This device's record: its own first save. */
const mine = (over: Partial<MatterBodyV1> = {}): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, plainMatter(over));
/** The same, with the draft's type named in the body: the app writes that type beside the body at its first save. */
const mineTyped = (over: Partial<MatterBodyV1> = {}): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, matterWith(over));

/** The other device's record: it saw this device's save and one more, and it holds the changed note. */
const theirs = (over: Partial<DraftRecord['meta']> = {}, body: Partial<MatterBodyV1> = {}): DraftRecord =>
  record({
    id: 'd1', versions: { [DEVICE]: 1, [OTHER]: 1 }, revision: 2,
    updatedAt: '2026-12-12T11:00:00.000Z', ...over,
  }, matterWith({ parties: [party('a teacher in the district school')], ...body }));

/** A second tab of this browser writes under the same device id, so only this device's count moves. */
const secondTab = (count: number, over: Partial<MatterBodyV1> = {}): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: count }, revision: count, updatedAt: '2026-12-12T11:00:00.000Z' },
    matterWith(over));

const view = (store: DraftStore, storedVersions: string) => (
  <MatterWorkspace draftId="d1" store={store} storedVersions={storedVersions} deviceId={DEVICE}
    templates={[DEFAULT_TEMPLATE]} relayBaseUrl="https://relay.example.com" getIdToken={oneToken}
    accountKey="sub-0001" fetchImpl={noRequest}
    now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />
);

const versionsOf = (r: DraftRecord | undefined): string => JSON.stringify(r === undefined ? {} : r.meta.versions);
const factsBox = (): HTMLTextAreaElement => screen.getByLabelText(FACTS) as HTMLTextAreaElement;
/** Lets the store's promises and React's updates settle. */
const settle = () => act(async () => {
  await new Promise((done) => setTimeout(done, 5));
});

afterEach(() => {
  cleanup();
});

describe('the app\'s own save is not a change on another device', () => {
  it('says nothing while its own saves move the list, and keeps every word and the cursor, for many rounds', async () => {
    const fake = fakeStore([mineTyped()]);
    const { rerender } = render(view(fake.store, versionsOf(fake.rows.get('d1'))));
    const box = (await screen.findByLabelText(FACTS)) as HTMLTextAreaElement;
    expect(box.value).toBe('Zorvan Quillfeather was evicted.');
    box.focus();

    let words = 'Zorvan Quillfeather was evicted.';
    for (let round = 1; round <= 6; round += 1) {
      // A word is typed here, so a write waits.
      words = `${words} Round ${round}.`;
      fireEvent.change(box, { target: { value: words } });
      // Leaving the field writes at once, as it does in the app.
      fireEvent.blur(box);
      await waitFor(() => expect(factsIn(fake.rows.get('d1'))).toBe(words));
      await settle();
      // The advocate types on in the same field before the fields beside the body are settled.
      box.focus();
      words = `${words} And on.`;
      fireEvent.change(box, { target: { value: words } });
      expect(document.activeElement).toBe(box);
      // The drafts list now reports the record the store holds: this app's own save, plus the fields it patched
      // beside the body. Nothing of it came from another device.
      await act(async () => {
        rerender(view(fake.store, versionsOf(fake.rows.get('d1'))));
      });
      // No line, no take-up, no copy, and the words and the cursor are where the advocate left them.
      expect(screen.queryByText(AUTOSAVE_ELSEWHERE), `round ${round} says nothing`).toBeNull();
      expect(screen.queryByRole('alert'), `round ${round} shows no failure`).toBeNull();
      expect(document.activeElement).toBe(box);
      expect(factsBox().value).toBe(words);
      expect(await fake.store.all(), `round ${round} makes no copy`).toHaveLength(1);
    }

    // The last words are stored, and one record was written all along.
    fireEvent.blur(box);
    await waitFor(() => expect(factsIn(fake.rows.get('d1'))).toBe(words));
    expect(await fake.store.all()).toHaveLength(1);
  }, 30_000);

  it('does not call the save of our own that is landing a change on another device', async () => {
    const fake = fakeStore([mine()]);
    // A write the store holds after it lands: the record is stored and the editor has not been told yet.
    let openGate: (() => void) | null = null;
    let gate: Promise<void> | null = null;
    const opening = () => {
      gate = new Promise<void>((resolve) => {
        openGate = resolve;
      });
      return gate;
    };
    const store: DraftStore = {
      ...fake.store,
      replaceIf: vi.fn(async (id: string, expected: Record<string, number> | null, next: DraftRecord) => {
        const written = await fake.store.replaceIf(id, expected, next);
        const held = gate;
        gate = null;
        if (held !== null) await held;
        return written;
      }),
    };
    const { rerender } = render(view(store, versionsOf(fake.rows.get('d1'))));
    const box = (await screen.findByLabelText(FACTS)) as HTMLTextAreaElement;

    // The first words are typed and the write is made, and the store holds it while the editor still waits.
    const first = 'Zorvan Quillfeather was evicted. He was a teacher.';
    fireEvent.change(box, { target: { value: first } });
    opening();
    fireEvent.blur(box);
    await waitFor(() => expect(factsIn(fake.rows.get('d1'))).toBe(first));
    // The advocate types on while that save is landing, and the list reports the record it just stored.
    const second = `${first} He lived in the district.`;
    fireEvent.change(box, { target: { value: second } });
    await act(async () => {
      rerender(view(store, versionsOf(fake.rows.get('d1'))));
    });
    // The record in the store is this editor's own write, not another device's.
    expect(screen.queryByText(AUTOSAVE_ELSEWHERE)).toBeNull();
    expect(factsBox().value).toBe(second);

    // The save lands and the newer words are written after it, with no copy and no word lost.
    openGate!();
    await settle();
    await waitFor(() => expect(factsIn(fake.rows.get('d1'))).toBe(second));
    expect(await fake.store.all()).toHaveLength(1);
    expect(screen.queryByText(AUTOSAVE_ELSEWHERE)).toBeNull();
    expect(factsBox().value).toBe(second);
  }, 30_000);

  it('takes up the change once and says nothing when the record only moves the fields beside the body', async () => {
    const fake = fakeStore([mine()]);
    // A record whose words are the words here and whose only advance is the count of this device, with the type
    // patched beside the body: this app's own work, so nothing the screen shows has changed and nothing is said.
    const patched = record({ id: 'd1', versions: { [DEVICE]: 2 }, revision: 2, docType: 'petition',
      updatedAt: '2026-12-12T11:00:00.000Z' }, plainMatter());
    const { rerender } = render(view(fake.store, versionsOf(fake.rows.get('d1'))));
    const box = (await screen.findByLabelText(FACTS)) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Words typed here.' } });
    fake.rows.set('d1', patched);
    await act(async () => {
      rerender(view(fake.store, versionsOf(fake.rows.get('d1'))));
    });

    expect(screen.queryByText(AUTOSAVE_ELSEWHERE)).toBeNull();
    expect(factsBox().value).toBe('Words typed here.');
    // The words typed here are still not written, and the record is still the one that was there.
    expect(factsIn(fake.rows.get('d1'))).toBe('Zorvan Quillfeather was evicted.');
    expect(await fake.store.all()).toHaveLength(1);
  }, 30_000);
});

describe('a change written on another device', () => {
  it.each([
    ['different fields', { parties: [party('a teacher in the district school')] }],
    ['the same field', { bareFacts: 'Words from the other device.' }],
  ])('is said once while words wait here when the two devices changed %s, and the words are kept in a copy',
    async (_what, change) => {
      const fake = fakeStore([mine()]);
      const other = theirs({}, change);
      const { rerender } = render(view(fake.store, versionsOf(fake.rows.get('d1'))));
      const box = (await screen.findByLabelText(FACTS)) as HTMLTextAreaElement;
      fireEvent.change(box, { target: { value: 'Words typed here.' } });

      // The other device saved the draft meanwhile, and the drafts list reports the newer record.
      fake.rows.set('d1', other);
      await act(async () => {
        rerender(view(fake.store, versionsOf(fake.rows.get('d1'))));
      });

      // The line is said once, and nothing is written and nothing taken up while the words wait.
      const line = await screen.findByText(AUTOSAVE_ELSEWHERE);
      expect(line.textContent).toBe(AUTOSAVE_ELSEWHERE);
      expect(screen.getAllByText(AUTOSAVE_ELSEWHERE)).toHaveLength(1);
      expect(factsBox().value).toBe('Words typed here.');
      expect(fake.rows.get('d1')).toBe(other);

      // The save meets the change. The two texts are never joined, whichever fields each side changed: the words
      // here go into exactly one copy, the draft keeps the other device's words whole, and the line goes away with
      // the change taken up. That is what the line promises.
      fireEvent.blur(box);
      await waitFor(() => expect(screen.queryByText(AUTOSAVE_ELSEWHERE)).toBeNull());
      const all = await fake.store.all();
      expect(all).toHaveLength(2);
      const kept = all.find((r) => r.meta.id !== 'd1')!;
      expect((kept.body as unknown as MatterBodyV1).bareFacts).toBe('Words typed here.');
      expect(JSON.stringify(fake.rows.get('d1')!.body)).toBe(JSON.stringify(other.body));
      expect(screen.getByText(tEn('workspace.changed_elsewhere'))).toBeInTheDocument();
    }, 30_000);

  it('is taken up when nothing is typed here, once, and makes no copy', async () => {
    const fake = fakeStore([mine()]);
    const { rerender } = render(view(fake.store, versionsOf(fake.rows.get('d1'))));
    const box = (await screen.findByLabelText(FACTS)) as HTMLTextAreaElement;
    fake.rows.set('d1', theirs({}, { bareFacts: 'Zorvan Quillfeather was evicted in winter.' }));
    await act(async () => {
      rerender(view(fake.store, versionsOf(fake.rows.get('d1'))));
    });
    await waitFor(() => expect(factsBox().value).toBe('Zorvan Quillfeather was evicted in winter.'));
    expect(box.value).toBe('Zorvan Quillfeather was evicted in winter.');
    expect(screen.queryByText(AUTOSAVE_ELSEWHERE)).toBeNull();
    // Taken up, not copied, and the editor writes on that record's versions from here: one more save, one record.
    expect(await fake.store.all()).toHaveLength(1);
    fireEvent.change(box, { target: { value: 'Zorvan Quillfeather was evicted in winter. He stayed on.' } });
    fireEvent.blur(box);
    await waitFor(() => expect(factsIn(fake.rows.get('d1'))).toBe('Zorvan Quillfeather was evicted in winter. He stayed on.'));
    expect(await fake.store.all()).toHaveLength(1);
  }, 30_000);
});

describe('a draft deleted elsewhere', () => {
  it('is never taken up, and nothing is written over it', async () => {
    const fake = fakeStore([mine()]);
    const gone = record({ id: 'd1', versions: { [DEVICE]: 2 }, revision: 2, deleted: true,
      updatedAt: '2026-12-12T11:00:00.000Z' }, matterWith());
    const { rerender } = render(view(fake.store, versionsOf(fake.rows.get('d1'))));
    await screen.findByLabelText(FACTS);
    fake.rows.set('d1', gone);
    await act(async () => {
      rerender(view(fake.store, versionsOf(fake.rows.get('d1'))));
    });
    await settle();
    // The words here stay and no line is said: the tombstone holds no words to take up.
    expect(factsBox().value).toBe('Zorvan Quillfeather was evicted.');
    expect(screen.queryByText(AUTOSAVE_ELSEWHERE)).toBeNull();
    expect(fake.rows.get('d1')).toBe(gone);
    expect(await fake.store.all()).toHaveLength(1);
  }, 30_000);

  it('keeps the words typed here and says the draft moved on when they are waiting', async () => {
    const fake = fakeStore([mine()]);
    const gone = record({ id: 'd1', versions: { [DEVICE]: 2 }, revision: 2, deleted: true,
      updatedAt: '2026-12-12T11:00:00.000Z' }, matterWith());
    const { rerender } = render(view(fake.store, versionsOf(fake.rows.get('d1'))));
    const box = (await screen.findByLabelText(FACTS)) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Words typed here.' } });
    fake.rows.set('d1', gone);
    await act(async () => {
      rerender(view(fake.store, versionsOf(fake.rows.get('d1'))));
    });
    expect(await screen.findByText(AUTOSAVE_ELSEWHERE)).toBeInTheDocument();
    expect(factsBox().value).toBe('Words typed here.');
    // Nothing was written over the tombstone.
    expect(fake.rows.get('d1')).toBe(gone);
  }, 30_000);
});

describe('a record whose versions cannot be compared', () => {
  it('is never taken up and never written over, and no word of either side is lost', async () => {
    const fake = fakeStore([mine()]);
    const damaged = record({
      id: 'd1', versions: { [DEVICE]: 1, [OTHER]: 'x' } as unknown as Record<string, number>, revision: 1,
      updatedAt: '2026-12-12T11:00:00.000Z',
    }, plainMatter({ bareFacts: 'Damaged words.' }));
    const { rerender } = render(view(fake.store, versionsOf(fake.rows.get('d1'))));
    const box = (await screen.findByLabelText(FACTS)) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Words typed here.' } });
    fake.rows.set('d1', damaged);
    await act(async () => {
      rerender(view(fake.store, JSON.stringify({ [DEVICE]: 1, [OTHER]: 1 })));
    });
    await settle();
    // Nothing is said and nothing is taken up: the words on screen are the words here, and the record is untouched.
    expect(screen.queryByText(AUTOSAVE_ELSEWHERE)).toBeNull();
    expect(factsBox().value).toBe('Words typed here.');
    expect(fake.rows.get('d1')).toBe(damaged);
    expect(await fake.store.all()).toHaveLength(1);
  }, 30_000);
});

describe('a store that cannot be read', () => {
  it('says the change was not saved, and writes nothing', async () => {
    const fake = fakeStore([mine()]);
    let refuse = false;
    const store: DraftStore = {
      ...fake.store,
      // The workspace's own opening read is answered; the read of the reload is not.
      get: vi.fn(async (id: string) => {
        if (refuse) throw new Error('storage refused');
        return fake.store.get(id);
      }),
    };
    const { rerender } = render(view(store, versionsOf(fake.rows.get('d1'))));
    const box = (await screen.findByLabelText(FACTS)) as HTMLTextAreaElement;
    await settle();
    refuse = true;
    // The drafts list reports a newer version of the open draft, and the read that would meet it fails.
    await act(async () => {
      rerender(view(store, JSON.stringify({ [DEVICE]: 2 })));
    });
    // Neither another device's line nor a lost word: the failure is said, and the draft is as it was.
    expect(await screen.findByText(tEn('workspace.msg.autosave_failed'))).toBeInTheDocument();
    expect(screen.queryByText(AUTOSAVE_ELSEWHERE)).toBeNull();
    expect(factsBox().value).toBe('Zorvan Quillfeather was evicted.');
    expect(factsIn(fake.rows.get('d1'))).toBe('Zorvan Quillfeather was evicted.');
    expect(box.value).toBe('Zorvan Quillfeather was evicted.');
  }, 30_000);
});

describe('a second tab of this browser', () => {
  it('is another device: its words are taken up while nothing is typed here, and no copy is made', async () => {
    const fake = fakeStore([mine()]);
    const { rerender } = render(view(fake.store, versionsOf(fake.rows.get('d1'))));
    const box = (await screen.findByLabelText(FACTS)) as HTMLTextAreaElement;
    // The other tab saved the same draft under the same device id, with words of its own.
    fake.rows.set('d1', secondTab(2, { bareFacts: 'Zorvan Quillfeather was evicted in winter.' }));
    await act(async () => {
      rerender(view(fake.store, versionsOf(fake.rows.get('d1'))));
    });
    await waitFor(() => expect(box.value).toBe('Zorvan Quillfeather was evicted in winter.'));
    expect(screen.queryByText(AUTOSAVE_ELSEWHERE)).toBeNull();
    expect(await fake.store.all()).toHaveLength(1);
  }, 30_000);

  it('loses no word: the words typed here are said once and kept in one copy, the draft keeps the tab\'s words',
    async () => {
      const fake = fakeStore([mine()]);
      const { rerender } = render(view(fake.store, versionsOf(fake.rows.get('d1'))));
      const box = (await screen.findByLabelText(FACTS)) as HTMLTextAreaElement;
      fireEvent.change(box, { target: { value: 'Words typed here.' } });
      fake.rows.set('d1', secondTab(2, { bareFacts: 'Words from the other tab.' }));
      await act(async () => {
        rerender(view(fake.store, versionsOf(fake.rows.get('d1'))));
      });
      // The advance is on this device's own count, and yet the record holds words this editor has not met: it is
      // another device, and the line is said.
      expect(await screen.findByText(AUTOSAVE_ELSEWHERE)).toBeInTheDocument();
      expect(factsBox().value).toBe('Words typed here.');
      expect(factsIn(fake.rows.get('d1'))).toBe('Words from the other tab.');

      fireEvent.blur(box);
      await waitFor(() => expect(screen.queryByText(AUTOSAVE_ELSEWHERE)).toBeNull());
      const all = await fake.store.all();
      expect(all).toHaveLength(2);
      expect((all.find((r) => r.meta.id !== 'd1')!.body as unknown as MatterBodyV1).bareFacts)
        .toBe('Words typed here.');
      expect(factsIn(fake.rows.get('d1'))).toBe('Words from the other tab.');
    }, 30_000);
});
