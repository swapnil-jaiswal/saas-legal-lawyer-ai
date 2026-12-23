// The keyboard stays on the paragraph when its box closes: Escape, Cancel and Save all give the focus to Edit.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ParagraphEditor, resetPendingParagraphEdits } from './ParagraphEditor';

beforeEach(() => resetPendingParagraphEdits());

const paragraph = { id: 'g1', text: 'An invented ground.', factIds: [], basis: null };

describe('ParagraphEditor: the focus after the box closes', () => {
  it.each(['{Escape}', 'Cancel', 'Save'] as const)('returns to Edit (%s)', async (how) => {
    const user = userEvent.setup();
    render(<ParagraphEditor sectionId="grounds" paragraph={paragraph} label={undefined}
      render={(text: string) => text} disabled={false} onSave={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    if (how === '{Escape}') await user.keyboard(how);
    else await user.click(screen.getByRole('button', { name: how }));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit' }));
  });
});
