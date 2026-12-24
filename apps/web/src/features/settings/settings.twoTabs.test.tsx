// Settings kept in this browser follow a change made in another tab; a later save here keeps it.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFECT_SETTINGS_KIND, DEFECT_SETTINGS_STORAGE_KEY, DEFECT_SETTINGS_VERSION } from '@arzi/core/defectSettings';
import { PAGE_SETS_STORAGE_KEY } from '../../contractPages';
import { ANNEXURE_RULES_KIND, ANNEXURE_RULES_STORAGE_KEY, ANNEXURE_RULES_VERSION, defaultAnnexureRuleSettings } from '@arzi/core/annexureRuleFormat';
import { useAnnexureRuleLibrary } from '../../app/useAnnexureWarnings';
import { resetDefectSettingsCache, useDefectSettings } from '../../lib/defectSettingsStore';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from '../../app/App';
import { createApprovalStore } from '../../app/approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from '../../app/appFakes';

beforeEach(() => {
  window.localStorage.clear();
  resetDefectSettingsCache();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetDefectSettingsCache();
});

describe('settings changed in another tab', () => {
  it('the defect checks follow the other tab', () => {
    const hook = renderHook(() => useDefectSettings());
    expect(hook.result.current.disabledBuiltIn).toEqual([]);

    window.localStorage.setItem(DEFECT_SETTINGS_STORAGE_KEY, JSON.stringify({
      kind: DEFECT_SETTINGS_KIND, version: DEFECT_SETTINGS_VERSION,
      own: [], disabledBuiltIn: ['built-in-1'],
    }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: DEFECT_SETTINGS_STORAGE_KEY }));
    });

    expect(hook.result.current.disabledBuiltIn).toEqual(['built-in-1']);
  });

  it('the annexure rules follow the other tab', () => {
    const settings = defaultAnnexureRuleSettings().map((one) => (
      one.id === 'number_duplicate' ? { ...one, enabled: false } : one
    ));
    const hook = renderHook(() => useAnnexureRuleLibrary('court-1', 'Invented Court', {
      newId: () => 'set-new', now: () => NOW,
    }));
    expect(hook.result.current.settings.find((one) => one.id === 'number_duplicate')?.enabled).toBe(true);

    window.localStorage.setItem(ANNEXURE_RULES_STORAGE_KEY, JSON.stringify({
      kind: ANNEXURE_RULES_KIND, version: ANNEXURE_RULES_VERSION,
      sets: [{ id: 'set-a', name: 'Invented Rules', settings, updatedAt: NOW }],
      defaults: { 'court-1': 'set-a' },
    }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: ANNEXURE_RULES_STORAGE_KEY }));
    });

    expect(hook.result.current.settings.find((one) => one.id === 'number_duplicate')?.enabled).toBe(false);
  });

  it('the page sets on the Settings screen follow the other tab', async () => {
    const library = (name: string) => JSON.stringify({
      kind: 'arzi-page-sets', version: 1, defaults: {},
      sets: [{ id: 'set-a', name, values: {}, updatedAt: NOW }],
    });
    window.localStorage.setItem(PAGE_SETS_STORAGE_KEY, library('Invented First Bench'));
    const allowed = new Map<string, string>();
    const approval = createApprovalStore({
      getItem: (key: string) => allowed.get(key) ?? null,
      setItem: (key: string, value: string) => void allowed.set(key, value),
      removeItem: (key: string) => void allowed.delete(key),
    });
    const fake = fakeStore([record({ id: 'd1', title: 'Invented plea' }, {})]);
    const sync = fakeStartSync();
    const fakeFetch = (async () => new Response(JSON.stringify({
      error: { code: 'internal', message: 'invented failure', retryable: false },
    }), { status: 500, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
    const auth = fakeAuth(sessionA).auth;
    render(
      <App auth={auth} relay={fakeRelay({ ok: true, data: meOk })}
        openStore={async () => fake.store} deviceIdFor={() => DEVICE} startSync={sync.startSync}
        clientId="test-client-id" today={() => '2026-12-12'} now={() => NOW} newId={() => 'new-1'}
        approval={approval}
        workspace={{ templates: [DEFAULT_TEMPLATE], relayBaseUrl: 'https://relay.example.com',
          getIdToken: () => sessionA.idToken, fetchImpl: fakeFetch }} />,
    );
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Settings' }));
    expect(await screen.findByRole('heading', { name: 'Invented First Bench' })).toBeInTheDocument();

    window.localStorage.setItem(PAGE_SETS_STORAGE_KEY, library('Invented Second Bench'));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: PAGE_SETS_STORAGE_KEY }));
    });

    expect(await screen.findByRole('heading', { name: 'Invented Second Bench' })).toBeInTheDocument();
  }, 30_000);
});
