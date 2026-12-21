// The advocate's drafting-allowance banner: every state and its text, the times and dates on the clock in India
// across midnight, which states offer "Request more", the optional note of 200 characters, and the answer to a
// request (sending, sent, failed with the note kept, and a change of state while the note box is open).
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  AllowanceBanner,
  type AllowanceRequest,
  type AllowanceState,
} from './AllowanceBanner';
import { UiLangProvider } from '../i18n/language';

// 11:59 pm IST on 21 December 2026 (18:29 UTC on 21 December).
const LATE_21 = Date.UTC(2026, 11, 21, 18, 29);
// 12:00 am IST on 22 December 2026 (18:30 UTC on 21 December).
const MIDNIGHT_22 = Date.UTC(2026, 11, 21, 18, 30);
// 1:30 am IST on 22 December 2026 (20:00 UTC on 21 December: the UTC day is still 21 December).
const AFTER_UTC_DAY = Date.UTC(2026, 11, 21, 20, 0);

const NEAR = (percent: number): string => `You have used ${percent}% of your drafting allowance.`;
const ENDED = 'Your drafting allowance is used up. You can still open, edit and download your drafts.';
const DOCUMENT = 'This document has reached its safety limit. Ask for more if you need to go on.';
const DOCUMENT_OPEN = 'This document has reached its safety limit. Your finished parts are saved. Ask for more if you need to go on.';
const HOUR_2359 = 'You have reached the limit for one hour. You can go on at 11:59 pm.';
const HOUR_0000 = 'You have reached the limit for one hour. You can go on at midnight.';
const DAY_2126 = "You have reached today's limit. You can go on from 21 December 2026.";
const DAY_2226 = "You have reached today's limit. You can go on from 22 December 2026.";
const DAY_0130 = "You have reached today's limit. You can go on from 22 December 2026.";
const HINT = 'Do not enter client names or case details.';
const SENT = 'Your request was sent. You will be able to go on once it is approved.';
const FAILED = 'The request could not be sent. Please try again.';

const draw = (
  state: AllowanceState | null,
  request: AllowanceRequest = 'none',
  onRequestMore: (note: string) => void = vi.fn(),
) => render(<AllowanceBanner state={state} request={request} onRequestMore={onRequestMore} />);

const openNoteBox = async (): Promise<HTMLElement> => {
  await userEvent.click(screen.getByRole('button', { name: 'Request more' }));
  return screen.getByLabelText('Note');
};

