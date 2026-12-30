// The calendar file of the open draft: its case reference, court and dates, from the metadata held for it and the
// matter on screen. Kept here so the workspace and the stored record read just before a file is made share one rule.
import type { DiaryEntry } from '@arzi/core/caseDiary';
import { nextDatePatch } from '@arzi/core/caseDiaryTracker';
import type { CalendarDateItem } from '@arzi/core/calendarFile';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { isIsoDate, isIsoDateTime } from '@arzi/core/drafts';
import type { DraftMeta } from '@arzi/core/types';
import type { CalendarPanelCase } from './CalendarFilePanel';
import { safeCourtName } from './caseReference';
import type { T } from '../../contractNext';
import { neutralCaseReference } from './draftsCalendar'
import { NAME_NOT_RESTORED, restoreNames } from '@arzi/core/hearingSheet'
import { calendarCaseNumberOf } from '@arzi/core/caseNumber'
import { isSampleMatter } from '@arzi/core/sampleCase'

/**
 * The diary as the calendar reads it when the stored record has moved on: entry by entry and field by field. The base
 * is the diary this tab last saved or took up. An entry not in it is kept as it is here, or taken from the stored
 * record when only that holds it. Of an entry in the base, a field changed on one side only takes that side (also
 * when it was cleared), and one changed on both takes the side with the later real stamp, here when neither is later.
 * A removal here wins the entry, and a removal stored elsewhere is kept over a change here. Never throws.
 */
export const mergeCalendarDiary = (
  base: readonly DiaryEntry[],
  local: readonly DiaryEntry[],
  stored: readonly DiaryEntry[],
): DiaryEntry[] => {
  const byId = (list: readonly DiaryEntry[]): Map<string, DiaryEntry> => {
    const map = new Map<string, DiaryEntry>();
    for (const entry of list) if (typeof entry?.id === 'string' && entry.id !== '' && !map.has(entry.id)) {
      map.set(entry.id, entry);
    }
    return map;
  };
  const baseMap = byId(base);
  const localMap = byId(local);
  const storedMap = byId(stored);
  const out: DiaryEntry[] = [];
  const seen = new Set<string>();
  const ids = [...localMap.keys(), ...[...storedMap.keys()].filter((id) => !localMap.has(id))];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const b = baseMap.get(id);
    const l = localMap.get(id);
    const s = storedMap.get(id);
    if (l !== undefined && b === undefined) {
      out.push(l);
      continue;
    }
    if (l === undefined) {
      // Gone from this editor: removed here, so a value stored elsewhere never brings it back.
      if (b === undefined && s !== undefined) out.push(s);
      continue;
    }
    if (s === undefined || b === undefined) {
      out.push(l);
      continue;
    }
    // A removal here takes the whole entry; a change here on a live entry never brings a stored removal back.
    if (l.removedAt !== b.removedAt && l.removedAt !== null) {
      out.push(l);
      continue;
    }
    const at = (stamp: string): number => (isIsoDateTime(stamp) ? Date.parse(stamp) : Number.NEGATIVE_INFINITY);
    const storedLater = at(s.updatedAt) > at(l.updatedAt);
    const pick = <K extends keyof DiaryEntry>(key: K): DiaryEntry[K] =>
      (l[key] === b[key] || (s[key] !== b[key] && storedLater) ? s[key] : l[key]);
    const merged: DiaryEntry = {
      id,
      hearingDate: pick('hearingDate'),
      orderNote: pick('orderNote'),
      nextDate: pick('nextDate'),
      courtOrJudge: pick('courtOrJudge'),
      toDo: pick('toDo'),
      createdAt: b.createdAt,
      updatedAt: pick('updatedAt'),
      removedAt: pick('removedAt'),
    };
    out.push(merged);
  }
  return out;
};

/**
 * The metadata the calendar reads when the stored record has moved on: its fields keep the value here when this
 * editor changed that field from the base, else the stored value. A hand-set next date follows the same rule.
 */
