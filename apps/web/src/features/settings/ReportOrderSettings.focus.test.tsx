// Moving a report with the keyboard keeps the keyboard on the row that moved: when the pressed Move button reaches
// the end of the list and can go no further, the other Move button of the same row takes the focus instead of a
// disabled control. Invented data only.
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import { ReportOrderSettings } from './ReportOrderSettings';

const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);

afterEach(() => {
  window.localStorage.clear();
});

describe('ReportOrderSettings keyboard after a move', () => {
  it('focuses Move down when a row moved up to the top can go up no more', async () => {
    render(<ReportOrderSettings t={t} />);
    await userEvent.click(screen.getByRole('button', { name: 'Move SCC OnLine up' }));
    const down = screen.getByRole('button', { name: 'Move SCC OnLine down' });
    expect(down).toBeEnabled();
    expect(down).toHaveFocus();
  });

  it('focuses Move up when a row moved down to the bottom can go down no more', async () => {
    render(<ReportOrderSettings t={t} />);
    await userEvent.click(screen.getByRole('button', { name: 'Move ARC down' }));
    const up = screen.getByRole('button', { name: 'Move ARC up' });
    expect(up).toBeEnabled();
    expect(up).toHaveFocus();
  });

  it('keeps the focus on the same Move button while the row can still move that way', async () => {
    render(<ReportOrderSettings t={t} />);
    const up = screen.getByRole('button', { name: 'Move LiveLaw up' });
    await userEvent.click(up);
    expect(up).toBeEnabled();
    expect(up).toHaveFocus();
  });
});
