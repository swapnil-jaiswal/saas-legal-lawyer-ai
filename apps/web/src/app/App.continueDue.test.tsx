// The Due page and the Continue card: the card names the most recently edited draft and says no date (phone round,
// item 9); the draft's row says its dates once. Runs the real App; only the store, Drive, sign-in and the clock
// are fakes (appFakes.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { dateInWords } from '@arzi/core/dateWords';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const approvals = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const renderApp = (fake: ReturnType<typeof fakeStore>) => {
  const sync = fakeStartSync();
  return render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvals()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: fakeFetch,
      }}
    />,
  );
};

const sectionOf = (name: string): HTMLElement => {
  const heading = screen.getByRole('heading', { name });
  const section = heading.closest('section');
  if (section === null) throw new Error(`no section around ${name}`);
  return section;
};

let scrollTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  scrollTo.mockRestore();
  localStorage.clear();
});

// Phone round, item 9 (changed on purpose): the card says no date. The draft's own row under Due says its dates once,
// on one date line, so that row is never left out of Later.
describe('Due: the Continue card says no date; the draft\'s row says it once', () => {
  it('shows no date line on the card and keeps that draft under Later with its one date line', async () => {
    const fake = fakeStore([
      record({ id: 'old', title: 'Invented older writ', dueDate: '2026-12-25', updatedAt: '2026-12-01T10:00:00.000Z' }),
      record({ id: 'new', title: 'Invented newest writ', dueDate: '2026-12-26', updatedAt: '2026-12-02T10:00:00.000Z' }),
    ]);
    renderApp(fake);
    const card = (await screen.findByRole('button', { name: 'Continue: Invented newest writ' })).closest('.continue-card');
    if (!(card instanceof HTMLElement)) throw new Error('no continue card');
    expect(card.querySelector('.continue-card__event')).toBeNull();
    expect(card.textContent).not.toMatch(/December/);
    const later = (await screen.findByRole('heading', { name: 'Later' })) && sectionOf('Later');
    expect(within(later).getByRole('button', { name: 'Invented older writ' })).toBeInTheDocument();
    const row = within(later).getByRole('button', { name: 'Invented newest writ' }).closest('li');
    expect(row?.querySelector('.due-row__date')?.textContent)
      .toBe(`Work due ${dateInWords('2026-12-26', 'en') ?? ''} · in 14 days`);
    // The date is said once on the whole Due page.
    const due = sectionOf('Due');
    expect(due.textContent?.split(dateInWords('2026-12-26', 'en') ?? '').length).toBe(2);
  });

  it('keeps Urgent on the card, and the hearing on its own line in the row', async () => {
    const fake = fakeStore([
      record({ id: 'old', title: 'Invented older writ', dueDate: '2026-12-25', updatedAt: '2026-12-01T10:00:00.000Z' }),
      record({
        id: 'new',
        title: 'Invented urgent writ',
        dueDate: '2026-12-26',
        nextDate: '2026-12-27',
        urgent: true,
        updatedAt: '2026-12-02T10:00:00.000Z',
      }),
    ]);
    renderApp(fake);
    const card = (await screen.findByRole('button', { name: 'Continue: Invented urgent writ' })).closest('.continue-card');
    if (!(card instanceof HTMLElement)) throw new Error('no continue card');
    expect(card.querySelectorAll('.continue-card__event')).toHaveLength(0);
    expect(within(card).getByText('Urgent')).toHaveClass('badge', 'badge--danger');
    const later = sectionOf('Later');
    const row = within(later).getByRole('button', { name: 'Invented urgent writ' }).closest('li');
    expect(row?.querySelector('.due-row__date')?.textContent)
      .toBe(`Work due ${dateInWords('2026-12-26', 'en') ?? ''} · in 14 days`);
    expect(row?.querySelector('.due-row__hearing')?.textContent)
      .toBe(`Next court date: ${dateInWords('2026-12-27', 'en') ?? ''}`);
    expect(within(later).getByRole('button', { name: 'Invented older writ' })).toBeInTheDocument();
  });

  it('says no Urgent on the card when the draft is not marked', async () => {
    const fake = fakeStore([
      record({ id: 'new', title: 'Invented writ', dueDate: '2026-12-28', nextDate: '2026-12-27', updatedAt: '2026-12-02T10:00:00.000Z' }),
    ]);
    renderApp(fake);
    const card = (await screen.findByRole('button', { name: 'Continue: Invented writ' })).closest('.continue-card');
    if (!(card instanceof HTMLElement)) throw new Error('no continue card');
    expect(card.querySelectorAll('.continue-card__event')).toHaveLength(0);
    expect(within(card).queryByText('Urgent')).not.toBeInTheDocument();
  });

  it('keeps the last draft under its group when it has no date, and the card shows no date line', async () => {
    const fake = fakeStore([
      record({ id: 'old', title: 'Invented older writ', dueDate: '2026-12-25', updatedAt: '2026-12-01T10:00:00.000Z' }),
      record({ id: 'new', title: 'Invented undated writ', dueDate: null, updatedAt: '2026-12-02T10:00:00.000Z' }),
    ]);
    renderApp(fake);
    const card = (await screen.findByRole('button', { name: 'Continue: Invented undated writ' })).closest('.continue-card');
    expect(card?.querySelector('.continue-card__event') ?? null).toBeNull();
    expect(await screen.findByRole('button', { name: 'Invented undated writ' })).toBeInTheDocument();
    expect(within(sectionOf('Later')).getByRole('button', { name: 'Invented older writ' })).toBeInTheDocument();
  });
});