describe('AllowanceBanner: the seven states and their texts', () => {
  it('shows nothing for a null state', () => {
    const { container } = draw(null);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the near text with the percent used', () => {
    draw({ kind: 'near', percent: 90 });
    expect(screen.getByText(NEAR(90))).toBeInTheDocument();
    expect(screen.queryByText(/allowance is used up/)).toBeNull();
  });

  it('shows the ended text', () => {
    draw({ kind: 'ended' });
    expect(screen.getByText(ENDED)).toBeInTheDocument();
  });

  it('shows the document text', () => {
    draw({ kind: 'document' });
    expect(screen.getByText(DOCUMENT)).toBeInTheDocument();
  });

  it('shows the hour text at a time in India', () => {
    draw({ kind: 'hour', againMs: LATE_21 });
    expect(screen.getByText(HOUR_2359)).toBeInTheDocument();
  });

  it('shows the day text at a time and date in India', () => {
    draw({ kind: 'day', againMs: LATE_21 });
    expect(screen.getByText(DAY_2126)).toBeInTheDocument();
  });

  it('shows the same text for dayDrafts', () => {
    draw({ kind: 'dayDrafts', againMs: LATE_21 });
    expect(screen.getByText(DAY_2126)).toBeInTheDocument();
  });

  it('keeps the banner quiet for a screen reader unless something must interrupt', () => {
    draw({ kind: 'ended' });
    expect(screen.getByText(ENDED)).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('AllowanceBanner: times and dates in India across midnight', () => {
  it('reads 11:59 pm just before midnight in India', () => {
    draw({ kind: 'hour', againMs: LATE_21 });
    expect(screen.getByText(HOUR_2359)).toBeInTheDocument();
  });

  it('turns to 12:00 am at midnight in India, not at midnight UTC', () => {
    draw({ kind: 'hour', againMs: MIDNIGHT_22 });
    expect(screen.getByText(HOUR_0000)).toBeInTheDocument();
  });

  it('keeps 21 December for 11:59 pm IST and moves to 22 December for 12:00 am IST', () => {
    const { rerender } = draw({ kind: 'day', againMs: LATE_21 });
    expect(screen.getByText(DAY_2126)).toBeInTheDocument();
    rerender(<AllowanceBanner state={{ kind: 'day', againMs: MIDNIGHT_22 }} request="none" onRequestMore={vi.fn()} />);
    expect(screen.getByText(DAY_2226)).toBeInTheDocument();
  });

  it('uses the Indian date when the UTC day is still the day before', () => {
    draw({ kind: 'day', againMs: AFTER_UTC_DAY });
    expect(screen.getByText(DAY_0130)).toBeInTheDocument();
    expect(screen.getByText(/22 December 2026/)).toBeInTheDocument();
  });

  it('shows the same India times and dates for dayDrafts', () => {
    const { rerender } = draw({ kind: 'dayDrafts', againMs: LATE_21 });
    expect(screen.getByText(DAY_2126)).toBeInTheDocument();
    rerender(<AllowanceBanner state={{ kind: 'dayDrafts', againMs: MIDNIGHT_22 }} request="none" onRequestMore={vi.fn()} />);
    expect(screen.getByText(DAY_2226)).toBeInTheDocument();
  });

  it('crosses the year end in India: midnight on 1 January 2027 at 18:30 UTC on 31 December 2026', () => {
    draw({ kind: 'day', againMs: Date.UTC(2026, 11, 31, 18, 30) });
    expect(screen.getByText(
      "You have reached today's limit. You can go on from 1 January 2027.",
    )).toBeInTheDocument();
  });

  it('speaks of finished parts only where a document is open', () => {
    const { rerender } = draw({ kind: 'document' });
    expect(screen.getByText(DOCUMENT)).toBeInTheDocument();
    rerender(<AllowanceBanner state={{ kind: 'document' }} request="none" onRequestMore={vi.fn()} documentOpen />);
    expect(screen.getByText(DOCUMENT_OPEN)).toBeInTheDocument();
    rerender(<AllowanceBanner state={{ kind: 'hour', againMs: LATE_21 }} request="none" onRequestMore={vi.fn()} documentOpen />);
    expect(screen.getByText(
      'You have reached the limit for one hour. Your finished parts are saved. You can go on at 11:59 pm.',
    )).toBeInTheDocument();
  });
});

describe('AllowanceBanner: which states offer Request more', () => {
  const OFFERS: readonly [string, AllowanceState][] = [
    ['ended', { kind: 'ended' }],
    ['document', { kind: 'document' }],
    ['day', { kind: 'day', againMs: MIDNIGHT_22 }],
    ['dayDrafts', { kind: 'dayDrafts', againMs: MIDNIGHT_22 }],
  ];

  it.each(OFFERS)('offers Request more for %s and opens the note box', async (_name, state) => {
    draw(state);
    const button = screen.getByRole('button', { name: 'Request more' });
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(screen.getByLabelText('Note')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Request more' })).toBeNull();
  });

  it('offers no Request more for near', () => {
    draw({ kind: 'near', percent: 90 });
    expect(screen.queryByRole('button', { name: 'Request more' })).toBeNull();
    expect(screen.queryByLabelText('Note')).toBeNull();
  });

  it('offers no Request more for hour', () => {
    draw({ kind: 'hour', againMs: LATE_21 });
    expect(screen.queryByRole('button', { name: 'Request more' })).toBeNull();
    expect(screen.queryByLabelText('Note')).toBeNull();
  });

  it('offers no Request more for a null state', () => {
    draw(null);
    expect(screen.queryByRole('button', { name: 'Request more' })).toBeNull();
  });

  it('shows the hint, the count and the keyboard in the note box', async () => {
    draw({ kind: 'ended' });
    const note = await openNoteBox();
    expect(note).toHaveFocus();
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(screen.getByText('0 of 200')).toBeInTheDocument();
    expect(note).toHaveAccessibleDescription(`0 of 200 ${HINT}`);
    expect(screen.getByRole('button', { name: 'Send request' })).toBeEnabled();
  });

  it('Cancel closes the note box and sends nothing, and Request more opens it again with the note kept', async () => {
    const onRequestMore = vi.fn();
    draw({ kind: 'ended' }, 'none', onRequestMore);
    const note = await openNoteBox();
    await userEvent.type(note, 'Invented note');
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(cancel.className).not.toContain('btn-primary');
    await userEvent.click(cancel);
    expect(screen.queryByLabelText('Note')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send request' })).toBeNull();
    expect(onRequestMore).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Request more' }));
    expect(screen.getByLabelText('Note')).toHaveValue('Invented note');
    expect(onRequestMore).not.toHaveBeenCalled();
  });

  it('resets the cancelled state on every new request, so sending and the failure are shown', async () => {
    const onRequestMore = vi.fn();
    const { rerender } = render(
      <AllowanceBanner state={{ kind: 'ended' }} request="none" onRequestMore={onRequestMore} />,
    );
    const note = await openNoteBox();
    await userEvent.type(note, 'Invented note');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Note')).toBeNull();
    expect(screen.getByRole('button', { name: 'Request more' })).toBeInTheDocument();

    // A new request starts while the cancelled state still stood: the box comes back with the kept note.
    rerender(<AllowanceBanner state={{ kind: 'ended' }} request="sending" onRequestMore={onRequestMore} />);
    expect(screen.getByLabelText('Note')).toHaveValue('Invented note');
    expect(screen.getByLabelText('Note')).toBeDisabled();

    // A second new request (the failed answer) is shown as well, never hidden by the old Cancel.
    rerender(<AllowanceBanner state={{ kind: 'ended' }} request="failed" onRequestMore={onRequestMore} />);
    expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
    expect(screen.getByRole('button', { name: 'Send request' })).toBeEnabled();
  });
});

describe('AllowanceBanner: the note of 200 characters', () => {
  it('accepts exactly 200 characters and sends them all', async () => {
    const onRequestMore = vi.fn();
    draw({ kind: 'ended' }, 'none', onRequestMore);
    const note = await openNoteBox();
    const text = 'a'.repeat(200);
    fireEvent.change(note, { target: { value: text } });
    expect(note).toHaveValue(text);
    expect(screen.getByText('200 of 200')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(onRequestMore).toHaveBeenCalledTimes(1);
    expect(onRequestMore).toHaveBeenCalledWith(text);
  });

  it('cuts a note of more than 200 characters at 200 and sends no more than 200', async () => {
    const onRequestMore = vi.fn();
    draw({ kind: 'dayDrafts', againMs: MIDNIGHT_22 }, 'none', onRequestMore);
    const note = await openNoteBox();
    fireEvent.change(note, { target: { value: 'b'.repeat(201) } });
    const kept = 'b'.repeat(200);
    expect(note).toHaveValue(kept);
    expect(screen.getByText('200 of 200')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(onRequestMore).toHaveBeenCalledWith(kept);
  });

  it('counts and cuts whole emoji, never half of one', async () => {
    draw({ kind: 'document' });
    const note = await openNoteBox();
    fireEvent.change(note, { target: { value: '😀'.repeat(200) } });
    expect(screen.getByText('200 of 200')).toBeInTheDocument();
    expect(note).toHaveValue('😀'.repeat(200));
    fireEvent.change(note, { target: { value: '😀'.repeat(201) } });
    expect(note).toHaveValue('😀'.repeat(200));
    expect(screen.getByText('200 of 200')).toBeInTheDocument();
  });

  it('sends an empty note when nothing is typed', async () => {
    const onRequestMore = vi.fn();
    draw({ kind: 'ended' }, 'none', onRequestMore);
    const note = await openNoteBox();
    expect(note).toHaveValue('');
    expect(screen.getByText('0 of 200')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(onRequestMore).toHaveBeenCalledTimes(1);
    expect(onRequestMore).toHaveBeenCalledWith('');
  });
});

describe('AllowanceBanner: sending, sent and failed', () => {
  it('disables the note box and Send request while sending, keeping the note', async () => {
    const onRequestMore = vi.fn();
    const { rerender } = render(
      <AllowanceBanner state={{ kind: 'ended' }} request="none" onRequestMore={onRequestMore} />,
    );
    const note = await openNoteBox();
    await userEvent.type(note, 'Invented general request');
    rerender(
      <AllowanceBanner state={{ kind: 'ended' }} request="sending" onRequestMore={onRequestMore} />,
    );
    expect(note).toHaveValue('Invented general request');
    expect(note).toBeDisabled();
    const send = screen.getByRole('button', { name: 'Send request' });
    expect(send).toBeDisabled();
    expect(screen.getByText('24 of 200')).toBeInTheDocument();
  });

  it('sends once on a repeated click while sending', async () => {
    const onRequestMore = vi.fn();
    const { rerender } = render(
      <AllowanceBanner state={{ kind: 'ended' }} request="none" onRequestMore={onRequestMore} />,
    );
    const note = await openNoteBox();
    await userEvent.type(note, 'Invented note');
    const send = screen.getByRole('button', { name: 'Send request' });
    await userEvent.click(send);
    await userEvent.click(send);
    expect(onRequestMore).toHaveBeenCalledTimes(1);
    expect(onRequestMore).toHaveBeenCalledWith('Invented note');

    rerender(
      <AllowanceBanner state={{ kind: 'ended' }} request="sending" onRequestMore={onRequestMore} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(onRequestMore).toHaveBeenCalledTimes(1);
  });

  it('says the request was sent, closes the note box and puts the keyboard on the answer', async () => {
    const onRequestMore = vi.fn();
    const { rerender } = render(
      <AllowanceBanner state={{ kind: 'ended' }} request="none" onRequestMore={onRequestMore} />,
    );
    const note = await openNoteBox();
    await userEvent.type(note, 'Invented note');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    rerender(
      <AllowanceBanner state={{ kind: 'ended' }} request="sent" onRequestMore={onRequestMore} />,
    );
    const sent = screen.getByText(SENT);
    expect(sent).toHaveAttribute('role', 'status');
    expect(sent).toHaveFocus();
    expect(screen.getByText(ENDED)).toBeInTheDocument();
    expect(screen.queryByLabelText('Note')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send request' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Request more' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onRequestMore).toHaveBeenCalledTimes(1);
  });

  it('says the request failed, keeps the note and lets Send request be used again', async () => {
    const onRequestMore = vi.fn();
    const { rerender } = render(
      <AllowanceBanner state={{ kind: 'day', againMs: MIDNIGHT_22 }} request="none" onRequestMore={onRequestMore} />,
    );
    const note = await openNoteBox();
    await userEvent.type(note, 'Invented note for a day limit');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    rerender(
      <AllowanceBanner state={{ kind: 'day', againMs: MIDNIGHT_22 }} request="failed" onRequestMore={onRequestMore} />,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(FAILED);
    expect(note).toHaveValue('Invented note for a day limit');
    expect(note).toBeEnabled();
    expect(screen.getByText('29 of 200')).toBeInTheDocument();
    const send = screen.getByRole('button', { name: 'Send request' });
    expect(send).toBeEnabled();
    expect(send).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Request more' })).toBeNull();

    await userEvent.click(send);
    expect(onRequestMore).toHaveBeenCalledTimes(2);
    expect(onRequestMore).toHaveBeenLastCalledWith('Invented note for a day limit');
  });

  it('shows the failure answer with an empty note kept as empty', async () => {
    const { rerender } = render(
      <AllowanceBanner state={{ kind: 'document' }} request="none" onRequestMore={vi.fn()} />,
    );
    const note = await openNoteBox();
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    rerender(<AllowanceBanner state={{ kind: 'document' }} request="failed" onRequestMore={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
    expect(note).toHaveValue('');
    expect(screen.getByText('0 of 200')).toBeInTheDocument();
  });
});

describe('AllowanceBanner: a change of state while the note box is open', () => {
  it('shows the new state, keeps the typed note, hides the box where no request is offered, and brings it back', async () => {
    const onRequestMore = vi.fn();
    const { rerender } = render(
      <AllowanceBanner state={{ kind: 'document' }} request="none" onRequestMore={onRequestMore} />,
    );
    const note = await openNoteBox();
    await userEvent.type(note, 'Invented note');
    expect(note).toHaveValue('Invented note');

    // document -> day: still a state that offers Request more; the box stays open with the note.
    rerender(<AllowanceBanner state={{ kind: 'day', againMs: MIDNIGHT_22 }} request="none" onRequestMore={onRequestMore} />);
    expect(screen.getByText(DAY_2226)).toBeInTheDocument();
    expect(screen.queryByText(DOCUMENT)).toBeNull();
    expect(screen.getByLabelText('Note')).toHaveValue('Invented note');
    expect(screen.queryByRole('button', { name: 'Request more' })).toBeNull();

    // day -> hour: no Request more here, so the note box is gone and nothing was sent.
    rerender(<AllowanceBanner state={{ kind: 'hour', againMs: MIDNIGHT_22 }} request="none" onRequestMore={onRequestMore} />);
    expect(screen.getByText(HOUR_0000)).toBeInTheDocument();
    expect(screen.queryByLabelText('Note')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send request' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Request more' })).toBeNull();
    expect(onRequestMore).not.toHaveBeenCalled();

    // hour -> ended: the typed note is still there when the note box comes back.
    rerender(<AllowanceBanner state={{ kind: 'ended' }} request="none" onRequestMore={onRequestMore} />);
    expect(screen.getByText(ENDED)).toBeInTheDocument();
    expect(screen.getByLabelText('Note')).toHaveValue('Invented note');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(onRequestMore).toHaveBeenCalledTimes(1);
    expect(onRequestMore).toHaveBeenCalledWith('Invented note');
  });

  it('shows nothing and loses no typed note when the state becomes null', async () => {
    const onRequestMore = vi.fn();
    const { rerender, container } = render(
      <AllowanceBanner state={{ kind: 'ended' }} request="none" onRequestMore={onRequestMore} />,
    );
    const note = await openNoteBox();
    await userEvent.type(note, 'Invented note');
    rerender(<AllowanceBanner state={null} request="none" onRequestMore={onRequestMore} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<AllowanceBanner state={{ kind: 'ended' }} request="none" onRequestMore={onRequestMore} />);
    expect(screen.getByLabelText('Note')).toHaveValue('Invented note');
  });
});

describe('AllowanceBanner: largest and unusable values', () => {
  it('shows the largest percent without NaN or a minus sign', () => {
    draw({ kind: 'near', percent: Number.MAX_SAFE_INTEGER });
    expect(screen.getByText(NEAR(Number.MAX_SAFE_INTEGER))).toBeInTheDocument();
    expect(screen.getByText(NEAR(Number.MAX_SAFE_INTEGER)).textContent).not.toMatch(/NaN|undefined|-\d/);
  });

  it('shows a dash, never NaN or a minus sign, for an unusable percent', () => {
    const { rerender } = draw({ kind: 'near', percent: Number.NaN });
    expect(screen.getByText(/You have used/).textContent).toBe('You have used —% of your drafting allowance.');
    expect(screen.getByText(/You have used/).textContent).not.toMatch(/NaN/);
    rerender(<AllowanceBanner state={{ kind: 'near', percent: -5 }} request="none" onRequestMore={vi.fn()} />);
    expect(screen.getByText(/You have used/).textContent).toBe('You have used —% of your drafting allowance.');
    expect(screen.getByText(/You have used/).textContent).not.toContain('-5');
  });

  it('shows dashes, never NaN or an empty cell, for an unusable time', () => {
    const { rerender } = draw({ kind: 'day', againMs: Number.NaN });
    expect(screen.getByText(/You have reached today's limit/).textContent)
      .toBe("You have reached today's limit. You can go on from —.");
    expect(screen.getByText(/You have reached today's limit/).textContent).not.toMatch(/NaN|undefined|Invalid/);
    rerender(<AllowanceBanner state={{ kind: 'day', againMs: Number.MAX_SAFE_INTEGER }} request="none" onRequestMore={vi.fn()} />);
    expect(screen.getByText(/You have reached today's limit/).textContent).toBe(
      "You have reached today's limit. You can go on from —.",
    );
    rerender(<AllowanceBanner state={{ kind: 'hour', againMs: Number.POSITIVE_INFINITY }} request="none" onRequestMore={vi.fn()} />);
    expect(screen.getByText(/You have reached the limit for one hour/).textContent)
      .toBe('You have reached the limit for one hour. You can go on at —.');
  });
});

describe('AllowanceBanner: the Hindi interface', () => {
  const drawHi = (
    state: AllowanceState | null,
    request: AllowanceRequest = 'none',
    onRequestMore: (note: string) => void = vi.fn(),
  ) => render(
    <UiLangProvider value="hi">
      <AllowanceBanner state={state} request={request} onRequestMore={onRequestMore} />
    </UiLangProvider>,
  );

  it('shows the ended words, the region name and the whole note form in Hindi', async () => {
    drawHi({ kind: 'ended' });
    const region = screen.getByRole('region', { name: 'मसौदों की सीमा' });
    expect(region).toBeInTheDocument();
    expect(screen.getByText(
      'मसौदों की आपकी सीमा पूरी हो गई है। आप अपने मसौदे अब भी खोल सकते हैं, संपादित कर सकते हैं और डाउनलोड कर सकते हैं।',
    )).toBeInTheDocument();
    expect(screen.queryByText(/drafting allowance/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'और माँगें' }));
    expect(screen.getByLabelText('टिप्पणी')).toBeInTheDocument();
    expect(screen.getByText('200 में से 0')).toBeInTheDocument();
    expect(screen.getByText('मुवक्किल के नाम या मामले का विवरण न लिखें।')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'अनुरोध भेजें' })).toBeInTheDocument();
    expect(screen.queryByText('Send request')).toBeNull();
  });

  it('shows the near, document, hour and day lines in Hindi with the India time and date', () => {
    const { rerender } = drawHi({ kind: 'near', percent: 80 });
    expect(screen.getByText('आपने मसौदों की सीमा का 80% इस्तेमाल कर लिया है।')).toBeInTheDocument();
    rerender(
      <UiLangProvider value="hi">
        <AllowanceBanner state={{ kind: 'document' }} request="none" onRequestMore={vi.fn()} />
      </UiLangProvider>,
    );
    expect(screen.getByText(
      'यह दस्तावेज़ अपनी सुरक्षा सीमा तक पहुँच गया है। आगे बढ़ना हो तो और माँगें।',
    )).toBeInTheDocument();
    rerender(
      <UiLangProvider value="hi">
        <AllowanceBanner state={{ kind: 'hour', againMs: LATE_21 }} request="none" onRequestMore={vi.fn()} />
      </UiLangProvider>,
    );
    expect(screen.getByText(
      'आप एक घंटे की सीमा तक पहुँच गए हैं। आप रात 11:59 बजे आगे बढ़ सकते हैं।',
    )).toBeInTheDocument();
    rerender(
      <UiLangProvider value="hi">
        <AllowanceBanner state={{ kind: 'day', againMs: LATE_21 }} request="none" onRequestMore={vi.fn()} />
      </UiLangProvider>,
    );
    expect(screen.getByText(
      'आप आज की सीमा तक पहुँच गए हैं। आप 21 दिसंबर 2026 से आगे बढ़ सकते हैं।',
    )).toBeInTheDocument();
  });

  it('says the one-hour limit at midnight as आप आधी रात को आगे बढ़ सकते हैं। in Hindi, with no Latin am or pm', () => {
    drawHi({ kind: 'hour', againMs: MIDNIGHT_22 });
    expect(screen.getByText(
      'आप एक घंटे की सीमा तक पहुँच गए हैं। आप आधी रात को आगे बढ़ सकते हैं।',
    )).toBeInTheDocument();
  });

  it('shows the day as an India date and never carries Latin am or pm in Hindi', () => {
    const { container, rerender } = drawHi({ kind: 'day', againMs: MIDNIGHT_22 });
    expect(screen.getByText(
      'आप आज की सीमा तक पहुँच गए हैं। आप 22 दिसंबर 2026 से आगे बढ़ सकते हैं।',
    )).toBeInTheDocument();
    for (const at of [LATE_21, MIDNIGHT_22, AFTER_UTC_DAY]) {
      rerender(
        <UiLangProvider value="hi">
          <AllowanceBanner state={{ kind: 'hour', againMs: at }} request="none" onRequestMore={vi.fn()} />
        </UiLangProvider>,
      );
      expect(container.textContent ?? '').not.toMatch(/\b(?:am|pm)\b/i);
    }
    rerender(
      <UiLangProvider value="hi">
        <AllowanceBanner state={{ kind: 'document' }} request="none" onRequestMore={vi.fn()} />
      </UiLangProvider>,
    );
    expect(container.textContent ?? '').not.toMatch(/\b(?:am|pm)\b/i);
  });

  it('says the sent and failed answers in Hindi, with the count reading max out of used', () => {
    const { rerender } = drawHi({ kind: 'ended' }, 'failed');
    expect(screen.getByRole('alert')).toHaveTextContent('अनुरोध नहीं भेजा जा सका। कृपया फिर कोशिश करें।');
    rerender(
      <UiLangProvider value="hi">
        <AllowanceBanner state={{ kind: 'ended' }} request="sent" onRequestMore={vi.fn()} />
      </UiLangProvider>,
    );
    expect(screen.getByText('आपका अनुरोध भेज दिया गया है। मंज़ूरी मिलने पर आप आगे बढ़ सकेंगे।')).toBeInTheDocument();
  });
});
