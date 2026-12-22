// S-5 ADMIN SWITCH (docs/REFERENCE_PAPERS.md, part S).
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PapersSwitchProps } from '../contractAdminLater';
import { PapersSwitch } from './PapersSwitch';

const EMAIL = 'advocate@example.com';
const show = (over: Partial<PapersSwitchProps> = {}) => {
  const onSet = vi.fn<PapersSwitchProps['onSet']>(async () => ({ ok: true }));
  render(<PapersSwitch email={EMAIL} on={false} bound onSet={onSet} {...over} />);
  return onSet;
};
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('PapersSwitch', () => {
  it('says how it stands and asks before turning on', async () => {
    const onSet = show();
    expect(screen.getByRole('heading', { name: 'Reference papers' })).toBeInTheDocument();
    expect(screen.getByText('Reference papers are off for this advocate.')).toBeInTheDocument();
    await press('Turn on');
    expect(screen.getByRole('dialog', { name: 'Confirm reference papers' })).toHaveTextContent(EMAIL);
    expect(onSet).not.toHaveBeenCalled();
    await press('Yes, turn on');
    await waitFor(() => expect(onSet.mock.calls).toEqual([[true]]));
  });

  it('turning off says that stored papers stay', async () => {
    const onSet = show({ on: true });
    expect(screen.getByText('Reference papers are on for this advocate.')).toBeInTheDocument();
    await press('Turn off');
    expect(screen.getByRole('dialog')).toHaveTextContent('Papers already stored stay as they are.');
    await press('Cancel');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onSet).not.toHaveBeenCalled();
  });

  it('after a failure it still shows the old state and Retry sends the same change', async () => {
    const onSet = vi.fn<PapersSwitchProps['onSet']>()
      .mockResolvedValueOnce({ ok: false, message: 'No answer.', retry: true }).mockResolvedValue({ ok: true });
    show({ onSet });
    await press('Turn on');
    await press('Yes, turn on');
    expect(await screen.findByRole('alert')).toHaveTextContent('No answer.');
    expect(screen.getByText('Reference papers are off for this advocate.')).toBeInTheDocument();
    await press('Retry');
    await waitFor(() => expect(onSet.mock.calls).toEqual([[true], [true, true]]));
  });

  it('can\'t be used before the advocate has signed in', () => {
    show({ bound: false });
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeDisabled();
    expect(screen.getByText('Unavailable: this advocate has not signed in yet.')).toBeInTheDocument();
  });

  it('Escape closes the question and puts focus back on the switch', async () => {
    const onSet = show();
    await press('Turn on');
    expect(screen.getByRole('button', { name: 'Yes, turn on' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Turn on' })).toHaveFocus();
    expect(onSet).not.toHaveBeenCalled();
  });

  it('turning off asks and then sends false', async () => {
    const onSet = show({ on: true });
    await press('Turn off');
    await press('Yes, turn off');
    await waitFor(() => expect(onSet.mock.calls).toEqual([[false]]));
  });

  it('shows no Retry when the caller has no id to send again', async () => {
    const onSet = vi.fn<PapersSwitchProps['onSet']>()
      .mockResolvedValue({ ok: false, message: 'Not allowed.', retry: false });
    show({ onSet });
    await press('Turn on');
    await press('Yes, turn on');
    expect(await screen.findByRole('alert')).toHaveTextContent('Not allowed.');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});
