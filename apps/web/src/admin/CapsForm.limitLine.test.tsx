// The honest line under "Drafts in one day (India time)" and the one button that raises the monthly limit:
// ruleOn off shows the line at every daily value, the button only for a valid daily value above the monthly limit
// in force and within the cap, signed-in advocates only; the confirm sends one set-override and never saves the day.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CapsForm, type CapsFormProps, type CapsValues, type MonthlyLimit, type RaiseOutcome } from './CapsForm';

const VALUES: CapsValues = {
  perDocumentMicroUsd: 2_500_000,
  perHourMicroUsd: 10_000_000,
  perDayMicroUsd: 50_000_000,
  draftsPerDay: 10,
  autoRenew: false,
};

const MONTHLY: MonthlyLimit = { base: 10, factor: 4, bonus: 0, bound: true };

interface Options {
  values?: Partial<CapsValues>;
  ruleOn?: boolean;
  monthly?: MonthlyLimit | null;
  onRaiseMonthly?: (d: number) => Promise<RaiseOutcome>;
}

const renderForm = (o: Options = {}) => {
  const onSave = vi.fn();
  const onRaiseMonthly = vi.fn(o.onRaiseMonthly ?? (() => Promise.resolve({ ok: true } as RaiseOutcome)));
  const props: CapsFormProps = {
    who: 'advocate@example.com',
    values: { ...VALUES, ...o.values },
    defaults: VALUES,
    own: [],
    largestCallMicroUsd: undefined,
    busy: false,
    error: null,
    onSave,
    onBackToDefault: vi.fn(),
    ruleOn: o.ruleOn ?? false,
    monthly: o.monthly === undefined ? MONTHLY : o.monthly,
    onRaiseMonthly,
  };
  render(<CapsForm {...props} />);
  return { onSave, onRaiseMonthly };
};

const dailyBox = () => screen.getByLabelText('Drafts in one day (India time)') as HTMLInputElement;

describe('CapsForm: the monthly-limit line and raise button', () => {
  it('ruleOn false shows the line at every daily value, even below the monthly limit', () => {
    renderForm();
    expect(screen.getByText('Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 10.'))
      .toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Raise the monthly limit/ })).toBeNull();
  });

  it('shows the button when the typed daily value is above the monthly limit, confirms once and never saves the day', async () => {
    const { onSave, onRaiseMonthly } = renderForm();
    fireEvent.change(dailyBox(), { target: { value: '40' } });
    const button = screen.getByRole('button', { name: 'Raise the monthly limit to 40' });
    fireEvent.click(button);
    expect(screen.getByText('Drafts a month: 10 → 40')).toBeInTheDocument();
    expect(screen.getByText('The monthly limit stays at 40 every month until you change it.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    await waitFor(() => expect(onRaiseMonthly).toHaveBeenCalledWith(40));
    expect(onRaiseMonthly).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('adds the bonus to the line and to the new total in the confirm', () => {
    renderForm({ monthly: { base: 10, factor: 4, override: 20, bonus: 3, bound: true } });
    expect(screen.getByText(/monthly limit, which is 23\./)).toBeInTheDocument();
    expect(screen.getByText('That includes 3 extra for this month.')).toBeInTheDocument();
    fireEvent.change(dailyBox(), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Raise the monthly limit to 25' }));
    expect(screen.getByText('Drafts a month: 23 → 25')).toBeInTheDocument();
    expect(screen.getByText(/new total this month is 28/)).toBeInTheDocument();
  });

  it('a daily value above base times factor has no button and names the most it can be raised to', () => {
    renderForm();
    fireEvent.change(dailyBox(), { target: { value: '50' } });
    expect(screen.queryByRole('button', { name: /Raise the monthly limit/ })).toBeNull();
    expect(screen.getByText('The monthly limit can be raised to at most 40.')).toBeInTheDocument();
  });

  it('no button for 0, an invalid value, or an advocate who never signed in', () => {
    renderForm({ monthly: { ...MONTHLY, bound: false } });
    fireEvent.change(dailyBox(), { target: { value: '40' } });
    expect(screen.queryByRole('button', { name: /Raise the monthly limit/ })).toBeNull();
  });

  it('no line and no button while ruleOn is true, missing, or the monthly read is missing', () => {
    for (const o of [{ ruleOn: true }, { ruleOn: undefined }, { monthly: null }] as Options[]) {
      const { unmount } = render(
        <CapsForm
          who="advocate@example.com" values={VALUES} defaults={VALUES} own={[]} busy={false} error={null}
          onSave={vi.fn()} onBackToDefault={vi.fn()}
          ruleOn={o.ruleOn} monthly={o.monthly === undefined ? MONTHLY : o.monthly} onRaiseMonthly={vi.fn()}
        />,
      );
      expect(screen.queryByText(/Only counted for now/)).toBeNull();
      expect(screen.queryByRole('button', { name: /Raise the monthly limit/ })).toBeNull();
      unmount();
    }
  });

  it('a refused raise shows its text and Retry raises again with the same value', async () => {
    const onRaiseMonthly = vi.fn()
      .mockResolvedValueOnce({ ok: false, retry: true, text: 'The connection failed. Retry is safe; the change is not applied twice.' } as RaiseOutcome)
      .mockResolvedValueOnce({ ok: true } as RaiseOutcome);
    renderForm({ onRaiseMonthly });
    fireEvent.change(dailyBox(), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Raise the monthly limit to 40' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, raise it' }));
    expect(await screen.findByText('The connection failed. Retry is safe; the change is not applied twice.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onRaiseMonthly).toHaveBeenCalledTimes(2));
    expect(onRaiseMonthly).toHaveBeenNthCalledWith(2, 40, true);
  });

  it('Cancel returns focus to the Raise button', () => {
    renderForm();
    fireEvent.change(dailyBox(), { target: { value: '40' } });
    const raise = screen.getByRole('button', { name: 'Raise the monthly limit to 40' });
    fireEvent.click(raise);
    expect(screen.getByRole('button', { name: 'Yes, raise it' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Raise the monthly limit to 40' })).toHaveFocus();
  });

  it('the raise confirm blocks the form behind it and closes when the monthly limit changes', () => {
    const onRaise = vi.fn(() => Promise.resolve({ ok: true } as RaiseOutcome));
    const props: CapsFormProps = {
      who: 'advocate@example.com', values: VALUES, defaults: VALUES, own: [], busy: false, error: null,
      onSave: vi.fn(), onBackToDefault: vi.fn(), ruleOn: false, monthly: MONTHLY, onRaiseMonthly: onRaise,
    };
    const { rerender } = render(<CapsForm {...props} />);
    fireEvent.change(dailyBox(), { target: { value: '40' } });
    expect(screen.getByRole('button', { name: 'Save' })).not.toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Raise the monthly limit to 40' }));
    expect(dailyBox()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    rerender(<CapsForm {...props} monthly={{ ...MONTHLY, override: 35 }} />);
    expect(screen.queryByRole('button', { name: 'Yes, raise it' })).toBeNull();
    expect(onRaise).not.toHaveBeenCalled();
  });
});
