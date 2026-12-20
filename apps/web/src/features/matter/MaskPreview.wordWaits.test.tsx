// The send sheet on a phone (review item 1): a word typed into "Word or name to hide" and not yet hidden would leave
// with the text, so "Confirm and send" is off while it waits, with the line that says why. Enter in the box presses
// "Hide this word" (never during IME composition). Inside a side sheet the Confirm row is the sheet's own foot,
// outside the scrolling body, so it covers nothing. The one sending button is unchanged.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MaskPreview as Preview } from '@arzi/core/masking';
import type { MaskPreviewProps } from '../../contract';
import { MaskPreview, type HideNamePartProps } from './MaskPreview';
import { SideSheet } from '../../ui/SideSheet';

const preview: Preview = { masked: 'Order against [[PARTY_1]] at Kelvar Mandi.', spans: [
  { start: 14, end: 25, token: '[[PARTY_1]]' }], unmaskedHits: [], warnings: [] };
const WAITS = 'Hide this word or clear the box before sending.';
const NO_WORDS: never[] = [];

const makeProps = (over: Partial<MaskPreviewProps & HideNamePartProps> = {}): MaskPreviewProps & HideNamePartProps => ({
  preview, suggestedNotInRegister: NO_WORDS, onConfirm: vi.fn(), onCancel: vi.fn(), onAddName: vi.fn(),
  onRefresh: vi.fn(), visibleParts: NO_WORDS, parties: NO_WORDS, onHidePart: vi.fn(), suggestedPlaces: NO_WORDS,
  hiddenWords: NO_WORDS, onHideWord: vi.fn(() => null), onShowWord: vi.fn(), ...over,
});

const confirmBtn = () => screen.getByRole('button', { name: 'Confirm and send' });
const wordBox = () => screen.getByRole('textbox', { name: 'Word or name to hide' });

// A screen width for matchMedia: the phone query (below 640 px) and the wide query (1024 px and up) answer from it.
const listFor = (matches: boolean): MediaQueryList => ({
  matches, media: '', onchange: null, addListener: () => undefined, removeListener: () => undefined,
  addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false,
}) as unknown as MediaQueryList;
const LISTS = { yes: listFor(true), no: listFor(false) };
const mediaAt = (width: number): typeof window.matchMedia => ((query: string): MediaQueryList => {
  if (query.includes('max-width: 639.98px')) return width < 640 ? LISTS.yes : LISTS.no;
  if (query.includes('min-width: 1024px')) return width >= 1024 ? LISTS.yes : LISTS.no;
  return LISTS.no;
}) as typeof window.matchMedia;
const PHONE_MEDIA = mediaAt(390);
const LAPTOP_MEDIA = mediaAt(1280);
const ORIGINAL_MEDIA = (window as unknown as Record<string, unknown>).matchMedia;
const setMedia = (media: typeof window.matchMedia): void => {
  (window as unknown as Record<string, unknown>).matchMedia = media;
};

afterEach(() => {
  cleanup();
  (window as unknown as Record<string, unknown>).matchMedia = ORIGINAL_MEDIA;
});

