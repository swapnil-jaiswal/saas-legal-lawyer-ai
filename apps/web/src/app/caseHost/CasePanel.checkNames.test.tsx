// The notice on a paper about hidden people of its case whose spellings nobody has checked, and where it leads.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useState } from 'react';
import { caseRecordOf, matterOf, paperOf, personOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import { emptyNameChoices, withSpellingsChecked, type CaseNameChoices } from '@arzi/core/nameChoices';
import type { NameChoicesPort } from '../../drafting/nameChoicesPort';
import { CasePanel } from './CasePanel';
import type { HostPaper } from './contract';
import { world } from './testHost';

afterEach(cleanup);
const AT = '2031-03-01T10:00:00.000Z';
const checked = withSpellingsChecked(emptyNameChoices('d1'), { id: 'p1', name: 'Kamal Sagar' }, AT);

const show = (item: CaseNameChoices | null, over: { ready?: boolean; driveAsked?: boolean; paper?: Partial<HostPaper>; port?: boolean; names?: string[] } = {}) => {
  const w = world({
    records: [caseRecordOf({ people: [personOf('p1', 'Kamal Sagar', []), personOf('p2', 'Meera Joshi', [])] as never })],
    drafts: [paperOf('d1', { ...linkPaper(matterOf(), 'd1', 'd1'),
      parties: (over.names ?? []).map((name, index) => ({ id: `x${index + 1}`, role: 'other_person' as const,
        order: index + 1, name, aliases: [], description: '' })) })],
    matter: linkPaper(matterOf(), 'd1', 'd1'),
  });
  const nameChoices: NameChoicesPort = { ready: over.ready ?? true, driveAsked: over.driveAsked ?? true, item, save: async () => undefined };
  const host = over.port === false ? w.host() : { ...w.host(), nameChoices };
  const paper = { ...w.paper(), ...over.paper };
  const Wrapper = () => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => { setOpen(true); }}>Ordinary opening</button>
        <CasePanel host={host} paper={paper} open={open} guard={(action) => { action(); }}
          onOpen={() => { setOpen(true); }} onClose={() => { setOpen(false); }} />
      </>
    );
  };
  render(<Wrapper />);
};
const button = () => screen.queryByRole('button', { name: 'Check the spellings' });

it('counts the hidden people whose spellings are not checked', () => {
  show(null);
  expect(screen.getByText(/^2 names of this case are not checked yet/)).toBeVisible();
  cleanup();
  show(checked);
  expect(screen.getByText(/^One name of this case is not checked yet/)).toBeVisible();
  cleanup();
  show(withSpellingsChecked(checked, { id: 'p2', name: 'Meera Joshi' }, AT));
  expect(button()).toBeNull();
});

it('says nothing while the saved checks are being read, on a filed paper and without a place to keep them', () => {
  show(null, { ready: false });
  expect(button()).toBeNull();
  cleanup();
  show(null, { paper: { filed: true } });
  expect(button()).toBeNull();
  cleanup();
  show(null, { port: false });
  expect(button()).toBeNull();
});

it('counts a checked person again once a paper proposes a spelling that was not on screen at the check', () => {
  const both = withSpellingsChecked(checked, { id: 'p2', name: 'Meera Joshi' }, AT);
  show(both, { names: ['Kamal Sagar'] });
  expect(button()).toBeNull();
  cleanup();
  show(both, { names: ['Kamaal Sagar'] });
  expect(screen.getByText(/^One name of this case is not checked yet/)).toBeVisible();
  cleanup();
  show(withSpellingsChecked(both, { id: 'p1', name: 'Kamal Sagar' }, '2031-03-02T10:00:00.000Z', 'd1', ['Kamaal Sagar']),
    { names: ['Kamaal Sagar'] });
  expect(button()).toBeNull();
});

it('waits for the first answer of Drive, which may hold the checks of another device', () => {
  show(null, { driveAsked: false });
  expect(button()).toBeNull();
});

it('opens the case page at the people, and an ordinary opening still starts at Back', async () => {
  show(null);
  button()!.focus();
  fireEvent.click(button()!);
  await waitFor(() => expect(screen.getByRole('heading', { name: 'People and spellings' })).toHaveFocus());
  fireEvent.click(screen.getByRole('button', { name: 'Back to this paper' }));
  expect(button()).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Ordinary opening' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Back to this paper' })).toHaveFocus());
});
