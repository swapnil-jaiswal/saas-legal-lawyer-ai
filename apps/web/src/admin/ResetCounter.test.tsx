import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { ResetCounter, type ResetCounterItem } from './ResetCounter';

const EMAIL = 'advocate@example.com';
const DRAFTS: ResetCounterItem = { id: 'drafts', name: 'Drafts', used: '3 drafts' };
const DICTATION: ResetCounterItem = { id: 'dictation', name: 'Dictation', used: '12 minutes' };
const COUNTERS: ResetCounterItem[] = [DRAFTS, DICTATION];
const NO_COUNTERS: ResetCounterItem[] = [];
const BIG: ResetCounterItem[] = [
  { id: 'big', name: 'Drafts', used: '9,99,99,999 drafts' },
  { id: 'blank', name: 'Dictation', used: '  ' },
  { id: 'nan', name: 'Spend', used: 'NaN' },
  { id: 'minus', name: 'Extra', used: '-12' },
];
const NOOP = (): void => {};

const make = (over: Partial<ComponentProps<typeof ResetCounter>> = {}): ComponentProps<typeof ResetCounter> => ({
  email: EMAIL,
  counters: COUNTERS,
  busy: false,
  error: null,
  done: null,
  onReset: NOOP,
  ...over,
});

const pick = async (name: string): Promise<void> => {
  await userEvent.click(screen.getByRole('radio', { name }));
};

