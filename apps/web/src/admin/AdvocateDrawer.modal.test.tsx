// The advocate drawer is an overlay at every width (the wrap is fixed over the page with a backdrop), so it is a
// modal dialog: aria-modal is true, Tab wraps from the last control to the first and Shift+Tab from the first to the
// last, and Escape closes it the same way its Close button does. All names are invented.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminClient } from '../contractAdmin';
import { AdvocateDrawer } from './AdvocateDrawer';

const EMAIL = 'advocate@example.com';

const ROW: AdvocateRow = {
  email: EMAIL,
  bound: true,
  counts: {
    drafts: { used: 3, limit: 5, bonus: 0 },
    summaryReview: { used: 1, limit: 4, bonus: 0 },
    ikMicroUsd: { used: 0, limit: 5_000_000, bonus: 0 },
    dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
  },
  refusedBy: { drafting: null, ik: null, dictation: null },
};

const CLIENT = {} as unknown as AdminClient;
const ON_CLOSE = vi.fn();
const ON_CHANGED = vi.fn();

const setup = () => {
  render(<AdvocateDrawer row={ROW} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED} />);
  return screen.getByRole('dialog', { name: `Advocate ${EMAIL}` });
};

describe('AdvocateDrawer: modal dialog', () => {
  it('is a labelled dialog and says aria-modal', () => {
    const dialog = setup();
    expect(dialog).toHaveAttribute('role', 'dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-label', `Advocate ${EMAIL}`);
    expect(screen.getByRole('heading', { name: EMAIL })).toBeInTheDocument();
  });

  it('Tab from the last control goes to the first, never out to the page behind', () => {
    const dialog = setup();
    const first = screen.getByRole('button', { name: 'Close' });
    // With no later client the last enabled control is the email field for removal (its Remove button is disabled).
    const last = screen.getByLabelText('Type the email to remove');
    last.focus();
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(first).toHaveFocus();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('Shift+Tab from the first control goes to the last', () => {
    const dialog = setup();
    const first = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByLabelText('Type the email to remove');
    first.focus();
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('Escape closes the drawer as the Close button does', () => {
    const dialog = setup();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(ON_CLOSE).toHaveBeenCalledTimes(1);
  });
});
