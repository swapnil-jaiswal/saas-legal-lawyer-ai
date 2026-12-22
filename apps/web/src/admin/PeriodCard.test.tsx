// Admin page: one advocate's drafting allowance card. Exact screen texts, India dates, the Renew confirm, Renew with
// changes (bad input named beside its field, nothing sent, 0 as no limit), the keep tick, busy guard, error answer and focus.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeriodCard, type PeriodCardProps, type PeriodInfo, type PeriodPlan } from './PeriodCard';
import { renderHindi } from '../i18n/testing';

const EMAIL = 'advocate@example.com';
const PLAN: PeriodPlan = { microUsd: 50_000_000, drafts: 40, days: 30 };

// 20 Dec 2026 18:30 UTC is 21 Dec 2026 00:00 IST, the first moment of the Indian day.
const START_MS = Date.UTC(2026, 11, 20, 18, 30);
const ENDED_MS = Date.UTC(2027, 0, 19, 18, 30); // 20 Jan 2027 00:00 IST

const period = (over: Partial<PeriodInfo> = {}): PeriodInfo => ({
  startMs: START_MS,
  spentMicroUsd: 12_345_000,
  drafts: 7,
  day: 3,
  activeDays: 2,
  ended: null,
  endedMs: null,
  ...over,
});

const baseProps = (over: Partial<PeriodCardProps> = {}): PeriodCardProps => ({
  email: EMAIL,
  period: period(),
  plan: PLAN,
  autoRenew: false,
  busy: false,
  error: null,
  onRenew: vi.fn(),
  ...over,
});

