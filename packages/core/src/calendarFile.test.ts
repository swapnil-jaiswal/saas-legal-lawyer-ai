// The calendar file (piece N2): what an advocate's hearing dates look like in a file any calendar app reads.
import { describe, expect, it } from 'vitest';
import {
  buildCalendar,
  calendarFileName,
  calendarUid,
  escapeIcsText,
  foldIcsLine,
  type CalendarCase,
  type CalendarDateItem,
} from './calendarFile';

const STAMP = '2026-12-13T18:30:00.000Z';
const CASE: CalendarCase = {
  id: '6f1c2b7a-0000-4000-8000-000000000001',
  reference: 'W.P. 1234 of 2026',
  court: 'Invented High Court',
  parties: ['Asha Verma', 'Ram Singh'],
};
const one = (date: string, kind: CalendarDateItem['kind'] = 'hearing'): CalendarDateItem => ({
  caseId: CASE.id,
  date,
  kind,
});

/** The UTF-8 length of a line, counted the way RFC 5545 counts a content line. */
const octets = (line: string): number => {
  let total = 0;
  for (const char of line) {
    const code = char.codePointAt(0) ?? 0;
    total += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return total;
};

/** The unfolded logical lines of a calendar file, in order. */
const lines = (ics: string): string[] => {
  const raw = ics.split('\r\n');
  const out: string[] = [];
  for (const line of raw) {
    if (line === '') continue;   // the CRLF after the last rule leaves one empty tail
    if (line.startsWith(' ')) out[out.length - 1] = `${out[out.length - 1] ?? ''}${line.slice(1)}`;
    else out.push(line);
  }
  return out;
};

describe('foldIcsLine', () => {
  it('keeps a short line as it is and a long line within 75 octets', () => {
    expect(foldIcsLine('SUMMARY:short')).toBe('SUMMARY:short');
    const long = `SUMMARY:${'a'.repeat(200)}`;
    const folded = foldIcsLine(long);
    for (const line of folded.split('\r\n')) expect(octets(line)).toBeLessThanOrEqual(75);
    expect(lines(`${folded}\r\n`)[0]).toBe(long);
  });

  it('never splits a Devanagari character, whose bytes are three', () => {
    const value = `SUMMARY:${'क'.repeat(60)}`;
    const folded = foldIcsLine(value);
    for (const line of folded.split('\r\n')) {
      expect(octets(line)).toBeLessThanOrEqual(75);
      expect(line).not.toMatch(/^\uFFFD/);
    }
    expect(lines(`${folded}\r\n`)[0]).toBe(value);
  });
});

describe('escapeIcsText', () => {
  it('escapes the backslash first, then the separators and the line break', () => {
    expect(escapeIcsText('a\\b')).toBe('a\\\\b');
    expect(escapeIcsText('a, b; c')).toBe('a\\, b\\; c');
    expect(escapeIcsText('one\ntwo')).toBe('one\\ntwo');
    expect(escapeIcsText('one\rtwo')).toBe('one\\ntwo');
    expect(escapeIcsText('one\r\ntwo')).toBe('one\\ntwo');
    expect(escapeIcsText('a\\,b')).toBe('a\\\\\\,b');
    expect(escapeIcsText('plain words')).toBe('plain words');
  });

  it('keeps Devanagari as it is', () => {
    expect(escapeIcsText('सुनवाई')).toBe('सुनवाई');
  });
});

describe('calendarUid', () => {
  it('is stable for one case and one date, and differs for another date', () => {
    const first = calendarUid(CASE.id, '2026-12-24');
    expect(calendarUid(CASE.id, '2026-12-24')).toBe(first);
    expect(first).not.toBe(calendarUid(CASE.id, '2026-12-25'));
    // The id is opaque and carries no name, so the file names nobody.
    expect(first).not.toContain('Asha');
    expect(first).not.toContain('W.P.');
    expect(first).toMatch(/@arzi\.invalid$/);
  });
});

describe('buildCalendar', () => {
  const ics = buildCalendar([CASE], [one('2026-12-24')], 'case_reference', STAMP);

  it('is a VCALENDAR with one all day event on the local date', () => {
    const all = lines(ics);
    expect(all[0]).toBe('BEGIN:VCALENDAR');
    expect(all[1]).toBe('VERSION:2.0');
    expect(all).toContain('CALSCALE:GREGORIAN');
    expect(all).toContain('BEGIN:VEVENT');
    expect(all).toContain('DTSTART;VALUE=DATE:20261224');
    // DTEND of an all day event is the day after, and it is not shown.
    expect(all).toContain('DTEND;VALUE=DATE:20261225');
    expect(all).toContain('DTSTAMP:20261213T183000Z');
    expect(all[all.length - 1]).toBe('END:VCALENDAR');
    // Every rule ends with CRLF, so the file never ends in a bare newline.
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.includes('\n')).toBe(true);
    for (const line of ics.split('\n')) expect(line.endsWith('\r') || line === '').toBe(true);
  });

  it('shows only the case reference by default', () => {
    expect(lines(ics)).toContain('SUMMARY:W.P. 1234 of 2026');
    expect(ics).not.toContain('Asha');
    expect(ics).not.toContain('Ram Singh');
  });

  it('shows the party names when the advocate asks for them', () => {
    const named = buildCalendar([CASE], [one('2026-12-24')], 'parties', STAMP);
    expect(lines(named)).toContain('SUMMARY:W.P. 1234 of 2026 (Asha Verma\\, Ram Singh)');
    // The names are escaped as one text value.
    expect(named).toContain('BEGIN:VEVENT');
  });

  it('keeps the same UID whatever the summary is, so a second import updates the event', () => {
    const named = buildCalendar([CASE], [one('2026-12-24')], 'parties', STAMP);
    const uidOf = (text: string): string => (lines(text).find((line) => line.startsWith('UID:')) ?? '');
    expect(uidOf(named)).toBe(uidOf(ics));
    expect(uidOf(ics)).toBe(`UID:${calendarUid(CASE.id, '2026-12-24')}`);
  });

  it('has an event for every date chosen, in date order', () => {
    const dates: CalendarDateItem[] = [one('2027-01-20', 'next_date'), one('2026-12-24')];
    const text = buildCalendar([CASE], dates, 'case_reference', STAMP);
    const starts = lines(text).filter((line) => line.startsWith('DTSTART'));
    expect(starts).toEqual(['DTSTART;VALUE=DATE:20261224', 'DTSTART;VALUE=DATE:20270120']);
  });

  it('says the kind of date and the court in the description', () => {
    const text = buildCalendar([CASE], [one('2026-12-24', 'next_date')], 'case_reference', STAMP);
    expect(lines(text)).toContain('DESCRIPTION:Next date\\, Invented High Court');
  });

  it('drops an item whose date is not a real date and one whose case is not known', () => {
    const text = buildCalendar(
      [CASE],
      [one('2026-02-30'), one(''), one('2026-12-24'), { caseId: 'unknown', date: '2026-12-25', kind: 'hearing' }],
      'case_reference',
      STAMP,
    );
    expect(lines(text).filter((line) => line.startsWith('BEGIN:VEVENT'))).toHaveLength(1);
    expect(lines(text)).toContain('DTSTART;VALUE=DATE:20261224');
  });

  it('keeps one event when the same date is chosen twice for one case', () => {
    const text = buildCalendar([CASE], [one('2026-12-24'), one('2026-12-24', 'next_date')], 'case_reference', STAMP);
    expect(lines(text).filter((line) => line === 'BEGIN:VEVENT')).toHaveLength(1);
    expect(lines(text).filter((line) => line.startsWith('DTSTART'))).toEqual(['DTSTART;VALUE=DATE:20261224']);
  });

  it('leaves out the court when it is only spaces', () => {
    const blank: CalendarCase = { ...CASE, court: '   ' };
    const text = buildCalendar([blank], [one('2026-12-24')], 'case_reference', STAMP);
    expect(lines(text)).toContain('DESCRIPTION:Hearing');
  });

  it('is empty when there is nothing to save', () => {
    expect(buildCalendar([], [], 'case_reference', STAMP)).toBe('');
    expect(buildCalendar([CASE], [one('not a date')], 'case_reference', STAMP)).toBe('');
  });

  it('refuses a stamp it cannot read rather than writing a wrong time', () => {
    expect(() => buildCalendar([CASE], [one('2026-12-24')], 'case_reference', 'yesterday')).toThrow();
  });

  it('escapes a comma in the case reference, which a case title may hold', () => {
    const comma: CalendarCase = { ...CASE, reference: 'W.P. 12, of 2026', parties: [] };
    const text = buildCalendar([comma], [one('2026-12-24')], 'case_reference', STAMP);
    expect(lines(text)).toContain('SUMMARY:W.P. 12\\, of 2026');
  });

  it('folds a long summary and leaves no line over 75 octets, names in Devanagari included', () => {
    const long: CalendarCase = { id: CASE.id, reference: 'सुनवाई का मामला संख्या १२३४', court: '', parties: [] };
    const text = buildCalendar([long], [one('2026-12-24')], 'case_reference', STAMP);
    for (const line of text.split('\r\n')) expect(octets(line)).toBeLessThanOrEqual(75);
    expect(lines(text)).toContain('SUMMARY:सुनवाई का मामला संख्या १२३४');
  });

  it('with a reminder chosen, carries one alarm per event at 9:00 the day before, naming only the kind of date', () => {
    const withAlarm = buildCalendar([CASE], [one('2026-12-24'), one('2026-12-28')], 'parties', STAMP, 'day_before_9am');
    expect(withAlarm.split('BEGIN:VALARM')).toHaveLength(3);
    expect(lines(withAlarm)).toContain('TRIGGER;RELATED=START:-PT15H');
    expect(lines(withAlarm)).toContain('ACTION:DISPLAY');
    const alarms = withAlarm.split('BEGIN:VALARM').slice(1).map((part) => part.split('END:VALARM')[0] ?? '');
    for (const alarm of alarms) for (const name of CASE.parties) expect(alarm).not.toContain(name);
    for (const alarm of alarms) expect(alarm).not.toContain(CASE.reference);
    expect(buildCalendar([CASE], [one('2026-12-24')], 'parties', STAMP, 'none')).toBe(
      buildCalendar([CASE], [one('2026-12-24')], 'parties', STAMP));
  });

  it('takes the alarm words from the caller, so a Hindi alarm names the kind in Hindi, and defaults to English', () => {
    const hindi = { hearing: 'सुनवाई', next_date: 'अगली तिथि', due_date: 'देय तिथि' };
    const text = buildCalendar([CASE], [one('2026-12-24', 'next_date')], 'case_reference', STAMP, 'day_before_9am', hindi);
    expect(lines(text)).toContain('DESCRIPTION:Next date\\, Invented High Court');
    expect(lines(text)).toContain('DESCRIPTION:अगली तिथि');
    const alarms = text.split('BEGIN:VALARM').slice(1).map((part) => part.split('END:VALARM')[0] ?? '');
    expect(alarms).toHaveLength(1);
    expect(alarms[0]).not.toContain('Next date');
    // With no words given, the alarm stays today's English.
    const byDefault = buildCalendar([CASE], [one('2026-12-24', 'next_date')], 'case_reference', STAMP, 'day_before_9am');
    expect(lines(byDefault)).toContain('DESCRIPTION:Next date');
    // With the reminder off, the words change nothing.
    expect(buildCalendar([CASE], [one('2026-12-24')], 'case_reference', STAMP, 'none', hindi)).toBe(ics);
  });

  // Decision 2026-12-20 (calendar reminder, waiting for the owner's answer): an alarm only when the advocate chooses it.
  it('has no alarm by default, no attendee and no link to any service', () => {
    expect(ics).not.toContain('BEGIN:VALARM');
    expect(ics).not.toContain('ATTENDEE');
    expect(ics).not.toContain('URL');
    expect(ics).not.toContain('http');
  });
});

describe('calendarFileName', () => {
  it('names the file after the day it was made and never after a party', () => {
    expect(calendarFileName('2026-12-13', false)).toBe('arzi-hearing-dates-2026-12-13.ics');
    expect(calendarFileName('2026-12-13', true)).toBe('arzi-hearing-date-2026-12-13.ics');
    expect(calendarFileName('13-12-2026', false)).toBe('arzi-hearing-dates.ics');
  });
});
