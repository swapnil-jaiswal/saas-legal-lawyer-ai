// A paper in a case whose register could not be read: the start screen says so, and offers to try again, instead of copying
// the facts without their links in silence. Made-up facts only.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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
const make = () => world({ records: [caseRecordOf({ entries: [entryOf('e1', v1), entryOf('e2', versionOf('v5', { content: factOf('No notice was given.') }))] })],
  matter: linkPaper(matterOf({ facts: [paperFact('f9', 'The lease ended.')] }), 'd1', 'd1') });
/** The host of the world, with the register not read: the record is null and the error says why. */
const unread = (w: ReturnType<typeof world>, error: string | null = 'The register could not be read.'): CaseHost => {
  const h = w.host();
  return { ...h, state: { ...h.state, record: null, error } };
};
const block = () => screen.queryByRole('button', { name: 'Try again' });

it('a paper in a case whose register could not be read shows the reason and a button to read it again, and keeps the plain start', async () => {
  const w = make();
  render(<Form host={unread(w)} source={w.paper()} />);
  expect(screen.getByRole('alert').textContent).toMatch(/could not be read/);
  expect(block()).not.toBeNull();
  expect(latest).toMatchObject({ replacesPlainTicks: false, error: null });
  const given = body();
  let out: CaseMatter | null = null;
  await act(async () => { out = await latest.apply(given); });
  expect(out).toBe(given);
});
it('the button reads the register again once, and does nothing else', () => {
  const w = make();
  render(<Form host={unread(w)} source={w.paper()} />);
  fireEvent.click(block()!);
  expect(w.reload).toHaveBeenCalledTimes(1);
  expect(latest.replacesPlainTicks).toBe(false);
});
it('no block without a host, a source, a case, a register that is missing or deleted, or a register still loading', () => {
  const w = make();
  const cases: [CaseHost | undefined, HostPaper | null][] = [
    [undefined, null],
    [unread(w), null],
    [{ ...unread(w), caseId: null }, w.paper()],
    [{ ...w.host(), state: { ...w.host().state, record: 'missing' } }, w.paper()],
    [world({ records: [caseRecordOf({ deleted: true })] }).host(), w.paper()],
    [{ ...w.host(), state: { ...w.host().state, record: null, error: null } }, w.paper()],
  ];
  for (const [host, source] of cases) {
    render(<Form host={host} source={source} />);
    expect(block()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(latest).toMatchObject({ slot: null, replacesPlainTicks: false });
    cleanup();
  }
});
it('when the register is read again the block goes and the ticks show as usual', () => {
  const w = make();
  const { rerender } = render(<Form host={unread(w)} source={w.paper()} />);
  expect(block()).not.toBeNull();
  rerender(<Form host={w.host()} source={w.paper()} />);
  expect(block()).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(latest.replacesPlainTicks).toBe(true);
  expect((screen.getByRole('checkbox', { name: /The shop was sealed/ }) as HTMLInputElement).checked).toBe(false);
});
