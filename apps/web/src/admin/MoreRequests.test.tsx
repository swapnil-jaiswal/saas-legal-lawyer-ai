import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MoreRequests, type MoreRequestRow, type MoreRequestsProps } from './MoreRequests';

// 21-12-2026 10:15 UTC is 15:45 on the Indian clock.
const ASKED = Date.UTC(2026, 11, 21, 10, 15);
const LATER = Date.UTC(2026, 11, 20, 20, 5);

const first: MoreRequestRow = {
  email: 'advocate@example.com',
  askedMs: ASKED,
  note: 'Need more drafts for the Diwali filings.',
  spent: '$12.00',
  drafts: '50 drafts',
  named: 'Dollars in one hour',
  reached: 'Reached the monthly drafting limit',
};

const second: MoreRequestRow = {
  email: 'ADVOCATE@example.com',
  askedMs: LATER,
  note: '',
  spent: '$0.00',
  drafts: '0 drafts',
  named: null,
  reached: null,
};

const renderIt = (over: Partial<MoreRequestsProps> = {}) => {
  const onRenew = vi.fn();
  const onDecline = vi.fn();
  const props: MoreRequestsProps = {
    rows: [first],
    busyEmail: null,
    error: null,
    onRenew,
    onDecline,
    ...over,
  };
  const view = render(<MoreRequests {...props} />);
  return { ...view, onRenew, onDecline };
};

