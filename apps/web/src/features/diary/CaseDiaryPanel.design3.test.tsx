// Design stage 3 piece H, decision 25: an empty diary list uses the shared ui/EmptyState with the existing word.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { diaryWord } from '@arzi/core/caseDiaryMessages';
import { CaseDiaryPanel } from './CaseDiaryPanel';

describe('CaseDiaryPanel empty state', () => {
  it('draws the shared empty state with the existing empty word', async () => {
    const view = render(
      <CaseDiaryPanel entries={[]} legacy={{ nextDate: null, orderNote: '' }} undoableId={null}
        onAdd={vi.fn()} onChange={vi.fn()} onRemove={vi.fn()} onUndo={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole('button', { name: diaryWord('en', 'diary.summary') }));
    const empty = view.container.querySelector('.empty-state');
    expect(empty).not.toBeNull();
    expect(empty?.textContent).toContain(diaryWord('en', 'diary.empty'));
  });
});
