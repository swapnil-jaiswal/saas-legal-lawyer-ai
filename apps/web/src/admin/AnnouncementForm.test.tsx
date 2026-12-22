// Admin page LATER item (12), piece AL-5. Contract tests (AL-0), red until AL-5 (and AL-2's announcement.ts).
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AnnouncementForm } from './AnnouncementForm';

const ID = '0f0e0d0c-0b0a-4908-8706-050403020100';
const NOW = Date.UTC(2030, 0, 15, 6, 30); // 2030-01-15 12:00 IST
const NOW_FN = (): number => NOW;

describe('AnnouncementForm', () => {
  it('sets plain text with one request', async () => {
    const onAnnounce = vi.fn(async () => ({ ok: true as const, value: { result: 'applied' as const, before: '', after: 'Office closed on Monday.' } }));
    render(<AnnouncementForm current="" onAnnounce={onAnnounce} newId={() => ID} now={NOW_FN} />);
    fireEvent.change(screen.getByLabelText('Announcement'), { target: { value: 'Office closed on Monday.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));
    await waitFor(() => expect(onAnnounce).toHaveBeenCalledTimes(1));
    expect(onAnnounce).toHaveBeenCalledWith({ text: 'Office closed on Monday.', idempotencyId: ID });
  });

  it('a link or markup is refused on the page and nothing is sent', () => {
    const onAnnounce = vi.fn();
    render(<AnnouncementForm current="" onAnnounce={onAnnounce} newId={() => ID} now={NOW_FN} />);
    fireEvent.change(screen.getByLabelText('Announcement'), { target: { value: 'See https://example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));
    expect(screen.getByText('Plain text on one line, no links.')).toBeInTheDocument();
    expect(onAnnounce).not.toHaveBeenCalled();
  });

  it('Clear sends an empty text; the field is capped at 200 characters', async () => {
    const onAnnounce = vi.fn(async () => ({ ok: true as const, value: { result: 'applied' as const, before: 'Old.', after: '' } }));
    render(<AnnouncementForm current="Old." onAnnounce={onAnnounce} newId={() => ID} now={NOW_FN} />);
    expect(screen.getByLabelText('Announcement')).toHaveAttribute('maxLength', '200');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(onAnnounce).toHaveBeenCalledWith({ text: '', idempotencyId: ID }));
  });

  it('sends the end of the chosen IST day as until and shows that date', async () => {
    const onAnnounce = vi.fn(async () => ({
      ok: true as const, value: { result: 'applied' as const, before: '', after: 'Office closed on Monday.' },
    }));
    render(<AnnouncementForm current="" onAnnounce={onAnnounce} newId={() => ID} now={NOW_FN} />);
    fireEvent.change(screen.getByLabelText('Announcement'), { target: { value: 'Office closed on Monday.' } });
    const date = screen.getByLabelText('Show until');
    expect(date).toHaveAttribute('type', 'date');
    fireEvent.change(date, { target: { value: '2030-01-16' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));
    await waitFor(() => expect(onAnnounce).toHaveBeenCalledTimes(1));
    expect(onAnnounce).toHaveBeenCalledWith({
      text: 'Office closed on Monday.', until: Date.UTC(2030, 0, 16, 18, 29, 59, 999), idempotencyId: ID,
    });
    expect(await screen.findByText(/Shown until 16 Jan 2030/)).toBeInTheDocument();
    expect(screen.queryByText('No end date')).toBeNull();
  });

  it('shows the end date beside the current announcement, or No end date', () => {
    const onAnnounce = vi.fn();
    const UNTIL = Date.UTC(2030, 0, 16, 18, 29, 59, 999);
    const view = render(
      <AnnouncementForm current="Office closed on Monday." currentUntil={UNTIL} onAnnounce={onAnnounce}
        newId={() => ID} now={NOW_FN} />,
    );
    expect(screen.getByText(/Office closed on Monday\./)).toBeInTheDocument();
    expect(screen.getByText(/Shown until 16 Jan 2030/)).toBeInTheDocument();
    expect(screen.queryByText('No end date')).toBeNull();
    view.unmount();
    render(<AnnouncementForm current="Office closed on Monday." onAnnounce={onAnnounce} newId={() => ID} now={NOW_FN} />);
    expect(screen.getByText('No end date')).toBeInTheDocument();
  });

  it('refuses yesterday and 367 days ahead on the page with a plain message and sends nothing', () => {
    const onAnnounce = vi.fn();
    render(<AnnouncementForm current="" onAnnounce={onAnnounce} newId={() => ID} now={NOW_FN} />);
    fireEvent.change(screen.getByLabelText('Announcement'), { target: { value: 'Office closed on Monday.' } });
    const date = screen.getByLabelText('Show until');
    for (const day of ['2030-01-14', '2031-01-17']) {
      fireEvent.change(date, { target: { value: day } });
      fireEvent.click(screen.getByRole('button', { name: 'Set' }));
      expect(screen.getByText('Choose a date from today up to 366 days ahead.'), day).toBeInTheDocument();
      expect(onAnnounce).not.toHaveBeenCalled();
    }
  });

  it('accepts today and 366 days ahead', async () => {
    const onAnnounce = vi.fn(async () => ({
      ok: true as const, value: { result: 'applied' as const, before: '', after: 'Office closed on Monday.' },
    }));
    render(<AnnouncementForm current="" onAnnounce={onAnnounce} newId={() => ID} now={NOW_FN} />);
    fireEvent.change(screen.getByLabelText('Announcement'), { target: { value: 'Office closed on Monday.' } });
    const date = screen.getByLabelText('Show until');
    const cases = [['2030-01-15', Date.UTC(2030, 0, 15, 18, 29, 59, 999)], ['2031-01-16', Date.UTC(2031, 0, 16, 18, 29, 59, 999)]] as const;
    for (const [day, until] of cases) {
      fireEvent.change(date, { target: { value: day } });
      fireEvent.click(screen.getByRole('button', { name: 'Set' }));
      await waitFor(() => expect(onAnnounce).toHaveBeenCalledWith({
        text: 'Office closed on Monday.', until, idempotencyId: ID,
      }));
    }
    expect(onAnnounce).toHaveBeenCalledTimes(2);
  });

  // Bug 56: text and a date typed while a save runs, or when the stored value changes, are never wiped.
  it('keeps text and a date typed while the save is still running when the answer arrives', async () => {
    let resolve!: (value: {
      ok: true; value: { result: 'applied'; before: string; after: string };
    }) => void;
    const onAnnounce = vi.fn(() => new Promise<{
      ok: true; value: { result: 'applied'; before: string; after: string };
    }>((r) => { resolve = r; }));
    render(<AnnouncementForm current="" onAnnounce={onAnnounce} newId={() => ID} now={NOW_FN} />);
    fireEvent.change(screen.getByLabelText('Announcement'), { target: { value: 'First text.' } });
    fireEvent.change(screen.getByLabelText('Show until'), { target: { value: '2030-01-16' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));
    fireEvent.change(screen.getByLabelText('Announcement'), { target: { value: 'Typed while saving.' } });
    fireEvent.change(screen.getByLabelText('Show until'), { target: { value: '2030-01-20' } });
    await act(async () => {
      resolve({ ok: true, value: { result: 'applied', before: '', after: 'First text.' } });
    });
    expect(screen.getByLabelText('Announcement')).toHaveValue('Typed while saving.');
    expect(screen.getByLabelText('Show until')).toHaveValue('2030-01-20');
  });

  it('keeps unsaved typing when the stored announcement changes', () => {
    const { rerender } = render(
      <AnnouncementForm current="Old text." onAnnounce={vi.fn()} newId={() => ID} now={NOW_FN} />,
    );
    fireEvent.change(screen.getByLabelText('Announcement'), { target: { value: 'Typed but unsaved.' } });
    rerender(<AnnouncementForm current="New stored text." onAnnounce={vi.fn()} newId={() => ID} now={NOW_FN} />);
    expect(screen.getByLabelText('Announcement')).toHaveValue('Typed but unsaved.');
    expect(screen.getByText('Current: New stored text.')).toBeInTheDocument();
  });
});
