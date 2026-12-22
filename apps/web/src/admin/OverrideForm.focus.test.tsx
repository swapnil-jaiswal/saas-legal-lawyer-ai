// OverrideForm focus: the confirm box takes focus when it opens and returns it to Save when it closes, matching
// CapsForm, ResetCounter and PeriodCard. Names are invented.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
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
});
