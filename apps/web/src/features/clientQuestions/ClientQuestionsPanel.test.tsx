import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '@arzi/core/matter';
import { ClientQuestionsPanel } from './ClientQuestionsPanel';
import { readClientQuestionsSetting } from './clientQuestionsSetting';

const ask = (id: string, text: string, over: Partial<Question> = {}): Question => ({ id, origin: 'model', sectionId: null, text, factKey: null,
  status: 'open', answer: null, createdAt: '2030-01-01T00:00:00.000Z', answeredAt: null, ...over });
const LIST = [ask('a', 'When was the shop sealed?'), ask('b', 'Is this report the right one?', { origin: 'citation' }), ask('c', 'Was a receipt given?')];
const OPENING = 'Please answer these questions about your case:';
const message = () => screen.getByRole('region', { name: 'The message' }).textContent;
// Unit test for the first-line box: a long default line wraps in a textarea, where a one-line input would cut it.
// Fails on the old single-line input, which has tagName INPUT.
const openingBox = () => screen.getByLabelText('First line of the message');
const show = (questions: readonly Question[] = LIST) => {
  const onClose = vi.fn();
  return { onClose, ...render(<ClientQuestionsPanel questions={questions} onClose={onClose} />) };
};
const clipboard = (writeText: (text: string) => Promise<void>) => { vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } }); };

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('ClientQuestionsPanel', () => {
  it('lets a long first line wrap, and turns a new line into a space', () => {
    show();
    expect(openingBox().tagName).toBe('TEXTAREA');
    fireEvent.change(openingBox(), { target: { value: 'Namaste,\nplease tell me:' } });
    expect(openingBox()).toHaveValue('Namaste, please tell me:');
    expect(message()).toContain('Namaste, please tell me:\n\n1. ');
  });

  it('ticks the questions of fact, marks the others and shows the message', () => {
    show();
    expect(screen.getByRole('checkbox', { name: 'When was the shop sealed?' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Is this report the right one?' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Is this report the right one?' })).toHaveAccessibleDescription('More for you than for your client');
    expect(message()).toBe(`${OPENING}\n\n1. When was the shop sealed?\n2. Was a receipt given?`);
    expect(screen.getByText(/Arzi does not send them/)).toBeInTheDocument();
  });
  it('follows the ticks and the first line, and copies exactly the words shown', async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    clipboard(writeText);
    show();
    fireEvent.click(screen.getByRole('checkbox', { name: 'When was the shop sealed?' }));
    fireEvent.change(screen.getByLabelText('First line of the message'), { target: { value: 'Namaste, please tell me:' } });
    const words = 'Namaste, please tell me:\n\n1. Was a receipt given?';
    expect(message()).toBe(words);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy the message' })); });
    expect(writeText).toHaveBeenCalledWith(words);
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
    fireEvent.click(screen.getByRole('checkbox', { name: 'When was the shop sealed?' }));
    expect(screen.queryByText('Copied')).toBeNull();
  });
  it('keeps the status line on the page before anything is copied', async () => {
    clipboard(async () => undefined);
    show();
    const status = screen.getByRole('status');
    expect(status).not.toHaveClass('callout');
    expect(status).not.toHaveClass('callout--info');
    expect(status.textContent?.trim()).toBe('');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy the message' })); });
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
    expect(screen.getByRole('status')).toHaveClass('callout');
    fireEvent.click(screen.getByRole('checkbox', { name: 'When was the shop sealed?' }));
    const empty = screen.getByRole('status');
    expect(empty).not.toHaveClass('callout');
    expect(empty).not.toHaveClass('callout--info');
    expect(empty.textContent?.trim()).toBe('');
  });
  it('says so when the browser refuses the copy, or has no clipboard', async () => {
    clipboard(async () => { throw new Error('refused'); });
    const first = show();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy the message' })); });
    expect(screen.getByRole('alert')).toHaveTextContent('Select the message and copy it.');
    first.unmount();
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
    show();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy the message' })); });
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
  it('can copy nothing when no question is ticked, and says to tick one', () => {
    show([LIST[1]!]);
    expect(screen.getByRole('button', { name: 'Copy the message' })).toBeDisabled();
    expect(screen.queryByRole('region', { name: 'The message' })).toBeNull();
    expect(screen.getByText('Tick at least one question.')).toBeInTheDocument();
  });
  it('keeps a question with a missing name out of the message and says a name is missing', () => {
    const named = 'When did [[PARTY_9]] get the notice?';
    show([ask('q1', named), ask('q2', 'When was the shop sealed?')]);
    expect(screen.getByRole('checkbox', { name: named })).toBeDisabled();
    expect(screen.getByText('A name is missing in this question, so it will not go into the message.')).toBeInTheDocument();
    expect(message()).not.toContain('[[PARTY_9]]');
    expect(message()).toContain('When was the shop sealed?');
    expect(screen.queryByText('Tick at least one question.')).toBeNull();
  });
  it('shows no tick hint when every question carries a missing name', () => {
    show([ask('q1', 'When did [[PARTY_9]] get the notice?')]);
    expect(screen.getByRole('checkbox', { name: 'When did [[PARTY_9]] get the notice?' })).toBeDisabled();
    expect(screen.getByText('A name is missing in this question, so it will not go into the message.')).toBeInTheDocument();
    expect(screen.queryByText('Tick at least one question.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy the message' })).toBeDisabled();
  });
  it('ticks a question about [FIR] and puts it in the message', () => {
    show([ask('q1', 'Was the [FIR] registered before the notice?')]);
    expect(screen.getByRole('checkbox', { name: 'Was the [FIR] registered before the notice?' })).toBeChecked();
    expect(message()).toContain('Was the [FIR] registered before the notice?');
    expect(screen.queryByText(/A name is missing in this question/)).toBeNull();
  });
  it('says when the draft has no open question, and closes', () => {
    const { onClose } = show([ask('a', 'Old?', { status: 'answered' })]);
    expect(screen.getByText('This draft has no open question.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy the message' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close the questions' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('keeps the typed line and ticks when the panel is closed and opened again for the same paper', () => {
    let saved: { ticks: Record<string, boolean>; opening: string | null } = { ticks: {}, opening: null };
    const onSaved = (next: { ticks: Record<string, boolean>; opening: string | null }) => { saved = next; };
    const first = render(<ClientQuestionsPanel questions={LIST} saved={saved} onSaved={onSaved} onClose={vi.fn()} />);
    fireEvent.change(openingBox(), { target: { value: 'My own first line:' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'When was the shop sealed?' }));
    first.unmount();
    render(<ClientQuestionsPanel questions={LIST} saved={saved} onSaved={onSaved} onClose={vi.fn()} />);
    expect(openingBox()).toHaveValue('My own first line:');
    expect(screen.getByRole('checkbox', { name: 'When was the shop sealed?' })).not.toBeChecked();
    expect(message()).toBe('My own first line:\n\n1. Was a receipt given?');
  });
  it('keeps the advocate\'s ticks when a question is answered or a new one arrives meanwhile', () => {
    const { rerender, onClose } = show();
    fireEvent.click(screen.getByRole('checkbox', { name: 'When was the shop sealed?' }));
    rerender(<ClientQuestionsPanel onClose={onClose} questions={[LIST[0]!, LIST[1]!, { ...LIST[2]!, status: 'answered' }, ask('d', 'Who came?')]} />);
    expect(screen.getByRole('checkbox', { name: 'When was the shop sealed?' })).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Was a receipt given?' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Who came?' })).toBeChecked();
    expect(message()).toBe(`${OPENING}\n\n1. Who came?`);
  });
});

it('the switch is off unless it says on', () => {
  expect(readClientQuestionsSetting({})).toEqual({ enabled: false });
  expect(readClientQuestionsSetting({ VITE_CLIENT_QUESTIONS: ' On ' })).toEqual({ enabled: true });
});
