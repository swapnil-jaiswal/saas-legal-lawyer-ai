// Admin page shared limits form (S7). Exact screen texts, exact money conversion, confirm, Retry with the same
// idempotency id (the retry flag), busy state, focus, phone width and no company name in any text.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AdminMeter } from '@arzi/core/apiAdmin';
import type { SharedLimitInfo, SharedLimitName } from '@arzi/core/apiAdminLimits';
import { LimitForm, type LimitSaveResult } from './LimitForm';
import { limitValueText, minutes, rupees } from './limitText';

const COMPANY = /Anthropic|Claude|OpenAI|GPT|Gemini|Google AI|DeepSeek/i;

const info = (over: Partial<SharedLimitInfo> = {}): SharedLimitInfo => ({
  default: 5_000_000,
  stored: null,
  min: 0,
  max: 100_000_000,
  ownerAmount: null,
  microUsdPerRupee: null,
  perAccount: null,
  ...over,
});

const ok = async (): Promise<LimitSaveResult> => ({ ok: true });

interface RenderOptions {
  name?: SharedLimitName;
  info?: Partial<SharedLimitInfo>;
  used?: number;
  ceiling?: number;
  onSave?: (value: number | null, above: boolean, retry?: boolean) => Promise<LimitSaveResult>;
  onClose?: () => void;
}

const renderForm = (options: RenderOptions = {}): { onSave: ReturnType<typeof vi.fn>; onClose: ReturnType<typeof vi.fn> } => {
  const name = options.name ?? 'drafting';
  const onSave = vi.fn(options.onSave ?? ok);
  const onClose = vi.fn(options.onClose ?? (() => {}));
  const meter: AdminMeter = {
    used: options.used ?? 0,
    ceiling: options.ceiling ?? 5_000_000,
    limit: info(options.info),
  };
  render(<LimitForm name={name} meter={meter} onSave={onSave} onClose={onClose} />);
  return { onSave, onClose };
};

const typeInto = (value: string): void => {
  fireEvent.change(screen.getByLabelText(/^New limit in/), { target: { value } });
};

const openConfirm = (): HTMLElement => {
  fireEvent.click(screen.getByRole('button', { name: 'Change limit' }));
  return screen.getByRole('dialog');
};

describe('limitText', () => {
  it('minutes rounds up to a whole minute', () => {
    expect(minutes(0)).toBe(0);
    expect(minutes(1)).toBe(1);
    expect(minutes(60)).toBe(1);
    expect(minutes(61)).toBe(2);
    expect(minutes(3600)).toBe(60);
  });

  it('rupees converts with the given rate and handles no usable rate', () => {
    expect(rupees(5_000_000, 10_000)).toBe('500');
    expect(rupees(3_330_000, 10_000)).toBe('333');
    expect(rupees(1_000_000, 0)).toBe('0');
  });

  it('limitValueText speaks dollars for money and rounded minutes plus exact seconds for dictation', () => {
    expect(limitValueText('drafting', 1_000_000)).toBe('$1.00');
    expect(limitValueText('ik', 5_000_000)).toBe('$5.00');
    expect(limitValueText('dictation', 60)).toBe('1 minute (60 seconds)');
    expect(limitValueText('dictation', 61)).toBe('2 minutes (61 seconds)');
  });
});

