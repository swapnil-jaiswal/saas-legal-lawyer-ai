// The drafts search in Hindi: the type filter reads in Hindi, a search finds the Hindi and the English name, and the
// English screen reads as it did before.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import { fakeStore, record } from '../../app/appFakes';
import { DraftsSearch } from './DraftsSearch';

const statuses: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived'];
const body = () => ({ kind: 'matter', version: 1, entryMode: 'interview', parties: [], caseDetails: {}, diary: [] });
const draftA = record({ id: 'a', title: 'Invented writ A', docType: 'petition' }, body());
const draftB = record({ id: 'b', title: 'Invented appeal B', docType: 'first_appeal' }, body());
// Fable 12: the search and the filters come only from 8 drafts; six spare drafts no search here finds make it eight.
const spares = [1, 2, 3, 4, 5, 6].map((n) => record({ id: `s${n}`, title: `Spare matter ${n}`, docType: 'rejoinder' }, body()));
const stored = () => fakeStore([draftA, draftB, ...spares]);
// Decision F-D: a row is opened by one button covering it, named with the draft's title. So the title a row is read
// by is that button's name, the first button of the row (the Edit dates fold follows it).
const titles = (): string[] =>
  screen.queryAllByRole('listitem').map((row) => within(row).getAllByRole('button')[0]?.getAttribute('aria-label') ?? '');

const renderList = (lang: 'en' | 'hi') => {
  const fake = stored();
  const drafts: DraftMeta[] = [...fake.rows.values()].map((r) => r.meta);
  const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate(lang, key, params);
  render(<DraftsSearch drafts={drafts} today="2026-12-13" store={fake.store} onOpen={vi.fn()}
    onUpdateMeta={vi.fn()} statuses={statuses} t={t} />);
  return t;
};

describe('DraftsSearch in Hindi', () => {
  it('shows the Hindi type names in the filter and finds a draft by both names', async () => {
    const t = renderList('hi');
    await waitFor(() => expect(titles()).toHaveLength(8));
    // The filters are folded behind the Hindi heading until the advocate opens them.
    fireEvent.click(screen.getByRole('button', { name: t('design_e.filters', { count: 0 }) }));
    expect(screen.getByRole('option', { name: t('doctype.title.petition') })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: t('doctype.title.first_appeal') })).toBeInTheDocument();

    const search = (text: string) =>
      fireEvent.change(screen.getByLabelText(t('draft_search.label')), { target: { value: text } });
    search('रिट याचिका');
    expect(titles()).toEqual(['Invented writ A']);
    search('Writ petition');
    expect(titles()).toEqual(['Invented writ A']);
    search('प्रथम अपील');
    expect(titles()).toEqual(['Invented appeal B']);
    search('First appeal');
    expect(titles()).toEqual(['Invented appeal B']);
  });

  it('leaves the English screen unchanged', async () => {
    const t = renderList('en');
    await waitFor(() => expect(titles()).toHaveLength(8));
    fireEvent.click(screen.getByRole('button', { name: t('design_e.filters', { count: 0 }) }));
    expect(screen.getByRole('option', { name: 'Writ petition' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'First appeal' })).toBeInTheDocument();
  });
});
