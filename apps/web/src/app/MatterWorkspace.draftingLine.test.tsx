// While a section is being drafted the page says so on every stage, because an answer can take a minute and leaving the
// draft drops it. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as Drafting from './useDrafting';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const state = vi.hoisted(() => ({ busy: null as 'facts' | null }));
vi.mock('./useDrafting', async (original) => {
  const real = await original<typeof Drafting>();
  const useDrafting: typeof real.useDrafting = (options) => ({ ...real.useDrafting(options), busy: state.busy });
  return { ...real, useDrafting };
});

const mount = async (): Promise<void> => {
  const { store } = fakeStore([record({ id: 'd1' }, { ...emptyMatter() } as unknown as Record<string, unknown>)]);
  let n = 0;
  render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
    newId={() => `id-${n += 1}`} onRelayCall={() => undefined} onClose={() => undefined} />);
  await screen.findByLabelText('Bare facts');
};
const line = (): HTMLElement => screen.getByRole('status', { name: 'Result of the last request' });

afterEach(() => { cleanup(); state.busy = null; });

describe('MatterWorkspace: the line while a section is being drafted', () => {
  it('names the section on Draft and on Brief', async () => {
    state.busy = 'facts';
    await mount();
    expect(line()).toHaveTextContent('Drafting Facts. Keep this draft open until the answer arrives.');
    await userEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    expect(line()).toHaveTextContent('Drafting Facts.');
  });

  it('is empty when nothing is being drafted', async () => {
    await mount();
    expect(line()).toBeEmptyDOMElement();
  });
});
