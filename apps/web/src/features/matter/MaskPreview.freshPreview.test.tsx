// A newly arrived preview clears the stale state, also when its content matches the earlier one.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MaskPreview as Preview } from '@arzi/core/masking';
import type { MaskPreviewProps } from '../../contract';
import { MaskPreview } from './MaskPreview';
import type { HideNamePartProps } from './MaskPreview';

afterEach(cleanup);

describe('MaskPreview: a fresh preview with the same content', () => {
  const preview: Preview = {
    masked: 'Order against [[PARTY_1]].',
    spans: [{ start: 13, end: 23, token: '[[PARTY_1]]' }],
    unmaskedHits: [],
    warnings: [],
  };
  const props: MaskPreviewProps & HideNamePartProps = {
    preview, suggestedNotInRegister: ['Mirel Tandakar'], onConfirm: vi.fn(), onCancel: vi.fn(),
    onAddName: vi.fn(), onRefresh: vi.fn(), visibleParts: [], parties: [], onHidePart: vi.fn(),
    suggestedPlaces: [], hiddenWords: [], onHideWord: vi.fn(() => null), onShowWord: vi.fn(),
  };

  it('clears stale when the remade preview has the same content', async () => {
    const view = render(<MaskPreview {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' }));
    expect(props.onAddName).toHaveBeenCalledWith('Mirel Tandakar');
    expect(screen.getByRole('button', { name: 'Confirm and send' })).toBeDisabled();
    view.rerender(<MaskPreview {...props} suggestedNotInRegister={[]} preview={{ ...preview }} />);
    expect(screen.getByRole('button', { name: 'Confirm and send' })).toBeEnabled();
  });
});
