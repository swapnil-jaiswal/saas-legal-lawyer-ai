// An approval at 22:30 UTC falls on the next morning in India, and the register names that day everywhere.
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { entryOf, factOf, versionOf } from '@arzi/core/caseFixtures';
import type { TakeRow } from '@arzi/core/caseTaking';
import { EntryConflict } from './EntryConflict';
import { RegisterEntries } from './RegisterEntries';
import { TakeList } from './TakeList';
import { stampDay } from './stampDay';
import { t } from './testWords';

afterEach(cleanup);
const LATE = '2031-03-01T22:30:00.000Z';
const first = versionOf('v1', { content: factOf('Sealed in April.'), approvedAt: LATE });
const second = versionOf('v2', { content: factOf('Sealed in May.'), approvedAt: LATE, reason: 'corrected', after: ['v1'] });

it('reads the day in India and leaves a stamp that is no time as it is', () => {
  expect(stampDay(LATE, t)).toBe('2 March 2031');
  expect(stampDay('2031-03-01T18:29:59.000Z', t)).toBe('1 March 2031');
  expect(stampDay('unknown', t)).toBe('unknown');
});

it('names the Indian day in the register, its history and the conflict view', () => {
  const list = render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e1', first, second)]} lookAlikes={[]}
    onNew={vi.fn()} onVersion={vi.fn()} onWithdraw={vi.fn()} onSettle={vi.fn()} />);
  expect(list.container.textContent!.match(/Approved by you on 2 March 2031/g)).toHaveLength(2);
  const conflict = render(<EntryConflict t={t} thisDeviceId="dev-a" versions={[first, second]} onPick={vi.fn()} onType={vi.fn()} onClose={vi.fn()} />);
  expect(conflict.container.textContent!.match(/Approved by you on 2 March 2031/g)).toHaveLength(2);
});

it('gives the History summary a 44 px touch target', () => {
  const { container } = render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e1', first, second)]} lookAlikes={[]}
    onNew={vi.fn()} onVersion={vi.fn()} onWithdraw={vi.fn()} onSettle={vi.fn()} />);
  expect((container.querySelector('summary') as HTMLElement).style.minHeight).toBe('44px');
});

it('names the Indian day on the take list, for an entry and for the last sync', () => {
  const row: TakeRow = { entryId: 'e1', itemKind: 'fact', version: first, way: 'tick', refusal: null, fresh: true };
  const { container } = render(<TakeList t={t} rows={[row]} value={[]} lastSyncedAt={LATE} heldOrder={null} notYet={[]} changed={[]}
    onChange={vi.fn()} onAddAndTake={async () => true} />);
  expect(container.textContent).toContain('Approved by you on 2 March 2031');
  expect(container.textContent).toContain('last synced 2 March 2031');
});
