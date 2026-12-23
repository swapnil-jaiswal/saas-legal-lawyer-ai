// Repair round: under "Our fact" the By whom box is hidden and its words are cleared, never counted as unsaved.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { factOf } from '@arzi/core/caseFixtures';
import { AddToRegister } from './AddToRegister';
import { t } from './testWords';

it('hides By whom and clears it when the standing goes back to our fact', () => {
  const onAdd = vi.fn();
  const offers = [{ itemKind: 'fact' as const, itemId: 'f1', content: factOf('The shop was sealed.'), link: null }];
  render(<AddToRegister t={t} offers={offers} lookAlikesOf={() => []} onAdd={onAdd} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'other_side_says' } });
  fireEvent.change(screen.getByLabelText('By whom'), { target: { value: 'Mirel Tandakar' } });
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'ours' } });
  expect(screen.queryByLabelText('By whom')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).toHaveBeenCalledWith([expect.objectContaining({ standing: 'ours', by: null })]);
  // The typed name is gone, so it is not reported as unsaved when the screen changes.
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'other_side_says' } });
  expect((screen.getByLabelText('By whom') as HTMLInputElement).value).toBe('');
});
