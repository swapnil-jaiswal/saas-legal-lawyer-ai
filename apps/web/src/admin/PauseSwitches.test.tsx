import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PauseSwitches } from './PauseSwitches';

const paused = { drafting: false, ik: false, dictation: true };

describe('PauseSwitches', () => {
  it('shows one switch per service with its current state', () => {
    render(<PauseSwitches paused={paused} onPause={vi.fn()} />);
    expect(screen.getByRole('button', { name: /pause drafting/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resume dictation/i })).toBeInTheDocument();
  });

  it('asks to confirm before pausing and sends nothing on cancel', async () => {
    const onPause = vi.fn().mockResolvedValue({ ok: true });
    render(<PauseSwitches paused={paused} onPause={onPause} />);
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    expect(screen.getByRole('dialog')).toHaveTextContent(/pause drafting/i);
    await userEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onPause).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('calls onPause with the toggle after confirm', async () => {
    const onPause = vi.fn().mockResolvedValue({ ok: true });
    render(<PauseSwitches paused={paused} onPause={onPause} />);
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    await waitFor(() => expect(onPause).toHaveBeenCalledWith('drafting', true));
  });

  it('sends the opposite value when resuming', async () => {
    const onPause = vi.fn().mockResolvedValue({ ok: true });
    render(<PauseSwitches paused={paused} onPause={onPause} />);
    await userEvent.click(screen.getByRole('button', { name: /resume dictation/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, resume dictation/i }));
    await waitFor(() => expect(onPause).toHaveBeenCalledWith('dictation', false));
  });

  it('shows the failure and offers Retry when the call fails with a kept id', async () => {
    const onPause = vi.fn().mockResolvedValueOnce({ ok: false, message: 'The change did not go through.', retry: true })
      .mockResolvedValueOnce({ ok: true });
    render(<PauseSwitches paused={paused} onPause={onPause} />);
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The change did not go through.');
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(onPause).toHaveBeenCalledTimes(2));
    // Decision (AF3, Fable M4): Retry tells the caller this is the same failure's retry, so it keeps the pause id.
    expect(onPause).toHaveBeenLastCalledWith('drafting', true, true);
  });

  it('a definite refusal keeps its message and shows no Retry', async () => {
    const onPause = vi.fn().mockResolvedValueOnce({ ok: false, message: 'That service is paused.', retry: false });
    render(<PauseSwitches paused={paused} onPause={onPause} />);
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('That service is paused.');
    expect(within(alert).queryByRole('button', { name: /retry/i })).toBeNull();
  });

  // Decision (AF3, Fable L5): a ref guard stops a second send however fast Yes is clicked.
  it('sends one request however fast Yes is clicked', async () => {
    let resolve!: (value: { ok: true }) => void;
    const onPause = vi.fn(() => new Promise<{ ok: true }>((r) => {
      resolve = r;
    }));
    render(<PauseSwitches paused={paused} onPause={onPause} />);
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    const yes = screen.getByRole('button', { name: /yes, pause drafting/i });
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(onPause).toHaveBeenCalledTimes(1);
    resolve({ ok: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onPause).toHaveBeenCalledTimes(1);
  });
});
