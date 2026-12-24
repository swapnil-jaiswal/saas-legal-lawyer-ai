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
  it('goes to Remove of the next row, then of the last row, then to Add annexure', async () => {
    render(<Harness start={[row(1), row(2), row(3)]} />);
    await press(removes()[1]!);
    expect(screen.queryByDisplayValue('Made-up paper 2')).toBeNull();
    expect(removes()[1]).toHaveFocus();
    await press(removes()[1]!);
    expect(removes()).toHaveLength(1);
    expect(removes()[0]).toHaveFocus();
    await press(removes()[0]!);
    expect(screen.getByRole('button', { name: 'Add annexure' })).toHaveFocus();
  });

  it('goes to Add annexure after Number again, and an ordinary change leaves it alone', async () => {
    render(<Harness start={[row(2), row(1)]} />);
    const again = screen.getByRole('button', { name: 'Number again in this order' });
    await press(again);
    expect(again).toHaveFocus();
    await press(again);
    expect(screen.queryByRole('button', { name: 'Number again in this order' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add annexure' })).toHaveFocus();
    const box = screen.getByDisplayValue('Made-up paper 1');
    await userEvent.type(box, ' x');
    expect(box).toHaveFocus();
  });
});
