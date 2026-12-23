// Sign out reads "no draft to save" when the open draft has not handed its flush to the app yet. The flush is
// therefore there in the same step that shows the draft, never a moment later. Invented data only.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const now = (): string => NOW;
const nextId = (): string => 'copy-1';
const oneToken = (): string => 'fake-id-token';
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;
const nothing = (): undefined => undefined;

afterEach(cleanup);

describe('MatterWorkspace: the flush is ready as soon as the draft is on the page', () => {
  it('has registered its flush by the first page change that shows the draft', async () => {
    const fake = fakeStore([record({ id: 'd1' }, { ...emptyMatter() } as unknown as Record<string, unknown>)]);
    let registered = false;
    let readyWhenShown: boolean | null = null;
    // A page observer runs right after React shows the draft and before React's passive effects.
    const observer = new MutationObserver(() => {
      if (readyWhenShown === null && screen.queryByLabelText('Bare facts') !== null) readyWhenShown = registered;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    try {
      render(
        <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
          relayBaseUrl="https://relay.example.com" getIdToken={oneToken} accountKey="sub-0001"
          fetchImpl={noRequest} now={now} newId={nextId} onRelayCall={nothing} onClose={nothing}
          registerFlush={(flush) => { registered = flush !== null; }} />,
      );
      await screen.findByLabelText('Bare facts');
    } finally {
      observer.disconnect();
    }
    expect(readyWhenShown).toBe(true);
  }, 15000);
});
