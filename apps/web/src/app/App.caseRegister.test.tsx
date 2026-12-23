// Wiring, steps 2 to 4, and C8: the register in the real App. The first test passes today and must go on passing.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { matterOf, paperFact } from '@arzi/core/caseFixtures';
import type { CaseRegisterDeps } from '../contractCaseRegister';
import { openCaseStore } from '../storage/caseStore';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, settle } from './appFakes';

const openStore = vi.fn(openCaseStore);
const deps: CaseRegisterDeps = { openStore };
const fetchImpl = vi.fn(async () => new Response('{}', { status: 503 })) as unknown as typeof fetch;
const show = async (caseRegister: CaseRegisterDeps | undefined) => {
  const fake = fakeStore([record({ id: 'd1', title: 'Invented petition' }, matterOf({ docTypeId: 'petition', facts: [paperFact('f1', 'The shop was sealed.')] }))]);
  let next = 0;
  // Spread as an object, so this file compiles before App names the prop (AppCaseRegisterProps).
  const extra: object = caseRegister === undefined ? {} : { caseRegister };
  render(<App auth={fakeAuth(sessionA).auth} relay={fakeRelay({ ok: true, data: meOk })} openStore={async () => fake.store} deviceIdFor={() => DEVICE}
    startSync={fakeStartSync().startSync} clientId="test-client-id" today={() => '2026-12-12'} now={() => NOW} newId={() => `new-${++next}`}
    approval={createApprovalStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} })}
    workspace={{ templates: [DEFAULT_TEMPLATE], relayBaseUrl: 'https://relay.example.com', getIdToken: () => sessionA.idToken, fetchImpl }} {...extra} />);
  const nav = await screen.findByRole('navigation', { name: 'Main' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Invented petition' }));
  const more = await screen.findByRole('button', { name: 'More' });
  await settle(20);
  if (more.getAttribute('aria-expanded') !== 'true') fireEvent.click(more);
  return fake;
};

beforeEach(() => { localStorage.clear(); openStore.mockClear(); window.history.replaceState(null, '', '/'); });
afterEach(() => { cleanup(); localStorage.clear(); });

describe('the case register in the app', () => {
  it('is nowhere while the switch is off', async () => {
    const { rows } = await show(undefined);
    expect(screen.queryByText(/case register|add to a case/i)).toBeNull();
    expect(rows.get('d1')?.body).not.toHaveProperty('caseRegister');
    expect(openStore).not.toHaveBeenCalled();
  });
  it('starts a case from a draft and offers its confirmed facts, none ticked', async () => {
    const { rows } = await show(deps);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to a case' }));
    fireEvent.change(await screen.findByLabelText('Name of the case'), { target: { value: 'Invented case' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start a new case' }));
    await waitFor(() => expect(rows.get('d1')?.body).toMatchObject({ caseRegister: { state: 'in' } }));
    expect(rows.get('d1')?.body).not.toHaveProperty('caseLink');
    const offer = await screen.findByRole('checkbox', { name: /The shop was sealed\./ }) as HTMLInputElement;
    expect(offer.checked).toBe(false);
  });
});
