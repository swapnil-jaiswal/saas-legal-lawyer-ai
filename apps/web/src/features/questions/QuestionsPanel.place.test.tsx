// @vitest-environment jsdom
// A contradiction says where it stands when the workspace can tell, and reads as before when it cannot.
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuestionsPanel } from './QuestionsPanel';

afterEach(cleanup);

const found = { id: 'k1', kind: 'annexure_unknown' as const, sectionIds: ['facts' as const], paragraphIds: ['p1'],
  message: 'Annexure not in the list' };

describe('the place of a contradiction', () => {
  it('stands above the finding', () => {
    render(<QuestionsPanel questions={[]} contradictions={[found]} limit={null} onAnswer={vi.fn()} onDismiss={vi.fn()}
      placeOf={() => 'Facts, paragraph 5'} />);
    const row = within(screen.getByRole('list', { name: 'Contradictions' }));
    expect(row.getByText('Facts, paragraph 5')).toBeTruthy();
    expect(row.getByText('Annexure not in the list')).toBeTruthy();
  });
});
