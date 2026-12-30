// The court and bench chosen when the draft was made (its court template) stand in the Court and counsel fields from
// the moment the draft opens. Invented names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const mount = (body: Record<string, unknown>) => {
  const s = fakeStore([record({ id: 'd1', title: 'Invented draft', docType: 'petition' }, body)]);
  render(
    <MatterWorkspace
      draftId="d1"
      store={s.store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
    />,
  );
  return s;
};

const waitForState = async (ready: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 100 && !ready(); attempt += 1) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  }
  if (!ready()) throw new Error('the workspace did not reach the expected state: ' + document.body.textContent?.slice(0, 300));
};

beforeEach(() => window.localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Court and counsel shows the court and bench chosen when the draft was made', () => {
  it('shows the Lucknow Bench court and bench on an old draft with empty fields', async () => {
    mount({ ...emptyMatter() });
    await waitForState(() => screen.queryByLabelText('Bare facts') !== null);
    expect(screen.getAllByText('Court: Allahabad High Court').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bench: Lucknow Bench').length).toBeGreaterThan(0);
  });

  it('shows the Delhi court and no bench for a Delhi draft', async () => {
    mount({ ...emptyMatter(), templateId: 'delhi-hc' });
    await waitForState(() => screen.queryByLabelText('Bare facts') !== null);
    expect(screen.getAllByText('Court: Delhi High Court').length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/^Bench: /).length).toBe(0);
  });

  it('never overwrites the court the advocate typed', async () => {
    mount({ ...emptyMatter(), caseDetails: { court: 'Invented Forum' } });
    await waitForState(() => screen.queryByLabelText('Bare facts') !== null);
    expect(screen.getAllByText('Court: Invented Forum').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('Court: Allahabad High Court').length).toBe(0);
  });

  it('writes no court or bench into an old draft that is opened and edited', async () => {
    const opened = mount({ ...emptyMatter() });
    await waitForState(() => screen.queryByLabelText('Bare facts') !== null);
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented old words.' } });
    for (let attempt = 0; attempt < 40 && !opened.store.replaceIf.mock.calls.length; attempt += 1) {
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
    }
    expect(opened.store.replaceIf).toHaveBeenCalled();
    const body = opened.rows.get('d1')?.body as Record<string, unknown>;
    expect(body.bareFacts).toBe('Invented old words.');
    expect(body).not.toHaveProperty('caseDetails');
  });
});
