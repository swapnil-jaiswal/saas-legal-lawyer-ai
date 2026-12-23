// A slow save never empties the note box, flips Urgent back or snaps Status back while the write is on its way: the
// form keeps what the advocate typed, sends one change of a field at a time, and sends the latest words typed.
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftStatus } from '@arzi/core/types';
import { DraftDatesFields } from './DraftDatesFields';
import type { DraftDatesPatch, DraftDatesValues } from './DraftDatesFields';

const STATUSES: readonly DraftStatus[] = ['in_progress', 'ready', 'filed'];
const t = (key: string) => key;
const values: DraftDatesValues = {
  status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
};

describe('DraftDatesFields with a slow save', () => {
  it('keeps the typed note in the box and sends the latest words when the first save settles', async () => {
    const settle: ((ok: boolean) => void)[] = [];
    const onChange = vi.fn((_patch: DraftDatesPatch) => new Promise<boolean>((resolve) => { settle.push(resolve); }));
    render(<DraftDatesFields fieldId="f" values={values} statuses={STATUSES} onChange={onChange} t={t} />);
    const note = screen.getByLabelText('drafts.field.note');
    await userEvent.type(note, 'abc');
    expect(note).toHaveValue('abc');
    // One write is in flight; the rest wait for it instead of overwriting it with single letters.
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith({ orderNote: 'a' });
    await act(async () => { settle[0]!(true); });
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith({ orderNote: 'abc' });
    expect(note).toHaveValue('abc');
  });

  it('ticks Urgent and chooses Status at once while their save is on its way', async () => {
    const pending: ((ok: boolean) => void)[] = [];
    const onChange = vi.fn(() => new Promise<boolean>((resolve) => { pending.push(resolve); }));
    render(<DraftDatesFields fieldId="f" values={values} statuses={STATUSES} onChange={onChange} t={t} />);
    const urgent = screen.getByLabelText('drafts.field.urgent');
    await userEvent.click(urgent);
    expect(urgent).toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith({ urgent: true });

    const status = screen.getByLabelText('drafts.field.status');
    fireEvent.change(status, { target: { value: 'ready' } });
    expect(status).toHaveValue('ready');
    expect(onChange).toHaveBeenLastCalledWith({ status: 'ready' });
  });

  it('puts the stored value back when the save is refused and nothing newer was typed', async () => {
    const pending: ((ok: boolean) => void)[] = [];
    const onChange = vi.fn(() => new Promise<boolean>((resolve) => { pending.push(resolve); }));
    render(<DraftDatesFields fieldId="f" values={values} statuses={STATUSES} onChange={onChange} t={t} />);
    const note = screen.getByLabelText('drafts.field.note');
    fireEvent.change(note, { target: { value: 'kept words' } });
    expect(note).toHaveValue('kept words');
    await act(async () => { pending[0]!(false); });
    expect(note).toHaveValue('');
  });
});
