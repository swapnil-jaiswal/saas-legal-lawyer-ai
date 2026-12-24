// A free paper on a fresh account whose Drive answer has not come: the register may start on this device alone, so
// the start form is offered with a plain sentence that Drive will follow. A register store that cannot be read still
// blocks the form. Invented names only.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { CasePanel } from './CasePanel';
import { world } from './testHost';

afterEach(cleanup);
const guard = (action: () => void) => { action(); };

const renderWith = (state: { error: string | null; syncError?: string | null }) => {
  const w = world({ caseId: null });
  const base = w.host();
  const host = { ...base, state: { ...base.state, ...state } };
  render(<CasePanel host={host} paper={w.paper()} open guard={guard} onOpen={() => {}} onClose={() => {}} />);
  return host;
};

it('offers the start form on the device alone when only the Drive sync failed, and says Drive will follow', () => {
  const sync = translate('en', 'case_register.error.not_synced');
  renderWith({ error: sync, syncError: sync });
  expect(screen.getByLabelText('Name of the case')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Start a new case' })).toBeTruthy();
  expect(screen.getByText(translate('en', 'case_register.start_without_drive'))).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});

it('still says the register could not be read and offers no start form when the store itself failed', () => {
  const read = translate('en', 'case_register.error.not_read');
  renderWith({ error: read, syncError: null });
  expect(screen.getByRole('alert').textContent).toBe(read);
  expect(screen.queryByLabelText('Name of the case')).toBeNull();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});
