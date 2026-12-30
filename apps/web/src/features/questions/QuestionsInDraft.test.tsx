// Questions as a panel inside Draft: the heading button counts the open questions, opens and closes, keeps its
// children mounted while closed so an answer being typed survives, and says "No open questions" when the count is 0.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { QuestionsInDraft } from './QuestionsInDraft';
import { renderHindi } from '../../i18n/testing';

const noop = vi.fn();

const Harness = ({ count, initialOpen }: { count: number; initialOpen: boolean }) => {
  const [open, setOpen] = useState(initialOpen);
  return (
    <QuestionsInDraft count={count} open={open} onToggle={setOpen}>
      <label htmlFor="answer">Answer</label>
      <textarea id="answer" />
    </QuestionsInDraft>
  );
};

describe('QuestionsInDraft', () => {
  it('names the heading with the count and reflects the open state', () => {
    render(<QuestionsInDraft count={3} open={false} onToggle={noop}><p>Body</p></QuestionsInDraft>);
    const head = screen.getByRole('button', { name: 'Questions (3)' });
    expect(head).toHaveAttribute('aria-expanded', 'false');
    expect(head.querySelector('svg')).not.toBeNull();
    expect(screen.getByText('Body')).not.toBeVisible();
  });

  it('toggles open and closed through onToggle', async () => {
    const onToggle = vi.fn();
    render(<QuestionsInDraft count={2} open={false} onToggle={onToggle}><p>Body</p></QuestionsInDraft>);
    await userEvent.click(screen.getByRole('button', { name: 'Questions (2)' }));
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('closes a panel that was open', async () => {
    const onToggle = vi.fn();
    render(<QuestionsInDraft count={2} open onToggle={onToggle}><p>Body</p></QuestionsInDraft>);
    const head = screen.getByRole('button', { name: 'Questions (2)' });
    expect(head).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Body')).toBeVisible();
    await userEvent.click(head);
    expect(onToggle).toHaveBeenCalledWith(false);
  });

  it('keeps the children mounted and the typed text when closed and reopened', async () => {
    const { container } = render(<Harness count={1} initialOpen />);
    const box = screen.getByRole('textbox', { name: 'Answer' });
    await userEvent.type(box, 'On 3 March');
    expect(box).toHaveValue('On 3 March');

    await userEvent.click(screen.getByRole('button', { name: 'Questions (1)' }));
    expect(screen.getByRole('button', { name: 'Questions (1)' })).toHaveAttribute('aria-expanded', 'false');
    const kept = container.querySelector<HTMLTextAreaElement>('#answer');
    expect(kept).not.toBeNull();
    expect(kept?.value).toBe('On 3 March');
    expect(kept).not.toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Questions (1)' }));
    expect(screen.getByRole('textbox', { name: 'Answer' })).toHaveValue('On 3 March');
    expect(screen.getByRole('textbox', { name: 'Answer' })).toBeVisible();
  });

  it('says No open questions and stays closed at count 0', async () => {
    const onToggle = vi.fn();
    const { container } = render(
      <QuestionsInDraft count={0} open onToggle={onToggle}><textarea id="hidden-answer" /></QuestionsInDraft>,
    );
    const head = screen.getByRole('button', { name: 'No open questions' });
    expect(head).toHaveAttribute('aria-expanded', 'false');
    expect(head).toBeDisabled();
    await userEvent.click(head);
    expect(onToggle).not.toHaveBeenCalled();
    expect(container.querySelector('#hidden-answer')).not.toBeVisible();
  });

  it('stays open to its dismissed questions when nothing is left open', async () => {
    const WithDismissed = () => {
      const [open, setOpen] = useState(true);
      return (
        <QuestionsInDraft count={0} dismissed={1} open={open} onToggle={setOpen}>
          <p>Dismissed (1)</p>
        </QuestionsInDraft>
      );
    };
    render(<WithDismissed />);
    const head = screen.getByRole('button', { name: 'No open questions' });
    expect(head).toBeEnabled();
    expect(head).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Dismissed (1)')).toBeVisible();
  });

  it('still opens at count 0 when there are answered questions to read', async () => {
    const Answered = () => {
      const [open, setOpen] = useState(false);
      return <QuestionsInDraft count={0} answered={2} open={open} onToggle={setOpen}><p>Body</p></QuestionsInDraft>;
    };
    render(<Answered />);
    const head = screen.getByRole('button', { name: 'No open questions' });
    expect(head).toBeEnabled();
    await userEvent.click(head);
    expect(head).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Body')).toBeVisible();
  });

  it('reads the heading in Hindi with the count', () => {
    renderHindi(<QuestionsInDraft count={3} open onToggle={noop}><p>Body</p></QuestionsInDraft>);
    expect(screen.getByRole('button', { name: 'प्रश्न (3)' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('reads No open questions in Hindi at count 0', () => {
    renderHindi(<QuestionsInDraft count={0} open={false} onToggle={noop}><p>Body</p></QuestionsInDraft>);
    expect(screen.getByRole('button', { name: 'कोई खुला प्रश्न नहीं है' })).toHaveAttribute('aria-expanded', 'false');
  });
});
