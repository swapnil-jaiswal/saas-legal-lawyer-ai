// The dates the drafts list can save as a calendar file (piece N2). The list holds each draft's meta, not its matter,
// so a case here carries the draft's title as its case reference and no party names: the choice of names is offered
// only where the matter is open, and this list therefore never writes a name it was not given.
import type { CalendarCase, CalendarDateItem } from '@arzi/core/calendarFile';
import type { DraftMeta } from '@arzi/core/types';

/** A draft that is finished, archived or deleted is not a coming date: it is left out of the file. */
const isOpen = (meta: DraftMeta): boolean =>
  !meta.deleted && meta.status !== 'filed' && meta.status !== 'archived';

const courtOf = (meta: DraftMeta): string | null => {
  const court = (meta.court ?? '').trim();
  return court === '' ? null : court;
};

/** The case reference of a draft whose matter is not open: the case number is unknown here, so the title stands in. */
export const calendarCaseOfMeta = (meta: DraftMeta): CalendarCase => ({
  id: meta.id,
  reference: meta.title.trim(),
  court: courtOf(meta),
  parties: [],
});

export const calendarCasesOf = (drafts: readonly DraftMeta[]): CalendarCase[] => drafts.filter(isOpen).map(calendarCaseOfMeta);

/**
 * The two dates of each open draft, as the list holds them: the next date the tracker reads, and the advocate's own due
 * date. One day makes one event, so a draft whose next date and due date fall on the same day is offered once.
 */
export const calendarItemsOf = (drafts: readonly DraftMeta[]): CalendarDateItem[] => {
  const seen = new Set<string>();
  const out: CalendarDateItem[] = [];
  const add = (caseId: string, date: string | null, kind: CalendarDateItem['kind']): void => {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const key = `${caseId}\u0000${date}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ caseId, date, kind });
  };
  for (const meta of drafts) {
    if (!isOpen(meta)) continue;
    add(meta.id, meta.nextDate, 'next_date');
    add(meta.id, meta.dueDate, 'due_date');
  }
  return out.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));
};
