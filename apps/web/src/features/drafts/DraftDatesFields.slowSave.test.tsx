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

  it('keeps the newer words when the stored value of an earlier save arrives while the next save runs', async () => {
    const settle: ((ok: boolean) => void)[] = [];
    const onChange = vi.fn((_patch: DraftDatesPatch) => new Promise<boolean>((resolve) => { settle.push(resolve); }));
    const form = (v: DraftDatesValues) => <DraftDatesFields fieldId="f" values={v} statuses={STATUSES} onChange={onChange} t={t} />;
    const { rerender } = render(form(values));
    const note = screen.getByLabelText('drafts.field.note');
    await userEvent.type(note, 'abc');
    await act(async () => { settle[0]!(true); });
    rerender(form({ ...values, orderNote: 'a' }));
    expect(note).toHaveValue('abc');
    await userEvent.type(note, 'd');
    await act(async () => { settle[1]!(true); });
    rerender(form({ ...values, orderNote: 'abc' }));
    expect(note).toHaveValue('abcd');
    expect(onChange).toHaveBeenLastCalledWith({ orderNote: 'abcd' });
    await act(async () => { settle[2]!(true); });
    rerender(form({ ...values, orderNote: 'abcd' }));
    expect(note).toHaveValue('abcd');
    // Nothing is on its way any more: a value from outside the form shows again.
    rerender(form({ ...values, orderNote: 'from another tab' }));
    expect(note).toHaveValue('from another tab');
  });

  it('sends the last words typed when the form is closed while a save runs', async () => {
    const settle: ((ok: boolean) => void)[] = [];
    const onChange = vi.fn((_patch: DraftDatesPatch) => new Promise<boolean>((resolve) => { settle.push(resolve); }));
    const { unmount } = render(<DraftDatesFields fieldId="f" values={values} statuses={STATUSES} onChange={onChange} t={t} />);
    await userEvent.type(screen.getByLabelText('drafts.field.note'), 'abc');
    unmount();
    await act(async () => { settle[0]!(true); });
    expect(onChange).toHaveBeenLastCalledWith({ orderNote: 'abc' });
  });
});
