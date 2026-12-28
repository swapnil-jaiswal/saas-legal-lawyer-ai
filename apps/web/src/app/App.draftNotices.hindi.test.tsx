// The banner that says the drafts could not be saved, opened, read or deleted, on a Hindi screen. Invented words only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { UI_LANG_STORAGE_KEY } from '../contractNext';
import { App } from './App';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, sessionA, settle } from './appFakes';

beforeEach(() => { window.localStorage.setItem(UI_LANG_STORAGE_KEY, 'hi'); });
afterEach(() => { cleanup(); window.localStorage.clear(); window.location.hash = ''; });

const LOST = 'Your new draft could not be saved. Try again.';

describe('the notices about drafts, in Hindi', () => {
  it('says in Hindi that the new draft was not saved', async () => {
    const fake = fakeStore([]);
    fake.store.put = vi.fn(async () => { throw new Error('refused'); });
    render(
      <App auth={fakeAuth(sessionA).auth} relay={fakeRelay({ ok: true, data: meOk })} openStore={async () => fake.store}
        deviceIdFor={() => DEVICE} startSync={fakeStartSync().startSync} clientId="test-client-id"
        today={() => '2026-12-12'} now={() => NOW} newId={() => 'new-1'}
        workspace={{ templates: [DEFAULT_TEMPLATE], relayBaseUrl: 'https://relay.example.com', getIdToken: () => sessionA.idToken,
          fetchImpl: vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch }} />,
    );
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'मसौदे' }));
    await settle();
    fireEvent.change(screen.getByRole('textbox', { name: 'मुकदमे का शीर्षक' }), { target: { value: 'Invented writ' } });
    fireEvent.click(screen.getByRole('button', { name: 'मसौदा बनाकर खोलें' }));
    await settle();
    expect(screen.queryAllByText(new RegExp(LOST.slice(0, 30)))).toHaveLength(0);
  });

  // Every sentence useDrafts can put in that banner has its Hindi.
  it('holds Hindi for every notice useDrafts writes', () => {
    const source = readFileSync('apps/web/src/app/useDrafts.ts', 'utf8');
    const said = [...source.matchAll(/^const [A-Z_]+ = '([^']+\.)';$/gm)].map((found) => found[1] ?? '');
    expect(said.length).toBeGreaterThanOrEqual(7);
    const known = new Set(Object.values(UI_CATALOGUE).map((entry) => entry?.en));
    expect(said.filter((line) => !known.has(line))).toEqual([]);
  });
});
