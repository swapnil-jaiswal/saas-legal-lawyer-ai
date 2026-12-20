// The send sheet keeps a word left waiting in "Word or name to hide" (review 15): system Back, Cancel and Close shut
// the sheet and unmount the box, so the caller holds the word in memory and hands it back when the sheet opens again.
// It comes back still waiting: Confirm and send stays off with the line that says why, nothing is sent and nothing is
// hidden by itself. Clearing the box, hiding the word and sending clear what is held.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MaskPreview as Preview } from '@arzi/core/masking';
import type { MaskPreviewProps } from '../../contract';
import { MaskPreview, type HeldWordProps, type HideNamePartProps } from './MaskPreview';
import { SideSheet } from '../../ui/SideSheet';
import { isSheetEntry } from '../../app/navHistory';

const preview: Preview = { masked: 'Order against [[PARTY_1]] at Kelvar Mandi.', spans: [
  { start: 14, end: 25, token: '[[PARTY_1]]' }], unmaskedHits: [], warnings: [] };
const WAITS = 'Hide this word or clear the box before sending.';
const NO_WORDS: never[] = [];

type Props = MaskPreviewProps & HideNamePartProps & HeldWordProps;
const makeProps = (over: Partial<Props> = {}): Props => ({
  preview, suggestedNotInRegister: NO_WORDS, onConfirm: vi.fn(), onCancel: vi.fn(), onAddName: vi.fn(),
  onRefresh: vi.fn(), visibleParts: NO_WORDS, parties: NO_WORDS, onHidePart: vi.fn(), suggestedPlaces: NO_WORDS,
  hiddenWords: NO_WORDS, onHideWord: vi.fn(() => null), onShowWord: vi.fn(), ...over,
});

const confirmBtn = () => screen.getByRole('button', { name: 'Confirm and send' });
const wordBox = () => screen.getByRole('textbox', { name: 'Word or name to hide' });

/** The workspace's part: the sheet's open state and the held word, as MatterWorkspace keeps them. */
const Harness = ({ props, onSend }: { props: Props; onSend(): void }) => {
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState('');
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Check what will be sent</button>
      <output data-testid="held">{held}</output>
      <SideSheet open={open} title="This is what will be sent" onClose={() => setOpen(false)} closeLabel="Close" width={640}>
        <MaskPreview {...props} heldWord={held} onHeldWord={setHeld}
          onConfirm={() => { setHeld(''); setOpen(false); onSend(); }} onCancel={() => setOpen(false)} />
      </SideSheet>
    </>
  );
};

const openSheet = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
  await screen.findByRole('dialog');
};

// A narrow screen, below 1024 px: the sheet is full-screen and takes a history entry, so the system Back closes it.
const NARROW_LIST = {
  matches: false, media: '', onchange: null, addListener: () => undefined, removeListener: () => undefined,
  addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false,
} as unknown as MediaQueryList;
const NARROW = (() => NARROW_LIST) as typeof window.matchMedia;
const ORIGINAL_MEDIA = (window as unknown as Record<string, unknown>).matchMedia;

beforeEach(() => {
  (window as unknown as Record<string, unknown>).matchMedia = NARROW;
  window.history.replaceState(null, '', '#/drafts');
});

afterEach(async () => {
  cleanup();
  await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(false));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  (window as unknown as Record<string, unknown>).matchMedia = ORIGINAL_MEDIA;
});

describe('MaskPreview: a held word outlives the sheet', () => {
  it('starts with the held word waiting: Confirm and send off, the line says why, nothing sent or hidden', () => {
    const props = makeProps({ heldWord: 'Kelvar' });
    render(<MaskPreview {...props} />);
    expect(wordBox()).toHaveValue('Kelvar');
    expect(confirmBtn()).toBeDisabled();
    expect(screen.getByText(WAITS)).toBeInTheDocument();
    fireEvent.click(confirmBtn());
    expect(props.onConfirm).not.toHaveBeenCalled();
    expect(props.onHideWord).not.toHaveBeenCalled();
  });

  it('hands every change of the box to the caller, and the empty box when it is cleared or the word is hidden', async () => {
    const onHeldWord = vi.fn();
    const props = makeProps({ onHeldWord });
    render(<MaskPreview {...props} />);
    await userEvent.type(wordBox(), 'Kel');
    expect(onHeldWord).toHaveBeenLastCalledWith('Kel');
    await userEvent.clear(wordBox());
    expect(onHeldWord).toHaveBeenLastCalledWith('');
    await userEvent.type(wordBox(), 'Kelvar{Enter}');
    expect(props.onHideWord).toHaveBeenCalledWith('Kelvar');
    expect(onHeldWord).toHaveBeenLastCalledWith('');
  });

  it('keeps a word that cannot be hidden held, with the reason', async () => {
    const onHeldWord = vi.fn();
    render(<MaskPreview {...makeProps({ onHeldWord, onHideWord: vi.fn(() => 'too_short' as const) })} />);
    await userEvent.type(wordBox(), 'Ke{Enter}');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(onHeldWord).toHaveBeenLastCalledWith('Ke');
  });

  it('keeps the word through system Back, Escape, Cancel and Close, with Confirm and send off each time', async () => {
    const onSend = vi.fn();
    const props = makeProps();
    render(<Harness props={props} onSend={onSend} />);
    await openSheet();
    await userEvent.type(wordBox(), 'Kelvar');

    // System Back (the sheet's own history entry) closes the sheet; the box unmounts.
    await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(true));
    act(() => { window.history.back(); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('textbox', { name: 'Word or name to hide' })).toBeNull();
    expect(screen.getByTestId('held')).toHaveTextContent('Kelvar');

    for (const shut of ['Cancel', 'Close', 'Escape'] as const) {
      await openSheet();
      expect(wordBox()).toHaveValue('Kelvar');
      expect(confirmBtn()).toBeDisabled();
      expect(screen.getByText(WAITS)).toBeInTheDocument();
      if (shut === 'Escape') {
        wordBox().focus();
        await userEvent.keyboard('{Escape}');
      } else {
        await userEvent.click(screen.getByRole('button', { name: shut }));
      }
      expect(screen.queryByRole('dialog')).toBeNull();
    }
    expect(onSend).not.toHaveBeenCalled();
    expect(props.onHideWord).not.toHaveBeenCalled();

    // Clearing the box is the way out: closed and opened again, the box is empty and Confirm is on.
    await openSheet();
    await userEvent.clear(wordBox());
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await openSheet();
    expect(wordBox()).toHaveValue('');
    expect(confirmBtn()).toBeEnabled();
    await userEvent.click(confirmBtn());
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('held')).toHaveTextContent('');
  });

  it('lets go of the word once it is hidden: reopened, the box is empty', async () => {
    const props = makeProps();
    render(<Harness props={props} onSend={vi.fn()} />);
    await openSheet();
    await userEvent.type(wordBox(), 'Kelvar');
    await userEvent.click(screen.getByRole('button', { name: 'Hide this word' }));
    expect(props.onHideWord).toHaveBeenCalledWith('Kelvar');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await openSheet();
    expect(wordBox()).toHaveValue('');
  });
});
