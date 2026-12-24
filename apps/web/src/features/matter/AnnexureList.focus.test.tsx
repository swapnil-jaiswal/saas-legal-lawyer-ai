// Delete and the second press of Number again take the pressed button away: the keyboard stays in the list. Invented data.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Annexure } from '@arzi/core/matter';
import type { CourtTemplate } from '@arzi/core/template';
import { AnnexureList } from './AnnexureList';

const template: CourtTemplate = { id: 'test-only', defaultPaperSize: 'A4',
  annexure: { pattern: 'Exhibit Q-{n}', style: 'arabic' }, numbering: {} };
const row = (n: number): Annexure => ({ id: `a${n}`, label: `Exhibit Q-${n}`, description: `Made-up paper ${n}`, date: null,
  attached: false, scanned: false });
const Harness = ({ start }: { start: Annexure[] }) => {
  const [held, setHeld] = useState<Annexure[]>(start);
  return <AnnexureList annexures={held} onChange={setHeld} template={template}
    references={[{ label: 'Exhibit Q-1', place: 'Facts, paragraph 1', sectionId: 'facts', paragraphId: 'f1' }]} />;
};
const removes = (): HTMLElement[] => screen.getAllByRole('button', { name: 'Remove' });
const press = async (button: HTMLElement): Promise<void> => {
  button.focus();
  await userEvent.keyboard('{Enter}');
};

describe('the keyboard in the list of annexures', () => {
  it('goes to the next row, then to the last row, then to the list, and a held Enter removes one annexure only', async () => {
    render(<Harness start={[row(1), row(2), row(3)]} />);
    const rowOf = (at: number) => removes()[at]!.closest('li');
    removes()[1]!.focus();
    await userEvent.keyboard('{Enter>4/}');
    expect(screen.queryByDisplayValue('Made-up paper 2')).toBeNull();
    expect(removes()).toHaveLength(2);
    expect(rowOf(1)).toHaveFocus();
    await press(removes()[1]!);
    expect(removes()).toHaveLength(1);
    expect(rowOf(0)).toHaveFocus();
    await press(removes()[0]!);
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add annexure' }).closest('.card')).toHaveFocus();
  });

  it('goes to the list after Number again, and an ordinary change leaves it alone', async () => {
    render(<Harness start={[row(2), row(1)]} />);
    const again = screen.getByRole('button', { name: 'Number again in this order' });
    await press(again);
    expect(again).toHaveFocus();
    await press(again);
    expect(screen.queryByRole('button', { name: 'Number again in this order' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add annexure' }).closest('.card')).toHaveFocus();
    const box = screen.getByDisplayValue('Made-up paper 1');
    await userEvent.type(box, ' x');
    expect(box).toHaveFocus();
  });
});
