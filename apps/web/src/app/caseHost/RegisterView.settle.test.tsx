// Settling a conflict by typing keeps the entry's kind, and a save refused because the paper moved says so.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { caseRecordOf, dateOf, entryOf, matterOf, paperOf, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import { entryState } from '@arzi/core/caseState';
import { RegisterView } from './RegisterView';
import { world } from './testHost';

afterEach(cleanup);
const inCase = (id: string) => paperOf(id, linkPaper(matterOf(), id, 'd1'));
const show = (w: ReturnType<typeof world>) => {
  const guard = vi.fn((action: () => void) => { action(); });
  const view = () => <RegisterView host={w.host()} paper={w.paper()} guard={guard} onDeleted={() => {}} />;
  const { rerender } = render(view());
  return { again: () => rerender(view()) };
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(within(screen.getByLabelText('Words').closest('form')!).getByRole('button', { name: 'Save' }));

it('settling a date conflict by typing starts from a conflicting version, keeps its kind and saves', async () => {
  const split = entryOf('e2', versionOf('w1', { content: dateOf('Notice served.', '2031-01-09') }),
    versionOf('w2', { content: dateOf('Notice served later.', '2031-01-10'), device: 'dev-b' }));
  const w = world({ records: [caseRecordOf({ entries: [split] })], drafts: [inCase('d1')],
    matter: linkPaper(matterOf(), 'd1', 'd1') });
  show(w);
  fireEvent.click(screen.getByRole('button', { name: 'Settle it first' }));
  fireEvent.click(screen.getByRole('button', { name: 'Type other words' }));
  // No kind switch: the form is a date form, starting from one conflicting version's words.
  expect(screen.queryByRole('radio', { name: 'Fact' })).toBeNull();
  expect((screen.getByLabelText('Words') as HTMLTextAreaElement).value).toBe('Notice served.');
  type('Words', 'Notice served again.');
  fireEvent.change(screen.getByLabelText('Reason for the change'), { target: { value: 'corrected' } });
  save();
  await waitFor(() => expect(entryState(w.rows.get('d1')!.entries[0]!)).toMatchObject({
    kind: 'usable', version: { reason: 'corrected', content: { kind: 'date', text: 'Notice served again.' } } }));
});
