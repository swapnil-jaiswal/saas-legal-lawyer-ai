// F152B: findings of the review of version 1.5.2, saving and two devices, read at the hook.
//
// 1. The editor types while its write is held open, the store takes the other device's record meanwhile and a
//    reload runs, and then the write is refused. No typed word may be lost in any order.
// 2. A stored record with the same counts but other words (a restore, a second tab) is written over in silence.
// 3. The line about a change on another device promises only what is true in every case.
// The real hook and the real store rules run here; only the store is held at a gate, so "meanwhile" is exact.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftRecord } from '@arzi/core/types';
import type { DraftStore } from '../contract';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { AUTOSAVE_ELSEWHERE, useMatterAutosave } from './useMatterAutosave';

const OTHER = 'device-other';
type Fake = ReturnType<typeof fakeStore>;

const body = (bareFacts: string): MatterBodyV1 => ({ ...emptyMatter(), bareFacts });
const stored = (bareFacts: string): Record<string, unknown> => body(bareFacts) as unknown as Record<string, unknown>;

/** This editor's record as it opened. */
const opening = (): DraftRecord => record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, stored('start'));

/** The other device's record: it saw this editor's save and one more, and it holds words of its own. */
const elsewhere = (text: string, over: Partial<DraftRecord['meta']> = {}): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1, [OTHER]: 1 }, revision: 2,
    updatedAt: '2026-12-12T11:00:00.000Z', ...over }, stored(text));

// One function each, made once: a new `now` or `newId` on every render would build a new write callback, and the
// effect that flushes on leaving would then flush on every render, which is not what an app does.
const NOW_FN = (): string => NOW;

const mount = (store: DraftStore, from: DraftRecord) => {
  const copies = { count: 0, next: (): string => `copy-${(copies.count += 1)}` };
  const options = { store, deviceId: DEVICE, draftId: 'd1', initial: from, now: NOW_FN, newId: copies.next,
    retryMs: 100_000 };
  return renderHook(() => useMatterAutosave(options));
};

/** Every record in the store that is not a tombstone. */
const live = (fake: Fake): DraftRecord[] => [...fake.rows.values()].filter((row) => !row.meta.deleted);
const wordsOf = (fake: Fake): string[] => live(fake).map((row) => String(row.body.bareFacts));
const copies = (fake: Fake): DraftRecord[] => live(fake).filter((row) => row.meta.id !== 'd1');

/**
 * Every word typed here is on the screen or in a live record, and at most one copy holds any of them. Words typed
 * over an earlier text replace it on purpose, so each `typed` text is read as a run of words that must survive.
 */
const keptSomewhere = (fake: Fake, screen: string, typed: string[], where: string): void => {
  const held = [...wordsOf(fake), screen];
  const seen = `store ${JSON.stringify(wordsOf(fake))}, screen ${screen}`;
  expect(held.some((text) => text.includes(typed.join(' '))), `${where}: typed words nowhere: ${seen}`).toBe(true);
  expect(copies(fake).length, `${where}: at most one copy: ${seen}`).toBeLessThanOrEqual(1);
};

/** Lets the promises of the store and of React settle, a turn at a time. */
const turns = async (count = 12): Promise<void> => {
  for (let i = 0; i < count; i += 1) await act(async () => { await Promise.resolve(); });
};

const settle = (): Promise<void> => act(async () => { await new Promise((done) => setTimeout(done, 10)); });

afterEach(cleanup);

/**
 * One run of the three steps. `order` is where the reload falls; `answer` is what the store says to the write of
 * this editor. `typeOn` is the advocate's next keystroke, made during the write when the reload fell inside it.
 */