describe('MoreRequests', () => {
  it('returns null when there are no rows', () => {
    const { container } = render(
      <MoreRequests rows={[]} busyEmail={null} error={null} onRenew={vi.fn()} onDecline={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('shows the heading with the count, the address, the ask time in India time and the usage', () => {
    renderIt();
    expect(screen.getByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    expect(screen.getByText('advocate@example.com')).toBeInTheDocument();
    expect(screen.getByText('Asked on 21-12-2026 15:45 IST')).toBeInTheDocument();
    expect(screen.getByText('Need more drafts for the Diwali filings.')).toBeInTheDocument();
    expect(screen.getByText('50 drafts, $12.00')).toBeInTheDocument();
    expect(screen.getByText('Limit named: Dollars in one hour')).toBeInTheDocument();
    expect(screen.getByText('Reached the monthly drafting limit')).toBeInTheDocument();
  });

  it('shows several rows and hides an empty note and a missing reached line', () => {
    renderIt({ rows: [first, second] });
    expect(screen.getByRole('heading', { name: 'Requests for more (2)' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('ADVOCATE@example.com')).toBeInTheDocument();
    expect(screen.getByText('Asked on 21-12-2026 01:35 IST')).toBeInTheDocument();
    expect(screen.getByText('0 drafts, $0.00')).toBeInTheDocument();
    const secondItem = screen.getAllByRole('listitem')[1]!;
    expect(within(secondItem).queryByText('Reached the monthly drafting limit')).not.toBeInTheDocument();
    expect(within(secondItem).queryByText(/./, { selector: '.admin-more-requests__note' })).not.toBeInTheDocument();
    expect(within(secondItem).queryByText(/./, { selector: '.admin-more-requests__named' })).not.toBeInTheDocument();
  });

  it('shows a note that holds HTML and a web address as plain text and never as a link', () => {
    const note = 'Please <b>help</b> and see https://example.com/help for details.';
    renderIt({ rows: [{ ...first, note }] });
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(document.querySelector('.admin-more-requests__note b')).toBeNull();
    expect(document.querySelector('a')).toBeNull();
  });

  it('shows the largest values without changing them', () => {
    const big: MoreRequestRow = {
      email: 'advocate@example.com',
      askedMs: Date.UTC(9999, 11, 31, 20, 0),
      note: 'x'.repeat(200),
      spent: '$99999999.99',
      drafts: '99999999 drafts',
      named: null,
      reached: 'Reached the highest limit',
    };
    renderIt({ rows: [big] });
    expect(screen.getByText('Asked on 01-01-10000 01:30 IST')).toBeInTheDocument();
    expect(screen.getByText(`${big.drafts}, ${big.spent}`)).toBeInTheDocument();
    expect(screen.getByText('Reached the highest limit')).toBeInTheDocument();
  });

  it('says No figures yet for a row with no spend figures, never dashes', () => {
    renderIt({ rows: [{ ...first, drafts: '', spent: '', noFigures: true }] });
    expect(screen.getByText('No figures yet')).toBeInTheDocument();
    expect(screen.queryByText('— drafts, —')).toBeNull();
  });

  it('asks its own question before renewing and sends nothing on cancel', async () => {
    const { onRenew, onDecline } = renderIt();
    const renew = screen.getByRole('button', { name: 'Renew for advocate@example.com' });
    expect(renew).toHaveTextContent('Renew');
    await userEvent.click(renew);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Start a new allowance for advocate@example.com with their saved limits? The current one ends now.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onRenew).not.toHaveBeenCalled();
    expect(onDecline).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renews the right address after the confirm', async () => {
    const { onRenew, onDecline } = renderIt();
    await userEvent.click(screen.getByRole('button', { name: 'Renew for advocate@example.com' }));
    const yes = screen.getByRole('button', { name: 'Yes, renew' });
    expect(yes).toHaveFocus();
    await userEvent.click(yes);
    await waitFor(() => expect(onRenew).toHaveBeenCalledWith('advocate@example.com'));
    expect(onRenew).toHaveBeenCalledTimes(1);
    expect(onDecline).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('asks its own question before saying not now and declines after the confirm', async () => {
    const { onRenew, onDecline } = renderIt();
    const notNow = screen.getByRole('button', { name: 'Not now for advocate@example.com' });
    expect(notNow).toHaveTextContent('Not now');
    await userEvent.click(notNow);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Say not now to advocate@example.com?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, not now' }));
    await waitFor(() => expect(onDecline).toHaveBeenCalledWith('advocate@example.com'));
    expect(onRenew).not.toHaveBeenCalled();
  });

  it('works with the keyboard alone and returns focus to the button that asked', async () => {
    const { onRenew } = renderIt();
    await userEvent.tab();
    const renew = screen.getByRole('button', { name: 'Renew for advocate@example.com' });
    expect(renew).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Yes, renew' })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onRenew).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(renew).toHaveFocus();
  });

  it('keeps the other row working while one row is busy', async () => {
    const { onRenew } = renderIt({ rows: [first, second], busyEmail: 'advocate@example.com' });
    expect(screen.getByRole('button', { name: 'Renew for advocate@example.com' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Not now for advocate@example.com' })).toBeDisabled();
    const other = screen.getByRole('button', { name: 'Renew for ADVOCATE@example.com' });
    expect(other).toBeEnabled();
    await userEvent.click(other);
    await userEvent.click(screen.getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(onRenew).toHaveBeenCalledWith('ADVOCATE@example.com'));
  });

  it('sends one request however fast the confirm is clicked while busy', async () => {
    let resolve!: () => void;
    const onRenew = vi.fn(() => new Promise<void>((r) => { resolve = r; }));
    render(<MoreRequests rows={[first]} busyEmail={null} error={null} onRenew={onRenew} onDecline={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew for advocate@example.com' }));
    const yes = screen.getByRole('button', { name: 'Yes, renew' });
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(onRenew).toHaveBeenCalledTimes(1);
    resolve();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onRenew).toHaveBeenCalledTimes(1);
  });

  it('shows a failure answer as an alert and hides it once it is cleared', () => {
    const { rerender } = render(
      <MoreRequests rows={[first]} busyEmail={null} error="The request did not go through." onRenew={vi.fn()} onDecline={vi.fn()} />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('The request did not go through.');
    rerender(<MoreRequests rows={[first]} busyEmail={null} error={null} onRenew={vi.fn()} onDecline={vi.fn()} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('closes the question when its row disappears', async () => {
    const { rerender } = render(
      <MoreRequests rows={[first, second]} busyEmail={null} error={null} onRenew={vi.fn()} onDecline={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Renew for advocate@example.com' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    rerender(<MoreRequests rows={[second]} busyEmail={null} error={null} onRenew={vi.fn()} onDecline={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('advocate@example.com')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
  });

  it('lets a second row be answered while the first is on its way, and leaves its question open', async () => {
    let finish: () => void = () => {};
    const onRenew = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { onDecline } = renderIt({ rows: [first, second], onRenew });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${first.email}` }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, renew' }));
    await userEvent.click(screen.getByRole('button', { name: `Not now for ${second.email}` }));
    finish();
    await waitFor(() => { expect(screen.getByRole('button', { name: `Renew for ${first.email}` })).toBeEnabled(); });
    expect(screen.getByRole('dialog', { name: `Confirm not now for ${second.email}` })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, not now' }));
    expect(onDecline).toHaveBeenCalledWith(second.email);
  });

  it('sends for the second row while the first is still on its way', async () => {
    const onRenew = vi.fn(() => new Promise<void>(() => {}));
    renderIt({ rows: [first, second], onRenew });
    for (const row of [first, second]) {
      await userEvent.click(screen.getByRole('button', { name: `Renew for ${row.email}` }));
      await userEvent.click(screen.getByRole('button', { name: 'Yes, renew' }));
    }
    expect(onRenew.mock.calls).toEqual([[first.email], [second.email]]);
  });

  it('shows a request that could not be read as one line with Not now, and no Renew', async () => {
    const { onDecline } = renderIt({ rows: [], unreadable: ['advocate@example.com'] });
    expect(screen.getByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    expect(screen.getByText('The request of advocate@example.com could not be read.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Renew for advocate@example.com' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Not now for advocate@example.com' }));
    expect(screen.getByRole('dialog', { name: 'Confirm not now for advocate@example.com' }))
      .toHaveTextContent('Say not now to advocate@example.com?');
    await userEvent.click(screen.getByRole('button', { name: 'Yes, not now' }));
    expect(onDecline).toHaveBeenCalledWith('advocate@example.com');
  });

  it('keeps the question open after a failed answer so that it can be given again', async () => {
    const onRenew = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue(undefined);
    renderIt({ onRenew });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${first.email}` }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => { expect(screen.getByRole('button', { name: 'Yes, renew' })).toBeEnabled(); });
    await userEvent.click(screen.getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull(); });
    expect(onRenew).toHaveBeenCalledTimes(2);
  });
});
