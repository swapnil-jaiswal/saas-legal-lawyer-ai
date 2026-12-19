// The Due page wires the Continue card to the most recently edited draft's dates: the card says that draft's next event
// and Later does not show the same draft a second time. Runs the real App; only the store, Drive, sign-in and the clock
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

describe('Due: the Continue card carries the last draft\'s date', () => {
  it('shows the date line on the card and does not repeat that draft under Later', async () => {
    const fake = fakeStore([
      record({ id: 'old', title: 'Invented older writ', dueDate: '2026-12-25', updatedAt: '2026-12-01T10:00:00.000Z' }),
      record({ id: 'new', title: 'Invented newest writ', dueDate: '2026-12-26', updatedAt: '2026-12-02T10:00:00.000Z' }),
    ]);
    renderApp(fake);
    const card = (await screen.findByRole('button', { name: 'Continue: Invented newest writ' })).closest('.continue-card');
    if (!(card instanceof HTMLElement)) throw new Error('no continue card');
    const line = card.querySelector('.continue-card__event');
    expect(line).not.toBeNull();
    expect(line).toHaveTextContent(`${dateInWords('2026-12-26', 'en') ?? ''} · Due`);
    const later = (await screen.findByRole('heading', { name: 'Later' })) && sectionOf('Later');
    expect(within(later).getByRole('button', { name: 'Invented older writ' })).toBeInTheDocument();
    expect(within(later).queryByRole('button', { name: 'Invented newest writ' })).not.toBeInTheDocument();
  });

  it('shows both labelled dates, earliest first, and Urgent on the card when the Later row is left out', async () => {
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
    const lines = [...card.querySelectorAll('.continue-card__event')].map((line) => line.textContent);
    expect(lines).toEqual([
      `${dateInWords('2026-12-26', 'en') ?? ''} · Due`,
      `${dateInWords('2026-12-27', 'en') ?? ''} · Next hearing`,
    ]);
    expect(within(card).getByText('Urgent')).toHaveClass('badge', 'badge--danger');
    const later = sectionOf('Later');
    expect(within(later).queryByRole('button', { name: 'Invented urgent writ' })).not.toBeInTheDocument();
    expect(within(later).getByRole('button', { name: 'Invented older writ' })).toBeInTheDocument();
  });

  it('puts the hearing first on the card when it comes before the due day, and no Urgent when not marked', async () => {
    const fake = fakeStore([
      record({ id: 'new', title: 'Invented writ', dueDate: '2026-12-28', nextDate: '2026-12-27', updatedAt: '2026-12-02T10:00:00.000Z' }),
    ]);
    renderApp(fake);
    const card = (await screen.findByRole('button', { name: 'Continue: Invented writ' })).closest('.continue-card');
    if (!(card instanceof HTMLElement)) throw new Error('no continue card');
    const lines = [...card.querySelectorAll('.continue-card__event')].map((line) => line.textContent);
    expect(lines).toEqual([
      `${dateInWords('2026-12-27', 'en') ?? ''} · Next hearing`,
      `${dateInWords('2026-12-28', 'en') ?? ''} · Due`,
    ]);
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
