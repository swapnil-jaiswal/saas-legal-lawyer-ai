// The reminder choice in the calendar file panel: off unless the advocate ticks it, one alarm per event when ticked,
// and off again every time the panel opens because nothing is stored.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CalendarDateItem } from '@arzi/core/calendarFile';
import { CalendarFilePanel, type CalendarPanelCase } from './CalendarFilePanel';
import { UiLangProvider } from '../../i18n/language';

// Invented parties, so the name choice is offered and the reminder sits under it.
const CASES: CalendarPanelCase[] = [
  { id: 'draft-1', reference: 'W.P. 99 of 2026', court: 'Invented High Court', parties: ['Asha Verma', 'Ram Singh'] },
];
const ITEMS: CalendarDateItem[] = [
  { caseId: 'draft-1', date: '2026-12-24', kind: 'next_date' },
  { caseId: 'draft-1', date: '2026-12-28', kind: 'hearing' },
];
const TODAY = '2026-12-13';
const STAMP = '2026-12-13T10:00:00.000Z';
const SAVE_NAME = 'Save as a calendar file';
const SAVE_NAME_HI = 'कैलेंडर फ़ाइल के रूप में सहेजें';
const LABEL_EN = 'Remind me at 9 AM the day before';
const LABEL_HI = 'एक दिन पहले सुबह 9 बजे याद दिलाएँ';
const TRIGGER = 'TRIGGER;RELATED=START:-PT15H';
const save = vi.fn();

const renderPanel = (extra: { hi?: boolean } = {}) => {
  const panel = (
    <CalendarFilePanel cases={CASES} items={ITEMS} today={TODAY} stamp={STAMP} save={save} />
  );
  return render(extra.hi === true ? <UiLangProvider value="hi">{panel}</UiLangProvider> : panel);
};

const alarmsOf = (text: string): string[] =>
  text.split('BEGIN:VALARM').slice(1).map((part) => part.split('END:VALARM')[0] ?? '');

