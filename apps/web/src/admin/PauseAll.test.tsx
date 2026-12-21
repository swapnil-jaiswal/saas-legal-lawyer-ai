import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PauseFlags } from '@arzi/core/apiAdmin';
import { PauseAll } from './PauseAll';

const mixed: PauseFlags = { drafting: false, ik: false, dictation: true };
const allOn: PauseFlags = { drafting: false, ik: false, dictation: false };
const allPaused: PauseFlags = { drafting: true, ik: true, dictation: true };

describe('PauseAll', () => {
  it('offers Pause all AI while the three switches are not all paused', () => {
    render(<PauseAll paused={mixed} pausedAll={false} onPauseAll={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Pause all AI' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Resume as before' })).not.toBeInTheDocument();
  });

  it('offers Resume as before while pausedAll', () => {
    render(<PauseAll paused={allPaused} pausedAll onPauseAll={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Resume as before' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Pause all AI' })).not.toBeInTheDocument();
  });

  it('asks to confirm the pause and sends nothing on cancel', async () => {
    const onPauseAll = vi.fn().mockResolvedValue({ ok: true });
    render(<PauseAll paused={mixed} pausedAll={false} onPauseAll={onPauseAll} />);
    await userEvent.click(screen.getByRole('button', { name: 'Pause all AI' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Pause drafting, Indian Kanoon and dictation for everyone now?');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onPauseAll).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sends paused true after the confirm', async () => {
    const onPauseAll = vi.fn().mockResolvedValue({ ok: true });
    render(<PauseAll paused={mixed} pausedAll={false} onPauseAll={onPauseAll} />);
    await userEvent.click(screen.getByRole('button', { name: 'Pause all AI' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, pause all AI' }));
    await waitFor(() => expect(onPauseAll).toHaveBeenCalledWith(true));
    expect(onPauseAll).not.toHaveBeenCalledWith(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('asks its own question before resuming and sends paused false', async () => {
    const onPauseAll = vi.fn().mockResolvedValue({ ok: true });
    render(<PauseAll paused={allPaused} pausedAll onPauseAll={onPauseAll} />);
    await userEvent.click(screen.getByRole('button', { name: 'Resume as before' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Put the three switches back as they were before the pause?');
    await userEvent.click(screen.getByRole('button', { name: 'Yes, resume as before' }));
    await waitFor(() => expect(onPauseAll).toHaveBeenCalledWith(false));
  });

  it('shows a line, not a dead button, when all three are paused but pausedAll is false', () => {
    const onPauseAll = vi.fn();
    render(<PauseAll paused={allPaused} pausedAll={false} onPauseAll={onPauseAll} />);
    expect(screen.queryByRole('button', { name: 'Pause all AI' })).not.toBeInTheDocument();
    expect(screen.getByText('All three are paused. Use the three switches to turn them on again.'))
      .toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onPauseAll).not.toHaveBeenCalled();
  });

  it('shows the failure and sends the same action with retry true', async () => {
    const onPauseAll = vi.fn().mockResolvedValueOnce({ ok: false, message: 'The change did not go through.', retry: true })
      .mockResolvedValueOnce({ ok: true });
    render(<PauseAll paused={mixed} pausedAll={false} onPauseAll={onPauseAll} />);
    await userEvent.click(screen.getByRole('button', { name: 'Pause all AI' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, pause all AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The change did not go through.');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onPauseAll).toHaveBeenCalledTimes(2));
    expect(onPauseAll).toHaveBeenLastCalledWith(true, true);
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('a definite refusal keeps its message and shows no Retry', async () => {
    const onPauseAll = vi.fn().mockResolvedValueOnce({ ok: false, message: 'That service is paused.', retry: false });
    render(<PauseAll paused={mixed} pausedAll={false} onPauseAll={onPauseAll} />);
    await userEvent.click(screen.getByRole('button', { name: 'Pause all AI' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, pause all AI' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('That service is paused.');
    expect(alert.querySelector('button')).toBeNull();
  });

  it('keeps the failed resume direction on retry', async () => {
    const onPauseAll = vi.fn().mockResolvedValueOnce({ ok: false, message: 'The change did not go through.', retry: true })
      .mockResolvedValueOnce({ ok: true });
    render(<PauseAll paused={allPaused} pausedAll onPauseAll={onPauseAll} />);
    await userEvent.click(screen.getByRole('button', { name: 'Resume as before' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, resume as before' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onPauseAll).toHaveBeenLastCalledWith(false, true));
  });

  it('sends one request however fast Yes is clicked', async () => {
    let resolve!: (value: { ok: true }) => void;
    const onPauseAll = vi.fn(() => new Promise<{ ok: true }>((r) => { resolve = r; }));
    render(<PauseAll paused={allOn} pausedAll={false} onPauseAll={onPauseAll} />);
    await userEvent.click(screen.getByRole('button', { name: 'Pause all AI' }));
    const yes = screen.getByRole('button', { name: 'Yes, pause all AI' });
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(onPauseAll).toHaveBeenCalledTimes(1);
    resolve({ ok: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onPauseAll).toHaveBeenCalledTimes(1);
  });
});