describe('ResetCounter', () => {
  it('shows the heading, the radios with what is used and the button, and asks nothing yet', () => {
    render(<ResetCounter {...make()} />);
    expect(screen.getByRole('heading', { name: 'Reset a counter' })).toBeInTheDocument();
    const group = screen.getByRole('group', { name: 'Choose the counter to reset' });
    expect(within(group).getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: 'Drafts, used 3 drafts' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Dictation, used 12 minutes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset counter' })).toBeDisabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows empty data plainly and offers nothing to reset', () => {
    render(<ResetCounter {...make({ counters: NO_COUNTERS })} />);
    expect(screen.getByRole('heading', { name: 'Reset a counter' })).toBeInTheDocument();
    expect(screen.getByText('No counters to reset.')).toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Reset counter' })).toBeDisabled();
  });

  it('shows the largest value as given and leaves out the used text for a blank, NaN or minus value', () => {
    render(<ResetCounter {...make({ counters: BIG })} />);
    expect(screen.getByRole('radio', { name: 'Drafts, used 9,99,99,999 drafts' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Dictation' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Spend' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Extra' })).toBeInTheDocument();
    expect(screen.getByText(', used 9,99,99,999 drafts')).toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toMatch(/NaN|, used —|, used -/);
  });

  it('leaves the used text out when a counter has no figure or its parent passes a dash', () => {
    const items: ResetCounterItem[] = [
      { id: 'hour_dollars', name: 'Dollars in one hour' },
      { id: 'day_dollars', name: 'Dollars in one day', used: '—' },
      { id: 'day_drafts', name: 'Drafts in one day', used: '' },
      { id: 'paper_dollars', name: 'Dollars on one document', used: '   ' },
    ];
    render(<ResetCounter {...make({ counters: items })} />);
    for (const item of items) {
      expect(screen.getByRole('radio', { name: item.name })).toBeInTheDocument();
    }
    expect(screen.queryByText(/used/)).toBeNull();
  });

  it('asks the question word for word after a counter is chosen and focuses Yes, reset', async () => {
    render(<ResetCounter {...make()} />);
    await pick('Drafts, used 3 drafts');
    const ask = screen.getByRole('button', { name: 'Reset counter' });
    expect(ask).toBeEnabled();
    await userEvent.click(ask);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(
      'Set Drafts of advocate@example.com back to zero? Money already spent stays counted.',
    );
    expect(within(dialog).getByRole('button', { name: 'Yes, reset' })).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('Cancel closes the question, sends nothing, keeps the choice and returns focus to Reset counter', async () => {
    const onReset = vi.fn();
    render(<ResetCounter {...make({ onReset })} />);
    await pick('Drafts, used 3 drafts');
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onReset).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Drafts, used 3 drafts' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Reset counter' })).toHaveFocus();
  });

  it('Yes, reset sends the chosen id once however fast it is clicked', async () => {
    const onReset = vi.fn();
    render(<ResetCounter {...make({ onReset })} />);
    await pick('Dictation, used 12 minutes');
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    const yes = screen.getByRole('button', { name: 'Yes, reset' });
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onReset).toHaveBeenCalledWith('dictation');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes the question when the radio choice changes, and sends nothing', async () => {
    const onReset = vi.fn();
    render(<ResetCounter {...make({ onReset })} />);
    await pick('Drafts, used 3 drafts');
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await pick('Dictation, used 12 minutes');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onReset).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Reset counter' })).toHaveFocus();
  });

  it('turns every control off while busy', async () => {
    const onReset = vi.fn();
    const view = render(<ResetCounter {...make({ onReset })} />);
    await pick('Drafts, used 3 drafts');
    view.rerender(<ResetCounter {...make({ onReset, busy: true })} />);
    expect(screen.getByRole('button', { name: 'Reset counter' })).toBeDisabled();
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('an error answer keeps the choice, interrupts and puts the keyboard on Reset counter', async () => {
    const onReset = vi.fn();
    const view = render(<ResetCounter {...make({ onReset })} />);
    await pick('Drafts, used 3 drafts');
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, reset' }));
    view.rerender(<ResetCounter {...make({ onReset, busy: true })} />);
    view.rerender(<ResetCounter {...make({ onReset, busy: false, error: 'The reset did not go through.' })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('The reset did not go through.');
    expect(screen.getByRole('radio', { name: 'Drafts, used 3 drafts' })).toBeChecked();
    const ask = screen.getByRole('button', { name: 'Reset counter' });
    expect(ask).toBeEnabled();
    expect(ask).toHaveFocus();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('a failure with no busy in between still keeps the choice and focuses Reset counter', async () => {
    const onReset = vi.fn();
    const view = render(<ResetCounter {...make({ onReset })} />);
    await pick('Drafts, used 3 drafts');
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, reset' }));
    view.rerender(<ResetCounter {...make({ onReset, error: 'The reset did not go through.' })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('The reset did not go through.');
    expect(screen.getByRole('radio', { name: 'Drafts, used 3 drafts' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Reset counter' })).toHaveFocus();
  });

  it('a success line is announced politely, clears the choice and puts the keyboard on the first counter', async () => {
    const onReset = vi.fn();
    const view = render(<ResetCounter {...make({ onReset })} />);
    await pick('Drafts, used 3 drafts');
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, reset' }));
    view.rerender(<ResetCounter {...make({ onReset, busy: true })} />);
    view.rerender(<ResetCounter {...make({ onReset, busy: false, done: 'Drafts is back to zero.' })} />);
    expect(screen.getByRole('status')).toHaveTextContent('Drafts is back to zero.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Drafts, used 3 drafts' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Dictation, used 12 minutes' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Reset counter' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Drafts, used 3 drafts' })).toHaveFocus();
  });

  it('closes the open question and sends nothing when the parent changes the chosen counter', async () => {
    const onReset = vi.fn();
    const view = render(<ResetCounter {...make({ onReset })} />);
    await pick('Drafts, used 3 drafts');
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const changed: ResetCounterItem[] = [{ ...DRAFTS, used: '4 drafts' }, DICTATION];
    view.rerender(<ResetCounter {...make({ onReset, counters: changed })} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onReset).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: 'Drafts, used 4 drafts' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Reset counter' })).toHaveFocus();
  });

  it('closes the open question, clears the choice and sends nothing when the parent removes the counter', async () => {
    const onReset = vi.fn();
    const view = render(<ResetCounter {...make({ onReset })} />);
    await pick('Drafts, used 3 drafts');
    await userEvent.click(screen.getByRole('button', { name: 'Reset counter' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    view.rerender(<ResetCounter {...make({ onReset, counters: [DICTATION] })} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onReset).not.toHaveBeenCalled();
    expect(screen.queryByRole('radio', { name: /^Drafts/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset counter' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Dictation, used 12 minutes' })).toHaveFocus();
  });

  it('works with the keyboard alone', async () => {
    const onReset = vi.fn();
    render(<ResetCounter {...make({ onReset })} />);
    await userEvent.tab();
    expect(screen.getByRole('radio', { name: 'Drafts, used 3 drafts' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'Dictation, used 12 minutes' })).toBeChecked();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Reset counter' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Set Dictation of advocate@example.com back to zero? Money already spent stays counted.',
    );
    expect(screen.getByRole('button', { name: 'Yes, reset' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onReset).toHaveBeenCalledWith('dictation');
  });
});
