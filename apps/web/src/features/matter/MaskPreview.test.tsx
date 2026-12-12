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

const modPath = './MaskPreview';
const { MaskPreview } = (await import(/* @vite-ignore */ modPath)) as { MaskPreview: ComponentType<MaskPreviewProps> };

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

function setup(over: Partial<MaskPreviewProps> = {}) {
  const props: MaskPreviewProps = { preview, suggestedNotInRegister: [], onConfirm: vi.fn(), onCancel: vi.fn(),
    onAddName: vi.fn(), onRefresh: vi.fn(), ...over };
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
