// W3: the advocate drawer. Preview before confirm, one request however fast Confirm is clicked, and one idempotency id
// for the whole retry life of a change. Removal needs the email typed out.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type {
  AdminAllowResponse, AdminGiveBonusResponse, AdminPreviewBonusResponse, AdvocateRow,
} from '@arzi/core/apiAdmin';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import type { AdminSetNoteRequest, AdminSetNoteResponse } from '@arzi/core/apiAdminLater';
import { createPendingStore, giveKey, PENDING_CHANGE_TEXT, removeKey, type PendingStore } from './adminPending';
import { AdvocateDrawer, formatIst } from './AdvocateDrawer';

const noteCaptured = vi.hoisted(() => ({
  props: null as null | { note: string; onSave(text: string, retry?: boolean): Promise<unknown> },
  results: [] as unknown[],
  text: '',
}));

vi.mock('./NoteField', async () => {
  const React = await import('react');
  const button = (label: string, onClick: () => void) =>
    React.createElement('button', { type: 'button', onClick }, label);
  return {
    NoteField: (props: { note: string; onSave(text: string, retry?: boolean): Promise<unknown> }) => {
      noteCaptured.props = props;
      const send = (retry?: boolean): void => {
        void props.onSave(noteCaptured.text, retry).then((result) => { noteCaptured.results.push(result); });
      };
      return React.createElement(
        'div',
        { 'data-testid': 'note-field' },
        React.createElement('input', {
          'aria-label': 'fake note text',
          value: noteCaptured.text,
          onChange: (event: { target: { value: string } }) => { noteCaptured.text = event.target.value; },
        }),
        button('fake save note', () => { send(); }),
        button('fake retry note', () => { send(true); }),
      );
    },
  };
});

const ROW: AdvocateRow = {
  email: 'advocate@example.com',
  bound: true,
  counts: {
    drafts: { used: 3, limit: 5, bonus: 2 },
    summaryReview: { used: 1, limit: 4, bonus: 0 },
    ikMicroUsd: { used: 1_200_000, limit: 5_000_000, bonus: 0 },
    dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
  },
  refusedBy: { drafting: 'drafts', ik: null, dictation: null },
};

const ENDS_AT = Date.UTC(2027, 0, 1, 0, 0, 0); // 01-01-2027 05:30 IST

const preview = (o: Partial<AdminPreviewBonusResponse> = {}): AdminCall<AdminPreviewBonusResponse> => ({
  ok: true,
  value: { before: 5, after: 8, cap: 10, refusedByAfter: null, endsAt: ENDS_AT, ...o },
});

const acted = (r: 'applied' | 'repeat', before: number, after: number): AdminCall<AdminGiveBonusResponse> => ({
  ok: true,
  value: { result: r, before, after },
});

const allow = (r: 'applied' | 'repeat', before: boolean, after: boolean): AdminCall<AdminAllowResponse> => ({
  ok: true,
  value: { result: r, before, after },
});

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const makeIds = () => {
  let n = 0;
  return vi.fn(() => `id-${++n}`);
};

const setup = (o: { row?: AdvocateRow; pending?: PendingStore } = {}) => {
  const previewBonus = vi.fn();
  const giveBonus = vi.fn();
  const allowRemove = vi.fn();
  const client = { previewBonus, giveBonus, allowRemove } as unknown as AdminClient;
  const onClose = vi.fn();
  const onChanged = vi.fn();
  const newId = makeIds();
  const row = o.row ?? ROW;
  const ui = (shown: AdvocateRow | null) => (
    <AdvocateDrawer
      row={shown}
      client={client}
      onClose={onClose}
      onChanged={onChanged}
      newId={newId}
      pending={o.pending}
    />
  );
  const view = render(ui(row));
  // null closes the drawer (row null); ROW opens it again for the same advocate.
  const rerender = (shown: AdvocateRow | null) => view.rerender(ui(shown));
  return { client, previewBonus, giveBonus, allowRemove, onClose, onChanged, newId, rerender };
};

const setAmount = (value: string) =>
  fireEvent.change(screen.getByLabelText('Extra amount'), { target: { value } });

const previewDrafts = async (amount: string) => {
  setAmount(amount);
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
};

