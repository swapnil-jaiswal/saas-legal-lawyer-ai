import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { LeaveDraftingChoice } from './LeaveDraftingChoice';

it('Escape stays, the answer that loses nothing', () => {
  const onStay = vi.fn();
  const onLeave = vi.fn();
  render(<LeaveDraftingChoice onStay={onStay} onLeave={onLeave} />);
  fireEvent.keyDown(screen.getByRole('group'), { key: 'Escape' });
  expect(onStay).toHaveBeenCalledTimes(1);
  expect(onLeave).not.toHaveBeenCalled();
});
