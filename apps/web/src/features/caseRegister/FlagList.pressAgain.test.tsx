// C6b: a press works again once the short gap has passed, so a refused answer does not leave the button dead.
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CaseFlag } from '@arzi/core/caseFlags';
import { factOf, linkOf, versionOf } from '@arzi/core/caseFixtures';
import { FlagList } from './FlagList';
import { t } from './testWords';

afterEach(() => { vi.useRealTimers(); });

const flag = (over: Partial<CaseFlag> = {}): CaseFlag => ({ link: linkOf('f1', 'e1', versionOf('v1', { content: factOf('Old words.') })), reason: 'corrected',
  paperWords: factOf('Old words.'), registerWords: factOf('New words.'), versionId: 'v2', choices: ['use_new', 'take_out', 'keep'], decided: false, considerCorrection: false, ...over });
const calls = () => ({ onChoose: vi.fn(), onOpenRegister: vi.fn(), onOwnWords: vi.fn() });

it('lets the same choice work again after the gap, with the flags unchanged, and a quick double press still acts once', () => {
  vi.useFakeTimers();
  const c = calls();
  const same = [flag()];
  render(<FlagList t={t} flags={same} filed={false} {...c} />);
  const use = screen.getByRole('button', { name: 'Use the new words' });
  fireEvent.click(use);
  fireEvent.click(use);
  expect(c.onChoose).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1000);
  fireEvent.click(use);
  expect(c.onChoose).toHaveBeenCalledTimes(2);
  expect(c.onChoose).toHaveBeenLastCalledWith(flag(), 'use_new');
});
