// While a section is being drafted the page says so on every stage, because an answer can take a minute and leaving the
// draft drops it. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as Drafting from './useDrafting';
import type { SectionId } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const state = vi.hoisted(() => ({ busy: null as SectionId | null, status: null as string | null }));
vi.mock('./useDrafting', async (original) => {
  const real = await original<typeof Drafting>();
  const useDrafting: typeof real.useDrafting = (options) => ({ ...real.useDrafting(options),
    busy: state.busy as ReturnType<typeof real.useDrafting>['busy'], ...(state.status === null ? {} : { status: state.status }) });
  return { ...real, useDrafting };
});

const mount = async (docType?: string): Promise<void> => {
  const { store } = fakeStore([record({ id: 'd1', ...(docType === undefined ? {} : { docType }) } as Parameters<typeof record>[0],
    { ...emptyMatter(), ...(docType === undefined ? {} : { docTypeId: docType }) } as unknown as Record<string, unknown>)]);
  let n = 0;
  render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
    newId={() => `id-${n += 1}`} onRelayCall={() => undefined} onClose={() => undefined} />);
  await screen.findByLabelText('Bare facts');
};
const line = (): HTMLElement => screen.getByRole('status', { name: 'Result of the last request' });

afterEach(() => { cleanup(); state.busy = null; state.status = null; });

describe('MatterWorkspace: the line while a section is being drafted', () => {
  it('names the section on Draft and on Brief', async () => {
    state.busy = 'facts';
    await mount();
    expect(line()).toHaveTextContent('Drafting Facts. Keep this draft open until the answer arrives.');
    await userEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    expect(line()).toHaveTextContent('Drafting Facts.');
  });

  it.each([['replication', 'Reply to the written statement'], ['rejoinder', 'Reply to the replication']])(
    'names the section of a %s in its own words', async (docType, title) => {
      state.busy = 'reply' as SectionId;
      await mount(docType);
      expect(line()).toHaveTextContent(`Drafting ${title}.`);
    });

  it('stands beside an older message, never hidden by it', async () => {
    state.busy = 'facts';
    state.status = 'An older message.';
    await mount();
    expect(line()).toHaveTextContent('An older message. Drafting Facts.');
  });

  it('is empty when nothing is being drafted', async () => {
    await mount();
    expect(line()).toBeEmptyDOMElement();
  });
});
