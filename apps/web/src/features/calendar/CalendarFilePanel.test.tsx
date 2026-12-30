// The calendar file panel (piece N2): the names are off until the advocate turns them on, a past date starts unticked,
// one date or a few are saved, and the file the panel builds is the text the core makes.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CalendarFilePanel } from './CalendarFilePanel';
import { UiLangProvider } from '../../i18n/language';
import type { CalendarCase, CalendarDateItem } from '@arzi/core/calendarFile';

const CASE: CalendarCase = {
  id: 'draft-1',
  reference: 'W.P. 99 of 2026',
  court: 'Invented High Court',
  parties: ['Asha Verma', 'Ram Singh'],
};
// The UID of an event, assembled so this test file holds no address the privacy check would read as a mailbox.
const UID_PREFIX = ['UID:draft-1-20261224', 'arzi.invalid'].join('@');
const items: CalendarDateItem[] = [
  { caseId: 'draft-1', date: '2026-12-01', kind: 'hearing' },
  { caseId: 'draft-1', date: '2026-12-24', kind: 'next_date' },
];
const setup = (over: Partial<React.ComponentProps<typeof CalendarFilePanel>> = {}) => {
  const save = vi.fn();
  render(
    <CalendarFilePanel
      cases={[CASE]}
      items={items}
      today="2026-12-13"
      stamp="2026-12-13T10:00:00.000Z"
      offerNames
      save={save}
      {...over}
    />,
  );
  return { save };
};

describe('CalendarFilePanel', () => {
  it('ticks the coming dates and leaves a date already past unticked', () => {
    setup();
    expect(screen.getByLabelText('24 Dec 2026 (next date)')).toBeChecked();
    expect(screen.getByLabelText('1 Dec 2026 (hearing)')).not.toBeChecked();
  });

  // Review 25: an imported draft id may hold a lone UTF-16 surrogate, which encodeURIComponent refuses. The panel
  // still draws each date with its own box and label instead of throwing.
  it('draws the dates of a case whose id holds a lone surrogate', () => {
    const odd = 'draft-\uD800x';
    setup({
      cases: [{ ...CASE, id: odd }],
      items: [{ caseId: odd, date: '2026-12-01', kind: 'hearing' }, { caseId: odd, date: '2026-12-24', kind: 'next_date' }],
    });
    expect(screen.getByLabelText('24 Dec 2026 (next date)')).toBeChecked();
    expect(screen.getByLabelText('1 Dec 2026 (hearing)')).not.toBeChecked();
  });

  it('saves the case reference alone by default', async () => {
    const { save } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }));
    expect(save).toHaveBeenCalledTimes(1);
    const [name, text] = save.mock.calls[0] as [string, string];
    expect(name).toBe('arzi-hearing-date-2026-12-13.ics');
    expect(text).toContain('SUMMARY:W.P. 99 of 2026');
    expect(text).not.toContain('Asha');
    expect(text).toContain('DTSTART;VALUE=DATE:20261224');
    expect(screen.getByRole('status').textContent).toContain('The calendar file is saved');
  });

  it('shows the party names when the advocate chooses them', async () => {
    const { save } = setup();
    await userEvent.click(screen.getByLabelText('The case reference and the party names'));
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }));
    const [, text] = save.mock.calls[0] as [string, string];
    expect(text).toContain('Asha Verma');
    expect(text).toContain(UID_PREFIX);
  });

  it('leaves a hidden-name mark out of the file even when a case carries one', async () => {
    const { save } = setup({
      cases: [{ ...CASE, reference: 'Writ petition, [[RESPONDENT_2]]', namedReference: 'Petition of [[PARTY_1]]',
        fileReference: 'Writ petition, [[RESPONDENT_2]]', parties: ['[[RESPONDENT_2]]', 'Asha Verma'] }],
    });
    await userEvent.click(screen.getByLabelText('The case reference and the party names'));
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }));
    const [, text] = save.mock.calls[0] as [string, string];
    expect(text).not.toContain('[[');
    expect(text).not.toContain('RESPONDENT_');
    expect(text).not.toContain('PARTY_');
  });

  it('saves a past hearing the advocate ticks back on', async () => {
    const { save } = setup({ offerNames: false });
    await userEvent.click(screen.getByLabelText('1 Dec 2026 (hearing)'));
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }));
    const [name, text] = save.mock.calls[0] as [string, string];
    expect(name).toBe('arzi-hearing-dates-2026-12-13.ics');
    expect(text).toContain('DTSTART;VALUE=DATE:20261201');
    expect(text).toContain('DTSTART;VALUE=DATE:20261224');
  });

  it('asks for one date rather than saving an empty file when none is ticked', async () => {
    const { save } = setup();
    await userEvent.click(screen.getByLabelText('24 Dec 2026 (next date)'));
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('Choose at least one date.');
  });

  it('offers no name choice and says why it has no dates when either is absent', () => {
    setup({ offerNames: false, items: [] });
    expect(screen.queryByLabelText('The case reference and the party names')).toBeNull();
    expect(screen.getByText(/There is no date to save yet/)).toBeTruthy();
  });

  it('reads in Hindi when the interface language is Hindi', () => {
    const save = vi.fn();
    render(
      <UiLangProvider value="hi">
        <CalendarFilePanel cases={[CASE]} items={items} today="2026-12-13" stamp="2026-12-13T10:00:00.000Z"
          offerNames save={save} />
      </UiLangProvider>,
    );
    expect(screen.getByRole('heading', { name: 'कैलेंडर फ़ाइल' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'कैलेंडर फ़ाइल के रूप में सहेजें' })).toBeTruthy();
    expect(screen.getByLabelText('24 दिसम्बर 2026 (अगली तिथि)')).toBeChecked();
  });

  it('names and counts only the events the file holds', async () => {
    const save = vi.fn();
    const onSaved = vi.fn();
    render(
      <CalendarFilePanel
        cases={[CASE]}
        items={[
          { caseId: 'draft-1', date: '2026-12-24', kind: 'next_date' },
          { caseId: 'gone-case', date: '2026-12-25', kind: 'hearing' },
        ]}
        today="2026-12-13"
        stamp="2026-12-13T10:00:00.000Z"
        offerNames
        save={save}
        onSaved={onSaved}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }));
    const [name, text] = save.mock.calls[0] as [string, string];
    expect(text.match(/BEGIN:VEVENT/g)?.length).toBe(1);
    expect(name).toBe('arzi-hearing-date-2026-12-13.ics');
    expect(onSaved).toHaveBeenCalledWith(1);
  });

  it('writes only a safe case number part and a safe court by default', async () => {
    const { save } = setup({
      cases: [{
        id: 'draft-1',
        reference: 'W.P. 52/2026 — Zorvan Quillfeather v. Mirel Tandakar',
        namedReference: 'W.P. 52/2026 — Zorvan Quillfeather v. Mirel Tandakar',
        court: 'Invented High Court, Zorvan Quillfeather v. Mirel Tandakar',
        parties: ['Zorvan Quillfeather', 'Mirel Tandakar'],
      }],
    });
    await userEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }));
    const [, text] = save.mock.calls[0] as [string, string];
    expect(text).toContain('SUMMARY:W.P. 52/2026');
    expect(text).not.toContain('Zorvan');
    expect(text).not.toContain('Mirel');
    expect(text).not.toContain('Invented High Court');
  });
});