describe('PeriodCard', () => {
  it('shows the heading and the facts with the India date and two-decimal money', () => {
    render(<PeriodCard {...baseProps()} />);
    expect(screen.getByRole('heading', { name: 'Drafting allowance' })).toBeInTheDocument();
    expect(screen.getByText(
      'Began 21 Dec 2026. 7 of 40 drafts, $12.35 of $50.00, day 3 of 30. Used on 2 days.',
    )).toBeInTheDocument();
  });

  it('uses the Indian calendar day for an instant just before and just after India midnight', () => {
    const view = render(<PeriodCard {...baseProps({ period: period({ startMs: Date.UTC(2026, 11, 20, 18, 29) }) })} />);
    expect(view.container.textContent).toContain('Began 20 Dec 2026.');
    view.unmount();
    render(<PeriodCard {...baseProps({ period: period({ startMs: Date.UTC(2026, 11, 20, 18, 30) }) })} />);
    expect(screen.getByText(/^Began 21 Dec 2026\./)).toBeInTheDocument();
  });

  it('says the allowance starts with the first draft when there is no period', () => {
    render(<PeriodCard {...baseProps({ period: null })} />);
    expect(screen.getByText('The allowance starts with the first draft.')).toBeInTheDocument();
    expect(screen.queryByText(/Began /)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ended on /)).not.toBeInTheDocument();
  });

  it('says why the allowance ended: dollars, drafts and days', () => {
    const view = render(
      <PeriodCard {...baseProps({ period: period({ ended: 'dollars', endedMs: ENDED_MS }) })} />,
    );
    expect(screen.getByText('Ended on 20 Jan 2027: the dollar allowance is used up.')).toBeInTheDocument();
    view.unmount();
    render(<PeriodCard {...baseProps({ period: period({ ended: 'drafts', endedMs: ENDED_MS }) })} />);
    expect(screen.getByText('Ended on 20 Jan 2027: the draft allowance is used up.')).toBeInTheDocument();
    view.unmount();
    render(<PeriodCard {...baseProps({ period: period({ ended: 'days', endedMs: ENDED_MS }) })} />);
    expect(screen.getByText('Ended on 20 Jan 2027: 3 days have passed.')).toBeInTheDocument();
  });

  it('names the elapsed days in the ended line, not the plan days', () => {
    render(<PeriodCard {...baseProps({
      period: period({ day: 35, ended: 'days', endedMs: ENDED_MS }),
      plan: { ...PLAN, days: 30 },
    })} />);
    expect(screen.getByText('Began 21 Dec 2026. 7 of 40 drafts, $12.35 of $50.00, day 35 of 30. Used on 2 days.'))
      .toBeInTheDocument();
    expect(screen.getByText('Ended on 20 Jan 2027: 35 days have passed.')).toBeInTheDocument();
  });

  it('shows the ended date in India time, not the machine date', () => {
    render(<PeriodCard {...baseProps({
      period: period({ ended: 'dollars', endedMs: Date.UTC(2027, 0, 19, 18, 29) }),
    })} />);
    expect(screen.getByText('Ended on 19 Jan 2027: the dollar allowance is used up.')).toBeInTheDocument();
  });

  it('shows a dash, never NaN or a minus sign, for damaged money and dates', () => {
    render(<PeriodCard {...baseProps({
      period: period({ spentMicroUsd: Number.NaN, startMs: Number.NaN }),
    })} />);
    expect(screen.getByText(
      'Began —. 7 of 40 drafts, — of $50.00, day 3 of 30. Used on 2 days.',
    )).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Drafting allowance' }).closest('.period-card')?.textContent)
      .not.toMatch(/NaN|-/);
  });

  it('shows a dash for a negative amount and a huge amount to two decimals', () => {
    const view = render(<PeriodCard {...baseProps({
      period: period({ spentMicroUsd: -1_000_000 }),
      plan: { microUsd: Number.MAX_SAFE_INTEGER, drafts: 999, days: 365 },
    })} />);
    expect(view.container.textContent).toContain('— of $9007199254.74');
    expect(view.container.textContent).not.toMatch(/NaN/);
  });

  it('shows the largest counts and money without cutting them', () => {
    render(<PeriodCard {...baseProps({
      period: period({
        spentMicroUsd: Number.MAX_SAFE_INTEGER,
        drafts: 999_999,
        day: 999_999,
        activeDays: 999_999,
      }),
      plan: { microUsd: Number.MAX_SAFE_INTEGER, drafts: 999_999, days: 999_999 },
    })} />);
    expect(screen.getByText(
      'Began 21 Dec 2026. 999999 of 999999 drafts, $9007199254.74 of $9007199254.74, day 999999 of 999999. '
      + 'Used on 999999 days.',
    )).toBeInTheDocument();
  });

  it('asks before Renew and sends nothing on Cancel', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(
      'Start a new allowance for advocate@example.com with their saved limits? The current one has 40 drafts, $50.00 and 30 days. It ends now.',
    )).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onRenew).not.toHaveBeenCalled();
  });

  it('disables both buttons that opened the question while it is open, so only one Renew shows', async () => {
    render(<PeriodCard {...baseProps()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew' }));
    const renewButtons = screen.getAllByRole('button', { name: 'Renew' });
    expect(renewButtons).toHaveLength(2);
    expect(renewButtons[0]).toBeDisabled();
    expect(renewButtons[1]).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Renew with changes' })).toBeDisabled();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Renew' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Renew with changes' })).toBeEnabled();
  });

  it('sends Renew with the plan and keep false when the advocate does not renew automatically', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Renew' }));
    expect(onRenew).toHaveBeenCalledTimes(1);
    expect(onRenew).toHaveBeenCalledWith(null, false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sends Renew with keep false even when the allowance renews by itself: nobody ticked the box', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew, autoRenew: true })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Renew' }));
    expect(onRenew).toHaveBeenCalledWith(null, false);
  });

  it('closes the fields after a renewal that went through and keeps them with what was typed after a failure', async () => {
    const onRenew = vi.fn();
    const view = render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    fireEvent.change(screen.getByLabelText('Drafts'), { target: { value: '55' } });
    await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
    view.rerender(<PeriodCard {...baseProps({ onRenew, busy: true })} />);
    view.rerender(<PeriodCard {...baseProps({ onRenew, error: 'It failed.' })} />);
    expect(screen.getByLabelText('Drafts')).toHaveValue('55');
    await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
    view.rerender(<PeriodCard {...baseProps({ onRenew, busy: true })} />);
    view.rerender(<PeriodCard {...baseProps({ onRenew })} />);
    expect(screen.queryByLabelText('Drafts')).toBeNull();
    expect(onRenew).toHaveBeenCalledTimes(2);
  });

  it('Renew with changes opens three prefilled fields and the keep box', async () => {
    render(<PeriodCard {...baseProps()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    expect(screen.getByLabelText('Dollars')).toHaveValue('50.00');
    expect(screen.getByLabelText('Drafts')).toHaveValue('40');
    expect(screen.getByLabelText('Days')).toHaveValue('30');
    const keep = screen.getByLabelText('Keep these values for this advocate');
    expect(keep).not.toBeChecked();
  });

  it('sends the new values in micro-USD exactly and keep false without the tick', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    fireEvent.change(screen.getByLabelText('Dollars'), { target: { value: '0.29' } });
    fireEvent.change(screen.getByLabelText('Drafts'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '14' } });
    await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
    expect(onRenew).toHaveBeenCalledTimes(1);
    expect(onRenew).toHaveBeenCalledWith({ microUsd: 290_000, drafts: 12, days: 14 }, false);
  });

  it('sends keep true when the keep box is ticked', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    await userEvent.click(screen.getByLabelText('Keep these values for this advocate'));
    expect(screen.getByLabelText('Keep these values for this advocate')).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
    expect(onRenew).toHaveBeenCalledWith(PLAN, true);
  });

  it('names bad dollars beside the field and sends nothing', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    const dollars = screen.getByLabelText('Dollars');
    for (const bad of ['1.005', 'abc', '-3', '']) {
      fireEvent.change(dollars, { target: { value: bad } });
      await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
      const field = dollars.closest('.period-card__field');
      expect(field).not.toBeNull();
      expect(within(field as HTMLElement).getByRole('alert')).toHaveTextContent(
        'Enter dollars with at most two decimals, for example 12.50.',
      );
      expect(dollars).toHaveAttribute('aria-invalid', 'true');
      expect(onRenew).not.toHaveBeenCalled();
    }
  });

  it('names bad drafts beside the field and sends nothing', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    const drafts = screen.getByLabelText('Drafts');
    for (const bad of ['2.5', 'abc', '-1', '']) {
      fireEvent.change(drafts, { target: { value: bad } });
      await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
      const field = drafts.closest('.period-card__field');
      expect(within(field as HTMLElement).getByRole('alert')).toHaveTextContent('Enter a whole number of drafts.');
      expect(drafts).toHaveAttribute('aria-invalid', 'true');
      expect(onRenew).not.toHaveBeenCalled();
    }
  });

  it('names bad days beside the field and sends nothing', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    const days = screen.getByLabelText('Days');
    for (const bad of ['1.5', 'abc', '-2', '']) {
      fireEvent.change(days, { target: { value: bad } });
      await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
      const field = days.closest('.period-card__field');
      expect(within(field as HTMLElement).getByRole('alert')).toHaveTextContent('Enter a whole number of days.');
      expect(days).toHaveAttribute('aria-invalid', 'true');
      expect(onRenew).not.toHaveBeenCalled();
    }
  });

  it('shows the error line from the error prop as an alert', () => {
    render(<PeriodCard {...baseProps({ error: 'The allowance could not be renewed. Try again.' })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('The allowance could not be renewed. Try again.');
  });

  it('is disabled while busy and asks nothing', () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ busy: true, onRenew })} />);
    expect(screen.getByRole('button', { name: 'Renew' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Renew with changes' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Renew' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    expect(screen.queryByLabelText('Dollars')).not.toBeInTheDocument();
    expect(onRenew).not.toHaveBeenCalled();
  });

  it('sends one request however fast Renew in the confirm is clicked', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew' }));
    const yes = within(screen.getByRole('dialog')).getByRole('button', { name: 'Renew' });
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(onRenew).toHaveBeenCalledTimes(1);
    // The buttons stay disabled until the parent reports the answer (busy true then false).
    expect(screen.getByRole('button', { name: 'Renew' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Renew with changes' })).toBeDisabled();
  });

  it('sends one request however fast the changes button is clicked', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    const send = screen.getByRole('button', { name: 'Renew with these values' });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(onRenew).toHaveBeenCalledTimes(1);
  });

  it('keeps the typed values when the answer is an error and shows the error', async () => {
    const onRenew = vi.fn();
    const { rerender } = render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    fireEvent.change(screen.getByLabelText('Dollars'), { target: { value: '75.25' } });
    fireEvent.change(screen.getByLabelText('Drafts'), { target: { value: '9' } });
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '7' } });
    await userEvent.click(screen.getByLabelText('Keep these values for this advocate'));
    await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
    expect(onRenew).toHaveBeenCalledWith({ microUsd: 75_250_000, drafts: 9, days: 7 }, true);
    rerender(<PeriodCard {...baseProps({
      onRenew,
      busy: true,
      error: null,
      period: period(),
    })} />);
    rerender(<PeriodCard {...baseProps({
      onRenew,
      busy: false,
      error: 'The relay did not accept these values. Check them and try again.',
      period: period(),
    })} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The relay did not accept these values. Check them and try again.',
    );
    expect(screen.getByLabelText('Dollars')).toHaveValue('75.25');
    expect(screen.getByLabelText('Drafts')).toHaveValue('9');
    expect(screen.getByLabelText('Days')).toHaveValue('7');
    expect(screen.getByLabelText('Keep these values for this advocate')).toBeChecked();
    // The form is usable again after the answer.
    expect(screen.getByRole('button', { name: 'Renew with these values' })).toBeEnabled();
  });

  it('moves focus into the confirm, back to Renew on Cancel, and into the first field of changes', async () => {
    render(<PeriodCard {...baseProps()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew' }));
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Renew' })).toHaveFocus();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Renew' })).toHaveFocus());
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    await waitFor(() => expect(screen.getByLabelText('Dollars')).toHaveFocus());
  });

  it('shows the hint that 0 means no limit of that kind under the fields', async () => {
    render(<PeriodCard {...baseProps()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    expect(screen.getByText('0 means no limit of this kind.')).toBeInTheDocument();
  });

  it('allows 0 dollars as no limit and sends 0 micro-USD', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    fireEvent.change(screen.getByLabelText('Dollars'), { target: { value: '0' } });
    await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
    expect(onRenew).toHaveBeenCalledTimes(1);
    expect(onRenew).toHaveBeenCalledWith({ microUsd: 0, drafts: 40, days: 30 }, false);
  });

  it('allows 0 drafts as no limit and sends 0', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    fireEvent.change(screen.getByLabelText('Drafts'), { target: { value: '0' } });
    await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
    expect(onRenew).toHaveBeenCalledTimes(1);
    expect(onRenew).toHaveBeenCalledWith({ microUsd: 50_000_000, drafts: 0, days: 30 }, false);
  });

  it('allows 0 days as no limit and sends 0', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '0' } });
    await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
    expect(onRenew).toHaveBeenCalledTimes(1);
    expect(onRenew).toHaveBeenCalledWith({ microUsd: 50_000_000, drafts: 40, days: 0 }, false);
  });

  it('shows a stored 0 in the changes fields as 0 with No limit beside it', async () => {
    const { container } = render(<PeriodCard {...baseProps({
      plan: { microUsd: 0, drafts: 0, days: 30 },
    })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    expect(screen.getByLabelText('Dollars')).toHaveValue('0');
    expect(screen.getByLabelText('Drafts')).toHaveValue('0');
    expect(screen.getByLabelText('Days')).toHaveValue('30');
    expect(screen.getAllByText('No limit')).toHaveLength(2);
    expect(container.querySelectorAll('.period-card__nolimit')).toHaveLength(2);
  });

  it('refuses all three at 0 with one message and sends nothing', async () => {
    const onRenew = vi.fn();
    render(<PeriodCard {...baseProps({ onRenew })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew with changes' }));
    fireEvent.change(screen.getByLabelText('Dollars'), { target: { value: '0.00' } });
    fireEvent.change(screen.getByLabelText('Drafts'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '0' } });
    await userEvent.click(screen.getByRole('button', { name: 'Renew with these values' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Set at least one of dollars, drafts or days.');
    expect(onRenew).not.toHaveBeenCalled();
  });

  it('shows No limit in place of of 0 on a card whose plan holds a 0', () => {
    const view = render(<PeriodCard {...baseProps({
      plan: { microUsd: 0, drafts: 0, days: 0 },
    })} />);
    expect(screen.getByText(
      'Began 21 Dec 2026. 7 drafts (No limit), $12.35 (No limit), day 3 (No limit). Used on 2 days.',
    )).toBeInTheDocument();
    view.unmount();
    render(<PeriodCard {...baseProps({ plan: { microUsd: 50_000_000, drafts: 0, days: 30 } })} />);
    expect(screen.getByText(
      'Began 21 Dec 2026. 7 drafts (No limit), $12.35 of $50.00, day 3 of 30. Used on 2 days.',
    )).toBeInTheDocument();
  });

  it('says no limit in the question before Renew in place of a 0 amount, drafts or days', async () => {
    const onRenew = vi.fn();
    const view = render(<PeriodCard {...baseProps({
      onRenew,
      plan: { microUsd: 0, drafts: 0, days: 0 },
    })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew' }));
    expect(within(screen.getByRole('dialog')).getByText(
      'Start a new allowance for advocate@example.com with their saved limits? The current one has no limit on drafts, no limit on dollars '
      + 'and no limit on days. It ends now.',
    )).toBeInTheDocument();
    view.unmount();
    render(<PeriodCard {...baseProps({ plan: { microUsd: 50_000_000, drafts: 0, days: 30 } })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renew' }));
    expect(within(screen.getByRole('dialog')).getByText(
      'Start a new allowance for advocate@example.com with their saved limits? The current one has no limit on drafts, $50.00 and 30 days. It ends now.',
    )).toBeInTheDocument();
  });

  it('names no AI company or model in any text', () => {
    const view = render(<PeriodCard {...baseProps({
      period: period({ ended: 'days', endedMs: ENDED_MS }),
      error: 'The allowance could not be renewed.',
    })} />);
    expect(view.container.textContent ?? '').not.toMatch(/Anthropic|Claude|OpenAI|GPT|Gemini|Google AI|DeepSeek/i);
  });
});

describe('PeriodCard: a used-up allowance', () => {
  it('says the allowance is used up in English', () => {
    render(<PeriodCard {...baseProps({ period: period({ usedUp: true }) })} />);
    expect(screen.getByText('This allowance is used up.')).toBeInTheDocument();
  });

  it('says it in Hindi too', () => {
    renderHindi(<PeriodCard {...baseProps({ period: period({ usedUp: true }) })} />);
    expect(screen.getByText('यह सीमा पूरी हो गई है।')).toBeInTheDocument();
  });

  it('does not say it while the allowance still has room', () => {
    render(<PeriodCard {...baseProps()} />);
    expect(screen.queryByText('This allowance is used up.')).toBeNull();
  });
});