export const mergeCalendarMeta = (base: DraftMeta, local: DraftMeta, stored: DraftMeta): DraftMeta => ({
  ...stored,
  title: local.title !== base.title ? local.title : stored.title,
  docType: local.docType !== base.docType ? local.docType : stored.docType,
  court: local.court !== base.court ? local.court : stored.court,
  dueDate: local.dueDate !== base.dueDate ? local.dueDate : stored.dueDate,
  nextDate: local.nextDate !== base.nextDate ? local.nextDate : stored.nextDate,
  nextDateFrom: local.nextDateFrom !== base.nextDateFrom ? local.nextDateFrom : stored.nextDateFrom,
});

const partyNamesOf = (matter: MatterBodyV1): string[] =>
  matter.parties
    .flatMap((party) => [party.name, ...party.aliases, party.signingFor ?? '']) // the person a deponent signs for is named like a party
    .map((name) => name.trim())
    .filter((name) => name !== '');

/** One case for the open draft: safe by default, with the free title and party names only if the advocate chooses. */
export const calendarCasesOfOpenDraft = (meta: DraftMeta, matter: MatterBodyV1, t?: T): CalendarPanelCase[] => {
  // The sample case, and any paper made from it, is not written to the calendar.
  if (isSampleMatter(meta) || isSampleMatter(matter)) return [];
  const partyNames = partyNamesOf(matter);
  const caseNumber = calendarCaseNumberOf(matter, meta.docType || matter.docTypeId || 'petition').trim();
  const rawCourt = (matter.caseDetails?.court ?? '').trim() || (meta.court ?? '').trim();
  const court = safeCourtName(rawCourt, { partyNames, title: meta.title });
  const docType = meta.docType || matter.docTypeId || 'petition';
  // A hidden name standing as a mark is put back from the register, and a name or title that cannot be put back is
  // left out: the calendar file never carries a mark or token.
  const restoredName = (text: string): string => {
    const back = restoreNames(text, matter.parties).trim();
    return back === NAME_NOT_RESTORED ? '' : back;
  };
  const title = restoredName(meta.title.trim());
  const reference = neutralCaseReference(docType, rawCourt, {
    caseNumber, partyNames, title, ...(matter.docAnswers === undefined ? {} : { answers: matter.docAnswers }),
    ...(t === undefined ? {} : { t }),
  });
  const base: CalendarPanelCase = {
    id: meta.id,
    reference,
    namedReference: caseNumber === '' ? (title === '' ? reference : title) : caseNumber,
    court,
    parties: matter.parties.filter((party) => party.hidden !== true)
      .map((party) => restoredName(party.name)).filter((name) => name !== ''),
  };
  if (t === undefined) return [base];
  // The exported file always carries the English reference, whatever the screen shows.
  const fileReference = neutralCaseReference(docType, rawCourt, { caseNumber, partyNames, title,
    ...(matter.docAnswers === undefined ? {} : { answers: matter.docAnswers }) });
  return [{ ...base, namedReference: caseNumber === '' ? (title === '' ? fileReference : title) : caseNumber, fileReference }];
};

/**
 * The dates of the open draft: the live diary's hearings and next dates, the next date the meta holds (or its diary
 * rule names) and the advocate's own due date. One day makes one event.
 */
export const calendarItemsOfOpenDraft = (
  meta: DraftMeta,
  diaryEntries: readonly DiaryEntry[],
  matter?: MatterBodyV1,
): CalendarDateItem[] => {
  if (isSampleMatter(meta) || isSampleMatter(matter)) return [];
  const seen = new Set<string>();
  const out: CalendarDateItem[] = [];
  const add = (date: string | null, kind: CalendarDateItem['kind']): void => {
    if (typeof date !== 'string' || !isIsoDate(date) || seen.has(date)) return;
    seen.add(date);
    out.push({ caseId: meta.id, date, kind });
  };
  for (const entry of diaryEntries) {
    if (entry.removedAt !== null) continue;
    add(entry.hearingDate, 'hearing');
    add(entry.nextDate, 'next_date');
  }
  // The live meta holds what the live diary names, and the diary may have changed or lost an entry while the draft
  // stayed open. A next date the advocate set by hand is left as it is, and the due date is always their own.
  const nextPatch = nextDatePatch(
    { nextDate: meta.nextDate, nextDateFrom: meta.nextDateFrom }, diaryEntries);
  add(nextPatch === null ? meta.nextDate : nextPatch.nextDate, 'next_date');
  add(meta.dueDate, 'due_date');
  return out;
};
