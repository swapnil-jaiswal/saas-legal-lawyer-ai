// A version-limit refusal says how many versions the entry it was for held when the write was refused, even when the
// entry is no longer in the record read after it.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { caseRecordOf, entryOf, matterOf, paperOf, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import { RegisterView } from './RegisterView';
import type { CaseHost } from './contract';
import { world } from './testHost';

const inCase = (id: string) => paperOf(id, linkPaper(matterOf(), id, 'd1'));
const full = entryOf('e1', ...Array.from({ length: 50 }, (_, i) => versionOf(`v${i + 1}`, i === 0 ? {} : { reason: 'later', after: [`v${i}`] })));

it('the version limit counts the versions the refused entry held, also when that entry is gone from the record read later', async () => {
  const w = world({ records: [caseRecordOf({ entries: [full] })], drafts: [inCase('d1'), inCase('d2')], matter: linkPaper(matterOf(), 'd1', 'd1') });
  const guard = vi.fn((action: () => void) => { action(); });
  const view = (host: CaseHost) => <RegisterView host={host} paper={w.paper()} guard={guard} onDeleted={vi.fn()} />;
  const { rerender } = render(view(w.host()));
  fireEvent.click(screen.getByRole('button', { name: 'Change this entry' }));
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'The shop was sealed twice.' } });
  fireEvent.change(screen.getByLabelText('Reason for the change'), { target: { value: 'corrected' } });
  fireEvent.click(within(screen.getByLabelText('Words').closest('form')!).getByRole('button', { name: 'Save' }));
  expect(await screen.findByText(/This one has/)).toHaveTextContent('An entry holds at most 50 versions. This one has 50.');
  const later = w.host();
  later.state.record = caseRecordOf({ entries: [] });
  rerender(view(later));
  expect(screen.getByText(/This one has/)).toHaveTextContent('This one has 50.');
  expect(screen.getByText(/This one has/)).not.toHaveTextContent('This one has 0.');
});
