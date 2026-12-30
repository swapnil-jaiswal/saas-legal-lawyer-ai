// End-to-end: the hearing dates of a draft as a calendar file, on the real Entry tab and with the real core builder.
// Only the outside world is faked (fixtures/flow.ts): Google, the relay and every off-origin request.
//
// What this file adds to the other specs:
//   1. a diary entry is added, the panel offers its two dates, and the saved file is an RFC 5545 calendar with one all
//      day event per date, in the local date and with the day after as its end;
//   2. the file shows the case number alone until the advocate chooses the party names, and the UID does not move when
//      they do, so a second import updates the same events;
//   3. no content line is over 75 octets and the file names no party in its name;
//   4. nothing left for the relay and nothing left the app's origin: no calendar service is ever called.
//
// Run it on port 5520:   ARZI_WEB_PORT=5520 npx playwright test e2e/calendar.spec.ts --trace off --workers=1
import { expect, test } from '@playwright/test';
import { addParty, expectNoNameSent, fakeWorld, NAME_A, NAME_B, NAME_PARTS, openNewDraft, openStep, openTab, signIn } from './fixtures/flow';

const CASE_NUMBER = 'W.P. 12 of 2026';
// Dates still to come in India, whatever day the test runs on: the panel ticks only those by itself.
const dayFromNow = (days: number): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })
  .format(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
const HEARING = dayFromNow(7);
const DAY_AFTER_HEARING = dayFromNow(8);
const NEXT = dayFromNow(34);
// The panel names each date in words, as the screens do.
const inWords = (iso: string): string => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${iso}T00:00:00Z`));

/** The logical lines of a calendar file, its folded continuations joined back, so a rule can be read whole. */
const lines = (text: string): string[] => {
  const out: string[] = [];
  for (const line of text.split('\r\n')) {
    if (line === '') continue;
    if (line.startsWith(' ')) out[out.length - 1] = `${out[out.length - 1] ?? ''}${line.slice(1)}`;
    else out.push(line);
  }
  return out;
};

const octets = (line: string): number => {
  let total = 0;
  for (const char of line) {
    const code = char.codePointAt(0) ?? 0;
    total += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return total;
};

test('a diary entry saves as a calendar file, without the party names until they are chosen', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);

  const title = 'Invented calendar writ';
  await openNewDraft(page, title);

  // The case number and the two invented parties of the matter, typed in the Brief steps.
  await openStep(page, 'Court and counsel');
  await page.getByRole('region', { name: 'Case details' }).getByLabel('Case number').fill(CASE_NUMBER);
  await addParty(page, NAME_A);
  await addParty(page, NAME_B);

  // One hearing in the case diary, with the next date the court gave.
  await openStep(page, 'Hearing diary');
  await page.getByRole('button', { name: 'Case diary' }).click();
  await page.getByRole('button', { name: 'Add an entry' }).click();
  const listening = page.getByRole('list', { name: 'Case diary entries' }).getByRole('listitem').first();
  await listening.getByLabel('Date of hearing').fill(HEARING);
  await listening.getByLabel('Next date').fill(NEXT);

  // The panel offers both dates; a date from today on is ticked already.
  const panel = page.getByRole('region', { name: 'Calendar file' });
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel(`${inWords(HEARING)} (hearing)`)).toBeChecked();
  await expect(panel.getByLabel(`${inWords(NEXT)} (next date)`)).toBeChecked();

  // The first file: the case number alone, both dates, and the names nowhere in it.
  const [first] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Save as a calendar file' }).click(),
  ]);
  expect(first.suggestedFilename()).toMatch(/^arzi-hearing-dates-\d{4}-\d{2}-\d{2}\.ics$/);
  for (const part of NAME_PARTS) expect(first.suggestedFilename()).not.toContain(part);
  const quiet = await (await import('node:fs/promises')).readFile(await first.path(), 'utf8');
  const quietLines = lines(quiet);
  expect(quietLines[0]).toBe('BEGIN:VCALENDAR');
  expect(quietLines[1]).toBe('VERSION:2.0');
  expect(quiet).toContain('\r\n');
  expect(quietLines).toContain(`SUMMARY:${CASE_NUMBER}`);
  expect(quietLines).toContain(`DTSTART;VALUE=DATE:${HEARING.replace(/-/g, '')}`);
  expect(quietLines).toContain(`DTSTART;VALUE=DATE:${NEXT.replace(/-/g, '')}`);
  // An all day event ends the day after, because RFC 5545 makes the end exclusive.
  expect(quietLines).toContain(`DTEND;VALUE=DATE:${DAY_AFTER_HEARING.replace(/-/g, '')}`);
  expect(quiet).not.toContain(NAME_A);
  expect(quiet).not.toContain(NAME_B);
  for (const line of quiet.split('\r\n')) expect(octets(line)).toBeLessThanOrEqual(75);
  const uidOf = (text: string): string[] => lines(text).filter((line) => line.startsWith('UID:'));
  const quietUids = uidOf(quiet);

  // The second file: the party names chosen, the same events. Only the summary changes, so a calendar that holds the
  // first file updates those events rather than adding two more.
  await panel.getByLabel('The case reference and the party names').check();
  const [second] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Save as a calendar file' }).click(),
  ]);
  const named = await (await import('node:fs/promises')).readFile(await second.path(), 'utf8');
  const namedLines = lines(named);
  expect(namedLines.some((line) => line.startsWith(`SUMMARY:${CASE_NUMBER} (`))).toBe(true);
  expect(named).toContain(NAME_A);
  expect(named).toContain(NAME_B);
  expect(uidOf(named)).toEqual(quietUids);
  for (const line of named.split('\r\n')) expect(octets(line)).toBeLessThanOrEqual(75);

  // One date alone is enough: unticking the next date leaves a file of the hearing.
  await panel.getByLabel(`${inWords(NEXT)} (next date)`).uncheck();
  const [third] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Save as a calendar file' }).click(),
  ]);
  expect(third.suggestedFilename()).toMatch(/^arzi-hearing-date-\d{4}-\d{2}-\d{2}\.ics$/);
  const single = await (await import('node:fs/promises')).readFile(await third.path(), 'utf8');
  expect(lines(single).filter((line) => line.startsWith('DTSTART'))).toEqual([
    `DTSTART;VALUE=DATE:${HEARING.replace(/-/g, '')}`,
  ]);

  // The next date is written to the draft's own meta, so the drafts list offers it as well.
  await openTab(page, 'Entry');
  await page.getByRole('button', { name: 'Back to drafts' }).click();
  const list = page.getByRole('region', { name: 'Calendar file' });
  await expect(list).toBeVisible();
  await expect(list.getByLabel(`${inWords(NEXT)} (next date)`)).toBeChecked();

  // The file, the app and the relay: no name sent, no calendar service called, no request off the app's origin.
  expectNoNameSent(world);
  expect(world.escaped, 'no request left the fakes').toEqual([]);
});
