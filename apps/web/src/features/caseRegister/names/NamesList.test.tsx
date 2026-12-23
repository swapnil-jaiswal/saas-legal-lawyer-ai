// The people of a case, and the notice in a paper.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../../contractNext';
import { englishLeft, renderHindi } from '../../../i18n/testing';
import { t } from '../testWords';
import { CheckNamesNotice } from './CheckNamesNotice';
import type { NamePerson } from './contract';
import { NamesList } from './NamesList';

const hi: T = ((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T;
const one = (id: string, name: string, checked: boolean, spellings: string[] = []): NamePerson =>
  ({ id, name, spellings, proposed: [], choices: {}, checked });
const people = [one('a', 'Mirel Tandakar', true, ['मिरेल टंडाकर']), one('b', 'Kestrin Vayalor', false), one('c', 'Zorvane Pellith', false)];

it('puts the names still to be checked first, says how far it is and opens the right one', () => {
  const onOpen = vi.fn();
  render(<NamesList t={t} people={people} onOpen={onOpen} />);
  const rows = within(screen.getByRole('list', { name: 'Names in this case' })).getAllByRole('listitem');
  expect(rows.map((row) => row.textContent)).toEqual([
    expect.stringContaining('Kestrin Vayalor'), expect.stringContaining('Zorvane Pellith'), expect.stringContaining('Mirel Tandakar')]);
  expect(rows[0]).toHaveTextContent('Not checked yet');
  expect(rows[2]).toHaveTextContent('Checked');
  expect(rows[2]).toHaveTextContent('मिरेल टंडाकर');
  expect(screen.getByText('1 of 3 names checked')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check the spellings of Zorvane Pellith' }));
  fireEvent.click(screen.getByRole('button', { name: 'Change the spellings of Mirel Tandakar' }));
  expect(onOpen.mock.calls).toEqual([['c'], ['a']]);
});
it('says when every name is checked', () => {
  render(<NamesList t={t} people={[people[0] as NamePerson]} onOpen={() => {}} />);
  expect(screen.getByText('Every name is checked.')).toBeInTheDocument();
});
it('has an empty state without a list, a count or a claim that names are checked', () => {
  render(<NamesList t={t} people={[]} onOpen={() => {}} />);
  expect(screen.getByRole('heading', { name: 'Names in this case' })).toBeInTheDocument();
  expect(screen.getByText(/No name is hidden in this case yet/)).toBeInTheDocument();
  expect(screen.queryByRole('list')).toBeNull();
  expect(screen.queryByText(/names checked|Every name is checked/)).toBeNull();
});
it('shows the notice for one and for many names and nothing at 0', () => {
  const onOpen = vi.fn();
  const { rerender, container } = render(<CheckNamesNotice t={t} count={1} onOpen={onOpen} />);
  expect(screen.getByText(/^One name of this case is not checked yet/)).toBeInTheDocument();
  rerender(<CheckNamesNotice t={t} count={4} onOpen={onOpen} />);
  expect(screen.getByText(/^4 names of this case are not checked yet/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check the spellings' }));
  expect(onOpen).toHaveBeenCalledTimes(1);
  rerender(<CheckNamesNotice t={t} count={0} onOpen={onOpen} />);
  expect(container).toBeEmptyDOMElement();
});
it('leaves no English on the Hindi screens', () => {
  const { container } = renderHindi(<><NamesList t={hi} people={[one('a', 'मिरेल', true), one('b', 'केस्ट्रिन', false)]} onOpen={() => {}} />
    <NamesList t={hi} people={[]} onOpen={() => {}} /><CheckNamesNotice t={hi} count={2} onOpen={() => {}} /></>);
  expect(englishLeft(container)).toEqual([]);
});