describe('AdvocateDrawer: counters and closing', () => {
  it('shows the four counters with bonus and closes on the close button and on Escape', () => {
    const { onClose } = setup();
    expect(screen.getByRole('heading', { name: 'Monthly counters' })).toBeInTheDocument();
    expect(screen.getByText('Shared monthly drafts:')).toBeInTheDocument();
    expect(screen.getByText('3 of 5 (2 extra)')).toBeInTheDocument();
    expect(screen.getByText('1 of 4')).toBeInTheDocument();
    expect(screen.getByText('$1.20 of $5.00')).toBeInTheDocument();
    expect(screen.getByText('600 of 1800 s')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'advocate@example.com' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('AdvocateDrawer: Give extra', () => {
  it('names the unit of the extra amount where a bare number would mislead', () => {
    setup();
    const amount = screen.getByLabelText('Extra amount');
    expect(amount).not.toHaveAttribute('aria-describedby');
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'ikMicroUsd' } });
    expect(amount).toHaveAccessibleDescription('In micro-USD: 1000000 is $1.00.');
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'dictationSeconds' } });
    expect(amount).toHaveAccessibleDescription('In seconds: 60 is one minute.');
  });

  it('says seconds in the preview and the result of a dictation extra', async () => {
    const { previewBonus, giveBonus } = setup();
    previewBonus.mockResolvedValue(preview({ before: 1800, after: 2400, cap: 3600 }));
    giveBonus.mockResolvedValue(acted('applied', 1800, 2400));
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'dictationSeconds' } });
    fireEvent.change(screen.getByLabelText('Extra amount'), { target: { value: '600' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByText(/Limit with extra: 1800 → 2400 s\. Cap: 3600 s\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/the limit with extra is now 2400 s \(was 1800 s\)\./)).toBeInTheDocument();
  });

  it('shows no Confirm before a preview, and a preview for changed values is needed again', async () => {
    const { previewBonus, giveBonus } = setup();
    previewBonus.mockResolvedValue(preview());
    giveBonus.mockResolvedValue(acted('applied', 5, 8));

    const confirm = screen.getByRole('button', { name: 'Confirm' });
    expect(confirm).toBeDisabled();
    await previewDrafts('3');
    expect(previewBonus).toHaveBeenCalledWith({ email: 'advocate@example.com', kind: 'drafts', amount: 3 });
    expect(await screen.findByText(/Limit with extra: 5 → 8\./)).toBeInTheDocument();
    expect(screen.getByText(/Cap: 10\./)).toBeInTheDocument();
    expect(screen.getByText(/Ends 01-01-2027 05:30 IST\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
    expect(giveBonus).not.toHaveBeenCalled();

    // A different amount makes the preview stale: Confirm goes quiet until a new preview.
    setAmount('4');
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(screen.queryByText(/Limit with extra/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => expect(previewBonus).toHaveBeenLastCalledWith({
      email: 'advocate@example.com', kind: 'drafts', amount: 4,
    }));
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
  });

  it('sends the given values with one id, refreshes the page, and needs a new preview for the next grant', async () => {
    const { previewBonus, giveBonus, onChanged, newId } = setup();
    previewBonus.mockResolvedValue(preview());
    giveBonus.mockResolvedValue(acted('applied', 5, 8));

    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(giveBonus).toHaveBeenCalledTimes(1));
    expect(giveBonus).toHaveBeenCalledWith({
      email: 'advocate@example.com', kind: 'drafts', amount: 3, idempotencyId: 'id-1',
    });
    expect(newId).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('status')).toHaveTextContent('Given: the limit with extra is now 8 (was 5).');
    expect(onChanged).toHaveBeenCalledTimes(1);
    // The preview was spent: the same values cannot be confirmed twice.
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  });

  it('does not preview a non-integer or zero amount', async () => {
    const { previewBonus } = setup();
    await previewDrafts('0');
    expect(previewBonus).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a whole number above zero.');
    await previewDrafts('2.5');
    expect(previewBonus).not.toHaveBeenCalled();
  });

  // Decision (AF3, Fable M5): refusedByAfter is shown as a warning and Confirm stays on; the relay decides.
  it('shows a refusal that would remain as a warning and leaves Confirm on', async () => {
    const { previewBonus, giveBonus } = setup();
    previewBonus.mockResolvedValue(preview({ before: 3, after: 6, refusedByAfter: 'paused' }));
    giveBonus.mockResolvedValue(acted('applied', 5, 8));
    await previewDrafts('3');
    expect(await screen.findByText('Warning: still refused by: Paused.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
    await previewDrafts('3');
    await screen.findByText('Warning: still refused by: Paused.');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(giveBonus).toHaveBeenCalledTimes(1));
  });

  // Decision (AF3, Fable L3): the preview refusal for the IK total cap says month, because the cap is monthly.
  it('labels the IK total cap as a monthly ceiling', async () => {
    const { previewBonus } = setup();
    previewBonus.mockResolvedValue(preview({ refusedByAfter: 'ikTotal' }));
    await previewDrafts('3');
    expect(await screen.findByText('Warning: still refused by: IK month ceiling.')).toBeInTheDocument();
  });

  // Decision (AF3, Fable L3): an advocate with no bound account cannot be given extra; the page says so.
  it('disables Give extra and says the advocate has not signed in yet when the row is not bound', () => {
    const { previewBonus, giveBonus } = setup({ row: { ...ROW, bound: false } });
    expect(screen.getByText(/has not signed in yet/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(previewBonus).not.toHaveBeenCalled();
    expect(giveBonus).not.toHaveBeenCalled();
  });

  it('sends one request however fast Confirm is clicked', async () => {
    const { previewBonus, giveBonus, onChanged } = setup();
    previewBonus.mockResolvedValue(preview());
    const d = deferred<AdminCall<AdminGiveBonusResponse>>();
    giveBonus.mockReturnValue(d.promise);

    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    const confirm = screen.getByRole('button', { name: 'Confirm' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(giveBonus).toHaveBeenCalledTimes(1);
    await act(async () => {
      d.resolve(acted('applied', 5, 8));
      await d.promise;
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('keeps the same id for Retry after a network failure and a 503, then a new id for a new grant', async () => {
    const { previewBonus, giveBonus, onChanged, newId } = setup();
    previewBonus.mockResolvedValue(preview());
    giveBonus
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce({ ok: false, kind: 'refused', status: 503, code: 'upstream_unavailable' })
      .mockResolvedValueOnce(acted('applied', 5, 8))
      .mockResolvedValueOnce(acted('applied', 8, 13));

    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry is safe');
    expect(newId).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(giveBonus).toHaveBeenCalledTimes(2));
    expect(giveBonus).toHaveBeenLastCalledWith({
      email: 'advocate@example.com', kind: 'drafts', amount: 3, idempotencyId: 'id-1',
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(giveBonus).toHaveBeenLastCalledWith({
      email: 'advocate@example.com', kind: 'drafts', amount: 3, idempotencyId: 'id-1',
    });
    expect(newId).toHaveBeenCalledTimes(1);

    // A fresh preview and confirm is a new change: a new id.
    await previewDrafts('5');
    await screen.findByText(/Limit with extra/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(giveBonus).toHaveBeenCalledTimes(4));
    expect(giveBonus).toHaveBeenLastCalledWith({
      email: 'advocate@example.com', kind: 'drafts', amount: 5, idempotencyId: 'id-2',
    });
  });

  // Decision (AF3, Opus M6): a definite refusal starts a new change, but a 429 keeps the id so Retry repeats the
  // same change and cannot apply it twice.
  it('takes a new id after a definite refusal, and keeps it on a 429 for Retry to repeat the same change', async () => {
    const { previewBonus, giveBonus, newId } = setup();
    previewBonus.mockResolvedValue(preview());
    giveBonus
      .mockResolvedValueOnce({ ok: false, kind: 'refused', status: 409, code: 'bonus_cap_reached' })
      .mockResolvedValueOnce({ ok: false, kind: 'refused', status: 429, code: 'rate_limited' })
      .mockResolvedValueOnce(acted('applied', 5, 8));

    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('more extra allowance than can be given');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    // Nothing changed, so the preview still stands and Confirm can be clicked again: a new id.
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many changes in a short time');
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(giveBonus).toHaveBeenCalledTimes(3));
    expect(giveBonus).toHaveBeenNthCalledWith(2, expect.objectContaining({ idempotencyId: 'id-2' }));
    expect(giveBonus).toHaveBeenNthCalledWith(3, expect.objectContaining({ idempotencyId: 'id-2' }));
    expect(newId).toHaveBeenCalledTimes(2);
  });

  it('drops a kept grant id after a Refresh so the same values start a new change with a new id', async () => {
    const pending = createPendingStore();
    const { previewBonus, giveBonus, newId } = setup({ pending });
    previewBonus.mockResolvedValue(preview());
    giveBonus
      .mockResolvedValueOnce({ ok: false, kind: 'refused', status: 503, code: 'upstream_unavailable' })
      .mockResolvedValueOnce(acted('applied', 5, 8));

    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry is safe');
    expect(newId).toHaveBeenCalledTimes(1);

    act(() => {
      pending.settleAll();
    });
    // No close and reopen: the drawer stays open, and a fresh Preview + Confirm after the Refresh is a new change.
    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(giveBonus).toHaveBeenCalledTimes(2));
    expect(giveBonus).toHaveBeenLastCalledWith({
      email: 'advocate@example.com', kind: 'drafts', amount: 3, idempotencyId: 'id-2',
    });
    expect(newId).toHaveBeenCalledTimes(2);
  });

  it('shows counts and words only: no id, no grant, nothing shaped like a UUID', async () => {
    const { previewBonus, giveBonus } = setup();
    previewBonus.mockResolvedValue(preview());
    giveBonus.mockResolvedValue(acted('applied', 5, 8));
    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await screen.findByRole('status');
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i);
    expect(text.toLowerCase()).not.toContain('grant');
    expect(text).not.toContain('id-1');
  });

  it('shows a repeated answer as already applied and still refreshes', async () => {
    const { previewBonus, giveBonus, onChanged } = setup();
    previewBonus.mockResolvedValue(preview());
    giveBonus.mockResolvedValue(acted('repeat', 5, 8));
    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Already applied: the limit with extra is now 8 (was 5).',
    );
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  // Decision (SF3, SOLC PR 46): a grant whose answer was lost keeps its id in the admin app's memory across closing
  // and reopening the drawer for the same advocate and values; the page asks for Refresh instead of minting a new id.
  it('keeps a lost give-extra id across closing and reopening and shows the refresh message', async () => {
    const pending = createPendingStore();
    const { previewBonus, giveBonus, newId, rerender } = setup({ pending });
    previewBonus.mockResolvedValue(preview());
    giveBonus
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce(acted('applied', 5, 8));

    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry is safe');
    expect(newId).toHaveBeenCalledTimes(1);
    expect(pending.get(giveKey('advocate@example.com', 'drafts', 3))).toBe('id-1');

    rerender(null);
    rerender(ROW);
    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    expect(screen.getByRole('alert')).toHaveTextContent(PENDING_CHANGE_TEXT);
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(giveBonus).toHaveBeenCalledTimes(1);
    expect(newId).toHaveBeenCalledTimes(1);

    // The id is kept in memory only, never in browser storage.
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);

    // Different values are a different change: they preview and confirm with their own id.
    await previewDrafts('4');
    await waitFor(() => expect(previewBonus).toHaveBeenLastCalledWith({
      email: 'advocate@example.com', kind: 'drafts', amount: 4,
    }));
    expect(screen.queryByText(PENDING_CHANGE_TEXT)).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(giveBonus).toHaveBeenCalledTimes(2));
    expect(giveBonus).toHaveBeenLastCalledWith({
      email: 'advocate@example.com', kind: 'drafts', amount: 4, idempotencyId: 'id-2',
    });
  });

  // Decision (SF3, SOLC PR 46): only a Refresh that read the overview again drops the kept id, and then the same
  // values may start a new change with a new id.
  it('lets the same give-extra start fresh after the overview was read again', async () => {
    const pending = createPendingStore();
    const { previewBonus, giveBonus, newId, rerender } = setup({ pending });
    previewBonus.mockResolvedValue(preview());
    giveBonus
      .mockResolvedValueOnce({ ok: false, kind: 'refused', status: 503, code: 'upstream_unavailable' })
      .mockResolvedValueOnce(acted('repeat', 5, 8));

    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry is safe');
    rerender(null);
    rerender(ROW);
    await previewDrafts('3');
    await screen.findByText(/Limit with extra/);
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();

    act(() => {
      pending.settleAll();
    });
    rerender(ROW);
    expect(screen.queryByText(PENDING_CHANGE_TEXT)).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(giveBonus).toHaveBeenCalledTimes(2));
    expect(giveBonus).toHaveBeenLastCalledWith({
      email: 'advocate@example.com', kind: 'drafts', amount: 3, idempotencyId: 'id-2',
    });
    expect(newId).toHaveBeenCalledTimes(2);
    expect(pending.get(giveKey('advocate@example.com', 'drafts', 3))).toBeNull();
  });
});

describe('AdvocateDrawer: Remove', () => {
  const typeEmail = (value: string) =>
    fireEvent.change(screen.getByLabelText('Type the email to remove'), { target: { value } });

  it('keeps Remove disabled until the email is typed out exactly', () => {
    const { allowRemove } = setup();
    allowRemove.mockResolvedValue(allow('applied', true, false));
    const remove = screen.getByRole('button', { name: 'Remove' });
    expect(remove).toBeDisabled();
    typeEmail(('advocate' + '@' + 'example.co'));
    expect(remove).toBeDisabled();
    typeEmail(('someone' + '@' + 'example.com'));
    expect(remove).toBeDisabled();
    typeEmail('  Advocate@Example.com ');
    expect(remove).toBeEnabled();
    fireEvent.click(remove);
    expect(allowRemove).toHaveBeenCalledTimes(1);
    expect(allowRemove).toHaveBeenCalledWith({ email: 'advocate@example.com', idempotencyId: 'id-1' });
  });

  it('sends one remove however fast it is clicked, and keeps the id for Retry', async () => {
    const { allowRemove, onChanged, newId } = setup();
    const d = deferred<AdminCall<AdminAllowResponse>>();
    allowRemove.mockReturnValueOnce(d.promise);
    allowRemove.mockResolvedValueOnce(allow('applied', true, false));

    typeEmail('advocate@example.com');
    const remove = screen.getByRole('button', { name: 'Remove' });
    fireEvent.click(remove);
    fireEvent.click(remove);
    expect(allowRemove).toHaveBeenCalledTimes(1);
    await act(async () => {
      d.resolve({ ok: false, kind: 'network' });
      await d.promise;
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry is safe');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(allowRemove).toHaveBeenLastCalledWith({ email: 'advocate@example.com', idempotencyId: 'id-1' });
    expect(newId).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('status')).toHaveTextContent('Removed advocate@example.com.');
    expect(screen.getByLabelText('Type the email to remove')).toHaveValue('');
  });

  // Decision (SF3, SOLC PR 46): an allow-remove whose answer was lost keeps its id across closing and reopening the
  // drawer for the same advocate; Remove waits for a Refresh that read the overview again.
  it('keeps a lost allow-remove id across closing and reopening and lets it go after a good read', async () => {
    const pending = createPendingStore();
    const { allowRemove, newId, rerender } = setup({ pending });
    allowRemove
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce(allow('applied', true, false));

    typeEmail('advocate@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry is safe');
    expect(newId).toHaveBeenCalledTimes(1);

    rerender(null);
    rerender(ROW);
    typeEmail('advocate@example.com');
    expect(screen.getByRole('alert')).toHaveTextContent(PENDING_CHANGE_TEXT);
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(allowRemove).toHaveBeenCalledTimes(1);
    expect(newId).toHaveBeenCalledTimes(1);

    act(() => {
      pending.settleAll();
    });
    rerender(ROW);
    expect(screen.queryByText(PENDING_CHANGE_TEXT)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(allowRemove).toHaveBeenCalledTimes(2));
    expect(allowRemove).toHaveBeenLastCalledWith({ email: 'advocate@example.com', idempotencyId: 'id-2' });
  });

  it('leaves the kept id of a newer change alone', async () => {
    const pending = createPendingStore();
    const { allowRemove, rerender } = setup({ pending });
    const first = deferred<AdminCall<AdminAllowResponse>>();
    const second = deferred<AdminCall<AdminAllowResponse>>();
    allowRemove.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    typeEmail('advocate@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    rerender(null);
    pending.settleAll(); // the page's Refresh
    rerender(ROW);
    typeEmail('advocate@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(allowRemove).toHaveBeenCalledTimes(2);
    await act(async () => { first.resolve(allow('applied', true, false)); await first.promise; });
    expect(pending.get(removeKey(ROW.email))).toBe('id-2');
  });
});

describe('formatIst', () => {
  it('shows a UTC month end on the Indian clock', () => {
    expect(formatIst(ENDS_AT)).toBe('01-01-2027 05:30 IST');
  });
});

describe('AdvocateDrawer: the advocate note (PR 2a)', () => {
  const NOTED: AdvocateRow = { ...ROW, note: 'Delhi High Court, Court 32' };
  const SAVED: AdminCall<AdminSetNoteResponse> = {
    ok: true, value: { result: 'applied', before: { text: '' }, after: { text: 'Delhi High Court, Court 32' } },
  };

  const makeLater = (setNote: (req: AdminSetNoteRequest) => Promise<AdminCall<AdminSetNoteResponse>>) => ({
    refusals: vi.fn(() => Promise.resolve({
      ok: true as const,
      value: { email: ROW.email, days: [], override: {}, base: {}, overrideMaxFactor: 4, overrideAccountsMax: 25 },
    })),
    errors: vi.fn(),
    setOverride: vi.fn(),
    announce: vi.fn(),
    setNote,
  } as unknown as AdminLaterClient);

  const renderNote = (o: { row?: AdvocateRow; later: AdminLaterClient; pending?: PendingStore }) => {
    const onChanged = vi.fn();
    const newId = makeIds();
    const client = {} as unknown as AdminClient;
    const view = render(
      <AdvocateDrawer
        row={o.row ?? NOTED}
        client={client}
        onClose={vi.fn()}
        onChanged={onChanged}
        newId={newId}
        pending={o.pending}
        laterClient={o.later}
      />,
    );
    return { onChanged, newId, view };
  };

  beforeEach(() => {
    noteCaptured.props = null;
    noteCaptured.results.length = 0;
    noteCaptured.text = '';
  });

  const typeNote = (value: string) =>
    fireEvent.change(screen.getByLabelText('fake note text'), { target: { value } });

  it('shows the note from the row, saves it with one id and reloads after an applied change', async () => {
    const setNote = vi.fn((_req: AdminSetNoteRequest) => Promise.resolve(SAVED));
    const { onChanged } = renderNote({ later: makeLater(setNote) });
    expect(noteCaptured.props?.note).toBe('Delhi High Court, Court 32');
    typeNote('Delhi High Court, Court 32');
    fireEvent.click(screen.getByRole('button', { name: 'fake save note' }));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(1));
    const req = setNote.mock.calls[0]![0];
    expect(req).toEqual({
      email: 'advocate@example.com', text: 'Delhi High Court, Court 32', idempotencyId: 'id-1',
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(noteCaptured.results).toEqual([{ ok: true }]));
  });

  it('sends an empty text to remove the note', async () => {
    const setNote = vi.fn((_req: AdminSetNoteRequest) => Promise.resolve(SAVED));
    renderNote({ later: makeLater(setNote) });
    typeNote('');
    fireEvent.click(screen.getByRole('button', { name: 'fake save note' }));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(1));
    expect(setNote.mock.calls[0]![0]).toEqual({ email: 'advocate@example.com', text: '', idempotencyId: 'id-1' });
  });

  it('keeps one id while the answer is unknown, never puts the note text in the key, and reuses the id on Retry', async () => {
    const kept: string[] = [];
    const base = createPendingStore();
    const pending: PendingStore = {
      get: (key) => base.get(key),
      keep: (key, id) => { kept.push(key); base.keep(key, id); },
      settle: (key) => { base.settle(key); },
      settleAll: () => { base.settleAll(); },
      mark: () => base.mark(),
      settleBefore: (mark) => { base.settleBefore(mark); },
    };
    const setNote = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValueOnce(SAVED);
    renderNote({ later: makeLater(setNote), pending });
    typeNote('Delhi High Court, Court 32');
    fireEvent.click(screen.getByRole('button', { name: 'fake save note' }));
    await waitFor(() => expect(noteCaptured.results).toHaveLength(1));
    expect(noteCaptured.results[0]).toEqual({ ok: false, message: 'Could not reach the relay. Try again.', retry: true });
    expect(kept).toHaveLength(1);
    expect(kept[0]).not.toContain('Court');
    expect(kept[0]).not.toContain('Delhi');
    expect(kept[0]).toContain('advocate@example.com');
    // A fresh tap while the answer is unknown sends nothing.
    fireEvent.click(screen.getByRole('button', { name: 'fake save note' }));
    await waitFor(() => expect(noteCaptured.results).toHaveLength(2));
    expect(noteCaptured.results[1]).toEqual({ ok: false, message: PENDING_CHANGE_TEXT, retry: true });
    expect(setNote).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'fake retry note' }));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(2));
    expect(setNote.mock.calls[1]![0].idempotencyId).toBe(setNote.mock.calls[0]![0].idempotencyId);
    await waitFor(() => expect(noteCaptured.results[2]).toEqual({ ok: true }));
  });

  it('refuses a newline, a link and a text over 120 characters without sending anything', async () => {
    const setNote = vi.fn((_req: AdminSetNoteRequest) => Promise.resolve(SAVED));
    renderNote({ later: makeLater(setNote) });
    const bad = ['one line\ntwo lines', 'see https://example.com', 'x'.repeat(121)];
    const onSave = noteCaptured.props?.onSave;
    if (onSave === undefined) throw new Error('NoteField was not rendered');
    for (const text of bad) {
      expect(await onSave(text)).toEqual({
        ok: false, message: 'Plain text on one line, no links, at most 120 characters.', retry: false,
      });
    }
    // A retry of a refused text is refused the same way and sends nothing.
    const first = bad[0] ?? '';
    expect(await onSave(first, true)).toEqual({
      ok: false, message: 'Plain text on one line, no links, at most 120 characters.', retry: false,
    });
    expect(setNote).not.toHaveBeenCalled();
  });

  it('a 404 shows the page is not available and does not reload the page', async () => {
    const setNote = vi.fn(() => Promise.resolve({ ok: false as const, kind: 'gone' as const }));
    const { onChanged } = renderNote({ later: makeLater(setNote) });
    typeNote('Delhi High Court, Court 32');
    fireEvent.click(screen.getByRole('button', { name: 'fake save note' }));
    expect(await screen.findByText('This page is not available.')).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('shows the field with an empty note, and not at all without set-note on the client', () => {
    const later = makeLater(vi.fn());
    const first = renderNote({ row: ROW, later });
    expect(noteCaptured.props?.note).toBe('');
    first.view.unmount();
    const older: AdminLaterClient = {
      refusals: later.refusals, errors: later.errors, setOverride: later.setOverride, announce: later.announce,
    };
    const view = render(
      <AdvocateDrawer row={NOTED} client={{} as unknown as AdminClient} onClose={vi.fn()} onChanged={vi.fn()} newId={makeIds()} laterClient={older} />,
    );
    expect(view.queryByTestId('note-field')).toBeNull();
  });

  it('Retry after a settled note refusal sends nothing and asks for a Refresh', async () => {
    const setNote = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'refused' as const, status: 400, code: 'bad_request' })
      .mockResolvedValueOnce(SAVED);
    renderNote({ later: makeLater(setNote) });
    typeNote('Delhi High Court, Court 32');
    fireEvent.click(screen.getByRole('button', { name: 'fake save note' }));
    await waitFor(() => expect(noteCaptured.results).toHaveLength(1));
    expect(noteCaptured.results[0]).toEqual({
      ok: false, message: 'The relay did not accept these values. Check them and try again.', retry: false,
    });
    fireEvent.click(screen.getByRole('button', { name: 'fake retry note' }));
    await waitFor(() => expect(noteCaptured.results).toHaveLength(2));
    expect(noteCaptured.results[1]).toEqual({ ok: false, message: 'Refresh before trying again.', retry: false });
    expect(setNote).toHaveBeenCalledTimes(1);
  });

  it('a note answer lost after Refresh keeps no Retry', async () => {
    const pending = createPendingStore();
    const d = deferred<AdminCall<AdminSetNoteResponse>>();
    const setNote = vi.fn(() => d.promise);
    renderNote({ later: makeLater(setNote), pending });
    typeNote('Delhi High Court, Court 32');
    fireEvent.click(screen.getByRole('button', { name: 'fake save note' }));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(1));
    act(() => {
      pending.settleAll();
    });
    d.resolve({ ok: false, kind: 'network' });
    await waitFor(() => expect(noteCaptured.results).toHaveLength(1));
    expect(noteCaptured.results[0]).toEqual({
      ok: false, message: 'Could not reach the relay. Try again.', retry: false,
    });
  });

  it('lets go of its id only when the store still holds that id', async () => {
    const keptKeys: string[] = [];
    const base = createPendingStore();
    const pending: PendingStore = {
      get: (key) => base.get(key),
      keep: (key, id) => { keptKeys.push(key); base.keep(key, id); },
      settle: (key) => { base.settle(key); },
      settleAll: () => { base.settleAll(); },
      mark: () => base.mark(),
      settleBefore: (mark) => { base.settleBefore(mark); },
    };
    const first = deferred<AdminCall<AdminSetNoteResponse>>();
    const second = deferred<AdminCall<AdminSetNoteResponse>>();
    const setNote = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const later = makeLater(setNote);
    const newId = makeIds();
    const ui = (row: AdvocateRow | null) => (
      <AdvocateDrawer row={row} client={{} as unknown as AdminClient} onClose={vi.fn()} onChanged={vi.fn()}
        newId={newId} pending={pending} laterClient={later} />
    );
    const view = render(ui(NOTED));
    typeNote('Delhi High Court, Court 32');
    fireEvent.click(screen.getByRole('button', { name: 'fake save note' }));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(1));
    view.rerender(ui(null));
    act(() => { pending.settleAll(); }); // the page's Refresh
    view.rerender(ui(NOTED));
    typeNote('Delhi High Court, Court 32');
    fireEvent.click(screen.getByRole('button', { name: 'fake save note' }));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(2));
    await act(async () => { first.resolve(SAVED); await first.promise; });
    expect(keptKeys).toHaveLength(2);
    expect(base.get(keptKeys[0] ?? '')).toBe('id-2');
  });

  it('a late not available note answer never shows in the next advocate\'s drawer', async () => {
    const late = deferred<AdminCall<AdminSetNoteResponse>>();
    const setNote = vi.fn(() => late.promise);
    const later = makeLater(setNote);
    const OTHER: AdvocateRow = { ...NOTED, email: ['second', 'advocate'].join('-') + '@' + 'example.com' };
    const ui = (row: AdvocateRow) => (
      <AdvocateDrawer row={row} client={{} as unknown as AdminClient} onClose={vi.fn()} onChanged={vi.fn()}
        newId={makeIds()} laterClient={later} />
    );
    const view = render(ui(NOTED));
    typeNote('Delhi High Court, Court 32');
    fireEvent.click(screen.getByRole('button', { name: 'fake save note' }));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(1));
    view.rerender(ui(OTHER));
    await act(async () => { late.resolve({ ok: false, kind: 'gone' }); await late.promise; });
    expect(screen.queryByText('This page is not available.')).toBeNull();
  });
});

