// Repair round: an order's conflict card labels the state and shows its finality, as the flag view does.
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { orderOf, versionOf } from '@arzi/core/caseFixtures';
import { EntryConflict, versionRows } from './EntryConflict';
import { t } from './testWords';

it('labels the order state and shows finality, so two differing orders can be told apart', () => {
  const interim = versionOf('w1', { content: orderOf('The shop shall stay shut.'), device: 'dev-a' });
  const final = versionOf('w2', { content: { ...orderOf('The shop shall stay shut.'), finality: 'final' as const }, device: 'dev-b' });
  const rows = versionRows(t, interim);
  expect(rows.some((row) => row.label === 'State of the order' && row.value === 'In force')).toBe(true);
  expect(rows.some((row) => row.label === 'Final or interim' && row.value === 'Interim')).toBe(true);
  expect(rows.some((row) => row.label === 'Order')).toBe(false);
  render(<EntryConflict t={t} thisDeviceId="dev-a" versions={[interim, final]} onPick={() => {}} onType={() => {}} onClose={() => {}} />);
  expect(screen.getByText('Interim')).toBeVisible();
  expect(screen.getByText('Final')).toBeVisible();
});