const runOrder = async (order: 'before' | 'during' | 'after', answer: 'accepted' | 'refused' | 'failed',
  typeOn: boolean) => {
  const fake = fakeStore([opening()]);
  // The write of this editor waits at a gate, so the other device's record and the reload fall inside it.
  let gate: (() => void) | null = null;
  let held = false;
  const store: DraftStore = {
    ...fake.store,
    replaceIf: async (id, expected, next) => {
      if (id === 'd1' && order === 'during' && !held) {
        held = true;
        await new Promise<void>((go) => { gate = go; });
      }
      if (id === 'd1' && answer === 'failed') throw new Error('made-up');
      return fake.store.replaceIf(id, expected, next);
    },
  };
  const h = mount(store, opening());
  // The other device's record is in the store before the write when the write must be refused early.
  if (answer === 'refused' && order !== 'during') fake.rows.set('d1', elsewhere('their words'));

  const typed = ['typed before the reload'];
  act(() => h.result.current.edit(body(typed[0] as string)));

  if (order === 'before') {
    await act(async () => { await h.result.current.reload(); });
    await act(async () => { await h.result.current.flush(); });
    if (typeOn) {
      typed.push('and on');
      act(() => h.result.current.edit(body(typed.join(' '))));
    }
  } else if (order === 'during') {
    let saving: Promise<boolean> | null = null;
    await act(async () => { saving = h.result.current.flush(); });
    await turns();
    // The store takes the other device's record while the write is still open, then the reload runs.
    if (answer === 'refused') fake.rows.set('d1', elsewhere('their words'));
    await act(async () => { await h.result.current.reload(); });
    if (typeOn) {
      typed.push('and on');
      act(() => h.result.current.edit(body(typed.join(' '))));
    }
    await act(async () => {
      (gate as unknown as () => void)();
      await saving;
    });
  } else {
    await act(async () => { await h.result.current.flush(); });
    await act(async () => { await h.result.current.reload(); });
    if (typeOn) {
      typed.push('and on');
      act(() => h.result.current.edit(body(typed.join(' '))));
    }
  }

  // A second reload and a last save, as the drafts list reports a newer record and the advocate leaves the field.
  await act(async () => { await h.result.current.reload(); });
  await act(async () => { await h.result.current.flush(); });
  await settle();

  keptSomewhere(fake, String(h.result.current.matter.bareFacts), typed, `${order} ${answer} typed on ${typeOn}`);
};

describe('a reload while the write of this editor is open', () => {
  // Every order of the three steps, and every answer the store can give to the write, with and without a keystroke
  // made while the write waits.
  const cases = [
    ['before', 'accepted'], ['before', 'refused'], ['before', 'failed'],
    ['during', 'accepted'], ['during', 'refused'], ['during', 'failed'],
    ['after', 'accepted'], ['after', 'refused'], ['after', 'failed'],
  ] as const;

  it.each(cases)('reload %s the write, and the write %s: no typed word is lost', async (order, answer) => {
    await runOrder(order, answer, false);
  });

  it.each(cases)('reload %s the write, the write %s, and a keystroke meanwhile: no typed word is lost',
    async (order, answer) => {
      await runOrder(order, answer, true);
    }, 20_000);

  it('leaves no word behind when the page is left with words waiting', async () => {
    for (const arrive of [false, true]) {
      const fake = fakeStore([opening()]);
      const h = mount(fake.store, opening());
      act(() => h.result.current.edit(body('typed, then the page is left')));
      // The store takes the other device's record just before the sheet is closed.
      if (arrive) fake.rows.set('d1', elsewhere('their words'));
      h.unmount();
      // The save the hook makes as the workspace leaves is not awaited by anyone: let it land.
      await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
      await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
      const kept = wordsOf(fake).some((text) => text.includes('typed, then the page is left'));
      expect(kept, `another record arrived: ${arrive}`).toBe(true);
      expect(copies(fake).length, `another record arrived: ${arrive}`).toBeLessThanOrEqual(1);
    }
  }, 20_000);
});

