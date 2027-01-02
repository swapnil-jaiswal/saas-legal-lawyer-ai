// The person-name question on the sheet before the facts are read: a single word that may be a name is asked about, and
// in a new draft nothing is sent until each word is answered. Invented names only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MaskPreview as Preview } from '@arzi/core/masking';
import { MaskPreview } from './MaskPreview';

const preview: Preview = { masked: 'Renu signed the receipt. [[PARTY_1]] delivered it.', spans: [], unmaskedHits: [], warnings: [] };
const NONE: never[] = [];
type Props = Parameters<typeof MaskPreview>[0];
const makeProps = (over: Partial<Props> = {}): Props => ({
  preview, suggestedNotInRegister: NONE, suggestedPlaces: NONE, hiddenWords: NONE, visibleParts: NONE, parties: NONE,
  onConfirm: vi.fn(), onCancel: vi.fn(), onAddName: vi.fn(), onRefresh: vi.fn(), onHidePart: vi.fn(),
  onHideWord: vi.fn(() => null), onShowWord: vi.fn(), possibleNames: ['Renu'], possibleNamesWait: true,
  onNotNames: vi.fn(), ...over,
});
const confirmBtn = () => screen.getByRole('button', { name: 'Confirm and send' });
const WAITS = 'Answer the question about names first.';

afterEach(cleanup);

describe('the person-name question before the facts are read', () => {
  it('asks, waits and says why', async () => {
    const props = makeProps();
    render(<MaskPreview {...props} />);
    expect(screen.getByRole('heading', { name: "Is any of these a person's name?" })).toBeInTheDocument();
    expect(confirmBtn()).toBeDisabled();
    expect(confirmBtn()).toHaveAccessibleDescription(WAITS);
    await userEvent.click(confirmBtn());
    expect(props.onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Not a name: Renu' }));
    expect(props.onNotNames).toHaveBeenCalledWith(['Renu']);
  });

  it('sends once every word is answered', async () => {
    const props = makeProps({ possibleNames: NONE });
    render(<MaskPreview {...props} />);
    expect(screen.queryByText(WAITS)).toBeNull();
    await userEvent.click(confirmBtn());
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('hides a word and sends only the new preview', async () => {
    const props = makeProps();
    const { rerender } = render(<MaskPreview {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Hide Renu' }));
    expect(props.onHideWord).toHaveBeenCalledWith('Renu');
    rerender(<MaskPreview {...props} possibleNames={NONE} />);
    expect(confirmBtn()).toBeDisabled();
    rerender(<MaskPreview {...props} possibleNames={NONE} preview={{ ...preview, masked: '[[PARTY_2]] signed the receipt. [[PARTY_1]] delivered it.' }} />);
    expect(confirmBtn()).toBeEnabled();
  });

  it('says hidden for a word the text really holds, and not hidden for one that still stands inside another word', async () => {
    const said = (): string => within(
      screen.getByRole('heading', { name: 'Hide another word' }).closest('section') as HTMLElement,
    ).getByRole('status').textContent;
    const props = makeProps();
    const first = render(<MaskPreview {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Hide Renu' }));
    expect(said()).toBe('"Renu" is hidden now.');
    first.unmount();

    const second = render(<MaskPreview {...makeProps({
      preview: { ...preview, masked: 'Renu2 went home', spans: [] }, holdsWord: vi.fn(() => false),
    })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Hide Renu' }));
    expect(said()).toContain('It was not found in this text');
    expect(said()).not.toBe('"Renu" is hidden now.');
    second.unmount();

    render(<MaskPreview {...makeProps({ preview: { ...preview, masked: 'Renu2 went home', spans: [] } })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Hide Renu' }));
    expect(said()).toContain('It was not found in this text');
  });

  it('asks in an older draft too and sends as before', async () => {
    const props = makeProps({ possibleNamesWait: false });
    render(<MaskPreview {...props} />);
    expect(screen.getByRole('button', { name: 'Hide Renu' })).toBeInTheDocument();
    expect(screen.queryByText(WAITS)).toBeNull();
    await userEvent.click(confirmBtn());
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });
});
