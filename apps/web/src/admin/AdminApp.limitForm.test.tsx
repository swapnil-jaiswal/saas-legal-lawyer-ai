// The real "Change limit" form inside the page (AdminApp.limits.test.tsx uses a stand-in): what is typed for one card
// never reaches another, and a change is shown, confirmed and sent once.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin';
import type { AdminSetLimitRequest, AdminSetLimitResponse, SharedLimitInfo } from '@arzi/core/apiAdminLimits';
import type { AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdminApp } from './AdminApp';

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;

const info = (over: Partial<SharedLimitInfo>): SharedLimitInfo => ({
  default: 20_000_000, stored: null, min: 0, max: 100_000_000, ownerAmount: null, microUsdPerRupee: null, perAccount: null, ...over,
});

const overview = (draftingCeiling: number): AdminOverviewResponse => ({
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 0, ceiling: draftingCeiling, limit: info({ stored: draftingCeiling === 20_000_000 ? null : draftingCeiling }) },
    ik: { used: 0, ceiling: 3_000_000, limit: info({ default: 3_000_000, max: 12_000_000, ownerAmount: 3_000_000, perAccount: 1_000_000 }) },
    dictation: { used: 0, ceiling: 1200, limit: info({ default: 1200, min: 1, max: 4800, perAccount: 600 }) },
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [],
  advocates: [],
});

const setup = () => {
  let ceiling = 20_000_000;
  const setLimit = vi.fn((req: AdminSetLimitRequest) => {
    ceiling = req.value ?? 20_000_000;
    const value: AdminSetLimitResponse = {
      result: 'applied', before: { value: 20_000_000, stored: false }, after: { value: ceiling, stored: true },
    };
    return Promise.resolve({ ok: true as const, value });
  });
  const client: AdminClient = {
    nonce: vi.fn(), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(), allowAdd: vi.fn(), allowRemove: vi.fn(),
    overview: vi.fn(() => Promise.resolve({ ok: true as const, value: overview(ceiling) })),
    audit: vi.fn(() => Promise.resolve({ ok: true as const, value: { rows: [], next: null } })),
    signOut: vi.fn(() => Promise.resolve()),
  };
  const laterClient: AdminLaterClient = {
    refusals: vi.fn(), setOverride: vi.fn(), announce: vi.fn(), setLimit,
    errors: vi.fn(() => Promise.resolve({ ok: true as const, value: { days: [] } })),
  };
  render(<AdminApp client={client} laterClient={laterClient} now={NOW_FN} onSignOut={vi.fn()} />);
  return { setLimit };
};

const openForm = async (card: string): Promise<void> => {
  const meter = await screen.findByTestId(`meter-${card}`);
  fireEvent.click(within(meter).getByRole('button', { name: 'Change limit' }));
};

const field = (): HTMLInputElement => screen.getByRole('textbox', { name: /^New limit in/ });

describe('the real form on the admin page', () => {
  it('an amount and an open confirmation for one card do not carry over to another card', async () => {
    const { setLimit } = setup();
    await openForm('drafting');
    fireEvent.change(field(), { target: { value: '5' } });
    fireEvent.click(within(field().closest('.lim-form') as HTMLElement).getByRole('button', { name: 'Change limit' }));
    expect(screen.getByRole('dialog', { name: 'Confirm Drafting limit' })).toBeInTheDocument();
    await openForm('ik');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(field().value).toBe('');
    expect(screen.getByRole('heading', { name: 'Indian Kanoon limit for everyone together, per month' })).toBeInTheDocument();
    expect(setLimit).not.toHaveBeenCalled();
  });

  it('a confirmed change is sent once, the card shows it, and the form stays open and says so', async () => {
    const { setLimit } = setup();
    await openForm('drafting');
    fireEvent.change(field(), { target: { value: '35.50' } });
    fireEvent.click(within(field().closest('.lim-form') as HTMLElement).getByRole('button', { name: 'Change limit' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Change the Drafting limit from $20.00 to $35.50?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Change limit' }));
    expect(await screen.findByText('Limit changed.')).toBeInTheDocument();
    expect(await screen.findByText('$0.00 of $35.50 this month')).toBeInTheDocument();
    expect(setLimit).toHaveBeenCalledTimes(1);
    expect(setLimit.mock.calls[0]?.[0]).toMatchObject({ limit: 'drafting', value: 35_500_000 });
  });
});
