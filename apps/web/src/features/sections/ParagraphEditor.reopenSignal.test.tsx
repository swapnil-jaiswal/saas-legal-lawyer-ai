// A box reopened by a raised open signal (the Dictate bar's revealer) takes the unfinished words held in the browser.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ParagraphEditor, resetPendingParagraphEdits } from './ParagraphEditor';

beforeEach(() => {
  cleanup();
  resetPendingParagraphEdits();
});

describe('a box reopened by a raised open signal', () => {
  it('holds the unfinished words kept in the browser', () => {
    const paragraph = { id: 'g1', text: 'Order stands {{cite:au1#p1}}.', factIds: [], basis: null };
    const onSave = vi.fn(() => undefined);
    const base = {
      paragraph, label: 'C', sectionId: 'grounds', render: (x: string) => x, disabled: false, onSave,
    } as const;
    const view = render(<ParagraphEditor {...base} open={true} onOpenChange={vi.fn()} />);
    const box = screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Zorvan typed words {{cite:au1#p1}}.' } });
    // Closed from outside (the editor moved to the other view): the unfinished words stay held in the browser.
    view.rerender(<ParagraphEditor {...base} open={false} onOpenChange={vi.fn()} />);
    // The Dictate bar's revealer raises the signal and the workspace opens the box.
    view.rerender(<ParagraphEditor {...base} open={false} openSignal={1} onOpenChange={vi.fn()} />);
    view.rerender(<ParagraphEditor {...base} open={true} openSignal={1} onOpenChange={vi.fn()} />);
    const again = screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
    expect(again.value).toBe('Zorvan typed words {{cite:au1#p1}}.');
  });
});
