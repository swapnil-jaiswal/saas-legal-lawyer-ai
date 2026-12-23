// C3b repair: one guard for the whole conflict, so a quick press of a second side does nothing.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { factOf, versionOf } from '@arzi/core/caseFixtures';
import { EntryConflict, PRESS_GAP_MS } from './EntryConflict';
import { t } from './testWords';

const sideA = versionOf('vA', { content: factOf('Sealed in April.'), device: 'dev-a' });
const sideB = versionOf('vB', { content: factOf('Sealed in May.'), device: 'dev-b' });
const versions = [sideA, sideB];

afterEach(() => { vi.useRealTimers(); });

it('picking side A and then side B quickly sends only the first pick', () => {
  const onPick = vi.fn();
  render(<EntryConflict t={t} thisDeviceId="dev-a" versions={versions} onPick={onPick} onType={() => {}} onClose={() => {}} />);
  const picks = screen.getAllByRole('button', { name: 'Use these words' });
  fireEvent.click(picks[0]!);
  fireEvent.click(picks[1]!);
  expect(onPick).toHaveBeenCalledTimes(1);
  expect(onPick).toHaveBeenCalledWith(sideA);
});

it('a pick of the same side twice quickly is sent once, and type words and cancel still work after it', () => {
  const onPick = vi.fn();
  const onType = vi.fn();
  const onClose = vi.fn();
  render(<EntryConflict t={t} thisDeviceId="dev-a" versions={versions} onPick={onPick} onType={onType} onClose={onClose} />);
  const first = screen.getAllByRole('button', { name: 'Use these words' })[0]!;
  fireEvent.click(first);
  fireEvent.click(first);
  fireEvent.click(screen.getByRole('button', { name: 'Type other words' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onPick).toHaveBeenCalledTimes(1);
  expect(onType).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('takes the next pick once the gap has passed', () => {
  vi.useFakeTimers();
  const onPick = vi.fn();
  render(<EntryConflict t={t} thisDeviceId="dev-a" versions={versions} onPick={onPick} onType={() => {}} onClose={() => {}} />);
  const picks = screen.getAllByRole('button', { name: 'Use these words' });
  fireEvent.click(picks[0]!);
  act(() => { vi.advanceTimersByTime(PRESS_GAP_MS + 1); });
  fireEvent.click(picks[1]!);
  expect(onPick).toHaveBeenCalledTimes(2);
  expect(onPick).toHaveBeenLastCalledWith(sideB);
});
