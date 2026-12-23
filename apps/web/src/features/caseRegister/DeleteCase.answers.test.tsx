// C3b: the delete confirmation's answers. A refused or rejected delete shows the not-saved line and lets the button work
// again, a stored one keeps it off, a second press while the answer is still due does nothing, and an answer that comes
// after the screen closed changes nothing.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import { DeleteCase } from './DeleteCase';
import { t } from './testWords';

const hindi: T = ((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T;
const NOT_SAVED = 'The register could not be saved. Try again.';
const SENTENCE = "Delete the register of 'Invented case' with 3 entries and unlink 2 papers on all devices? The papers stay.";

const onDelete = vi.fn<() => Promise<boolean>>();
const onCancel = vi.fn<() => void>();
const base = { t, name: 'Invented case', entries: 3, papers: 2, onDelete, onCancel };

// Each test sets its own answers, so nothing queued by an earlier test can answer a later one.
beforeEach(() => {
  onDelete.mockReset();
  onCancel.mockReset();
});

it('names the case and what goes, and Cancel sends nothing to the parent', () => {
  render(<DeleteCase {...base} />);
  expect(screen.getByText(SENTENCE)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onDelete).not.toHaveBeenCalled();
});

it('a refused delete shows the not-saved line and the button works again; a stored retry takes the line away', async () => {
  onDelete.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(<DeleteCase {...base} />);
  fireEvent.click(screen.getByRole('button', { name: 'Delete this case' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SAVED);
  expect(screen.getByRole('button', { name: 'Delete this case' })).toBeEnabled();
  expect(screen.getByText(SENTENCE)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Delete this case' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(screen.getByRole('button', { name: 'Delete this case' })).toBeDisabled();
  expect(onDelete).toHaveBeenCalledTimes(2);
  expect(onCancel).not.toHaveBeenCalled();
});

it('a rejected delete shows the not-saved line in Hindi, and the Hindi buttons work again', async () => {
  onDelete.mockRejectedValueOnce(new Error('store closed'));
  render(<DeleteCase {...base} t={hindi} />);
  fireEvent.click(screen.getByRole('button', { name: hindi('case_register.delete') }));
  expect(await screen.findByRole('alert')).toHaveTextContent(hindi('case_register.error.not_saved'));
  expect(screen.getByRole('button', { name: hindi('case_register.delete') })).toBeEnabled();
  expect(screen.getByRole('button', { name: hindi('case_register.cancel') })).toBeEnabled();
  expect(screen.getByText(hindi('case_register.delete_confirm', { case: 'Invented case', entries: '3', papers: '2' }))).toBeVisible();
});

it('a second press while the delete is still waiting does nothing, and a stored answer keeps the button off', async () => {
  let answer: (done: boolean) => void = () => undefined;
  onDelete.mockImplementation(() => new Promise<boolean>((resolve) => { answer = resolve; }));
  render(<DeleteCase {...base} />);
  const button = screen.getByRole('button', { name: 'Delete this case' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(onDelete).toHaveBeenCalledTimes(1);
  expect(button).toBeDisabled();
  await act(async () => { answer(true); });
  expect(button).toBeDisabled();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(onDelete).toHaveBeenCalledTimes(1);
});

it('an answer that comes after the screen closed changes nothing and calls no cancel', async () => {
  let answer: (done: boolean) => void = () => undefined;
  onDelete.mockImplementation(() => new Promise<boolean>((resolve) => { answer = resolve; }));
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const { unmount } = render(<DeleteCase {...base} />);
  fireEvent.click(screen.getByRole('button', { name: 'Delete this case' }));
  unmount();
  await act(async () => { answer(false); });
  expect(errors).not.toHaveBeenCalled();
  expect(onCancel).not.toHaveBeenCalled();
  expect(onDelete).toHaveBeenCalledTimes(1);
  errors.mockRestore();
});
