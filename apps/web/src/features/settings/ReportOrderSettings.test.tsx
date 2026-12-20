// Order of law reports setting: default order, move up and down, saved with the other settings, and Hindi words.
// Report names and citations are built at run time from invented parts.
import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import { ReportOrderSettings } from './ReportOrderSettings';
import { readReportOrder, REPORT_ORDER_STORAGE_KEY } from './reportOrderStore';

const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  translate('en', key, params) as string;
const th: T = (key, params) => translate('hi', key, params) as string;

afterEach(() => {
  window.localStorage.clear();
});

const names = (): string[] =>
  within(screen.getByRole('list')).getAllByRole('listitem').map((row) => row.firstElementChild?.textContent ?? '');

describe('ReportOrderSettings', () => {
  it('shows the default order and offers no move past either end', () => {
    render(<ReportOrderSettings t={t} />);
    expect(screen.getByRole('heading', { name: 'Order of law reports' })).toBeInTheDocument();
    expect(names()).toEqual(['SCC', 'SCC OnLine', 'LiveLaw', 'AIR', 'ADJ', 'ACJ', 'RD', 'ARC', 'Neutral citation']);
    expect(screen.getByRole('button', { name: 'Move SCC up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Neutral citation down' })).toBeDisabled();
  });

  it('moves a report up and saves the new order with the other settings', () => {
    render(<ReportOrderSettings t={t} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move LiveLaw up' }));
    expect(names().slice(0, 4)).toEqual(['SCC', 'LiveLaw', 'SCC OnLine', 'AIR']);
    expect(JSON.parse(window.localStorage.getItem(REPORT_ORDER_STORAGE_KEY) ?? 'null')).toEqual([
      'SCC', 'LiveLaw', 'SCC OnLine', 'AIR', 'ADJ', 'ACJ', 'RD', 'ARC', 'neutral',
    ]);
    expect(readReportOrder()[1]).toBe('LiveLaw');
  });

  it('moves a report down', () => {
    render(<ReportOrderSettings t={t} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move SCC down' }));
    expect(names().slice(0, 3)).toEqual(['SCC OnLine', 'SCC', 'LiveLaw']);
  });

  it('starts from the saved order, giving up only entries it does not know', () => {
    window.localStorage.setItem(REPORT_ORDER_STORAGE_KEY, JSON.stringify(['LiveLaw', 'SCC', 'RD', 'not a report']));
    render(<ReportOrderSettings t={t} />);
    expect(names()).toEqual(['LiveLaw', 'SCC', 'RD', 'SCC OnLine', 'AIR', 'ADJ', 'ACJ', 'ARC', 'Neutral citation']);
  });

  it('reads its heading, note and buttons in Hindi', () => {
    render(<ReportOrderSettings t={th} />);
    expect(screen.getByRole('heading', { name: 'विधि रिपोर्टों का क्रम' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'LiveLaw को ऊपर ले जाएँ' })).toBeInTheDocument();
    expect(screen.getByText('न्यूट्रल हवाला')).toBeInTheDocument();
  });
});
