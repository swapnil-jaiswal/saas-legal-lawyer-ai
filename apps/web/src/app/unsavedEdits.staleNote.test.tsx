// The alert that a switched-off edit was not saved goes once its words are saved, discarded or can be saved again.
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useUnsavedGuard } from './unsavedEdits';
import type { UnsavedEdits } from './unsavedEdits';

afterEach(cleanup);
let edits: UnsavedEdits;
function H() { const g = useUnsavedGuard(); edits = g.edits; return (<><button onClick={() => g.guard(() => {})}>Leave</button>{g.choice}</>); }
it.each([['saved or discarded', true], ['switched on again', false]])('the not-saved alert goes once the words are %s', async (_name, gone) => {
  const e = { save: vi.fn(() => true), discard: vi.fn() };
  render(<H />);
  edits.report('reference_paper:p:1', e);
  await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
  edits.report('reference_paper:p:1', { ...e, blocked: 'off', blockedNote: 'not saved' });
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(screen.getByRole('alert')).toHaveTextContent('not saved');
  // News of another edit leaves it.
  act(() => { edits.report('paragraph:x', null); });
  expect(screen.getByRole('alert')).toBeInTheDocument();
  act(() => { edits.report('reference_paper:p:1', gone ? null : e); });
  expect(screen.queryByRole('alert')).toBeNull();
});
