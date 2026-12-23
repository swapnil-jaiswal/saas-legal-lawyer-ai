import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { factOf } from '@arzi/core/caseFixtures';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from '../../app/unsavedEdits';
import { AddToRegister } from './AddToRegister';
import { JoinCase } from './JoinCase';
import { t } from './testWords';

const mk = (held: Map<string, UnsavedEntry>): UnsavedEdits => ({
  report: (id, e) => { if (e === null) held.delete(id); else held.set(id, e); }, pending: () => [...held.keys()] });
const defer = () => { let r: (v: boolean) => void = () => {}; const p = new Promise<boolean>(d => { r = d; }); return { p, r }; };
const offer = (id: string) => ({ itemKind: 'fact' as const, itemId: id, content: factOf(`Invented words ${id}`), link: null });
const none = () => [];
type O = ReturnType<typeof offer>;
const add = (h: Map<string, UnsavedEntry>, offers: O[], onAdd: () => Promise<boolean>) => (
  <UnsavedEditsContext.Provider value={mk(h)}>
    <AddToRegister t={t} offers={offers} lookAlikesOf={none} onAdd={onAdd} onCancel={() => {}} />
  </UnsavedEditsContext.Provider>);
const addButton = () => screen.getByRole('button', { name: 'Add to case register' });

it('words typed while a save is out stay held after it is stored', async () => {
  const h = new Map<string, UnsavedEntry>(); const d = defer();
  render(add(h, [offer('a'), offer('b')], () => d.p));
  fireEvent.click(screen.getAllByRole('checkbox')[0]!);
  fireEvent.click(addButton());
  fireEvent.change(screen.getAllByRole('combobox')[1]!, { target: { value: 'disputed' } });
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Invented respondent' } });
  expect(h.size).toBe(1);
  await act(async () => d.r(true));
  expect(screen.getByDisplayValue('Invented respondent')).toBeInTheDocument();
  expect(h.size).toBe(1);
});

it('a ticked offer that dropped out does not block the others, even after discard', () => {
  const h = new Map<string, UnsavedEntry>(); const onAdd = vi.fn(() => Promise.resolve(true));
  const v = render(add(h, [offer('a'), offer('b')], onAdd));
  fireEvent.click(screen.getAllByRole('checkbox')[0]!);
  fireEvent.click(screen.getAllByRole('checkbox')[1]!);
  v.rerender(add(h, [offer('b')], onAdd));
  fireEvent.click(addButton());
  expect(onAdd).toHaveBeenCalledTimes(1);
});

const join = (h: Map<string, UnsavedEntry>, onJoin: () => Promise<boolean>, onStart: () => Promise<boolean>) => (
  <UnsavedEditsContext.Provider value={mk(h)}>
    <JoinCase t={t} paperTitle="Invented petition" cases={[{ id: 'c1', name: 'Invented case', papers: 1 }]}
      onJoin={onJoin} onStart={onStart} onCancel={() => {}} />
  </UnsavedEditsContext.Provider>);

it('no unsaveable entry remains after a successful join', async () => {
  const h = new Map<string, UnsavedEntry>(); const onStart = vi.fn(async () => true);
  const v = render(join(h, async () => true, onStart));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Invented new case' } });
  fireEvent.click(screen.getByRole('radio'));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Invented petition/ })); });
  v.unmount();
  expect(h.size).toBe(0);
});

it('a name changed during a start is still held when the screen closes and the start is stored', async () => {
  const h = new Map<string, UnsavedEntry>(); const d = defer();
  const v = render(join(h, async () => true, () => d.p));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'First name' } });
  fireEvent.click(screen.getByRole('button', { name: /Start/ }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Second name' } });
  v.unmount();
  await act(async () => d.r(true));
  expect(h.size).toBe(1);
});
