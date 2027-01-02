// The AI models card on the admin page: read on mount, hidden when the relay has no models path (404, never
// signed out), the message and Try again on any other failure, and nothing shown from a late answer after the
// session has ended. All model names and numbers are invented.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminModelsResponse } from '@arzi/core/limits';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdminApp } from './AdminApp';

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const EMAIL = 'advocate@example.com';

const OVERVIEW: AdminOverviewResponse = {
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 3_000_000, ceiling: 20_000_000 },
    ik: { used: 1_500_000, ceiling: 20_000_000 },
    dictation: { used: 300, ceiling: 12_000 },
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [],
  advocates: [],
};
const ERRORS: AdminErrorsResponse = { days: [] };
const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

const MODELS: AdminModelsResponse = {
  month: '2030-01',
  source: 'settings_file',
  rows: [
    { fn: 'extract', task: 'extract', model: 'model-b', level: 'low', calls: 2, microUsd: 300,
      answeredModel: 'model-answered-a' },
    { fn: 'reading.summary', task: 'reading_summary', model: 'model-t', level: 'medium', calls: null, microUsd: null,
      answeredModel: null },
    { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: 'high', calls: 3, microUsd: 90,
      answeredModel: null },
  ],
  otherModels: [
    { fn: 'extract', model: 'model-old', calls: 1, microUsd: 50, answeredModel: null },
    { fn: 'ghost.fn', model: 'model-a', calls: 4, microUsd: 70, answeredModel: 'model-answered-b' },
  ],
};

const makeClient = (over: Partial<AdminClient> = {}): AdminClient => ({
  nonce: vi.fn(),
  overview: vi.fn(() => ok(OVERVIEW)),
  previewBonus: vi.fn(),
  giveBonus: vi.fn(),
  pause: vi.fn(),
  allowAdd: vi.fn(),
  allowRemove: vi.fn(),
  audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
  ...over,
});

const makeLater = (
  models?: () => Promise<AdminCall<AdminModelsResponse>>,
  errors: () => Promise<AdminCall<AdminErrorsResponse>> = () => ok(ERRORS),
): AdminLaterClient => ({
  refusals: vi.fn(() => ok({ email: EMAIL, days: [], override: {}, base: {}, overrideMaxFactor: 4, overrideAccountsMax: 25 })),
  errors: vi.fn(errors),
  setOverride: vi.fn(() => ok({ result: 'applied' as const, before: {}, after: {} })),
  announce: vi.fn(() => ok({ result: 'applied' as const, before: '', after: '' })),
  ...(models === undefined ? {} : { models }),
});

const card = (): HTMLElement | null => screen.queryByRole('region', { name: 'AI models' });

describe('AdminApp: AI models card', () => {
  it('reads the models on mount and shows the example answer: three rows, two others, the warning on the first', async () => {
    const models = vi.fn(() => ok(MODELS));
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(models)} />);
    const region = await screen.findByRole('region', { name: 'AI models' });
    const tables = within(region).getAllByRole('table');
    await waitFor(() => { expect(within(tables[0] as HTMLElement).getAllByRole('row')).toHaveLength(4); });
    expect(models).toHaveBeenCalledTimes(1);
    expect(within(region).getAllByRole('row', { name: /Find facts in papers/ })).toHaveLength(2);
    expect(within(region).getByText('The last answer came from model-answered-a, not from the version set here.'))
      .toBeTruthy();
  });

  it('shows no card on a 404 (an older relay) and keeps the admin signed in and the page working', async () => {
    const onSignOut = vi.fn();
    const models = vi.fn(() => Promise.resolve({ ok: false as const, kind: 'gone' as const }));
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={onSignOut} laterClient={makeLater(models)} />);
    await screen.findByRole('heading', { name: 'Arzi Admin' });
    await waitFor(() => { expect(models).toHaveBeenCalled(); });
    expect(card()).toBeNull();
    expect(onSignOut).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Arzi Admin' })).toBeTruthy();
  });

  it('shows the message and Try again on a 503, and Try again shows the card', async () => {
    const user = userEvent.setup();
    const models = vi.fn<() => Promise<AdminCall<AdminModelsResponse>>>()
      .mockResolvedValueOnce({ ok: false, kind: 'refused', status: 503, code: 'upstream_error' })
      .mockImplementation(() => ok(MODELS));
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(models)} />);
    const region = await screen.findByRole('region', { name: 'AI models' });
    await waitFor(() => { expect(within(region).getByText('The AI models could not be read.')).toBeTruthy(); });
    await user.click(within(region).getByRole('button', { name: 'Try again' }));
    await waitFor(() => { expect(within(region).getAllByRole('table')[0]).toBeTruthy(); });
    expect(models).toHaveBeenCalledTimes(2);
    expect(within(region).queryByText('The AI models could not be read.')).toBeNull();
  });

  it('shows the same message on a network failure while the rest of the page works', async () => {
    const models = vi.fn((): Promise<AdminCall<AdminModelsResponse>> =>
      Promise.resolve({ ok: false, kind: 'network' }));
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(models)} />);
    const region = await screen.findByRole('region', { name: 'AI models' });
    await waitFor(() => { expect(within(region).getByText('The AI models could not be read.')).toBeTruthy(); });
    expect(within(region).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Arzi Admin' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
  });

  it('shows nothing from a late models answer once the page has gone (signed out)', async () => {
    let release: (value: AdminCall<AdminModelsResponse>) => void = () => undefined;
    const pending = new Promise<AdminCall<AdminModelsResponse>>((resolve) => { release = resolve; });
    const models = vi.fn(() => pending);
    const gone: Promise<AdminCall<AdminErrorsResponse>> = Promise.resolve({ ok: false, kind: 'gone' });
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(models, () => gone)} />);
    await screen.findByText('This page is not available.');
    release({ ok: true, value: MODELS });
    await waitFor(() => { expect(card()).toBeNull(); });
    expect(screen.getByText('This page is not available.')).toBeTruthy();
  });

  it('Refresh reads the models again', async () => {
    const user = userEvent.setup();
    const models = vi.fn(() => ok(MODELS));
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater(models)} />);
    await screen.findByRole('region', { name: 'AI models' });
    await waitFor(() => { expect(models).toHaveBeenCalledTimes(1); });
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => { expect(models).toHaveBeenCalledTimes(2); });
  });
});
