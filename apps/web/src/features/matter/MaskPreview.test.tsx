// Expects export MaskPreview: React component taking MaskPreviewProps (apps/web/src/contract.ts) from './MaskPreview'.
// Labels: a region named "Masked text" whose text is exactly preview.masked, with every span in a <mark> element;
// buttons "Confirm and send", "Cancel", "Refresh preview" and, per suggested name, "Add <name> to register"; a list
// named "Warnings" with one item per warning reading "Phone number" or "Aadhaar-like number" (never the digits);
// unmasked hits make the text "Names not masked" appear. After "Add … to register" the preview is stale: "Confirm and
// send" stays disabled until a new preview prop arrives.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { MaskPreviewProps } from '../../contract';
import type { MaskPreview as Preview } from '@arzi/core/masking';
import type { HideNamePartProps, NamedParty } from './MaskPreview';

const modPath = './MaskPreview';
const { MaskPreview } = (await import(/* @vite-ignore */ modPath)) as
  { MaskPreview: ComponentType<MaskPreviewProps & HideNamePartProps> };

const phone = ['98', '765', '43210'].join('');
const head = 'Order against ';
const tok1 = '[[PARTY_1]]';
const mid = ' and ';
const tok2 = '[[PARTY_2]]';
const masked = `${head}${tok1}${mid}${tok2}; contact ${phone}.`;
const s1 = head.length;
const s2 = s1 + tok1.length + mid.length;
const preview: Preview = { masked, spans: [{ start: s1, end: s1 + tok1.length, token: tok1 }, { start: s2, end: s2 + tok2.length, token: tok2 }],
  unmaskedHits: [], warnings: [] };

const MIREL: NamedParty = { id: 'pb', name: 'Mirel Tandakar', aliases: [] };
const ROVAN: NamedParty = { id: 'pe', name: 'Rovan Tandakar', aliases: [] };
const QUIL: NamedParty = { id: 'pa', name: 'Zorvan Quillfeather', aliases: [] };

function setup(over: Partial<MaskPreviewProps & HideNamePartProps> = {}) {
  const props: MaskPreviewProps & HideNamePartProps = { preview, suggestedNotInRegister: [], onConfirm: vi.fn(), onCancel: vi.fn(),
    onAddName: vi.fn(), onRefresh: vi.fn(), visibleParts: [], parties: [], onHidePart: vi.fn(), ...over };
  const view = render(<MaskPreview {...props} />);
  return { props, view };
}
const confirmBtn = () => screen.getByRole('button', { name: 'Confirm and send' });

