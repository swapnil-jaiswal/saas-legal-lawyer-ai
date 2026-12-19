// The Impugned order box on the paste screen is a Dictate target of the single bar (hotfix: the round foot mic said
// "Tap a box in the draft first" while the advocate was in the order box). Focus it and it is the bar's target, and
// dictated words insert into it. The microphone and relay client are fakes; invented words only.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PasteEntry } from './PasteEntry';
import { barNow, harnessTree, resetSpeech, speech } from '../dictation/barTestKit';

vi.mock('../dictation/browserRecorder', async () => (await import('../dictation/barTestState')).browserRecorderModule());
vi.mock('../dictation/dictationClient', async () => (await import('../dictation/barTestState')).dictationClientModule());

const noop = vi.fn();
const EMPTY_NAMES: string[] = [];

const PasteBoxes = () => {
  const [orderText, setOrderText] = useState('Order passed against Zorvan Quillfeather.');
  const [bareFacts, setBareFacts] = useState('Mirel Tandakar served notice.');
  return (
    <PasteEntry
      orderText={orderText}
      bareFacts={bareFacts}
      suggestedNames={EMPTY_NAMES}
      registerHasParty
      changedSinceSnapshot={false}
      stalePreview={false}
      busy={false}
      onChange={(patch) => {
        if (patch.orderText !== undefined) setOrderText(patch.orderText);
        if (patch.bareFacts !== undefined) setBareFacts(patch.bareFacts);
      }}
      onAddName={noop}
      onSubmit={noop}
      onRefreshPreview={noop}
    />
  );
};

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve();
};

beforeEach(() => {
  resetSpeech();
  window.localStorage.clear();
  window.localStorage.setItem('arzi.dictation.notice', 'seen');
});

describe('PasteEntry: the Impugned order box is a Dictate target', () => {
  it('makes the Impugned order box the bar target when it is focused, named for the box on the Brief stage', () => {
    render(harnessTree({ children: <PasteBoxes /> }));
    const box = screen.getByRole('textbox', { name: 'Impugned order' });
    fireEvent.focus(box);
    expect(barNow().target).toEqual({
      boxKey: 'paste:impugned_order', label: 'Impugned order', tab: 'brief', visible: true,
    });
    // The bare facts box keeps its own target.
    const facts = screen.getByRole('textbox', { name: 'Bare facts' });
    fireEvent.focus(facts);
    expect(barNow().target).toEqual({
      boxKey: 'paste:bare_facts', label: 'Bare facts', tab: 'brief', visible: true,
    });
  });

  it('inserts dictated words into the Impugned order box', async () => {
    speech.autoText = 'the impugned order was passed';
    render(harnessTree({ children: <PasteBoxes /> }));
    const box = screen.getByRole('textbox', { name: 'Impugned order' }) as HTMLTextAreaElement;
    const start = box.value.length;
    fireEvent.focus(box);
    box.setSelectionRange(start, start);
    fireEvent.select(box);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
      await flush();
    });
    await act(async () => {
      speech.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 });
      await flush();
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
      await flush();
    });
    const preview = screen.getByLabelText('Dictated text to check') as HTMLTextAreaElement;
    expect(preview.value).toBe('the impugned order was passed');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Insert into Impugned order' }));
      await flush();
    });
    expect(box.value).toBe('Order passed against Zorvan Quillfeather. the impugned order was passed');
  });
});
