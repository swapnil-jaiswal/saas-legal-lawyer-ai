// Typing in the Brief of a long draft runs none of the download checks letter by letter, and opening Check and download
// reads the words typed a moment before. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as Gate from '@arzi/core/exportGate';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const read = vi.hoisted((): string[] => []);
vi.mock('@arzi/core/exportGate', async (original) => {
  const real = await original<typeof Gate>();
  const exportGate: typeof real.exportGate = (input) => { read.push(input.matter.bareFacts); return real.exportGate(input); };
  return { ...real, exportGate };
});

const now = (): string => NOW;
let made = 0;
const nextId = (): string => `id-${made += 1}`;
const oneToken = (): string => 'fake-id-token';
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;
const nothing = (): undefined => undefined;

afterEach(cleanup);

describe('MatterWorkspace: typing in the Brief', () => {
  it('gives an open file tool the words as they stand', async () => {
    const fake = fakeStore([record({ id: 'd1' }, { ...emptyMatter() } as unknown as Record<string, unknown>)]);
    render(
      <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={oneToken} accountKey="sub-0001" draftTools={['final_word']}
        fetchImpl={noRequest} now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />,
    );
    const box = await screen.findByLabelText('Bare facts');
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await userEvent.click(screen.getByRole('button', { name: 'Check my final Word file' }));
    await screen.findByTestId('draft-tool');
    fireEvent.change(box, { target: { value: 'the newest words' } });
    expect(read.at(-1)).toBe('the newest words');
  }, 15000);

  it('waits for a pause before the checks, and reads the newest words as soon as they are on screen', async () => {
    const fake = fakeStore([record({ id: 'd1' }, { ...emptyMatter() } as unknown as Record<string, unknown>)]);
    render(
      <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={oneToken} accountKey="sub-0001"
        fetchImpl={noRequest} now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />,
    );
    const box = await screen.findByLabelText('Bare facts');
    // The checks run on their own after a pause.
    await userEvent.type(box, 'a');
    await waitFor(() => expect(read.at(-1)).toBe('a'), { timeout: 3000 });
    read.length = 0;
    await userEvent.type(box, ' made-up road');
    // One pause may fall inside the typing on a busy machine; one check for every letter may not.
    expect(read.length).toBeLessThan(5);
    await userEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    expect(read.at(-1)).toBe('a made-up road');
  }, 15000);
});
