// Admin page LATER item (3), piece AL-5. Contract tests (AL-0), red until AL-5 builds OverrideForm.tsx.
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AdminSetOverrideResponse, LimitOverride } from '@arzi/core/apiAdminLater';
import type { AdminCall } from '../contractAdmin';
import { OverrideForm } from './OverrideForm';

const EMAIL = 'advocate@example.com';
const BASE = { draftsPerMonth: 10, summaryReviewPerMonth: 15, ikSpendCapMicroUsdPerAccount: 2_000_000, secondsPerDayPerAccount: 600 };
const ID0 = '0f0e0d0c-0b0a-4908-8706-050403020100';
const ID1 = '0f0e0d0c-0b0a-4908-8706-050403020101';
const newId = (): string => ID0;
const onSaved = vi.fn();

describe('OverrideForm', () => {
  it('confirm lists the change before anything is sent; save sends the override once', async () => {
    const onSave = vi.fn(async () => ({ ok: true as const, value: { result: 'applied' as const, before: {}, after: { draftsPerMonth: 20 } } }));
    render(<OverrideForm email={EMAIL} current={{}} base={BASE} onSave={onSave} onSaved={onSaved} newId={newId} />);
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/Drafts a month: 10 → 20/)).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Confirm' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({ email: EMAIL, override: { draftsPerMonth: 20 }, idempotencyId: ID0 });
  });

  it('does not send a hidden dictation field value when dictation limits are absent', async () => {
    const onSave = vi.fn(async () => ({
      ok: true as const,
      value: { result: 'applied' as const, before: { secondsPerDayPerAccount: 600 },
        after: { draftsPerMonth: 20, secondsPerDayPerAccount: 600 } },
    }));
    const baseWithoutDictation = { draftsPerMonth: 10, summaryReviewPerMonth: 15, ikSpendCapMicroUsdPerAccount: 2_000_000 };
    render(<OverrideForm email={EMAIL} current={{ secondsPerDayPerAccount: 600 }} base={baseWithoutDictation}
      onSave={onSave} onSaved={onSaved} newId={newId} />);
    expect(screen.queryByLabelText('Dictation seconds a day')).toBeNull();
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({
      email: EMAIL, override: { draftsPerMonth: 20 }, idempotencyId: ID0,
    }));
  });

  it('refuses a Save that would send nothing while a hidden dictation override is stored, and points at Clear all', () => {
    const onSave = vi.fn();
    const baseWithoutDictation = { draftsPerMonth: 10, summaryReviewPerMonth: 15, ikSpendCapMicroUsdPerAccount: 2_000_000 };
    render(<OverrideForm email={EMAIL} current={{ draftsPerMonth: 12, secondsPerDayPerAccount: 120 }}
      base={baseWithoutDictation} onSave={onSave} onSaved={onSaved} newId={newId} />);
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('To remove every override, including the hidden dictation one, use Clear all.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('names both causes when the relay answers bonus_cap_reached', async () => {
    const onSave = vi.fn(async () => ({
      ok: false as const, kind: 'refused' as const, status: 409, code: 'bonus_cap_reached' as const,
    }));
    render(<OverrideForm email={EMAIL} current={{}} base={BASE} onSave={onSave} onSaved={onSaved} newId={newId} />);
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    const message = await screen.findByText('That value is above the cap, or the list of advocates who may hold an override is full.');
    expect(message).toBeInTheDocument();
  });

  it('a refused answer keeps the same id for Retry; Clear all sends {}', async () => {
    const onSave = vi.fn()
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce({ ok: true, value: { result: 'applied', before: { draftsPerMonth: 20 }, after: {} } });
    render(<OverrideForm email={EMAIL} current={{ draftsPerMonth: 20 }} base={BASE} onSave={onSave} onSaved={onSaved}
      newId={() => ID1} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await screen.findByRole('button', { name: 'Retry' });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenNthCalledWith(1, { email: EMAIL, override: {}, idempotencyId: ID1 });
    expect(onSave).toHaveBeenNthCalledWith(2, { email: EMAIL, override: {}, idempotencyId: ID1 });
  });

  it('keeps text typed in another field while a save runs, even when the stored override reloads', async () => {
    let finish: (value: AdminCall<AdminSetOverrideResponse>) => void = () => undefined;
    const answer = new Promise<AdminCall<AdminSetOverrideResponse>>((resolve) => { finish = resolve; });
    const onSave = vi.fn(() => answer);
    const Host = (): ReactElement => {
      const [current, setCurrent] = useState<LimitOverride>({});
      return (
        <OverrideForm email={EMAIL} current={current} base={BASE} onSave={onSave}
          onSaved={() => { setCurrent({ draftsPerMonth: 20 }); }} newId={newId} />
      );
    };
    render(<Host />);
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Reviews a month'), { target: { value: '40' } });
    await act(async () => {
      finish({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 20 } } });
      await answer;
    });
    expect(screen.getByLabelText('Drafts a month')).toHaveValue('20');
    expect(screen.getByLabelText('Reviews a month')).toHaveValue('40');
  });

  it('Clear all empties a field typed into before it was pressed', async () => {
    const onSave = vi.fn(async (): Promise<AdminCall<AdminSetOverrideResponse>> =>
      ({ ok: true, value: { result: 'applied', before: { draftsPerMonth: 20 }, after: {} } }));
    render(<OverrideForm email={EMAIL} current={{ draftsPerMonth: 20 }} base={BASE} onSave={onSave}
      onSaved={onSaved} newId={newId} />);
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(screen.getByLabelText('Drafts a month')).toHaveValue('');
  });

  it('keeps text typed while Clear all runs when its answer arrives', async () => {
    let finish: (value: AdminCall<AdminSetOverrideResponse>) => void = () => undefined;
    const answer = new Promise<AdminCall<AdminSetOverrideResponse>>((resolve) => { finish = resolve; });
    const onSave = vi.fn(() => answer);
    render(<OverrideForm email={EMAIL} current={{ draftsPerMonth: 20 }} base={BASE} onSave={onSave}
      onSaved={onSaved} newId={newId} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Reviews a month'), { target: { value: '40' } });
    await act(async () => {
      finish({ ok: true, value: { result: 'applied', before: { draftsPerMonth: 20 }, after: {} } });
      await answer;
    });
    expect(screen.getByLabelText('Reviews a month')).toHaveValue('40');
    expect(screen.getByLabelText('Drafts a month')).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
  });
});
