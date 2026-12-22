// C6b: the extra checks of the flag screen: a removal is asked first, a double press acts once, filed papers offer no change.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { CaseFlag } from '@arzi/core/caseFlags';
import { factOf, linkOf, versionOf } from '@arzi/core/caseFixtures';
import { FlagList } from './FlagList';
import { t } from './testWords';

const flag = (over: Partial<CaseFlag> = {}): CaseFlag => ({ link: linkOf('f1', 'e1', versionOf('v1', { content: factOf('Old words.') })), reason: 'corrected',
  paperWords: factOf('Old words.'), registerWords: factOf('New words.'), versionId: 'v2', choices: ['use_new', 'take_out', 'keep'], decided: false, considerCorrection: false, ...over });
const calls = () => ({ onChoose: vi.fn(), onOpenRegister: vi.fn(), onOwnWords: vi.fn() });

it('asks before a fact is taken out, and cancel takes nothing out', () => {
  const c = calls();
  render(<FlagList t={t} flags={[flag()]} filed={false} {...c} />);
  fireEvent.click(screen.getByRole('button', { name: 'Take this fact out of the paper' }));
  expect(c.onChoose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(c.onChoose).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Take this fact out of the paper' })).toBeVisible();
});
it('takes a fact out only on the second, confirming press', () => {
  const c = calls();
  render(<FlagList t={t} flags={[flag()]} filed={false} {...c} />);
  fireEvent.click(screen.getByRole('button', { name: 'Take this fact out of the paper' }));
  fireEvent.click(screen.getByRole('button', { name: 'Take this fact out of the paper' }));
  expect(c.onChoose).toHaveBeenCalledTimes(1);
  expect(c.onChoose).toHaveBeenCalledWith(flag(), 'take_out');
});
it('a double press on a choice does the thing once', () => {
  const c = calls();
  render(<FlagList t={t} flags={[flag()]} filed={false} {...c} />);
  const use = screen.getByRole('button', { name: 'Use the new words' });
  fireEvent.click(use);
  fireEvent.click(use);
  expect(c.onChoose).toHaveBeenCalledTimes(1);
});
it('a second click of a double press is ignored, even before the flags change', () => {
  const c = calls();
  render(<FlagList t={t} flags={[flag()]} filed={false} {...c} />);
  fireEvent.click(screen.getByRole('button', { name: 'Use the new words' }), { detail: 2 });
  expect(c.onChoose).not.toHaveBeenCalled();
});
it('offers no change on a filed paper, only the correction line', () => {
  const c = calls();
  render(<FlagList t={t} flags={[flag({ considerCorrection: true })]} filed={true} {...c} />);
  expect(screen.queryByRole('button', { name: 'Use the new words' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Take this fact out of the paper' })).toBeNull();
  expect(screen.getByText(/Consider whether a correction needs to be moved/)).toBeVisible();
});
it('says yes to the paper’s own edit with a reason', () => {
  const c = calls();
  const own = flag({ reason: 'own_words', choices: [] });
  render(<FlagList t={t} flags={[own]} filed={false} {...c} />);
  fireEvent.click(screen.getByRole('button', { name: 'Things have changed since' }));
  expect(c.onOwnWords).toHaveBeenCalledWith(own, 'later');
});
it('shows no paper-words block when the item has left the paper', () => {
  const c = calls();
  render(<FlagList t={t} flags={[flag({ paperWords: null, reason: 'withdrawn', choices: ['keep'] })]} filed={false} {...c} />);
  expect(screen.getByText('New words.')).toBeVisible();
  expect(screen.queryByText('Old words.')).toBeNull();
  expect(screen.getByText('Taken off the list')).toBeVisible();
});
