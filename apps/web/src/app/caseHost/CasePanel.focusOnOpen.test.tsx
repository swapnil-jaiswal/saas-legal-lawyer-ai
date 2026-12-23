// Opening the case panel from the keyboard moves the focus into it, onto its Back control, and does not leave it on the
// button that opened it.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { caseRecordOf, entryOf, matterOf, paperOf, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import type { CaseHost, HostPaper } from './contract';
import { CasePanel } from './CasePanel';
import { world } from './testHost';

afterEach(cleanup);
const guard = (action: () => void) => { action(); };
const e1 = entryOf('e1', versionOf('v1'));
const make = () => world({
  records: [caseRecordOf({ entries: [e1] })],
  drafts: [paperOf('d1', linkPaper(matterOf(), 'd1', 'd1'))],
  matter: linkPaper(matterOf(), 'd1', 'd1'),
});
const panel = (host: CaseHost, paper: HostPaper, open: boolean, onClose: () => void) =>
  <CasePanel host={host} paper={paper} open={open} guard={guard} onOpen={() => {}} onClose={onClose} />;

it('moves the focus into the panel, onto its Back control, when it opens', async () => {
  const w = make();
  const onClose = vi.fn();
  const { rerender } = render(panel(w.host(), w.paper(), false, onClose));
  rerender(panel(w.host(), w.paper(), true, onClose));
  const back = screen.getByRole('button', { name: 'Back to this paper' });
  await waitFor(() => expect(document.activeElement).toBe(back));
});

it('gives the focus back to the button that opened the panel when the panel closes', async () => {
  const w = make();
  const onClose = vi.fn();
  const host = w.host();
  const paper = w.paper();
  const ui = (open: boolean) => (
    <>
      <button type="button">Invented opener</button>
      {panel(host, paper, open, onClose)}
    </>
  );
  const { rerender } = render(ui(false));
  screen.getByRole('button', { name: 'Invented opener' }).focus();
  rerender(ui(true));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Back to this paper' })));
  rerender(ui(false));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Invented opener' })));
});
