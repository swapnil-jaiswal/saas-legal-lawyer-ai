// After a case is joined, a register that can't be read or is missing says so, with a way to read it again. A record
// that was held keeps the list and the typed words.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { paperFact, matterOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import { translate } from '@arzi/core/i18n';
import type { CaseRegisterState } from '../../contractCaseRegister';
import { GiveView } from './GiveView';
import { world } from './testHost';

afterEach(cleanup);
const facts = [paperFact('f1', 'The shop was sealed.')];
const matter = linkPaper(matterOf({ facts }), 'd1', 'd1');
const guard = (action: () => void) => { action(); };
const onClose = vi.fn();
const view = (w: ReturnType<typeof world>, state: Partial<CaseRegisterState>) => {
  const host = w.host();
  return <GiveView host={{ ...host, state: { ...host.state, ...state } }} paper={w.paper()} guard={guard} onClose={onClose} />;
};

it('says the register can not be read and Try again reads it again', () => {
  const w = world({ matter });
  render(view(w, { record: null, error: 'The case register could not be read.' }));
  expect(screen.getByRole('alert').textContent).toBe('The case register could not be read.');
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(w.reload).toHaveBeenCalledTimes(1);
});
it('says the register is not on this device when it is missing and nothing was held', () => {
  const w = world({ matter });
  render(view(w, { record: 'missing', error: null }));
  expect(screen.getByRole('alert').textContent).toBe(translate('en', 'case_register.missing'));
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(w.reload).toHaveBeenCalledTimes(1);
});
it('draws nothing while the register is still loading', () => {
  const w = world({ matter });
  const { container } = render(view(w, { record: null, error: null }));
  expect(container.innerHTML).toBe('');
});
it('keeps the list when a record was held and the register can not be read now', () => {
  const w = world({ matter });
  const { rerender } = render(view(w, {}));
  expect(screen.getByRole('checkbox', { name: 'The shop was sealed.' })).toBeTruthy();
  rerender(view(w, { record: null, error: 'The case register could not be read.' }));
  expect(screen.getByRole('checkbox', { name: 'The shop was sealed.' })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});
