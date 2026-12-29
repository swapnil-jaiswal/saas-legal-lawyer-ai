// The case page's people and spellings part against the register view: proposals from the case's papers, Confirm and
// Add writing the person's aliases and the confirmed spellings, and each single word's choice stored.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { caseRecordOf, matterOf, paperOf, personOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import { readNameChoices, spellingsChecked, emptyNameChoices, type CaseNameChoices } from '@arzi/core/nameChoices';
import type { NameChoicesPort } from '../../drafting/nameChoicesPort';
import { RegisterView } from './RegisterView';
import { world } from './testHost';

afterEach(cleanup);

const named = (names: readonly string[]) => paperOf('d1', {
  ...linkPaper(matterOf(), 'd1', 'd1'),
  parties: names.map((name, index) => ({
    id: `x${index + 1}`, role: 'other_person' as const, order: index + 1, name, aliases: [], description: '',
  })),
});

const makeWorld = () => world({
  records: [caseRecordOf({ people: [personOf('p1', 'Kamal Sagar', [])] as never })],
  drafts: [named(['Kamaal Sagar', 'कमल सागर', 'Other Person'])],
  matter: linkPaper(matterOf(), 'd1', 'd1'),
});

const withPort = (w: ReturnType<typeof world>, initial: CaseNameChoices | null = null) => {
  const held = { item: initial as CaseNameChoices | null };
  const saves: CaseNameChoices[] = [];
  const Wrapper = () => {
    const [, setTick] = useState(0);
    const port: NameChoicesPort = {
      ready: true,
      item: readNameChoices(held.item),
      save: async (change) => {
        const next = change(held.item);
        held.item = next;
        saves.push(next);
        setTick((tick) => tick + 1);
      },
    };
    return <RegisterView host={w.host()} paper={w.paper()} guard={(action) => { action(); }} onDeleted={vi.fn()} nameChoices={port} />;
  };
  render(<Wrapper />);
  return { held, saves };
};

it('shows a spellings row for each hidden person and keeps the page as it was without a port', () => {
  const plain = makeWorld();
  render(<RegisterView host={plain.host()} paper={plain.paper()} guard={(action) => { action(); }} onDeleted={vi.fn()} />);
  expect(screen.queryByText('People and spellings')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Confirm Kamaal Sagar' })).toBeNull();
  cleanup();
  withPort(makeWorld());
  expect(screen.getByRole('heading', { level: 2, name: 'People and spellings' })).toBeVisible();
  expect(screen.getByRole('heading', { level: 3, name: 'Spellings for Kamal Sagar' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Confirm Kamaal Sagar' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Confirm Other Person' })).toBeNull();
});

it('Confirm saves the spelling in the person aliases and in the confirmed spellings', async () => {
  const w = makeWorld();
  const { held } = withPort(w);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm कमल सागर' }));
  await waitFor(() => expect(w.rows.get('d1')!.people[0]!.aliases).toContain('कमल सागर'));
  await waitFor(() => expect(held.item?.people.p1?.confirmedAliases).toEqual(['कमल सागर']));
  expect(screen.getByText('कमल सागर')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Confirm कमल सागर' })).toBeNull();
});

it('Add saves a typed spelling in both places', async () => {
  const w = makeWorld();
  const { held } = withPort(w);
  fireEvent.change(screen.getByLabelText('Add a spelling'), { target: { value: 'Kamel Sagar' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(w.rows.get('d1')!.people[0]!.aliases).toContain('Kamel Sagar'));
  await waitFor(() => expect(held.item?.people.p1?.confirmedAliases).toEqual(['Kamel Sagar']));
});

it('saves the choice for each single word under the folded word', async () => {
  const { held, saves } = withPort(makeWorld());
  const group = screen.getByRole('group', { name: 'Kamal' });
  expect(within(group).getByRole('radio', { name: 'Ask me in each paper' })).toBeChecked();
  fireEvent.click(within(group).getByRole('radio', { name: 'Hide wherever it stands alone' }));
  await waitFor(() => expect(held.item?.people.p1?.words.kamal).toEqual({ choice: 'hide', at: '2031-03-01T10:00:00.000Z' }));
  expect(saves).toHaveLength(1);
  expect(within(screen.getByRole('group', { name: 'Kamal' })).getByRole('radio', { name: 'Hide wherever it stands alone' })).toBeChecked();
});

it('shows the not-saved line and keeps the choices as they were when the save fails', async () => {
  const w = makeWorld();
  const port: NameChoicesPort = { ready: true, item: null, save: async () => { throw new Error('offline'); } };
  render(<RegisterView host={w.host()} paper={w.paper()} guard={(action) => { action(); }} onDeleted={vi.fn()} nameChoices={port} />);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm कमल सागर' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The register could not be saved. Try again.');
});

it('takes back a Leave on the case page: Ask again clears the left word of that paper', async () => {
  const w = makeWorld();
  const { held } = withPort(w, { ...emptyNameChoices('d1'), papers: { d1: { kamal: ['k1'] } } });
  fireEvent.click(screen.getByRole('button', { name: 'Ask again: Kamal' }));
  await waitFor(() => expect(readNameChoices(held.item)?.papers).toBeUndefined());
});

it('keeps the check of the spellings under the name the advocate saw', async () => {
  const w = makeWorld();
  const { held } = withPort(w);
  fireEvent.click(screen.getByRole('button', { name: 'I have checked these spellings: Kamal Sagar' }));
  await waitFor(() => expect(screen.getByText('Spellings checked')).toBeVisible());
  expect(spellingsChecked(held.item, { id: 'p1', name: 'Kamal Sagar' })).toBe(true);
  expect(spellingsChecked(held.item, { id: 'p1', name: 'Kamal Sagar Rao' })).toBe(false);
  expect(spellingsChecked(held.item, { id: 'p1', name: 'Kamal Sagar' }, ['Kamaal Sagar', 'कमल सागर'])).toBe(true);
  expect(spellingsChecked(held.item, { id: 'p1', name: 'Kamal Sagar' }, ['Kamal Saagar'])).toBe(false);
});
