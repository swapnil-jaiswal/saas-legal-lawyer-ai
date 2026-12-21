// Possible names in the outgoing preview: a single name left in clear in a document answer or a confirmed fact is
// marked in words, with a Hide button that hides it through the same mask map, and a Show again button that undoes it.
// Nothing is hidden until the button is pressed and Confirm and send is never blocked.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderHindi } from '../../i18n/testing';
import { SendPreview } from './SendPreview';

const json = JSON.stringify({
  task: 'draft_section',
  matter: {
    facts: [{ id: 'f1', text: 'The heir is Ramesh today.' }],
    answers: [{ question: 'Who is the heir?', answer: 'The heir is Ramesh today.' }],
  },
});

const setup = (over: Partial<Parameters<typeof SendPreview>[0]> = {}, hindi = false) => {
  const props = {
    json, outOfDate: false, busy: false, busyReason: null, omitted: null,
    possibleNames: ['Ramesh'], possibleNamesTotal: 1,
    onConfirm: vi.fn(), onCancel: vi.fn(), onRefresh: vi.fn(), onHideWord: vi.fn(() => null), ...over,
  };
  if (hindi) renderHindi(<SendPreview {...props} />);
  else render(<SendPreview {...props} />);
  return props;
};

describe('possible names in the send preview', () => {
  it('marks a single name in words with a Hide button and hides nothing until it is pressed', async () => {
    const props = setup();
    expect(screen.getByRole('heading', { name: 'Possible names in your text' })).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Possible names in your text' });
    expect(within(list).getByText('Ramesh')).toBeInTheDocument();
    expect(within(list).getByText('Possible name')).toBeInTheDocument();
    // The wording beside the list says the list can miss a name and the advocate must still read the text.
    expect(screen.getByText(/can miss a name, so still read your text/)).toBeInTheDocument();
    const hide = screen.getByRole('button', { name: 'Hide Ramesh' });
    expect(hide).toHaveStyle({ minHeight: '44px', minWidth: '44px' });
    expect(props.onHideWord).not.toHaveBeenCalled();
    // Confirm is not blocked by a possible name.
    const confirm = screen.getByRole('button', { name: 'Confirm and send' });
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(props.onHideWord).not.toHaveBeenCalled();
  });

  it('hides a word on press and answers the keyboard', async () => {
    const props = setup();
    const hide = screen.getByRole('button', { name: 'Hide Ramesh' });
    hide.focus();
    await userEvent.keyboard('{Enter}');
    expect(props.onHideWord).toHaveBeenCalledWith('Ramesh');
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it('shows at most 20 marks and says how many more there are', () => {
    const names = Array.from({ length: 20 }, (_, index) => `Zorvax${String.fromCharCode(97 + index)}`);
    setup({ possibleNames: names, possibleNamesTotal: 25 });
    expect(screen.getAllByRole('button', { name: /^Hide / })).toHaveLength(20);
    expect(screen.getByText('and 5 more')).toBeInTheDocument();
  });

  it('lists a hidden word and puts it back on Show again', async () => {
    const onShowWord = vi.fn();
    setup({ hiddenWords: [{ id: 'hw1', name: 'Ramesh' }], onShowWord });
    expect(screen.getByRole('heading', { name: 'Words you hid' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show again: Ramesh' }));
    expect(onShowWord).toHaveBeenCalledWith('hw1');
  });

  it('says why a word could not be hidden', async () => {
    setup({ onHideWord: vi.fn(() => 'common_word' as const) });
    await userEvent.click(screen.getByRole('button', { name: 'Hide Ramesh' }));
    expect(screen.getByRole('alert').textContent)
      .toBe('That is a common word and hiding it would hide it everywhere in your text.');
  });

  it('leaves the outgoing body exactly as before when nothing is pressed', () => {
    const props = setup({ possibleNames: [], possibleNamesTotal: 0 });
    const toggle = screen.getByRole('button', { name: 'View exact technical text' });
    fireEvent.click(toggle);
    expect(screen.getByLabelText('Body to be sent').textContent).toBe(json);
    expect(props.json).toBe(json);
    expect(screen.queryByText('Possible name')).toBeNull();
  });

  it('reads its labels in Hindi, with the word itself unchanged, and calls back with the same value', async () => {
    const props = setup({ possibleNamesTotal: 6, hiddenWords: [{ id: 'hw1', name: 'Ramesh' }] }, true);
    expect(screen.getByRole('heading', { name: 'आपके पाठ में संभावित नाम' })).toBeInTheDocument();
    expect(screen.getByText('संभावित नाम')).toBeInTheDocument();
    expect(screen.getByText(/इस सूची में कोई नाम छूट सकता है/)).toBeInTheDocument();
    expect(screen.getByText('और 5 अन्य')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ramesh छिपाएँ' }));
    expect(props.onHideWord).toHaveBeenCalledWith('Ramesh');
    expect(screen.getByRole('button', { name: 'फिर दिखाएँ: Ramesh' })).toBeInTheDocument();
    cleanup();
  });
});
