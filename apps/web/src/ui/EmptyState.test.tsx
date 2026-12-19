import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('shows the icon, one sentence and the one next action', async () => {
    const user = userEvent.setup();
    const onNew = vi.fn();
    const { container } = render(
      <EmptyState icon="file-text" text="No drafts yet." action={<button type="button" onClick={onNew}>New draft</button>} />,
    );
    expect(screen.getByText('No drafts yet.')).toBeInTheDocument();
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.querySelector('.empty-state')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'New draft' }));
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it('uses the info icon and draws no action when none is given', () => {
    const { container } = render(<EmptyState text="Nothing is due today." />);
    expect(screen.getByText('Nothing is due today.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('.empty-state__action')).toBeNull();
    // The default info mark is drawn as an icon and hidden from the words.
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });
});
