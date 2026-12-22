// C6b: every flag of a paper on one screen.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { CaseFlag } from '@arzi/core/caseFlags';
import { factOf, linkOf, versionOf } from '@arzi/core/caseFixtures';
import { FlagList } from './FlagList';
import { t } from './testWords';

const flag = (over: Partial<CaseFlag> = {}): CaseFlag => ({ link: linkOf('f1', 'e1', versionOf('v1', { content: factOf('Old words.') })), reason: 'corrected',
  paperWords: factOf('Old words.'), registerWords: factOf('New words.'), versionId: 'v2', choices: ['use_new', 'keep'], decided: false, considerCorrection: false, ...over });
const show = (one: CaseFlag, filed = false) => {
  const calls = { onChoose: vi.fn(), onOpenRegister: vi.fn(), onOwnWords: vi.fn() };
  render(<FlagList t={t} flags={[one]} filed={filed} {...calls} />);
  return calls;
};

it('shows both wordings and offers exactly the choices of the flag', () => {
  const { onChoose } = show(flag());
  expect(screen.getByText('Old words.')).toBeVisible();
  expect(screen.getByText('New words.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Take this fact out of the paper' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Use the new words' }));
  expect(onChoose).toHaveBeenCalledWith(flag(), 'use_new');
});
it('offers a filed paper no change and shows the correction line only when it applies', () => {
  show(flag({ choices: [], considerCorrection: true }), true);
  expect(screen.queryByRole('button', { name: /words/ })).toBeNull();
  expect(screen.getByText(/Consider whether a correction needs to be moved/)).toBeVisible();
});
it('sends a conflict to the register', () => {
  const { onOpenRegister } = show(flag({ reason: 'conflict', choices: [], registerWords: null, versionId: null }));
  fireEvent.click(screen.getByRole('button', { name: 'Open the register to settle it' }));
  expect(onOpenRegister).toHaveBeenCalledWith('e1');
});
it('asks once about the paper’s own edit', () => {
  const { onOwnWords } = show(flag({ reason: 'own_words', choices: [] }));
  expect(screen.getByText('Also put this in the case register?')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'No' }));
  expect(onOwnWords).toHaveBeenCalledWith(expect.objectContaining({ reason: 'own_words' }), null);
});
