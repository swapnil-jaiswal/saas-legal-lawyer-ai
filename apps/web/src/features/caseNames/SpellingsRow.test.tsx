// The spellings row of the person form: proposed spellings, the box to add one and the choice for each single word.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CasePerson } from '@arzi/core/caseTypes';
import { UiLangProvider } from '../../i18n/language';
import { SpellingsRow } from './SpellingsRow';
import type { SpellingsRowProps } from './SpellingsRow';

const PERSON: CasePerson = { id: 'p1', name: 'Kamal Sagar', aliases: ['कमल सागर'], kind: 'party', hide: [] };

const base = (over: Partial<SpellingsRowProps> = {}): SpellingsRowProps => ({
  person: PERSON,
  proposals: ['Kamal Sagar', 'कमल सागर', 'Kamaal Sagar'],
  confirmed: ['Kamal Sagar'],
  words: [
    { word: 'Kamal', choice: 'hide' },
    { word: 'Sagar', choice: 'ask' },
  ],
  notLookedForAlone: ['S'],
  onConfirm: vi.fn(),
  onAdd: vi.fn(),
  onChoice: vi.fn(),
  ...over,
});

const show = (over: Partial<SpellingsRowProps> = {}, lang: 'en' | 'hi' = 'en') => {
  const props = base(over);
  render(
    <UiLangProvider value={lang}>
      <SpellingsRow {...props} />
    </UiLangProvider>,
  );
  return props;
};

afterEach(() => {
  cleanup();
});

describe('SpellingsRow', () => {
  it('says beside the single words that a paper keeps hiding what it already hides', () => {
    show();
    expect(screen.getByText('A paper that already hides a word keeps hiding it, whatever you choose here.')).toBeVisible();
    cleanup();
    show({ words: [] });
    expect(screen.queryByText(/keeps hiding it/)).toBeNull();
  });

  it('asks for the check only where it can be kept, and waits for a spelling still in the box', () => {
    show();
    expect(screen.queryByRole('button', { name: /I have checked/ })).toBeNull();
    cleanup();
    const onChecked = vi.fn();
    show({ onChecked });
    const button = screen.getByRole('button', { name: 'I have checked these spellings: Kamal Sagar' });
    fireEvent.change(screen.getByLabelText('Add a spelling'), { target: { value: 'K. Sagar' } });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Add the spelling you typed, or clear the box, before you finish the check.');
    fireEvent.change(screen.getByLabelText('Add a spelling'), { target: { value: '' } });
    fireEvent.click(button);
    expect(onChecked).toHaveBeenCalledTimes(1);
  });

  it('says that the spellings are checked and gives the keyboard to the heading, never to a button', () => {
    const onChecked = vi.fn();
    const ui = (checked: boolean) => <SpellingsRow {...base({ onChecked, checked })} />;
    const { rerender } = render(ui(false));
    const button = screen.getByRole('button', { name: /I have checked/ });
    button.focus();
    fireEvent.click(button);
    rerender(ui(true));
    expect(screen.getByText('Spellings checked')).toBeVisible();
    expect(screen.queryByRole('button', { name: /I have checked/ })).toBeNull();
    expect(screen.getByRole('heading', { level: 3 })).toHaveFocus();
  });

  it('shows the person name, proposed spellings with Confirm and the confirmed ones', () => {
    const props = show();
    expect(screen.getByRole('heading', { level: 3, name: 'Spellings for Kamal Sagar' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 4, name: 'Proposed spellings' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Confirm कमल सागर' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Confirm Kamaal Sagar' })).toBeVisible();
    // A spelling already confirmed is not offered again.
    expect(screen.queryByRole('button', { name: 'Confirm Kamal Sagar' })).toBeNull();
    expect(screen.getByRole('heading', { level: 4, name: 'Confirmed spellings' })).toBeVisible();
    expect(screen.getByText('Confirmed')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm कमल सागर' }));
    expect(props.onConfirm).toHaveBeenCalledWith('कमल सागर');
  });

  it('adds a spelling typed in the box, trimmed, and ignores a blank', () => {
    const props = show();
    const input = screen.getByLabelText('Add a spelling');
    const button = screen.getByRole('button', { name: 'Add' });
    expect(button).toBeDisabled();
    fireEvent.change(input, { target: { value: '  कमल  ' } });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(props.onAdd).toHaveBeenCalledWith('कमल');
    expect(input).toHaveValue('');
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onAdd).toHaveBeenCalledTimes(1);
    fireEvent.change(input, { target: { value: 'Sagar ji' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onAdd).toHaveBeenLastCalledWith('Sagar ji');
    expect(input).toHaveValue('');
  });

  it('shows each single word with its two choices and ticks the choice already made', () => {
    const props = show();
    expect(screen.getByRole('heading', { level: 4, name: 'Single words' })).toBeVisible();
    const kamal = screen.getByRole('group', { name: 'Kamal' });
    expect(within(kamal).getByRole('radio', { name: 'Hide wherever it stands alone' })).toBeChecked();
    expect(within(kamal).getByRole('radio', { name: 'Ask me in each paper' })).not.toBeChecked();
    const sagar = screen.getByRole('group', { name: 'Sagar' });
    expect(within(sagar).getByRole('radio', { name: 'Hide wherever it stands alone' })).not.toBeChecked();
    expect(within(sagar).getByRole('radio', { name: 'Ask me in each paper' })).toBeChecked();
    fireEvent.click(within(sagar).getByRole('radio', { name: 'Hide wherever it stands alone' }));
    expect(props.onChoice).toHaveBeenCalledWith('Sagar', 'hide');
    fireEvent.click(within(kamal).getByRole('radio', { name: 'Ask me in each paper' }));
    expect(props.onChoice).toHaveBeenCalledWith('Kamal', 'ask');
  });

  it('shows the words not looked for alone and says a spelling not listed is not found', () => {
    show();
    expect(screen.getByText('Not looked for alone')).toBeVisible();
    expect(screen.getByText('S')).toBeVisible();
    expect(screen.getByText("A spelling that isn't listed here is not found.")).toBeVisible();
  });

  it('leaves out the sections that have nothing to show', () => {
    show({ proposals: ['Kamal Sagar'], confirmed: ['Kamal Sagar'], words: [], notLookedForAlone: [] });
    expect(screen.queryByRole('heading', { level: 4, name: 'Proposed spellings' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 4, name: 'Single words' })).toBeNull();
    expect(screen.queryByText('Not looked for alone')).toBeNull();
    expect(screen.getByRole('heading', { level: 4, name: 'Confirmed spellings' })).toBeVisible();
    expect(screen.getByText("A spelling that isn't listed here is not found.")).toBeVisible();
  });

  it('speaks Hindi through the language provider', () => {
    show({}, 'hi');
    expect(screen.getByRole('heading', { level: 3, name: 'Kamal Sagar के नाम की वर्तनियाँ' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'कमल सागर की पुष्टि करें' })).toBeVisible();
    expect(within(screen.getByRole('group', { name: 'Kamal' })).getByRole('radio', { name: 'जहाँ अकेला हो वहाँ छिपाएँ' })).toBeChecked();
    expect(screen.getByLabelText('वर्तनी जोड़ें')).toBeVisible();
  });

  it('keeps the typed spelling in the box when it could not be saved', async () => {
    const onAdd = vi.fn(async () => false);
    show({ onAdd });
    const box = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.change(box, { target: { value: 'Kamaal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await Promise.resolve();
    expect(box.value).toBe('Kamaal');
    onAdd.mockResolvedValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => { expect(box.value).toBe(''); });
  });
});
