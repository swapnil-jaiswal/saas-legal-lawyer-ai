// A tick is never dropped in silence when a sync brings a newer register while the start screen is open: Create says that
// the entry has changed, and the lawyer ticks it again. Made-up facts only.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { caseRecordOf, entryOf, factOf, matterOf, paperFact, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import type { CaseMatter, CaseRecord } from '@arzi/core/caseTypes';
import type { StartTakes } from './contract';
import { useStartTakes } from './useStartTakes';
import { world } from './testHost';

afterEach(cleanup);
const v1 = versionOf('v1');
const e2 = entryOf('e2', versionOf('v5', { content: factOf('No notice was given.') }));
const corrected = entryOf('e1', v1, versionOf('v2', { content: factOf('The shop was sealed twice.'), reason: 'corrected', after: ['v1'] }));
let latest: StartTakes;
const Form = ({ w }: { w: ReturnType<typeof world> }) => {
  latest = useStartTakes({ host: w.host(), source: w.paper() });
  return <div>{latest.slot}{latest.error === null ? null : <p role="alert">{latest.error}</p>}</div>;
};
const apply = async () => {
  let out: CaseMatter | null = null;
  await act(async () => { out = await latest.apply(matterOf({ caseLink: { root: 'd1', sourceDraftId: 'd1' } })); });
  return out as CaseMatter | null;
};
const start = () => {
  const w = world({ records: [caseRecordOf({ entries: [entryOf('e1', v1), e2] })],
    matter: linkPaper(matterOf({ facts: [paperFact('f9', 'The lease ended.')] }), 'd1', 'd1') });
  const { rerender } = render(<Form w={w} />);
  fireEvent.click(screen.getByRole('checkbox', { name: /The shop was sealed/ }));
  /** A sync stored a newer register, and the screen has already drawn it. */
  const synced = (entries: CaseRecord['entries']) => {
    w.rows.set('d1', caseRecordOf({ entries }));
    rerender(<Form w={w} />);
  };
  return { w, synced };
};
const box = (name: RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement;

it('a corrected entry: Create makes no paper, says the entry has changed, and works once it is ticked again', async () => {
  const { synced } = start();
  synced([corrected, e2]);
  expect(await apply()).toBeNull();
  expect(screen.getByRole('alert').textContent).toMatch(/has changed/);
  expect(box(/The shop was sealed twice/).checked).toBe(false);
  fireEvent.click(box(/The shop was sealed twice/));
  expect((await apply())!.facts).toMatchObject([{ text: 'The shop was sealed twice.' }]);
});
it('the tick is still remembered when another entry is ticked after the sync', async () => {
  const { synced } = start();
  synced([corrected, e2]);
  fireEvent.click(box(/No notice was given/));
  expect(await apply()).toBeNull();
  expect(screen.getByRole('alert').textContent).toMatch(/has changed/);
  expect((await apply())!.facts).toMatchObject([{ text: 'No notice was given.' }]);
});
it('an entry the sync took away: Create says so once, then makes the paper without it', async () => {
  const { synced } = start();
  synced([e2]);
  expect(await apply()).toBeNull();
  expect(screen.getByRole('alert').textContent).toMatch(/has changed/);
  expect((await apply())!.facts).toEqual([]);
});
it('ticking the corrected entry before Create replaces the old tick: nothing is refused', async () => {
  const { synced } = start();
  synced([corrected, e2]);
  fireEvent.click(box(/The shop was sealed twice/));
  expect((await apply())!.facts).toMatchObject([{ text: 'The shop was sealed twice.' }]);
});
it('a tick the lawyer took back stays back', async () => {
  const { synced } = start();
  fireEvent.click(box(/The shop was sealed/));
  synced([corrected, e2]);
  expect((await apply())!.facts).toEqual([]);
});