describe('CalendarFilePanel reminder', () => {
  it('is unchecked by default and writes no alarm unless the advocate ticks it', async () => {
    save.mockClear();
    renderPanel();
    const box = screen.getByLabelText(LABEL_EN);
    expect(box).not.toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: SAVE_NAME }));
    const [, text] = save.mock.calls[0] as [string, string];
    expect(text).not.toContain('BEGIN:VALARM');
    expect(text.split('BEGIN:VEVENT')).toHaveLength(3);
  });

  it('writes one alarm per event at 9:00 the day before when ticked', async () => {
    save.mockClear();
    renderPanel();
    await userEvent.click(screen.getByLabelText(LABEL_EN));
    expect(screen.getByLabelText(LABEL_EN)).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: SAVE_NAME }));
    const [, text] = save.mock.calls[0] as [string, string];
    const events = text.split('BEGIN:VEVENT').length - 1;
    const alarms = alarmsOf(text);
    expect(events).toBe(2);
    expect(alarms).toHaveLength(events);
    for (const alarm of alarms) {
      expect(alarm).toContain(TRIGGER);
      expect(alarm).toContain('ACTION:DISPLAY');
    }
  });

  it('is off again when the panel is opened anew, with no stored setting', async () => {
    save.mockClear();
    const first = renderPanel();
    await userEvent.click(screen.getByLabelText(LABEL_EN));
    expect(screen.getByLabelText(LABEL_EN)).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: SAVE_NAME }));
    first.unmount();

    renderPanel();
    expect(screen.getByLabelText(LABEL_EN)).not.toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: SAVE_NAME }));
    const [, text] = save.mock.calls[1] as [string, string];
    expect(text).not.toContain('BEGIN:VALARM');
  });

  it('is offered when the name choice is not, e.g. a case with no party name (CZ M2)', async () => {
    save.mockClear();
    const plain: CalendarPanelCase[] = [{ id: 'draft-1', reference: 'W.P. 99 of 2026', court: '', parties: [] }];
    render(<CalendarFilePanel cases={plain} items={ITEMS} today={TODAY} stamp={STAMP} save={save} />);
    await userEvent.click(screen.getByLabelText(LABEL_EN));
    await userEvent.click(screen.getByRole('button', { name: SAVE_NAME }));
    const [, text] = save.mock.calls[0] as [string, string];
    expect(alarmsOf(text)).toHaveLength(2);
  });

  it('places each alarm inside its own event, after the event\'s other lines', async () => {
    save.mockClear();
    renderPanel();
    await userEvent.click(screen.getByLabelText(LABEL_EN));
    await userEvent.click(screen.getByRole('button', { name: SAVE_NAME }));
    const [, text] = save.mock.calls[0] as [string, string];
    const events = text.split('BEGIN:VEVENT').slice(1).map((part) => part.split('END:VEVENT')[0] ?? '');
    for (const event of events) expect(event.trimEnd().endsWith('END:VALARM')).toBe(true);
  });

  it('gives two same-day rows their own boxes, even when their case ids differ only by a broken character', async () => {
    const odd: CalendarPanelCase[] = [
      { id: 'draft-\uD800x', reference: 'W.P. 1 of 2026', court: '', parties: [] },
      { id: 'draft-\uFFFDx', reference: 'W.P. 2 of 2026', court: '', parties: [] },
    ];
    const days: CalendarDateItem[] = [
      { caseId: 'draft-\uD800x', date: '2026-12-24', kind: 'hearing' },
      { caseId: 'draft-\uFFFDx', date: '2026-12-24', kind: 'hearing' },
    ];
    render(<CalendarFilePanel cases={odd} items={days} today={TODAY} stamp={STAMP} save={save} />);
    const boxes = screen.getAllByRole('checkbox').filter((box) => !(box as HTMLInputElement).labels?.[0]?.textContent?.includes('9 AM'));
    expect(boxes).toHaveLength(2);
    expect(new Set(boxes.map((box) => box.id)).size).toBe(2);
    const [first, second] = boxes as [HTMLInputElement, HTMLInputElement];
    const before = first.checked;
    await userEvent.click(second.labels?.[0] as HTMLElement);
    expect(first.checked).toBe(before);
  });

  it('shows the reminder words in Hindi on a Hindi screen', () => {
    renderPanel({ hi: true });
    expect(screen.getByLabelText(LABEL_HI)).not.toBeChecked();
    expect(screen.queryByLabelText(LABEL_EN)).toBeNull();
  });

  it('writes the alarm text in the screen language: Hindi on a Hindi screen', async () => {
    save.mockClear();
    renderPanel({ hi: true });
    await userEvent.click(screen.getByLabelText(LABEL_HI));
    await userEvent.click(screen.getByRole('button', { name: SAVE_NAME_HI }));
    const [, text] = save.mock.calls[0] as [string, string];
    const alarms = alarmsOf(text);
    expect(alarms).toHaveLength(2);
    expect(alarms[0]).toContain('DESCRIPTION:अगली तिथि');
    expect(alarms[1]).toContain('DESCRIPTION:सुनवाई');
    for (const alarm of alarms) {
      expect(alarm).not.toContain('Next date');
      expect(alarm).not.toContain('Hearing');
    }
  });

  it('writes the alarm text in English on an English screen, from the screen words', async () => {
    save.mockClear();
    renderPanel();
    await userEvent.click(screen.getByLabelText(LABEL_EN));
    await userEvent.click(screen.getByRole('button', { name: SAVE_NAME }));
    const [, text] = save.mock.calls[0] as [string, string];
    const alarms = alarmsOf(text);
    expect(alarms).toHaveLength(2);
    expect(alarms[0]).toContain('DESCRIPTION:Next date');
    expect(alarms[1]).toContain('DESCRIPTION:Hearing');
  });
});
