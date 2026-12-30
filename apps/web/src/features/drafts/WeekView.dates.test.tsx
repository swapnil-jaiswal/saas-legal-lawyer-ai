// The week view's range line and day headings read stored dates in words, never as YYYY-MM-DD.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { WeekView as Week } from '@arzi/core/signaturesNext';
import type { WeekViewProps } from '../../contractNext';
import { WeekView } from './WeekView';

const t = ((key: string, params?: Parameters<typeof translate>[2]) => translate('en', key, params)) as WeekViewProps['t'];

const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
const week: Week = { monday: '2026-12-14', sunday: '2026-12-20', overdue: [], days: days.map((date) => ({ date, rows: [] })) };

describe('WeekView dates in words', () => {
  it('writes the week range in words, not as stored ISO dates', () => {
    render(<WeekView t={t} week={week} onOpen={() => undefined} />);
    expect(screen.getByRole('heading', { name: 'Week of 14 Dec 2026 to 20 Dec 2026' })).toBeInTheDocument();
    expect(screen.queryByText(/2026-12-14|2026-12-20/)).not.toBeInTheDocument();
  });
});
