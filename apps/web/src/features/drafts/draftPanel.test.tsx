// The New draft panel and the list tools beside it: while the panel is open the search and the filters stand aside,
// but the list itself stays in its place under the dim; the tools come back when the panel closes.
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { DraftMeta } from '@arzi/core/types';
import { DraftsSearch } from './DraftsSearch';
import { NewDraftForm } from './NewDraftForm';
import { setDraftPanelOpen } from './draftPanel';

const meta = (n: number): DraftMeta => ({
  id: `d${n}`,
  title: `Invented writ petition ${n}`,
  status: 'in_progress',
  dueDate: null,
  urgent: false,
  nextDate: null,
  orderNote: '',
  paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
});

// Eight drafts: enough for the search and the filters to be offered at all (Fable 12).
const drafts = [1, 2, 3, 4, 5, 6, 7, 8].map(meta);
const STATUSES = ['in_progress'] as const;
const noop = (): void => {};
const onClose = vi.fn();

describe('New draft panel and the list tools', () => {
  it('hides the search and the filters while the panel is open, keeps the list, and shows the tools again on close', () => {
    const { rerender } = render(
      <div>
        <div id="new-draft-form">
          <NewDraftForm onCreate={vi.fn()} onClose={onClose} open />
        </div>
        <DraftsSearch drafts={drafts} today="2026-12-12" store={null} onOpen={noop} onUpdateMeta={async () => true}
          statuses={[...STATUSES]} />
      </div>,
    );
    // The panel is in front: no search field, no Filters toggle, but every row of the list is still there behind it.
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    expect(screen.queryByRole('search')).toBeNull();
    expect(document.querySelectorAll('.draft-row__open')).toHaveLength(8);
    // No spacer a screen tall is left behind the panel.
    expect(Array.from(document.querySelectorAll<HTMLElement>('div')).some((el) => el.style.height === '100vh')).toBe(false);

    // The shell closes the panel: the tools come back and the list is unchanged.
    rerender(
      <div>
        <div id="new-draft-form" hidden>
          <NewDraftForm onCreate={vi.fn()} onClose={onClose} open={false} />
        </div>
        <DraftsSearch drafts={drafts} today="2026-12-12" store={null} onOpen={noop} onUpdateMeta={async () => true}
          statuses={[...STATUSES]} />
      </div>,
    );
    expect(screen.getByRole('search')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelectorAll('.draft-row__open')).toHaveLength(8);

    act(() => {
      setDraftPanelOpen(true);
    });
    expect(screen.queryByRole('search')).toBeNull();
    expect(document.querySelectorAll('.draft-row__open')).toHaveLength(8);
    // Put the shared flag back so no test after this one sees it open.
    act(() => {
      setDraftPanelOpen(false);
    });
  });

  it('offers the search and the filters only from 8 drafts', () => {
    const { rerender } = render(
      <DraftsSearch drafts={drafts.slice(0, 7)} today="2026-12-12" store={null} onOpen={noop} onUpdateMeta={async () => true}
        statuses={[...STATUSES]} />,
    );
    // Seven drafts: the list alone, every row shown, no search and no Filters.
    expect(screen.queryByRole('search')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Filters/ })).toBeNull();
    expect(document.querySelectorAll('.draft-row__open')).toHaveLength(7);
    rerender(
      <DraftsSearch drafts={drafts} today="2026-12-12" store={null} onOpen={noop} onUpdateMeta={async () => true}
        statuses={[...STATUSES]} />,
    );
    expect(screen.getByRole('search')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Filters/ })).toBeInTheDocument();
    expect(document.querySelectorAll('.draft-row__open')).toHaveLength(8);
  });
});
