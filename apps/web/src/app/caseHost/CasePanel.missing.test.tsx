// A paper that names a case whose record is not on this device: the panel says so and offers only Try again, with no
// start form that could make an empty record under the real case's id.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { matterOf, paperOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import { CasePanel } from './CasePanel';
import { world } from './testHost';

afterEach(cleanup);
const guard = (action: () => void) => { action(); };

it('says the register of the case is missing here and offers only Try again, with no start form', () => {
  const matter = linkPaper(matterOf(), 'd1', 'd9');
  const w = world({ records: [], caseId: 'd9', matter, drafts: [paperOf('d1', matter)] });
  render(<CasePanel host={w.host()} paper={w.paper()} open guard={guard} onOpen={() => {}} onClose={() => {}} />);
  expect(screen.getByRole('status').textContent).toBe(translate('en', 'case_register.missing'));
  expect(screen.queryByLabelText('Name of the case')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Start a new case' })).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(w.reload).toHaveBeenCalledTimes(1);
  expect(w.rows.size).toBe(0);
});
