// The person-name question on the send sheet: one short list under the exact question, each word with Hide and
// Not a name, one button for all the rest, at most twelve shown with Show all behind. Invented names only.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderHindi } from '../../i18n/testing';
import { MAX_NAMES_SHOWN, NameQuestion } from './NameQuestion';

const setup = (over: Partial<Parameters<typeof NameQuestion>[0]> = {}, hindi = false) => {
  const props = {
    words: ['Renu', 'Zorvax'],
    onHide: vi.fn(() => null),
    onNotAName: vi.fn(),
    onNotNamesForRest: vi.fn(),
    ...over,
  };
  if (hindi) renderHindi(<NameQuestion {...props} />);
  else render(<NameQuestion {...props} />);
  return props;
};

describe('the person-name question', () => {
  it('asks the exact question and offers Hide and Not a name for each word', async () => {
    const props = setup();
    expect(screen.getByRole('heading', { name: "Is any of these a person's name?" })).toBeInTheDocument();
    const list = screen.getByRole('list', { name: "Is any of these a person's name?" });
    expect(within(list).getByText('Renu')).toBeInTheDocument();
    expect(within(list).getByText('Zorvax')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Hide / })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^Not a name: / })).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Hide Renu' }));
    expect(props.onHide).toHaveBeenCalledWith('Renu');
    await userEvent.click(screen.getByRole('button', { name: 'Not a name: Zorvax' }));
    expect(props.onNotAName).toHaveBeenCalledWith('Zorvax');
    await userEvent.click(screen.getByRole('button', { name: 'Not names for all the rest' }));
    expect(props.onNotNamesForRest).toHaveBeenCalledWith(['Renu', 'Zorvax']);
  });

  it('shows at most twelve words and the rest behind Show all', async () => {
    const words = Array.from({ length: 15 }, (_, index) => `Quill${String.fromCharCode(97 + index)}`);
    const props = setup({ words });
    expect(MAX_NAMES_SHOWN).toBe(12);
    expect(screen.getAllByRole('button', { name: /^Hide / })).toHaveLength(12);
    await userEvent.click(screen.getByRole('button', { name: 'Not names for all the rest' }));
    expect(props.onNotNamesForRest).toHaveBeenCalledWith(words.slice(0, 12));
    await userEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getAllByRole('button', { name: /^Hide / })).toHaveLength(15);
  });

  it('says why a word could not be hidden', async () => {
    setup({ onHide: vi.fn(() => 'common_word' as const) });
    await userEvent.click(screen.getByRole('button', { name: 'Hide Renu' }));
    expect(screen.getByRole('alert').textContent).toContain('common word');
  });

  it('speaks Hindi for the question and the buttons, with the word unchanged', async () => {
    const props = setup({}, true);
    expect(screen.getByRole('heading', { name: 'क्या इनमें से कोई किसी व्यक्ति का नाम है?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Renu छिपाएँ' }));
    expect(props.onHide).toHaveBeenCalledWith('Renu');
    expect(screen.getByRole('button', { name: 'नाम नहीं: Renu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'बाकी सभी नाम नहीं' })).toBeInTheDocument();
    cleanup();
  });
});