describe('a stored record with the same counts but other words', () => {
  it('is a change of somebody else, never written over in silence', async () => {
    // A restore, or a second tab, left other words under this editor's own version counts.
    const fake = fakeStore([opening()]);
    fake.rows.set('d1', record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, stored('their words, same counts')));
    const h = mount(fake.store, opening());

    act(() => h.result.current.edit(body('typed here')));
    await act(async () => { await h.result.current.flush(); });
    await settle();

    // The words that were stored are still there, and the words typed here are in one copy beside them.
    expect(wordsOf(fake)).toContain('their words, same counts');
    expect(wordsOf(fake)).toContain('typed here');
    expect(copies(fake)).toHaveLength(1);
    // The editor goes on with the record that holds the stored words, and says a copy was kept.
    expect(String(h.result.current.matter.bareFacts)).toBe('their words, same counts');
    expect(h.result.current.conflictCopyId).not.toBeNull();
  });

  it('is taken up rather than overwritten when nothing is typed here', async () => {
    const fake = fakeStore([opening()]);
    fake.rows.set('d1', record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, stored('their words, same counts')));
    const h = mount(fake.store, opening());

    await act(async () => { await h.result.current.reload(); });

    expect(String(h.result.current.matter.bareFacts)).toBe('their words, same counts');
    expect(copies(fake)).toHaveLength(0);
  });
});

describe('the line about a change on another device', () => {
  it('promises nothing that a title only change, or a deletion, does not do', () => {
    // A title only change makes no copy, and a deletion makes a new draft: the line promises neither.
    expect(AUTOSAVE_ELSEWHERE).not.toMatch(/copy/i);
    expect(AUTOSAVE_ELSEWHERE).not.toMatch(/separate draft/i);
    // The English of the catalogue line is the same words, and the Hindi says the same without promising a copy.
    expect(translate('en', 'workspace.msg.autosave_elsewhere')).toBe(AUTOSAVE_ELSEWHERE);
    const hi = translate('hi', 'workspace.msg.autosave_elsewhere');
    expect(hi).toMatch(/[\u0900-\u097F]/);
    expect(hi).not.toMatch(/प्रतिलिपि/);
    expect(hi).not.toMatch(/[-\u2010\u2011\u2012\u2013\u2014]/);
  });

  it('is said when only the title changed elsewhere, and then no copy is made', async () => {
    const fake = fakeStore([opening()]);
    const h = mount(fake.store, opening());
    act(() => h.result.current.edit(body('typed here')));

    // The other device changed only the title: its words are the words this editor already holds.
    fake.rows.set('d1', elsewhere('start', { title: 'Invented matter, renamed there' }));
    await act(async () => { await h.result.current.reload(); });
    expect(h.result.current.notice).toBe(AUTOSAVE_ELSEWHERE);

    await act(async () => { await h.result.current.flush(); });
    await settle();

    // No copy: the words typed here are written onto the record itself, under the title the other device chose.
    expect(wordsOf(fake)).toContain('typed here');
    expect(copies(fake)).toHaveLength(0);
    expect(fake.rows.get('d1')?.meta.title).toBe('Invented matter, renamed there');
  });

  it('is said when the draft was deleted elsewhere, and then the words become a new draft', async () => {
    const fake = fakeStore([opening()]);
    const h = mount(fake.store, opening());
    act(() => h.result.current.edit(body('typed here')));
    fake.rows.set('d1', record({ id: 'd1', versions: { [DEVICE]: 2 }, revision: 2, deleted: true,
      updatedAt: '2026-12-12T11:00:00.000Z' }, stored('start')));

    await act(async () => { await h.result.current.reload(); });
    expect(h.result.current.notice).toBe(AUTOSAVE_ELSEWHERE);

    await act(async () => { await h.result.current.flush(); });
    await settle();

    // The words typed here are in a draft of their own, and the line that names it is the one for a draft that is
    // gone, not the line about a change on another device.
    expect(wordsOf(fake)).toContain('typed here');
    expect(h.result.current.movedToCopy).toBe(true);
    expect(h.result.current.notice).not.toBe(AUTOSAVE_ELSEWHERE);
  });
});
