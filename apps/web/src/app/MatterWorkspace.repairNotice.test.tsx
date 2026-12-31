// The s.138 cheque notice with its sender and addressee named and no address: Fix this in Brief opens the Parties step
// with the party sheet's Address box visible and its details fold open. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const parties = [
  { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'r1', role: 'respondent' as const, order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
];

const mount = () => {
  const body = { ...emptyMatter(), docTypeId: 'notice_ni_138', paperLayout: 2, parties } as unknown as Record<string, unknown>;
  const s = fakeStore([record({ id: 'd1', title: 'Invented notice', docType: 'notice_ni_138' }, body)]);
  render(<MatterWorkspace draftId="d1" store={s.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
    now={() => NOW} newId={() => 'id-1'} onRelayCall={() => undefined} onClose={() => undefined} />);
};
const tick = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('the section 138 notice repair lands on the Address box', () => {
  it('opens Brief on Parties with the address fold open and the Address box visible', async () => {
    mount();
    await tick(50);
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(50);
    const fix = screen.getAllByRole('button', { name: 'Fix this in Brief' })
      .find((button) => (button.closest('li')?.textContent ?? '').includes('sender address'));
    expect(fix).toBeDefined();
    fireEvent.click(fix!);
    await tick(50);
    expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Party register', level: 3 })).toBeVisible();
    const sheet = screen.getByRole('dialog');
    const fold = within(sheet).getByRole('button', { name: 'Address and other details' });
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    const address = within(sheet).getByLabelText('Address');
    expect(address).toBeVisible();
    expect(address.closest('[hidden]')).toBeNull();
  });
});