describe('LimitForm', () => {
  it('drafting: title, facts, source, drafting note, and Change stays disabled until a value is typed', () => {
    const { onClose } = renderForm({
      used: 1_250_000,
      ceiling: 5_000_000,
    });
    expect(screen.getByRole('heading', { name: 'Drafting limit for everyone together, per month' })).toBeInTheDocument();
    expect(screen.getByText(
      'Now $5.00. Default: $5.00. Used so far: $1.25. Lowest allowed: $0.00. Highest allowed: $100.00.',
    )).toBeInTheDocument();
    expect(screen.getByText('This is the default.')).toBeInTheDocument();
    const note = screen.getByText(
      'The usage limit in your AI provider\'s own console must be at least this high too, or drafting stops there first.',
    );
    expect(note).toBeInTheDocument();
    expect(note.textContent ?? '').not.toMatch(COMPANY);
    expect(screen.getByLabelText('New limit in dollars')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Back to the default' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('drafting: previews the change, sends dollars as exact micro-USD once, and shows Limit changed.', async () => {
    const { onSave } = renderForm();
    typeInto('10.50');
    const dialog = openConfirm();
    expect(onSave).not.toHaveBeenCalled();
    expect(within(dialog).getByText('Change the Drafting limit from $5.00 to $10.50?')).toBeInTheDocument();
    const confirm = within(dialog).getByRole('button', { name: 'Change limit' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByText('Limit changed.');
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(10_500_000, false, false);
  });

  it('drafting: 0.29 becomes 290000 micro-USD exactly; more than two decimals is refused', () => {
    const { onSave } = renderForm();
    typeInto('1.005');
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeDisabled();
    expect(screen.getByText('Enter dollars with at most two decimals, for example 12.50.')).toBeInTheDocument();
    typeInto('0.29');
    fireEvent.click(screen.getByRole('button', { name: 'Change limit' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Change limit' }));
    expect(onSave).toHaveBeenCalledWith(290_000, false, false);
  });

  it('blocks below the lowest and above the highest with the exact texts', () => {
    renderForm({ info: { min: 2_000_000, max: 10_000_000 }, used: 2_000_000, ceiling: 5_000_000 });
    typeInto('1.99');
    expect(screen.getByText('That is less than what is already used ($2.00). Choose at least that.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeDisabled();
    typeInto('10.01');
    expect(screen.getByText(
      'That is above the highest allowed ($10.00). The highest is a server setting.',
    )).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeDisabled();
    typeInto('2.00');
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeEnabled();
  });

  it('shows the meter ceiling as the current value when the stored value is above the highest', () => {
    renderForm({
      info: { stored: 20_000_000, max: 10_000_000, default: 5_000_000 },
      ceiling: 10_000_000,
    });
    expect(screen.getByText(/^Now \$10\.00\./)).toBeInTheDocument();
    expect(screen.getByText('Set here on the admin page.')).toBeInTheDocument();
  });

  it('Indian Kanoon above the owner amount warns, shows the rupee line, and needs the tick', async () => {
    const { onSave } = renderForm({
      name: 'ik',
      info: {
        default: 5_000_000,
        ownerAmount: 5_000_000,
        microUsdPerRupee: 10_000,
        perAccount: 10_000_000,
      },
    });
    expect(screen.getByRole('heading', { name: 'Indian Kanoon limit for everyone together, per month' })).toBeInTheDocument();
    expect(screen.getByText('About ₹500 at the rate in your settings.')).toBeInTheDocument();
    typeInto('6.00');
    expect(screen.getByText('About ₹600 at the rate in your settings.')).toBeInTheDocument();
    expect(screen.getByText(
      'This is above your own limit of ₹500 a month. Indian Kanoon will charge you more than you planned.',
    )).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Yes, I want to go above ₹500 a month.'));
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeEnabled();
    const dialog = openConfirm();
    expect(within(dialog).getByText('Change the Indian Kanoon limit from $5.00 to $6.00?')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Change limit' }));
    await screen.findByText('Limit changed.');
    expect(onSave).toHaveBeenCalledWith(6_000_000, true, false);
  });

  it('Indian Kanoon without a rate shows no rupee line and uses the settings amount in the warning', () => {
    renderForm({
      name: 'ik',
      info: { default: 3_330_000, ownerAmount: 3_330_000, microUsdPerRupee: null },
    });
    expect(screen.queryByText(/at the rate in your settings/)).toBeNull();
    expect(screen.queryByText(/Rupee rate/)).toBeNull();
    typeInto('6.00');
    expect(screen.getByText('This is above the default ($3.33).')).toBeInTheDocument();
    expect(screen.getByLabelText('Yes, I want to go above the default.')).toBeInTheDocument();
  });

  it('Indian Kanoon says lookups stay off when each advocate\'s own limit is 0', () => {
    renderForm({ name: 'ik', info: { perAccount: 0 } });
    expect(screen.getByText(
      'Each advocate\'s own Indian Kanoon limit is 0, so lookups stay off.',
    )).toBeInTheDocument();
  });

  it('dictation: whole minutes, the reset line, the minutes-and-seconds line, and rounded-up lowest', async () => {
    const { onSave } = renderForm({
      name: 'dictation',
      info: { default: 600, min: 1, max: 2400, perAccount: 1800 },
      used: 0,
      ceiling: 600,
    });
    expect(screen.getByRole('heading', { name: 'Dictation limit for everyone together, per day' })).toBeInTheDocument();
    expect(screen.getByLabelText('New limit in minutes')).toBeInTheDocument();
    expect(screen.getByText(
      'Now 10 minutes (600 seconds). Default: 10 minutes (600 seconds). Used so far: 0 minutes (0 seconds). '
      + 'Lowest allowed: 1 minute (60 seconds). Highest allowed: 40 minutes (2400 seconds).',
    )).toBeInTheDocument();
    expect(screen.getByText('It starts again every day at 05:30 IST (midnight UTC).')).toBeInTheDocument();
    expect(screen.getByText('= 10 minutes (600 seconds)')).toBeInTheDocument();
    typeInto('15');
    expect(screen.getByText('= 15 minutes (900 seconds)')).toBeInTheDocument();
    const dialog = openConfirm();
    expect(within(dialog).getByText(
      'Change the Dictation limit from 10 minutes (600 seconds) to 15 minutes (900 seconds)?',
    )).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Change limit' }));
    await screen.findByText('Limit changed.');
    expect(onSave).toHaveBeenCalledWith(900, false, false);
  });

  it('dictation: the lowest is shown rounded up to a whole minute and blocks a smaller minute count', () => {
    renderForm({
      name: 'dictation',
      info: { default: 600, min: 61, max: 2400 },
      used: 61,
      ceiling: 600,
    });
    expect(screen.getByText(/Lowest allowed: 2 minutes \(120 seconds\)\./)).toBeInTheDocument();
    typeInto('1');
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeDisabled();
    expect(screen.getByText(/That is less than what is already used/)).toBeInTheDocument();
    typeInto('2');
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeEnabled();
  });

  it('dictation: refuses a fractional minute', () => {
    renderForm({ name: 'dictation', info: { default: 600, min: 1, max: 2400 }, ceiling: 600 });
    typeInto('1.5');
    expect(screen.getByText('Enter whole minutes.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeDisabled();
  });

  it('Back to the default confirms and sends null; it is disabled when the default already rules', async () => {
    const { onSave } = renderForm({
      info: { stored: 7_000_000, default: 5_000_000 },
      ceiling: 7_000_000,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Back to the default' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Set the Drafting limit back to the default, $5.00?')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Change limit' }));
    await screen.findByText('Limit changed.');
    expect(onSave).toHaveBeenCalledWith(null, false, false);
  });

  it('a failure shows its message and Retry sends the same change with retry true', async () => {
    const onSave = vi.fn()
      .mockResolvedValueOnce({ ok: false, message: 'That is less than what is already used ($2.00). Choose at least that.', retry: true })
      .mockResolvedValueOnce({ ok: true });
    renderForm({ onSave });
    typeInto('3.00');
    fireEvent.click(screen.getByRole('button', { name: 'Change limit' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Change limit' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('That is less than what is already used ($2.00). Choose at least that.')).toBeInTheDocument();
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    await screen.findByText('Limit changed.');
    expect(onSave).toHaveBeenNthCalledWith(1, 3_000_000, false, false);
    expect(onSave).toHaveBeenNthCalledWith(2, 3_000_000, false, true);
  });

  it('a definite refusal keeps its message and shows no Retry', async () => {
    const onSave = vi.fn().mockResolvedValue({
      ok: false, message: 'That is less than what is already used ($2.00). Choose at least that.', retry: false,
    });
    renderForm({ onSave });
    typeInto('3.00');
    fireEvent.click(screen.getByRole('button', { name: 'Change limit' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Change limit' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('That is less than what is already used ($2.00). Choose at least that.');
    expect(within(alert).queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('is busy while saving: buttons disabled, a second click sends nothing', async () => {
    let resolve!: (value: LimitSaveResult) => void;
    const pending = new Promise<LimitSaveResult>((done) => { resolve = done; });
    const { onSave } = renderForm({ onSave: () => pending });
    typeInto('10');
    fireEvent.click(screen.getByRole('button', { name: 'Change limit' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Change limit' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled());
    expect(document.querySelector('.lim-form')?.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Change limit' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    resolve({ ok: true });
    await screen.findByText('Limit changed.');
    expect(document.querySelector('.lim-form')?.getAttribute('aria-busy')).toBe('false');
  });

  it('moves focus into the confirm dialog and back to Change limit after Cancel', () => {
    renderForm();
    typeInto('10');
    const dialog = openConfirm();
    expect(within(dialog).getByRole('button', { name: 'Change limit' })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Change limit' })).toHaveFocus();
  });

  it('no company name appears in any text of the form, in any of the three limits', () => {
    for (const name of ['drafting', 'ik', 'dictation'] as const) {
      const view = render(
        <LimitForm
          name={name}
          meter={{
            used: 0,
            ceiling: 600,
            limit: info({ default: 600, min: 1, max: 2400, ownerAmount: 5_000_000, microUsdPerRupee: 10_000, perAccount: 0 }),
          }}
          onSave={ok}
          onClose={() => {}}
        />,
      );
      typeInto('999');
      expect(view.container.textContent ?? '').not.toMatch(COMPANY);
      view.unmount();
    }
  });

  it('shows a lowest and a highest that can be typed when the real amounts are not whole cents or minutes', () => {
    const view = render(
      <LimitForm name="drafting" meter={{ used: 2_004_000, ceiling: 5_000_000, limit: info({ min: 2_004_000, max: 7_777_777 }) }}
        onSave={ok} onClose={() => {}} />,
    );
    expect(view.container.textContent).toContain('Lowest allowed: $2.01. Highest allowed: $7.77.');
    typeInto('2.00');
    expect(screen.getByText('That is less than what is already used ($2.01). Choose at least that.')).toBeInTheDocument();
    typeInto('2.01');
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeEnabled();
    typeInto('7.77');
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeEnabled();
    view.unmount();
    render(
      <LimitForm name="dictation" meter={{ used: 61, ceiling: 1200, limit: info({ default: 1200, min: 61, max: 5000 }) }}
        onSave={ok} onClose={() => {}} />,
    );
    typeInto('84');
    expect(screen.getByRole('alert')).toHaveTextContent('83 minutes (4980 seconds)');
    typeInto('83');
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeEnabled();
  });

  it('puts the keyboard on Retry after a failure and on Change limit after a success', async () => {
    renderForm({ onSave: (_value, _above, retry) => Promise.resolve(retry === true ? { ok: true } : { ok: false, message: 'Try again.', retry: true }) });
    typeInto('6');
    fireEvent.click(within(openConfirm()).getByRole('button', { name: 'Change limit' }));
    await waitFor(() => { expect(screen.getByRole('button', { name: 'Retry' })).toHaveFocus(); });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Limit changed.');
    await waitFor(() => { expect(screen.getByRole('button', { name: 'Change limit' })).toHaveFocus(); });
    cleanup();
    renderForm();
    typeInto('6');
    fireEvent.click(within(openConfirm()).getByRole('button', { name: 'Change limit' }));
    await screen.findByText('Limit changed.');
    await waitFor(() => { expect(screen.getByRole('button', { name: 'Change limit' })).toHaveFocus(); });
  });

  it('typing while the confirmation is open closes it and keeps the keyboard in the field', () => {
    renderForm();
    typeInto('6');
    openConfirm();
    const field = screen.getByLabelText(/^New limit in/);
    field.focus();
    typeInto('65');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(field).toHaveFocus();
  });

  it('renders nothing when the meter carries no limit info', () => {
    const { container } = render(
      <LimitForm name="drafting" meter={{ used: 0, ceiling: 0 }} onSave={ok} onClose={() => {}} />,
    );
    expect(container.textContent).toBe('');
  });
});
