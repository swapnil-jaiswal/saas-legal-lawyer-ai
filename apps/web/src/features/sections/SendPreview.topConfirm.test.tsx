// From the second section of a draft on, "Confirm and send" sits at the top of the sheet as well as the bottom, with
// one handler; only the top one is in the tab order. The first time in a draft the sheet has it at the bottom alone.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SendPreview } from './SendPreview';

const BODY = JSON.stringify({ task: 'draft_section', matterId: 'd-1', requestId: 'r-1', sectionId: 'grounds' });

const setup = (topConfirm: boolean) => {
  const onConfirm = vi.fn();
  render(<SendPreview json={BODY} outOfDate={false} busy={false} busyReason={null} omitted={null}
    onConfirm={onConfirm} onCancel={vi.fn()} onRefresh={vi.fn()} topConfirm={topConfirm} />);
  return { onConfirm };
};

describe('SendPreview: Confirm and send at the top from the second section on', () => {
  it('offers one Confirm and send at the bottom on the first time in a draft, in the tab order', () => {
    setup(false);
    const buttons = screen.getAllByRole<HTMLButtonElement>('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).not.toHaveAttribute('tabindex');
    const flow = Array.from(document.querySelectorAll('button')).map((b) => b.textContent ?? '');
    expect(flow.indexOf('Confirm and send')).toBeGreaterThan(flow.length - 3);
  });

  it('offers it at the top too from the second section on, both with one handler, only the top in the tab order', () => {
    cleanup();
    const { onConfirm } = setup(true);
    // A screen reader hears the action once: the bottom copy is hidden from it and stays for the mouse.
    expect(screen.getAllByRole('button', { name: 'Confirm and send' })).toHaveLength(1);
    const buttons = Array.from(document.querySelectorAll('button')).filter((b) => b.textContent === 'Confirm and send');
    expect(buttons).toHaveLength(2);
    // The top one comes before the body text; the bottom one stays after it.
    const all = Array.from(document.querySelectorAll('button'));
    const top = buttons[0]!;
    const bottom = buttons[1]!;
    expect(all.indexOf(top)).toBeLessThan(all.indexOf(bottom));
    expect(top).not.toHaveAttribute('tabindex');
    expect(bottom).toHaveAttribute('tabindex', '-1');
    fireEvent.click(top);
    fireEvent.click(bottom);
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });
});
