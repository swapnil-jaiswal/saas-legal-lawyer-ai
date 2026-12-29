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
import { neutralCaseReference } from './draftsCalendar';

/**
 * The diary as the calendar reads it when the stored record has moved on: entry by entry and field by field. An entry
 * this editor added is kept as it is, one only the stored record holds is taken from it, and of an entry both hold
 * each field keeps the value here when this editor changed that very field from the base, else the stored value.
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
      // The entry is not in the base: this editor added it, or took up another tab's entry and the stored record
      // has moved on since. When the stored record holds the same id, each field keeps the value only one side
      // filled; where both filled it differently the later real stamp decides.
      if (s === undefined) {
        out.push(l);
        continue;
      }
      const localAt = isIsoDateTime(l.updatedAt) ? Date.parse(l.updatedAt) : Number.NaN;
      const storedAt = isIsoDateTime(s.updatedAt) ? Date.parse(s.updatedAt) : Number.NaN;
      const storedLater = Number.isFinite(storedAt) && (!Number.isFinite(localAt) || storedAt > localAt);
      const pick = <T>(lv: T, sv: T, empty: (value: T) => boolean): T => {
        const lEmpty = empty(lv);
        const sEmpty = empty(sv);
        if (lEmpty !== sEmpty) return lEmpty ? sv : lv;
        if (lEmpty || lv === sv) return lv;
        return storedLater ? sv : lv;
      };
      const blank = (value: string): boolean => value === '';
      const unset = (value: string | null): boolean => value === null;
      out.push({
        id,
        hearingDate: pick(l.hearingDate, s.hearingDate, unset),
        orderNote: pick(l.orderNote, s.orderNote, blank),
        nextDate: pick(l.nextDate, s.nextDate, unset),
        courtOrJudge: pick(l.courtOrJudge, s.courtOrJudge, blank),
        toDo: pick(l.toDo, s.toDo, blank),
        createdAt: pick(l.createdAt, s.createdAt, blank),
        updatedAt: pick(l.updatedAt, s.updatedAt, blank),
        removedAt: pick(l.removedAt, s.removedAt, unset),
      });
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
    const merged: DiaryEntry = {
      id,
      hearingDate: l.hearingDate !== b.hearingDate ? l.hearingDate : s.hearingDate,
      orderNote: l.orderNote !== b.orderNote ? l.orderNote : s.orderNote,
      nextDate: l.nextDate !== b.nextDate ? l.nextDate : s.nextDate,
      courtOrJudge: l.courtOrJudge !== b.courtOrJudge ? l.courtOrJudge : s.courtOrJudge,
      toDo: l.toDo !== b.toDo ? l.toDo : s.toDo,
      createdAt: b.createdAt,
      updatedAt: l.updatedAt !== b.updatedAt ? l.updatedAt : s.updatedAt,
      removedAt: l.removedAt !== b.removedAt ? l.removedAt : s.removedAt,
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
    .flatMap((party) => [party.name, ...party.aliases])
    .map((name) => name.trim())
    .filter((name) => name !== '');

/** One case for the open draft: safe by default, with the free title and party names only if the advocate chooses. */
export const calendarCasesOfOpenDraft = (meta: DraftMeta, matter: MatterBodyV1, t?: T): CalendarPanelCase[] => {
  const partyNames = partyNamesOf(matter);
  const caseNumber = (matter.caseDetails?.caseNumber ?? '').trim();
  const rawCourt = (matter.caseDetails?.court ?? '').trim() || (meta.court ?? '').trim();
  const court = safeCourtName(rawCourt, { partyNames, title: meta.title });
  const docType = meta.docType || matter.docTypeId || 'petition';
  const reference = neutralCaseReference(docType, rawCourt, {
    caseNumber, partyNames, title: meta.title, ...(t === undefined ? {} : { t }),
  });
  const title = meta.title.trim();
  const base: CalendarPanelCase = {
    id: meta.id,
    reference,
    namedReference: caseNumber === '' ? (title === '' ? reference : title) : caseNumber,
    court,
    parties: matter.parties.filter((party) => party.hidden !== true).map((party) => party.name),
  };
  if (t === undefined) return [base];
  // The exported file always carries the English reference, whatever the screen shows.
  const fileReference = neutralCaseReference(docType, rawCourt, { caseNumber, partyNames, title: meta.title });
  return [{ ...base, namedReference: caseNumber === '' ? (title === '' ? fileReference : title) : caseNumber, fileReference }];
};

/**
 * The dates of the open draft: the live diary's hearings and next dates, the next date the meta holds (or its diary
 * rule names) and the advocate's own due date. One day makes one event.
 */
export const calendarItemsOfOpenDraft = (
  meta: DraftMeta,
  diaryEntries: readonly DiaryEntry[],
): CalendarDateItem[] => {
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
