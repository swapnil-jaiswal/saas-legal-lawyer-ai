import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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

  it('shows the failure and offers Retry when the call fails', async () => {
    const onPause = vi.fn().mockResolvedValueOnce({ ok: false, message: 'The change did not go through.' })
      .mockResolvedValueOnce({ ok: true });
    render(<PauseSwitches paused={paused} onPause={onPause} />);
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The change did not go through.');
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(onPause).toHaveBeenCalledTimes(2));
  });
});
