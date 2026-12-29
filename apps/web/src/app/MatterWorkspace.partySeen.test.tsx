// A name the register stood at when the parties sheet was opened earlier is handed to a landed draft as well as to
// the typed text, so a draft that says it is held. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import type { DraftingOptions } from './useDrafting';

vi.setConfig({ testTimeout: 20000 });
afterEach(cleanup);

const optionsNow = vi.hoisted(() => ({ current: null as null | DraftingOptions }));
vi.mock('./useDrafting', async (importOriginal) => {
  const real = await importOriginal<typeof import('./useDrafting')>();
  return {
    ...real,
    useDrafting: (o: DraftingOptions) => {
      optionsNow.current = o;
      return real.useDrafting(o);
    },
  };
});

const party = (name: string): Party => ({ id: 'a', role: 'petitioner', order: 1, name, aliases: [], description: '' });
const settle = async (ms = 1400) => { await act(async () => { await new Promise((done) => setTimeout(done, ms)); }); };
const renameInSheet = async (name: string) => {
  fireEvent.click(document.getElementById('party-edit-a')!);
  const sheet = screen.getByRole('dialog');
  fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), { target: { value: name } });
  fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
  await settle();
};

describe('names from an earlier sheet opening', () => {
  it('are handed to the drafting hook as the register the draft opens with', async () => {
    const body = { ...emptyMatter(), parties: [party('Ilvar')] } as unknown as Record<string, unknown>;
    const fake = fakeStore([record({ id: 'd1', title: 'Invented' }, body)]);
    render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
      newId={() => 'id-new' } onRelayCall={() => undefined} onClose={() => undefined} />);
    await settle(100);
    await renameInSheet('Brin');
    await renameInSheet('Cora');
    const names = (optionsNow.current?.openedParties ?? []).map((one) => one.name);
    expect(names).toContain('Brin');
    expect(names).toContain('Ilvar');
    const stored = ((fake.rows.get('d1') as DraftRecord).body as unknown as MatterBodyV1);
    expect(stored.parties.map((one) => one.name)).toContain('Cora');
  });
});
