// OverrideForm focus: the confirm box takes focus when it opens and returns it to Save when it closes, matching
// CapsForm, ResetCounter and PeriodCard. Names are invented.
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { LimitOverride } from '@arzi/core/apiAdminLater';
import { OverrideForm } from './OverrideForm';

const EMAIL = 'advocate@example.com';
const BASE = { draftsPerMonth: 10, summaryReviewPerMonth: 15, ikSpendCapMicroUsdPerAccount: 2_000_000, secondsPerDayPerAccount: 600 };
const ID = '0f0e0d0c-0b0a-4908-8706-050403020100';

describe('OverrideForm: focus', () => {
  it('focuses Confirm when the confirm box opens and returns to Save after Cancel', () => {
    const onSave = vi.fn();
    render(<OverrideForm email={EMAIL} current={{}} base={BASE} onSave={onSave} onSaved={vi.fn()} newId={() => ID} />);
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '20' } });
    const save = screen.getByRole('button', { name: 'Save' });
    save.focus();
    fireEvent.click(save);
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(save).toHaveFocus();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('returns focus to Save after a confirm succeeds', async () => {
    const onSave = vi.fn(async () => ({
      ok: true as const, value: { result: 'applied' as const, before: {}, after: {} },
    }));
    render(<OverrideForm email={EMAIL} current={{}} base={BASE} onSave={onSave} onSaved={vi.fn()} newId={() => ID} />);
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '20' } });
    const save = screen.getByRole('button', { name: 'Save' });
    save.focus();
    fireEvent.click(save);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(save).toHaveFocus());
  });

  it('after a failed save, pressing Retry keeps focus off the body', async () => {
    const onSave = vi.fn(async () => ({ ok: false as const, kind: 'network' as const }));
    render(<OverrideForm email={EMAIL} current={{}} base={BASE} onSave={onSave} onSaved={vi.fn()} newId={() => ID} />);
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    const retry = await screen.findByRole('button', { name: 'Retry' });
    fireEvent.click(retry);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument());
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
  });

  it('returns focus to Clear all after Cancel closes its confirm', () => {
    const onSave = vi.fn();
    render(<OverrideForm email={EMAIL} current={{ draftsPerMonth: 20 }} base={BASE} onSave={onSave}
      onSaved={vi.fn()} newId={() => ID} />);
    const clear = screen.getByRole('button', { name: 'Clear all' });
    clear.focus();
    fireEvent.click(clear);
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(clear).toHaveFocus();
  });

  it('after a successful Clear all, focus goes to Save (not the body) when Clear all turns off on reload', async () => {
    const onSave = vi.fn(async () => ({
      ok: true as const, value: { result: 'applied' as const, before: { draftsPerMonth: 20 }, after: {} },
    }));
    const Host = (): ReactElement => {
      const [current, setCurrent] = useState<LimitOverride>({ draftsPerMonth: 20 });
      return (
        <OverrideForm email={EMAIL} current={current} base={BASE} onSave={onSave}
          onSaved={() => { setCurrent({}); }} newId={() => ID} />
      );
    };
    render(<Host />);
    const clear = screen.getByRole('button', { name: 'Clear all' });
    clear.focus();
    fireEvent.click(clear);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    const save = screen.getByRole('button', { name: 'Save' });
    await waitFor(() => expect(clear).toBeDisabled());
    await waitFor(() => expect(save).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
  });
});
