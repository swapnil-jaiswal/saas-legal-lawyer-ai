// A list that leaves out an offer while its save is still out, then offers it again, never sends it a second time.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { PaperOffer } from '@arzi/core/caseEntries';
import { factOf } from '@arzi/core/caseFixtures';
import { TakeList } from './TakeList';
import { t } from './testWords';

const one: PaperOffer = { itemKind: 'fact', itemId: 'p1', content: factOf('Notice was served.'), link: null };

it('does not send an offer a second time when the list drops it and offers it again while the save is out', () => {
  const onAddAndTake = vi.fn(() => new Promise<boolean>(() => {}));
  const list = (notYet: PaperOffer[]) => (
    <TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={notYet} onChange={() => {}}
      onAddAndTake={onAddAndTake} changed={[]} />);
  const view = render(list([one]));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Notice was served.' }));
  view.rerender(list([]));
  view.rerender(list([one]));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Notice was served.' }));
  expect(onAddAndTake).toHaveBeenCalledTimes(1);
});
