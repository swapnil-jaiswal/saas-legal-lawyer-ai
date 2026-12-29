// The inline choice for an unfinished edit (design stage 6, piece K; decision 6.6). What must hold: the sentence
// and the three buttons in words, Save changes / Keep editing / Discard changes; Keep editing is focused when the
// choice appears; the sentence is a group's name and is announced; and in Hindi the same choice reads in Hindi.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { englishLeft, renderHindi } from '../i18n/testing';
import { UnsavedChoice } from './UnsavedChoice';

const noop = (): void => undefined;

describe('UnsavedChoice', () => {
  it('reads the sentence and the three buttons, with focus on Keep editing when shown', () => {
    render(<UnsavedChoice onSave={noop} onKeep={noop} onDiscard={noop} />);
    const choice = screen.getByRole('group', { name: 'You have an unfinished edit.' });
    expect(choice).toHaveClass('callout', 'callout--warn', 'unsaved-choice');
    expect(within(choice).getByText('You have an unfinished edit.')).toBeInTheDocument();
    expect(within(choice).getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    expect(within(choice).getByRole('button', { name: 'Discard changes' })).toBeInTheDocument();
    expect(within(choice).getByRole('button', { name: 'Keep editing' })).toHaveFocus();
  });

  it('takes the focus back after its words change without scrolling the page away from the advocate', () => {
    const { rerender } = render(<UnsavedChoice onSave={noop} onKeep={noop} onDiscard={noop} count={2} />);
    const keep = screen.getByRole('button', { name: 'Keep editing' });
    // A paragraph's own Save button goes away with its editor, far down a long draft: the focus is left on the page.
    keep.blur();
    const focus = vi.spyOn(keep, 'focus');
    rerender(<UnsavedChoice onSave={noop} onKeep={noop} onDiscard={noop} />);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it('calls each answer once, and nothing until a button is pressed', async () => {
    const onSave = vi.fn();
    const onKeep = vi.fn();
    const onDiscard = vi.fn();
    render(<UnsavedChoice onSave={onSave} onKeep={onKeep} onDiscard={onDiscard} />);
    expect(onSave).not.toHaveBeenCalled();
    expect(onKeep).not.toHaveBeenCalled();
    expect(onDiscard).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(onKeep).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('announces the sentence through the app live region', async () => {
    const region = document.createElement('div');
    region.id = 'app-announcer';
    document.body.appendChild(region);
    try {
      render(<UnsavedChoice onSave={noop} onKeep={noop} onDiscard={noop} />);
      await waitFor(() => expect(region.textContent).toBe('You have an unfinished edit.'));
    } finally {
      region.remove();
    }
  });

  it('reads in Hindi, with Keep editing focused', () => {
    renderHindi(<UnsavedChoice onSave={noop} onKeep={noop} onDiscard={noop} />);
    const choice = screen.getByRole('group', { name: 'आपका बदलाव अभी सहेजा नहीं गया है।' });
    expect(within(choice).getByRole('button', { name: 'बदलाव सहेजें' })).toBeInTheDocument();
    expect(within(choice).getByRole('button', { name: 'लिखना जारी रखें' })).toHaveFocus();
    expect(within(choice).getByRole('button', { name: 'बदलाव छोड़ें' })).toBeInTheDocument();
    expect(englishLeft(document.body)).toEqual([]);
  });

  it('leaves the focus in a field on the page when the count changes', () => {
    const at = (count: number) => (
      <>
        <input aria-label="Page field" />
        <UnsavedChoice onSave={vi.fn()} onKeep={vi.fn()} onDiscard={vi.fn()} count={count} onSaveAll={vi.fn()} onDiscardAll={vi.fn()} />
      </>
    )
    const { rerender } = render(at(2))
    const field = screen.getByRole('textbox', { name: 'Page field' })
    field.focus()
    rerender(at(3))
    expect(document.activeElement).toBe(field)
  })
});

describe('UnsavedChoice and Escape', () => {
  it('answers Escape as Keep editing, and nothing else', async () => {
    const onSave = vi.fn();
    const onKeep = vi.fn();
    const onDiscard = vi.fn();
    const outer = vi.fn();
    render(<div onKeyDown={outer}><UnsavedChoice onSave={onSave} onKeep={onKeep} onDiscard={onDiscard} /></div>);
    await userEvent.keyboard('{Escape}');
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(onDiscard).not.toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
  });
});
