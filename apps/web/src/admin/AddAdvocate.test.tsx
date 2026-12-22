// W3: Add advocate. A change carries one idempotency id for its whole retry life: network failure or a 503 after the
// write keeps the id so Retry repeats only the KV step; a definite refusal (409, 429, 400) starts fresh.
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AdminAllowResponse } from '@arzi/core/apiAdmin';
import type { AdminCall, AdminClient } from '../contractAdmin';
import { createPendingStore, PENDING_CHANGE_TEXT, RETRY_GONE_TEXT } from './adminPending';
import { AddAdvocate, AdminReloadContext } from './AddAdvocate';

const applied: AdminCall<AdminAllowResponse> = { ok: true, value: { result: 'applied', before: false, after: true } };

const makeClient = () => {
  const fn = vi.fn();
  const client = { allowAdd: fn } as unknown as AdminClient;
  return { client, allowAdd: fn };
};

const makeIds = () => {
  let n = 0;
  return vi.fn(() => `id-${++n}`);
};

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

describe('AddAdvocate', () => {
  it('opens a small form, sends the email lowercased with an id, and asks the page to refresh', async () => {
    const { client, allowAdd } = makeClient();
    allowAdd.mockResolvedValue(applied);
    const onAdded = vi.fn();
    render(<AddAdvocate client={client} onAdded={onAdded} newId={makeIds()} />);

    expect(screen.queryByLabelText('Email')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ('  New.Advocate' + '@' + 'Example.com ') } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(allowAdd).toHaveBeenCalledTimes(1));
    expect(allowAdd).toHaveBeenCalledWith({ email: ('new.advocate' + '@' + 'example.com'), idempotencyId: 'id-1' });
    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('status')).toHaveTextContent(('Added new.advocate' + '@' + 'example.com.'));
    expect(screen.getByLabelText('Email')).toHaveValue('');
  });

  it('refuses a value that is not an email without calling the relay', async () => {
    const { client, allowAdd } = makeClient();
    render(<AddAdvocate client={client} onAdded={() => undefined} newId={makeIds()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'not an email' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(allowAdd).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter an email address such as advocate@example.com.');
  });

  it('sends one request however fast Add is clicked', async () => {
    const { client, allowAdd } = makeClient();
    const d = deferred<AdminCall<AdminAllowResponse>>();
    allowAdd.mockReturnValue(d.promise);
    render(<AddAdvocate client={client} onAdded={() => undefined} newId={makeIds()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'advocate@example.com' } });
    const add = screen.getByRole('button', { name: 'Add' });
    fireEvent.click(add);
    fireEvent.click(add);
    expect(allowAdd).toHaveBeenCalledTimes(1);
    d.resolve(applied);
    await screen.findByRole('status');
  });

  it('keeps the same id for Retry after a network failure and a 503', async () => {
    const { client, allowAdd } = makeClient();
    allowAdd
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce({ ok: false, kind: 'refused', status: 503, code: 'upstream_unavailable' })
      .mockResolvedValueOnce(applied);
    const onAdded = vi.fn();
    render(<AddAdvocate client={client} onAdded={onAdded} newId={makeIds()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'advocate@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Retry is safe');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(allowAdd).toHaveBeenCalledTimes(2));
    expect(allowAdd).toHaveBeenLastCalledWith({ email: 'advocate@example.com', idempotencyId: 'id-1' });
    // The 503 after the write is still the same change: same id again.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1));
    expect(allowAdd).toHaveBeenLastCalledWith({ email: 'advocate@example.com', idempotencyId: 'id-1' });
  });

  it('uses a new id after a definite refusal and after the email changes', async () => {
    const { client, allowAdd } = makeClient();
    allowAdd
      .mockResolvedValueOnce({ ok: false, kind: 'refused', status: 429, code: 'rate_limited' })
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce(applied);
    render(<AddAdvocate client={client} onAdded={() => undefined} newId={makeIds()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ('first' + '@' + 'example.com') } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many changes');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ('second' + '@' + 'example.com') } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(allowAdd).toHaveBeenCalledTimes(2));
    expect(allowAdd).toHaveBeenLastCalledWith({ email: ('second' + '@' + 'example.com'), idempotencyId: 'id-2' });

    await screen.findByRole('button', { name: 'Retry' });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ('third' + '@' + 'example.com') } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(allowAdd).toHaveBeenCalledTimes(3));
    expect(allowAdd).toHaveBeenLastCalledWith({ email: ('third' + '@' + 'example.com'), idempotencyId: 'id-3' });
  });

  it('says another change is still finishing when the relay answers 409 busy, and offers no Retry', async () => {
    const { client, allowAdd } = makeClient();
    allowAdd.mockResolvedValue({
      ok: false, kind: 'refused', status: 409, code: 'busy',
    } as unknown as AdminCall<AdminAllowResponse>);
    render(<AddAdvocate client={client} onAdded={() => undefined} newId={makeIds()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'advocate@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Another change for this advocate is still finishing. Try again in a minute.',
    );
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('says when the page is no longer available and offers no Retry', async () => {
    const { client, allowAdd } = makeClient();
    allowAdd.mockResolvedValue({ ok: false, kind: 'gone' });
    render(<AddAdvocate client={client} onAdded={() => undefined} newId={makeIds()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'advocate@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This page is not available.');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  // Decision (SF3, SOLC PR 46): an allow-add whose answer was lost keeps its id in the admin app's memory across a
  // remount of the form for the same email; the page asks for Refresh instead of minting a new id.
  it('keeps a lost allow-add id across a remount and asks for Refresh before a new id', async () => {
    const pending = createPendingStore();
    const { client, allowAdd } = makeClient();
    allowAdd
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce(applied);
    const newId = makeIds();
    const first = render(
      <AddAdvocate client={client} onAdded={() => undefined} newId={newId} pending={pending} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'advocate@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry is safe');
    expect(newId).toHaveBeenCalledTimes(1);
    first.unmount();

    render(<AddAdvocate client={client} onAdded={() => undefined} newId={newId} pending={pending} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: '  ADVOCATE@example.com ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(PENDING_CHANGE_TEXT);
    expect(allowAdd).toHaveBeenCalledTimes(1);
    expect(newId).toHaveBeenCalledTimes(1);

    act(() => {
      pending.settleAll();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(allowAdd).toHaveBeenCalledTimes(2));
    expect(allowAdd).toHaveBeenLastCalledWith({ email: 'advocate@example.com', idempotencyId: 'id-2' });
  });

  // Item 3: Refresh drops the kept ids; the form's own ref must be dropped too, so a later add is a new change.
  it('drops its kept id after a Refresh so the same email is added again with a new id', async () => {
    const pending = createPendingStore();
    const { client, allowAdd } = makeClient();
    allowAdd
      .mockResolvedValueOnce({ ok: false, kind: 'network' })
      .mockResolvedValueOnce(applied);
    const newId = makeIds();
    render(<AddAdvocate client={client} onAdded={() => undefined} newId={newId} pending={pending} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'advocate@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry is safe');
    expect(newId).toHaveBeenCalledTimes(1);

    act(() => {
      pending.settleAll();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(allowAdd).toHaveBeenCalledTimes(2));
    expect(allowAdd).toHaveBeenLastCalledWith({ email: 'advocate@example.com', idempotencyId: 'id-2' });
    expect(newId).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole('status')).toHaveTextContent('Added advocate@example.com.');
  });

  it('clears its failure box after a Refresh (reloadKey changes)', async () => {
    const pending = createPendingStore();
    const { client, allowAdd } = makeClient();
    allowAdd.mockResolvedValueOnce({ ok: false, kind: 'network' });
    const view = (reloadKey: number) => (
      <AdminReloadContext.Provider value={reloadKey}>
        <AddAdvocate client={client} onAdded={() => undefined} newId={makeIds()} pending={pending} />
      </AdminReloadContext.Provider>
    );
    const { rerender } = render(view(0));
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'advocate@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry');
    rerender(view(1));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('a Retry without a kept id says to Refresh and sends nothing', async () => {
    const pending = createPendingStore();
    const { client, allowAdd } = makeClient();
    allowAdd.mockResolvedValueOnce({ ok: false, kind: 'network' });
    render(<AddAdvocate client={client} onAdded={() => undefined} newId={makeIds()} pending={pending} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'advocate@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Retry');
    act(() => {
      pending.settleAll();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(RETRY_GONE_TEXT));
    expect(allowAdd).toHaveBeenCalledTimes(1);
  });

  // Bug 56: text typed while a save runs is never wiped when that save settles.
  it('keeps an email typed while the add is still running when the answer arrives', async () => {
    const { client, allowAdd } = makeClient();
    const d = deferred<AdminCall<AdminAllowResponse>>();
    allowAdd.mockReturnValue(d.promise);
    render(<AddAdvocate client={client} onAdded={() => undefined} newId={makeIds()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add advocate' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ('first' + '@' + 'example.com') } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ('second' + '@' + 'example.com') } });
    act(() => {
      d.resolve(applied);
    });
    expect(await screen.findByRole('status')).toHaveTextContent(('Added first' + '@' + 'example.com.'));
    expect(screen.getByLabelText('Email')).toHaveValue(('second' + '@' + 'example.com'));
  });
});
