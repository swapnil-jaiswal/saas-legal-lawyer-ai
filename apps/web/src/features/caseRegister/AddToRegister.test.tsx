// C3b-3: giving a paper's items to the register, and joining a case.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { entryOf, factOf, versionOf } from '@arzi/core/caseFixtures';
import { AddToRegister } from './AddToRegister';
import { JoinCase } from './JoinCase';
import { t } from './testWords';

const offers = ['The shop was sealed.', 'It rained.'].map((text, i) => ({ itemKind: 'fact' as const, itemId: `f${i}`, content: factOf(text), link: null }));

it('ticks nothing at the start and adds only what is ticked, as our fact', () => {
  const onAdd = vi.fn();
  render(<AddToRegister t={t} offers={offers} lookAlikesOf={() => []} onAdd={onAdd} onCancel={() => {}} />);
  const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
  expect(boxes.map((box) => box.checked)).toEqual([false, false]);
  expect((screen.getAllByLabelText('Standing')[0] as HTMLSelectElement).value).toBe('ours');
  fireEvent.click(boxes[1]!);
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).toHaveBeenCalledWith([{ offer: offers[1], standing: 'ours', by: null, as: { kind: 'new' } }]);
});
it('asks what a look-alike is before it adds', () => {
  const onAdd = vi.fn();
  render(<AddToRegister t={t} offers={offers.slice(0, 1)} lookAlikesOf={() => [entryOf('e1', versionOf('v1'))]} onAdd={onAdd} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('radio', { name: 'New version of it' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).toHaveBeenCalledWith([expect.objectContaining({ as: { kind: 'version', entryId: 'e1' } })]);
});
it('asks the look-alike question again when the look-alike words change under the same entry id', () => {
  const onAdd = vi.fn();
  const old = entryOf('e1', versionOf('v1', { content: factOf('Old words.') }));
  const edited = entryOf('e1', versionOf('v1', { content: factOf('Edited words.') }));
  const view = (looks: readonly (typeof old)[]) => (
    <AddToRegister t={t} offers={offers.slice(0, 1)} lookAlikesOf={() => looks} onAdd={onAdd} onCancel={() => {}} />
  );
  const { rerender } = render(view([old]));
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('radio', { name: 'Same item' }));
  expect((screen.getByRole('radio', { name: 'Same item' }) as HTMLInputElement).checked).toBe(true);
  rerender(view([edited]));
  expect((screen.getByRole('radio', { name: 'Same item' }) as HTMLInputElement).checked).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('This looks like an entry already in the register.');
});
it('names both sides before a draft joins a case', () => {
  const onJoin = vi.fn();
  render(<JoinCase t={t} paperTitle="Stay application" cases={[{ id: 'd1', name: 'Invented case', papers: 3 }]} onJoin={onJoin} onStart={() => Promise.resolve(true)} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Invented case' }));
  expect(onJoin).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: "Join 'Stay application' to the case 'Invented case' with 3 papers" }));
  expect(onJoin).toHaveBeenCalledWith('d1');
});
it('gives every label in the give view a 44 px tap height', () => {
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'addToRegister.css'), 'utf8');
  expect(css).toMatch(/\.case-register-list\s*>\s*li\s*>\s*label\s*\{[^}]*min-height:\s*44px/);
});
