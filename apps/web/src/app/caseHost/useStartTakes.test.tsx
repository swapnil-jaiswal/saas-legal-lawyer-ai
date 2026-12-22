import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { caseRecordOf, entryOf, factOf, matterOf, paperFact, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import type { CaseMatter } from '@arzi/core/caseTypes';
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
const show = (w: ReturnType<typeof world>) => {
  const { rerender } = render(<Form host={w.host()} source={w.paper()} />);
  return { again: () => rerender(<Form host={w.host()} source={w.paper()} />) };
};
const apply = async () => { let out: CaseMatter | null = null; await act(async () => { out = await latest.apply(body()); }); return out as CaseMatter | null; };
const make = () => world({ records: [caseRecordOf({ entries: [entryOf('e1', v1), entryOf('e2', versionOf('v5', { content: factOf('No notice was given.') }))] })],
  matter: linkPaper(matterOf({ facts: [paperFact('f9', 'The lease ended.')] }), 'd1', 'd1') });

it('does nothing without a host, a source or a register: the plain ticks stay and the body is handed back as it is', async () => {
  const given = body();
  const cases: [CaseHost | undefined, HostPaper | null][] = [[undefined, null], [world({ records: [] }).host(), world().paper()], [world({ caseId: null }).host(), world().paper()],
    [world({ records: [caseRecordOf({ deleted: true })] }).host(), world().paper()]];
  for (const [host, source] of cases) {
    render(<Form host={host} source={source} />);
    expect(latest).toMatchObject({ slot: null, replacesPlainTicks: false, error: null });
    expect(await latest.apply(given)).toBe(given);
    cleanup();
  }
});
it('puts the ticked entry, and only that one, into the new body', async () => {
  show(make());
  expect(latest.replacesPlainTicks).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: /The shop was sealed/ }));
  const out = await apply();
  expect(out!.facts).toMatchObject([{ text: 'The shop was sealed.', status: 'confirmed' }]);
  expect(out).toMatchObject({ caseLink: { root: 'd1' }, caseRegister: { state: 'in', links: [{ entryId: 'e1', direction: 'taken' }] } });
});
it('reads the register again at Create: a changed entry answers null, says so and takes the tick back', async () => {
  const w = make();
  const { again } = show(w);
  fireEvent.click(screen.getByRole('checkbox', { name: /The shop was sealed/ }));
  w.rows.set('d1', caseRecordOf({ entries: [entryOf('e1', v1, versionOf('v2', { content: factOf('The shop was sealed twice.'), reason: 'corrected', after: ['v1'] }))] }));
  expect(await apply()).toBeNull();
  expect(screen.getByRole('alert').textContent).toMatch(/has changed/);
  expect(w.reload).toHaveBeenCalled();
  again();
  expect((screen.getByRole('checkbox', { name: /The shop was sealed twice/ }) as HTMLInputElement).checked).toBe(false);
  expect((await apply())!.facts).toEqual([]);
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
});
it('answers null and says so when the register cannot be read at Create, ticks or none', async () => {
  const w = make();
  show(w);
  w.refuse.record = true;
  expect(await apply()).toBeNull();
  expect(screen.getByRole('alert').textContent).toMatch(/could not be read/);
});
it('an item of the source paper that is not in the register is added there and ticked for the new paper in one step', async () => {
  const w = make();
  const { again } = show(w);
  fireEvent.click(screen.getByRole('checkbox', { name: 'The lease ended.' }));
  await waitFor(() => expect(w.rows.get('d1')!.entries).toHaveLength(3));
  await waitFor(() => expect(w.matter).toMatchObject({ caseRegister: { links: [{ itemId: 'f9', direction: 'given' }] } }));
  again();
  await waitFor(() => expect((screen.getByRole('checkbox', { name: /The lease ended/ }) as HTMLInputElement).checked).toBe(true));
  expect((await apply())!.facts).toMatchObject([{ text: 'The lease ended.' }]);
});
it('ticks belong to one source paper and case: another source starts with none', async () => {
  const w = make();
  const { rerender } = render(<Form host={w.host()} source={w.paper()} />);
  fireEvent.click(screen.getByRole('checkbox', { name: /The shop was sealed/ }));
  rerender(<Form host={w.host()} source={null} />);
  rerender(<Form host={w.host()} source={w.paper()} />);
  expect((screen.getByRole('checkbox', { name: /The shop was sealed/ }) as HTMLInputElement).checked).toBe(false);
});
