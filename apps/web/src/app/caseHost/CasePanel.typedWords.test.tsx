// Words typed in an open entry form stay on the screen when a sync or the delete button takes the case away.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { caseRecordOf, entryOf, matterOf, paperOf, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import { closedCase } from '@arzi/core/caseHostOps';
import { CasePanel } from './CasePanel';
import { world } from './testHost';

afterEach(cleanup);
const make = () => world({ records: [caseRecordOf({ entries: [entryOf('e1', versionOf('v1'))] })],
  drafts: [paperOf('d1', linkPaper(matterOf(), 'd1', 'd1'))], matter: linkPaper(matterOf(), 'd1', 'd1') });
const show = (w: ReturnType<typeof world>) => {
  const guard = vi.fn((a: () => void) => { a(); });
  const view = () => <CasePanel host={w.host()} paper={w.paper()} open guard={guard} onOpen={() => {}} onClose={() => {}} />;
  const r = render(view());
  fireEvent.click(screen.getByRole('button', { name: 'New entry' }));
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'Typed and not saved.' } });
  return { again: () => r.rerender(view()) };
};
it('a sync that brings a deleted record keeps the typed words', () => {
  const w = make();
  const { again } = show(w);
  w.rows.set('d1', closedCase(w.rows.get('d1')!, { at: '2031-03-02T10:00:00.000Z', device: 'dev-b', newId: () => 'x' }));
  again();
  expect(screen.queryByDisplayValue('Typed and not saved.')).toBeTruthy();
});
it('an unread record keeps the typed words', () => {
  const w = make();
  const { again } = show(w);
  w.rows.delete('d1');
  again();
  expect(screen.queryByDisplayValue('Typed and not saved.')).toBeTruthy();
});
it('does not offer to delete the case while an entry form is open', () => {
  const w = make();
  show(w);
  expect(screen.queryByRole('button', { name: 'Delete this case' })).toBeNull();
});
