import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { caseRecordOf, entryOf, factOf, matterOf, paperFact, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import type { CaseMatter, Standing } from '@arzi/core/caseTypes';
import type { CaseHost, HostPaper, StartTakes } from './contract';
import { useStartTakes } from './useStartTakes';
import { world } from './testHost';

afterEach(cleanup);
const v1 = versionOf('v1');
let latest: StartTakes;
const Form = ({ host, source }: { host: CaseHost | undefined; source: HostPaper | null }) => {
  latest = useStartTakes({ host, source });
  return <div>{latest.slot}{latest.error === null ? null : <p role="alert">{latest.error}</p>}</div>;
};
const body = () => matterOf({ caseLink: { root: 'd1', sourceDraftId: 'd1' } });
const apply = async () => { let out: CaseMatter | null = null; await act(async () => { out = await latest.apply(body()); }); return out as CaseMatter | null; };
// The offer is the box under the not-yet heading; a row already in the register has a box of the same name too.
const press = (name: string) => fireEvent.click(screen.getAllByRole('checkbox', { name }).find((box) => box.closest('.take-list__not-yet') !== null)!);
const alerts = () => screen.queryAllByRole('alert').map((one) => one.textContent ?? '').join(' ');
const lease = (id: string, standing: Standing) => entryOf(id, versionOf(`${id}-v`, { content: factOf('The lease ended.'), standing }));
const make = (entries: ReturnType<typeof entryOf>[]) => world({ records: [caseRecordOf({ entries: [entryOf('e1', v1), ...entries] })],
  matter: linkPaper(matterOf({ facts: [paperFact('f9', 'The lease ended.')] }), 'd1', 'd1') });

it('a fact the register already holds as ours is linked to the paper and ticked, not written a second time', async () => {
  const w = make([lease('e7', 'ours')]);
  render(<Form host={w.host()} source={w.paper()} />);
  press('The lease ended.');
  await waitFor(() => expect(w.matter).toMatchObject({ caseRegister: { links: [{ itemId: 'f9', entryId: 'e7', direction: 'given' }] } }));
  expect(w.rows.get('d1')!.entries.map((one) => one.id)).toEqual(['e1', 'e7']);
  expect(await apply()).toMatchObject({ facts: [{ text: 'The lease ended.' }] });
});

it('a fact the register holds both as ours and as the other side says is linked to our entry, not written a third time', async () => {
  const w = make([lease('e7', 'ours'), lease('e8', 'other_side_says')]);
  render(<Form host={w.host()} source={w.paper()} />);
  press('The lease ended.');
  await waitFor(() => expect(w.matter).toMatchObject({ caseRegister: { links: [{ itemId: 'f9', entryId: 'e7', direction: 'given' }] } }));
  expect(w.rows.get('d1')!.entries.map((one) => one.id)).toEqual(['e1', 'e7', 'e8']);
});

it('a case deleted while the paper is open: Add refuses, says the register could not be saved, and writes no entry', async () => {
  const w = make([]);
  render(<Form host={w.host()} source={w.paper()} />);
  w.rows.set('d1', caseRecordOf({ deleted: true }));
  press('The lease ended.');
  await waitFor(() => expect(latest.error).toMatch(/could not be saved/));
  expect(w.rows.get('d1')).toMatchObject({ deleted: true, entries: [] });
  expect(w.matter).toMatchObject({ caseRegister: { links: [] } });
});
it('when the register cannot be written, nothing is ticked, the paper keeps its text and the message says so', async () => {
  const w = make([]);
  render(<Form host={w.host()} source={w.paper()} />);
  w.refuse.record = true;
  press('The lease ended.');
  await waitFor(() => expect(alerts()).toMatch(/could not be saved/));
  expect(w.rows.get('d1')!.entries).toHaveLength(1);
  expect(latest.error).toMatch(/could not be saved/);
  expect(w.matter).toMatchObject({ caseRegister: { links: [] } });
  w.refuse.record = false;
  expect((await apply())!.facts).toEqual([]);
});

it('when the paper cannot be changed, a second press links the kept entry and writes no second entry', async () => {
  const w = make([]);
  const refused = { ...w.paper(), edit: () => false };
  const { rerender } = render(<Form host={w.host()} source={refused} />);
  press('The lease ended.');
  await waitFor(() => expect(w.rows.get('d1')!.entries).toHaveLength(2));
  expect((await apply())!.facts).toEqual([]);
  rerender(<Form host={w.host()} source={w.paper()} />);
  press('The lease ended.');
  await waitFor(() => expect(w.matter).toMatchObject({ caseRegister: { links: [{ itemId: 'f9', direction: 'given' }] } }));
  expect(w.rows.get('d1')!.entries).toHaveLength(2);
});
