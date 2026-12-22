// W3: the advocate table. Counts only (the wire shape carries no ids or grants), blocked rows first, the nearest limit
// and the refusal shown in plain words.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { AdvocateRow, RefusedBy } from '@arzi/core/apiAdmin';
import { AdvocateTable, nearestLimit, refusalText } from './AdvocateTable';
import { renderHindi } from '../i18n/testing';

/** The text of one body cell (row index counts the header row, so the first advocate is row 1). */
const cell = (rowIndex: number, column: number): HTMLElement => {
  const rowEl = screen.getAllByRole('row')[rowIndex];
  if (rowEl === undefined) throw new Error(`row ${rowIndex} missing`);
  const found = within(rowEl).getAllByRole('cell')[column];
  if (found === undefined) throw new Error(`cell ${column} missing`);
  return found;
};

const row = (
  email: string,
  o: {
    bound?: boolean;
    drafts?: [number, number, number?];
    summary?: [number, number, number?];
    ik?: [number, number, number?];
    dictation?: [number, number, number?];
    refusedBy?: Partial<Record<'drafting' | 'ik' | 'dictation', RefusedBy>>;
  } = {},
): AdvocateRow => {
  const count = ([used, limit, bonus]: [number, number, number?]) => ({ used, limit, bonus: bonus ?? 0 });
  return {
    email,
    bound: o.bound ?? false,
    counts: {
      drafts: count(o.drafts ?? [0, 5]),
      summaryReview: count(o.summary ?? [0, 4]),
      ikMicroUsd: count(o.ik ?? [0, 5_000_000]),
      dictationSeconds: count(o.dictation ?? [0, 1800]),
    },
    refusedBy: {
      drafting: o.refusedBy?.drafting ?? null,
      ik: o.refusedBy?.ik ?? null,
      dictation: o.refusedBy?.dictation ?? null,
    },
  };
};

describe('AdvocateTable: order and filters', () => {
  const rows: AdvocateRow[] = [
    row(('zed' + '@' + 'example.com'), { bound: true }),
    row(('blocked-b' + '@' + 'example.com'), { refusedBy: { dictation: 'dictationAccount' } }),
    row(('amy' + '@' + 'example.com'), { bound: true }),
    row(('blocked-a' + '@' + 'example.com'), { refusedBy: { drafting: 'drafts' } }),
  ];

  it('puts blocked rows first, then sorts by email', () => {
    render(<AdvocateTable rows={rows} onSelect={() => undefined} />);
    const shown = screen.getAllByRole('row').slice(1).map((_r, index) => cell(index + 1, 0).textContent);
    expect(shown).toEqual([
      ('blocked-a' + '@' + 'example.com'),
      ('blocked-b' + '@' + 'example.com'),
      ('amy' + '@' + 'example.com'),
      ('zed' + '@' + 'example.com'),
    ]);
  });

  it('finds by email, case-insensitively, and can show only blocked rows', () => {
    const { rerender } = render(<AdvocateTable rows={rows} query="AMY" onSelect={() => undefined} />);
    expect(screen.getAllByRole('row')).toHaveLength(2);
    rerender(<AdvocateTable rows={rows} blockedOnly query="example" onSelect={() => undefined} />);
    const shown = screen.getAllByRole('row').slice(1).map((_r, index) => cell(index + 1, 0).textContent);
    expect(shown).toEqual([('blocked-a' + '@' + 'example.com'), ('blocked-b' + '@' + 'example.com')]);
  });

  it('opens a row by its email', () => {
    const onSelect = vi.fn();
    render(<AdvocateTable rows={rows} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: ('amy' + '@' + 'example.com') }));
    expect(onSelect).toHaveBeenCalledWith(('amy' + '@' + 'example.com'));
  });

  it('shows counts, access, the nearest limit and the refusal in plain words', () => {
    render(
      <AdvocateTable
        rows={[row(('near' + '@' + 'example.com'), { bound: true, drafts: [4, 5], summary: [3, 4] })]}
        onSelect={() => undefined}
      />,
    );
    expect(cell(1, 1).textContent).toBe('Signed in');
    // drafts 4/5 (0.8) is nearer the limit than summary 3/4 (0.75).
    expect(cell(1, 2).textContent).toBe('Drafts 4 of 5');
    expect(cell(1, 3).textContent).toBe('—');
  });

  it('names the refused service when more than one service is refused', () => {
    render(
      <AdvocateTable
        rows={[
          row(('two' + '@' + 'example.com'), {
            refusedBy: { drafting: 'paused', ik: 'ikAccount' },
            drafts: [2, 5],
            ik: [5_000_000, 5_000_000],
          }),
        ]}
        onSelect={() => undefined}
      />,
    );
    expect(cell(1, 3).textContent).toBe('Drafting: Paused; IK: IK account limit');
  });
});

