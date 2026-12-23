// Repair round: cancelling the take-out question puts the focus back on the Take out button it came from.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { CaseFlag } from '@arzi/core/caseFlags';
import { factOf, linkOf, versionOf } from '@arzi/core/caseFixtures';
import { FlagList } from './FlagList';
import { t } from './testWords';

it('returns the focus to the Take out button when the question is cancelled', () => {
  const flag: CaseFlag = { link: linkOf('f1', 'e1', versionOf('v1', { content: factOf('Old words.') })), reason: 'corrected',
    paperWords: factOf('Old words.'), registerWords: factOf('New words.'), versionId: 'v2',
    choices: ['use_new', 'take_out'], decided: false, considerCorrection: false };
  render(<FlagList t={t} flags={[flag]} filed={false} onChoose={vi.fn()} onOpenRegister={vi.fn()} onOwnWords={vi.fn()} />);
  const takeOut = screen.getByRole('button', { name: 'Take this fact out of the paper' });
  fireEvent.click(takeOut);
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Take this fact out of the paper' }));
});