describe('an answer that comes after another advocate was opened', () => {
  const OTHER: AdvocateRow = { ...ROW, email: 'another advocate' };
  const askPreview = async (previewBonus: ReturnType<typeof vi.fn>): Promise<void> => {
    previewBonus.mockResolvedValue(preview());
    fireEvent.change(screen.getByLabelText(/amount/i), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => { expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled(); });
  };

  it('keeps a late give-extra answer out of the other drawer and frees its Confirm at once', async () => {
    const pending = createPendingStore();
    const { previewBonus, giveBonus, onChanged, rerender } = setup({ pending });
    const late = deferred<AdminCall<AdminGiveBonusResponse>>();
    giveBonus.mockReturnValue(late.promise);
    await askPreview(previewBonus);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    rerender(OTHER);
    await askPreview(previewBonus);
    await act(async () => { late.resolve(acted('applied', 5, 8)); await late.promise; });
    expect(screen.queryByText(/the limit with extra is now/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(pending.get(giveKey(ROW.email, 'drafts', 3))).toBeNull();
  });

  it('keeps the id of a late lost answer, and shows no failure in the other drawer', async () => {
    const pending = createPendingStore();
    const { previewBonus, giveBonus, rerender } = setup({ pending });
    const late = deferred<AdminCall<AdminGiveBonusResponse>>();
    giveBonus.mockReturnValue(late.promise);
    await askPreview(previewBonus);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    rerender(OTHER);
    await act(async () => { late.resolve({ ok: false, kind: 'network' }); await late.promise; });
    expect(screen.queryByText(/The connection failed/)).toBeNull();
    expect(pending.get(giveKey(ROW.email, 'drafts', 3))).toBe('id-1');
  });

  it('leaves the kept id of a newer change alone', async () => {
    const pending = createPendingStore();
    const { previewBonus, giveBonus, rerender } = setup({ pending });
    const first = deferred<AdminCall<AdminGiveBonusResponse>>();
    const second = deferred<AdminCall<AdminGiveBonusResponse>>();
    giveBonus.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await askPreview(previewBonus);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    rerender(null);
    pending.settleAll(); // the page's Refresh
    rerender(ROW);
    await askPreview(previewBonus);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(giveBonus).toHaveBeenCalledTimes(2);
    await act(async () => { first.resolve(acted('applied', 5, 8)); await first.promise; });
    expect(pending.get(giveKey(ROW.email, 'drafts', 3))).toBe('id-2');
  });

  it('keeps a late removal out of the other drawer', async () => {
    const { allowRemove, onChanged, rerender } = setup();
    const late = deferred<AdminCall<AdminAllowResponse>>();
    allowRemove.mockReturnValue(late.promise);
    fireEvent.change(screen.getByLabelText(/type .*email/i), { target: { value: ROW.email } });
    fireEvent.click(screen.getByRole('button', { name: /^Remove/ }));
    expect(allowRemove).toHaveBeenCalledTimes(1);
    rerender(OTHER);
    await act(async () => { late.resolve(allow('applied', true, false)); await late.promise; });
    expect(screen.queryByText(/^Removed /)).toBeNull();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});
