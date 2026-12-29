// The people and spellings part: one row for each hidden person, proposals from the names the case's papers use,
// Confirm, Add and each single word's choice go out through the callbacks.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { personOf } from '@arzi/core/caseFixtures';
import type { DraftRecord } from '@arzi/core/types';
import { emptyNameChoices, withConfirmedAlias, withWordChoice } from '@arzi/core/nameChoices';
import { UiLangProvider } from '../../i18n/language';
import { PeopleSpellings, proposalsFor } from './PeopleSpellings';
import type { PeopleSpellingsProps } from './PeopleSpellings';
import { t } from './testWords';

const AT = '2031-03-01T10:00:00.000Z';
const paperWith = (names: readonly string[]): DraftRecord => ({
  schemaVersion: 1,
  meta: { id: 'd1', title: 'Invented paper d1', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { d: 1 }, revision: 1, deleted: false },
  body: {
    parties: names.map((name, index) => ({
      id: `x${index + 1}`, role: 'other_person' as const, order: index + 1, name, aliases: [], description: '',
    })),
  },
});

const PROPS: PeopleSpellingsProps = {
  t,
  people: [personOf('p1', 'Kamal Sagar', [])],
  papers: [paperWith(['Kamaal Sagar', 'कमल सागर', 'Other Person'])],
  choices: null,
  ready: true,
  onConfirm: vi.fn(async () => true),
  onAdd: vi.fn(async () => true),
  onChoice: vi.fn(async () => true),
};

const show = (over: Partial<PeopleSpellingsProps> = {}) => {
  const props = { ...PROPS, ...over };
  render(
    <UiLangProvider value="en">
      <PeopleSpellings {...props} />
    </UiLangProvider>,
  );
  return props;
};

afterEach(cleanup);

describe('PeopleSpellings', () => {
  it('proposes the spellings the papers already use that sound like the hidden person', () => {
    expect(proposalsFor(PROPS.people[0]!, PROPS.papers, ['Kamal Sagar'])).toEqual(['Kamaal Sagar', 'कमल सागर']);
    show();
    expect(screen.getByRole('heading', { level: 2, name: 'People and spellings' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 3, name: 'Spellings for Kamal Sagar' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Confirm Kamaal Sagar' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Confirm कमल सागर' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Confirm Other Person' })).toBeNull();
  });

  it('sends Confirm, Add and a word choice out with the person id', () => {
    const props = show();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm कमल सागर' }));
    expect(props.onConfirm).toHaveBeenCalledWith('p1', 'कमल सागर');
    fireEvent.change(screen.getByLabelText('Add a spelling'), { target: { value: '  Kamel Sagar  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(props.onAdd).toHaveBeenCalledWith('p1', 'Kamel Sagar');
    const word = screen.getByRole('group', { name: 'Kamal' });
    fireEvent.click(within(word).getByRole('radio', { name: 'Hide wherever it stands alone' }));
    expect(props.onChoice).toHaveBeenCalledWith('p1', 'Kamal', 'hide');
  });

  it('shows the saved confirmed spellings and word choices', () => {
    let choices = withConfirmedAlias(emptyNameChoices('d1'), 'p1', 'कमल सागर');
    choices = withWordChoice(choices, 'p1', 'kamal', 'hide', AT);
    show({ choices });
    expect(screen.getByText('कमल सागर')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Confirm कमल सागर' })).toBeNull();
    expect(within(screen.getByRole('group', { name: 'Kamal' })).getByRole('radio', { name: 'Hide wherever it stands alone' })).toBeChecked();
  });

  it('says when a press was not saved and stays out until the saved choices are read', async () => {
    show({ onConfirm: vi.fn(async () => false) });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm कमल सागर' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The register could not be saved. Try again.');
    cleanup();
    show({ ready: false });
    expect(screen.queryByText('People and spellings')).toBeNull();
  });

  it('says when a check is kept for this session only', () => {
    show({ onChecked: vi.fn(async () => true) });
    expect(screen.queryByText(/kept for this session only/)).toBeNull();
    cleanup();
    show({ onChecked: vi.fn(async () => true), storageRefused: true });
    expect(screen.getByText(/kept for this session only/)).toBeVisible();
  });

  it('lists the answered words of the case and offers Ask again for each', () => {
    const onChoice = vi.fn(async () => true);
    const onAskAgain = vi.fn(async () => true);
    const answered = { ...withWordChoice(emptyNameChoices('d1'), 'p1', 'kamal', 'hide', AT), papers: { d1: { sagar: ['k1'] } } };
    show({ choices: answered, onChoice, onAskAgain });
    expect(screen.getByRole('heading', { level: 3, name: 'Answered words' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Ask again: Kamal' }));
    expect(onChoice).toHaveBeenCalledWith('p1', 'kamal', 'ask');
    expect(screen.getByText('Left in Invented paper d1')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Ask again: Sagar' }));
    expect(onAskAgain).toHaveBeenCalledWith('d1', 'sagar');
  });

  it('shows no answered words list when nothing was answered', () => {
    show();
    expect(screen.queryByRole('heading', { name: 'Answered words' })).toBeNull();
  });

  it('shows no part when the case has no hidden person', () => {
    show({ people: [{ ...personOf('p1', 'Visible Person'), hide: [{ id: 'h1', value: false, after: [], at: AT, device: 'dev-a' }] }] });
    expect(screen.queryByText('People and spellings')).toBeNull();
  });
});