describe('AdvocateTable: the advocate note', () => {
  const noted: AdvocateRow[] = [
    { ...row(('noted' + '@' + 'example.com'), { bound: true }), note: 'Delhi High Court, Court 32' },
    row(('plain' + '@' + 'example.com'), { bound: true }),
  ];

  it('shows the note under the email, in one cut line with the full text in the title', () => {
    render(<AdvocateTable rows={noted} onSelect={() => undefined} />);
    const emailCell = cell(1, 0);
    const note = within(emailCell).getByText('Delhi High Court, Court 32');
    expect(note).toHaveClass('admin-advocates__note');
    expect(note).toHaveAttribute('title', 'Delhi High Court, Court 32');
    // The plain row carries no note line at all.
    expect(cell(2, 0).querySelector('.admin-advocates__note')).toBeNull();
  });

  it('finds an advocate by a word of the note, ignoring case', () => {
    const { rerender } = render(<AdvocateTable rows={noted} query="cOurT 32" onSelect={() => undefined} />);
    const shown = screen.getAllByRole('row').slice(1).map((_r, index) => cell(index + 1, 0).textContent);
    expect(shown).toEqual([('noted' + '@' + 'example.com') + 'Delhi High Court, Court 32']);
    rerender(<AdvocateTable rows={noted} query="chamber" onSelect={() => undefined} />);
    expect(screen.getByText('No advocate matches.')).toBeInTheDocument();
  });
});

describe('AdvocateTable: helpers', () => {
  it('says seconds when dictation is the nearest limit', () => {
    render(<AdvocateTable rows={[row(('amy' + '@' + 'example.com'), { dictation: [600, 1800] })]} onSelect={() => undefined} />);
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Dictation 600 of 1800 s');
  });

  it('picks the limit closest to its ceiling, and a zero limit is at the limit', () => {
    expect(nearestLimit(row(('a' + '@' + 'example.com'), { drafts: [1, 5], dictation: [1800, 1800] }).counts)).toEqual({
      kind: 'dictationSeconds',
      used: 1800,
      limit: 1800,
      share: 1,
    });
    const zero = nearestLimit(row(('b' + '@' + 'example.com'), { summary: [0, 0] }).counts);
    expect(zero.kind).toBe('summaryReview');
    expect(zero.share).toBe(1);
  });

  it('never shows an empty refusal as a word', () => {
    expect(refusalText({ drafting: null, ik: null, dictation: null })).toBe('—');
    expect(refusalText({ drafting: 'not_allowed', ik: null, dictation: null })).toBe('Not allowed');
  });

  it('shows the new-matter line under a drafting refusal that only blocks new matters', () => {
    const rows = [{
      ...row(('amy' + '@' + 'example.com'), { refusedBy: { drafting: 'drafts' } }),
      draftingNewMatterOnly: true,
    }];
    const first = render(<AdvocateTable rows={rows} onSelect={() => undefined} />);
    expect(cell(1, 3)).toHaveTextContent('Drafts limit');
    expect(cell(1, 3)).toHaveTextContent('Drafts on matters already started can continue.');
    first.unmount();
    const plain = [row(('bob' + '@' + 'example.com'), { refusedBy: { drafting: 'drafts' } })];
    render(<AdvocateTable rows={plain} onSelect={() => undefined} />);
    expect(screen.queryByText('Drafts on matters already started can continue.')).toBeNull();
  });

  it('shows the smallest-draft line under a drafting refusal judged on the smallest draft, also in Hindi', () => {
    const rows = [{
      ...row(('amy' + '@' + 'example.com'), { refusedBy: { drafting: 'drafts' } }),
      draftingSmallestDraft: true,
    }];
    const first = render(<AdvocateTable rows={rows} onSelect={() => undefined} />);
    expect(cell(1, 3)).toHaveTextContent('Drafts limit');
    expect(cell(1, 3)).toHaveTextContent('On the smallest draft; a larger document may be stopped earlier.');
    first.unmount();
    const hindi = renderHindi(<AdvocateTable rows={rows} onSelect={() => undefined} />);
    expect(cell(1, 3)).toHaveTextContent('सबसे छोटे मसौदे के आधार पर; बड़ा दस्तावेज़ पहले भी रुक सकता है।');
    hindi.unmount();
    const plain = [row(('bob' + '@' + 'example.com'), { refusedBy: { drafting: 'drafts' } })];
    const second = render(<AdvocateTable rows={plain} onSelect={() => undefined} />);
    expect(screen.queryByText('On the smallest draft; a larger document may be stopped earlier.')).toBeNull();
    second.unmount();
  });

  it('shows the drafting state as unreadable when the counters could not be read', () => {
    const rows = [{ ...row(('amy' + '@' + 'example.com')), draftingUnreadable: true }];
    render(<AdvocateTable rows={rows} onSelect={() => undefined} />);
    expect(cell(1, 3)).toHaveTextContent('Could not be read');
  });
});
