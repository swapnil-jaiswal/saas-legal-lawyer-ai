// A search typed or pasted the way a paper writes it must still find the draft. Invented data only.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { fakeStore, record } from '../../app/appFakes'
import { DraftsSearch } from './DraftsSearch'

const t = (key: string): string => `[${key}]`
const body = (over: Record<string, unknown>): Record<string, unknown> => ({
  kind: 'matter', version: 1, entryMode: 'interview', parties: [], caseDetails: {}, diary: [], ...over,
})
const wanted = record({ id: 'a', title: 'Zorvan Quill v. State', docType: 'petition' },
  body({ caseDetails: { caseNumber: 'W.P. No. 1234 of 2024' },
    parties: [{ id: 'p', role: 'petitioner', order: 1, name: 'श्री काल्पनिक कुमार', aliases: [], description: '' }] }))
const spares = [1, 2, 3, 4, 5, 6, 7].map((n) => record({ id: `s${n}`, title: `Spare matter ${n}`, docType: 'rejoinder' }, body({})))

const found = async (query: string): Promise<void> => {
  const fake = fakeStore([wanted, ...spares])
  render(<DraftsSearch drafts={[...fake.rows.values()].map((r) => r.meta)} today="2026-12-13" store={fake.store}
    onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={['in_progress']} t={t} />)
  fireEvent.change(screen.getByLabelText('[draft_search.label]'), { target: { value: query } })
  await waitFor(() => {
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((row) => within(row).getAllByRole('button')[0]?.getAttribute('aria-label')))
      .toEqual(['Zorvan Quill v. State'])
  })
}

describe('punctuation around a typed word', () => {
  it.each(['Zorvan,', '"Quill"', '(Zorvan)', 'काल्पनिक।', 'कुमार,', 'Zorvan - State'])('finds %s', found)
})

describe('a case number typed the other way', () => {
  it.each(['1234/2024', '१२३४/२०२४', 'W.P. No. 1234/2024', '1234 of 2024', '1234/2024,'])('finds %s', found)

  it.each(['234/2024', '1234/2023', '123/2024'])('finds nothing for %s', async (query) => {
    const fake = fakeStore([wanted, ...spares])
    render(<DraftsSearch drafts={[...fake.rows.values()].map((r) => r.meta)} today="2026-12-13" store={fake.store}
      onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={['in_progress']} t={t} />)
    await waitFor(() => expect(screen.queryAllByRole('listitem')).toHaveLength(8))
    fireEvent.change(screen.getByLabelText('[draft_search.label]'), { target: { value: 'quill' } })
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1))
    fireEvent.change(screen.getByLabelText('[draft_search.label]'), { target: { value: query } })
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })
})

describe('"versus" between two names', () => {
  it.each(['Zorvan vs State', 'Zorvan vs. State', 'Zorvan versus State', 'Zorvan v/s State', 'Zorvan बनाम State'])(
    'finds a title written with v. for %s', found)
})
