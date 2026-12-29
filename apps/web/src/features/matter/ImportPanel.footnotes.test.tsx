import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ImportResult } from '@arzi/core/export';
import { messageFor } from '@arzi/core/messages';
import { ImportPanel } from './ImportPanel';

const result: ImportResult = { kind: 'docx', text: 'Held.', paragraphCount: 1, annexure: null, messageKey: 'imported' };
const show = (lastResult: ImportResult) => render(<ImportPanel accept={['.docx']} busy={false} error={null}
  lastResult={lastResult} resultText={() => 'Made-up result.'} onPick={vi.fn()} onPaste={vi.fn()} pending
  onResolvePending={vi.fn()} />);

describe('the import note about footnotes', () => {
  it('is added to the result line only when notes were left out', () => {
    const first = show(result);
    expect(screen.getByRole('status').textContent).toBe('Made-up result.');
    first.unmount();
    show({ ...result, footnotesLeft: true });
    expect(screen.getByRole('status').textContent).toBe(`Made-up result. ${messageFor('imported_footnotes_left')}`);
  });
});
