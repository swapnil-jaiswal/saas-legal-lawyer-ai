// C3b: a version says "This device" or "Another device" beside its day, in the history and in the conflict view.
import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { entryOf, factOf, versionOf } from '@arzi/core/caseFixtures';
import { EntryConflict } from './EntryConflict';
import { RegisterEntries } from './RegisterEntries';
import { t } from './testWords';

const earlier = versionOf('v1', { content: factOf('Sealed in April.'), device: 'dev-a' });
const v2 = versionOf('v2', { content: factOf('Sealed in May.'), reason: 'corrected', after: ['v1'], device: 'dev-b' });
const none = { onNew: vi.fn(), onVersion: vi.fn(), onWithdraw: vi.fn(), onSettle: vi.fn() };

it('the history says "This device" for the version this device wrote and "Another device" for the other', () => {
  const { container } = render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e1', earlier, v2)]} lookAlikes={[]} {...none} />);
  expect(container.textContent).toMatch(/This device/);
  expect(container.textContent).toMatch(/Another device/);
  expect(container.textContent).not.toMatch(/dev-a|dev-b/);
});

it('the conflict view says which side is this device and which is another, with the day of each', () => {
  const { container } = render(<EntryConflict t={t} thisDeviceId="dev-b" versions={[earlier, v2]} onPick={() => {}} onType={() => {}} onClose={() => {}} />);
  const sides = container.querySelectorAll('li');
  expect(sides[0]!.textContent).toMatch(/Another device/);
  expect(sides[0]!.textContent).toMatch(/Approved by you on 1 March 2031/);
  expect(sides[1]!.textContent).toMatch(/This device/);
  expect(container.textContent).not.toMatch(/dev-a|dev-b/);
});