describe('MaskPreview', () => {
  it('renders the masked string exactly', () => {
    setup();
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent).toBe(masked);
  });

  it('highlights each span at its offsets', () => {
    setup();
    const marks = screen.getByRole('region', { name: 'Masked text' }).querySelectorAll('mark');
    expect([...marks].map((m) => m.textContent)).toEqual([tok1, tok2]);
  });

  it('confirms and cancels', async () => {
    const { props } = setup();
    await userEvent.click(confirmBtn());
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });

  it('unmasked hits disable confirm', async () => {
    const { props } = setup({ preview: { ...preview, unmaskedHits: ['Zorvan Quillfeather'] } });
    expect(confirmBtn()).toBeDisabled();
    expect(screen.getByText(/names not masked/i)).toBeInTheDocument();
    await userEvent.click(confirmBtn());
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it('warnings name the number type, never the number', () => {
    setup({ preview: { ...preview, warnings: ['phone', 'aadhaar_like'] } });
    const items = within(screen.getByRole('list', { name: 'Warnings' })).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual([expect.stringMatching(/phone number/i), expect.stringMatching(/aadhaar-like number/i)]);
    for (const i of items) expect(i.textContent).not.toMatch(/\d{4}/);
  });

  it('adding a suggested name makes the preview stale until a new one arrives', async () => {
    const { props, view } = setup({ suggestedNotInRegister: ['Mirel Tandakar'] });
    await userEvent.click(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' }));
    expect(props.onAddName).toHaveBeenCalledWith('Mirel Tandakar');
    expect(confirmBtn()).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Refresh preview' }));
    expect(props.onRefresh).toHaveBeenCalledTimes(1);
    view.rerender(<MaskPreview {...props} suggestedNotInRegister={[]} preview={{ ...preview, masked: `${masked} ` }} />);
    expect(confirmBtn()).toBeEnabled();
  });
});

describe('MaskPreview: a part of a name that is still visible', () => {
  const TAND = { partyId: 'pb', word: 'Tandakar' };

  it('names the word and offers one Hide button for it', () => {
    setup({ visibleParts: [TAND], parties: [MIREL] });
    expect(screen.getByText(/Part of a party's name is still visible: Tandakar\./)).toBeInTheDocument();
    expect(screen.getByText(/Press Hide to add it as another name of that party\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide Tandakar' })).toBeInTheDocument();
  });

  it('draws nothing when every name is masked', () => {
    setup();
    expect(screen.queryByRole('button', { name: /^Hide / })).toBeNull();
    expect(screen.queryByText(/still visible/)).toBeNull();
  });

  it('hides the word through the register and still lets the text be sent', async () => {
    const { props } = setup({ visibleParts: [TAND], parties: [MIREL] });
    await userEvent.click(screen.getByRole('button', { name: 'Hide Tandakar' }));
    expect(props.onHidePart).toHaveBeenCalledWith('pb', 'Tandakar');
    expect(confirmBtn()).toBeEnabled();
  });

  it('announces the notice and answers the keyboard', async () => {
    const { props } = setup({ visibleParts: [TAND], parties: [MIREL] });
    expect(within(screen.getByRole('region', { name: 'Masked text' }).parentElement as HTMLElement)
      .getByRole('status').textContent).toContain('Tandakar');
    const hide = screen.getByRole('button', { name: 'Hide Tandakar' });
    hide.focus();
    await userEvent.keyboard('{Enter}');
    expect(props.onHidePart).toHaveBeenCalledWith('pb', 'Tandakar');
  });

  it('keeps the focus in the notice once the word is hidden', async () => {
    const { props, view } = setup({ visibleParts: [TAND], parties: [MIREL] });
    await userEvent.click(screen.getByRole('button', { name: 'Hide Tandakar' }));
    view.rerender(<MaskPreview {...props} visibleParts={[]} />);
    expect(screen.queryByRole('button', { name: 'Hide Tandakar' })).toBeNull();
    const said = screen.getByText(/Tandakar is now hidden/);
    expect(document.activeElement).toBe(said);
  });

  it('never picks between two parties that hold the same word', async () => {
    const { props } = setup({ visibleParts: [TAND, { partyId: 'pe', word: 'Tandakar' }], parties: [MIREL, ROVAN] });
    await userEvent.click(screen.getByRole('button', { name: 'Hide Tandakar for one party' }));
    expect(props.onHidePart).not.toHaveBeenCalled();
    const choice = screen.getByRole('group', { name: 'Which party has Tandakar' });
    expect(choice.textContent).toContain('More than one party has the word Tandakar: Mirel Tandakar, Rovan Tandakar.');
    await userEvent.click(within(choice).getByRole('button', { name: 'Add to Rovan Tandakar' }));
    expect(props.onHidePart).toHaveBeenCalledWith('pe', 'Tandakar');
    expect(props.onHidePart).toHaveBeenCalledTimes(1);
  });

  it('names each word once even when a party has it twice', () => {
    setup({ visibleParts: [TAND, TAND, { partyId: 'pa', word: 'Quillfeather' }], parties: [MIREL, QUIL] });
    expect(screen.getAllByRole('button', { name: /^Hide / })).toHaveLength(2);
    expect(screen.getByText(/Parts of a party's names are still visible: Tandakar, Quillfeather\./)).toBeInTheDocument();
  });
});