describe('MaskPreview: a word waiting in the box', () => {
  it('turns Confirm and send off while a word waits, says why, and sends nothing', async () => {
    const props = makeProps();
    render(<MaskPreview {...props} />);
    expect(confirmBtn()).toBeEnabled();
    expect(screen.queryByText(WAITS)).toBeNull();

    await userEvent.type(wordBox(), 'Kelvar');
    expect(confirmBtn()).toBeDisabled();
    const line = screen.getByText(WAITS);
    expect(line).toHaveAttribute('role', 'status');
    expect(confirmBtn()).toHaveAttribute('aria-describedby', line.id);
    fireEvent.click(confirmBtn());
    expect(props.onConfirm).not.toHaveBeenCalled();

    // Emptying the box is enough: no other button is needed.
    await userEvent.clear(wordBox());
    expect(confirmBtn()).toBeEnabled();
    expect(confirmBtn()).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText(WAITS)).toBeNull();
    await userEvent.click(confirmBtn());
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('does not count spaces alone as a word', async () => {
    render(<MaskPreview {...makeProps()} />);
    await userEvent.type(wordBox(), '   ');
    expect(confirmBtn()).toBeEnabled();
    expect(screen.queryByText(WAITS)).toBeNull();
  });

  it('presses Hide this word on Enter, and Confirm stays off until the new preview arrives', async () => {
    const props = makeProps();
    const view = render(<MaskPreview {...props} />);
    await userEvent.type(wordBox(), 'Kelvar Mandi{Enter}');
    expect(props.onHideWord).toHaveBeenCalledTimes(1);
    expect(props.onHideWord).toHaveBeenCalledWith('Kelvar Mandi');
    expect(wordBox()).toHaveValue('');
    expect(document.activeElement).toBe(wordBox());
    expect(screen.queryByText(WAITS)).toBeNull();
    // The box is empty but this preview still holds the word: it may not be sent until it is made again.
    expect(confirmBtn()).toBeDisabled();
    view.rerender(<MaskPreview {...props} preview={{ ...preview, masked: 'Order against [[PARTY_1]] at [[PLACE_1]].' }} />);
    expect(confirmBtn()).toBeEnabled();
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it('keeps the word and Confirm off when Enter meets a word that cannot be hidden', async () => {
    const props = makeProps({ onHideWord: vi.fn(() => 'too_short' as const) });
    render(<MaskPreview {...props} />);
    await userEvent.type(wordBox(), 'Ke{Enter}');
    expect(props.onHideWord).toHaveBeenCalledWith('Ke');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(wordBox()).toHaveValue('Ke');
    expect(confirmBtn()).toBeDisabled();
    expect(screen.getByText(WAITS)).toBeInTheDocument();
  });

  it('does nothing on Enter while a word is still being composed', () => {
    const props = makeProps();
    render(<MaskPreview {...props} />);
    fireEvent.change(wordBox(), { target: { value: 'केल' } });
    fireEvent.keyDown(wordBox(), { key: 'Enter', isComposing: true });
    fireEvent.keyDown(wordBox(), { key: 'Enter', keyCode: 229 });
    expect(props.onHideWord).not.toHaveBeenCalled();
    expect(wordBox()).toHaveValue('केल');
    fireEvent.keyDown(wordBox(), { key: 'Enter' });
    expect(props.onHideWord).toHaveBeenCalledWith('केल');
  });

  it('never sends on Enter: an empty box leaves Enter alone', () => {
    const props = makeProps();
    render(<MaskPreview {...props} />);
    fireEvent.keyDown(wordBox(), { key: 'Enter' });
    expect(props.onHideWord).not.toHaveBeenCalled();
    expect(props.onConfirm).not.toHaveBeenCalled();
  });
});

describe('MaskPreview inside a side sheet', () => {
  it('on a phone draws the Confirm row in the sheet foot, outside the scrolling body, in the sheet order', async () => {
    setMedia(PHONE_MEDIA);
    const props = makeProps();
    render(
      <SideSheet open title="Check what will be sent" onClose={props.onCancel} closeLabel="Close" width={640}>
        <MaskPreview {...props} />
      </SideSheet>,
    );
    const dialog = screen.getByRole('dialog');
    const body = dialog.querySelector('.side-sheet__body') as HTMLElement;
    const foot = dialog.querySelector('.side-sheet__foot') as HTMLElement;
    expect(foot).not.toBeNull();
    expect(foot.contains(confirmBtn())).toBe(true);
    expect(foot.contains(screen.getByRole('button', { name: 'Cancel' }))).toBe(true);
    expect(body.contains(confirmBtn())).toBe(false);
    // The foot follows the body, so Tab meets the text and the box first and the buttons last.
    expect(body.compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Not sticky any more: it is outside the part that scrolls.
    const row = foot.querySelector('[data-send-actions]') as HTMLElement;
    expect(row.style.position).toBe('');
    expect(row.style.borderTop).toContain('1px solid');

    await userEvent.type(wordBox(), 'Kelvar');
    expect(confirmBtn()).toBeDisabled();
    expect(foot.contains(screen.getByText(WAITS))).toBe(true);
    await userEvent.clear(wordBox());
    await userEvent.click(confirmBtn());
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('on a laptop keeps the Confirm row where it was, sticky inside the body, with the same rules', async () => {
    setMedia(LAPTOP_MEDIA);
    const props = makeProps();
    render(
      <SideSheet open title="Check what will be sent" onClose={props.onCancel} closeLabel="Close" width={640}>
        <MaskPreview {...props} />
      </SideSheet>,
    );
    const dialog = screen.getByRole('dialog');
    const body = dialog.querySelector('.side-sheet__body') as HTMLElement;
    const foot = dialog.querySelector('.side-sheet__foot') as HTMLElement;
    expect(body.contains(confirmBtn())).toBe(true);
    expect(foot.childElementCount).toBe(0);
    expect((confirmBtn().closest('[data-send-actions]') as HTMLElement).style.position).toBe('sticky');
    await userEvent.type(wordBox(), 'Kelvar');
    expect(confirmBtn()).toBeDisabled();
    expect(screen.getByText(WAITS)).toBeInTheDocument();
  });

  it('keeps the sticky row when drawn outside a sheet', () => {
    render(<MaskPreview {...makeProps()} />);
    const row = confirmBtn().closest('[data-send-actions]') as HTMLElement;
    expect(row.style.position).toBe('sticky');
  });
});
