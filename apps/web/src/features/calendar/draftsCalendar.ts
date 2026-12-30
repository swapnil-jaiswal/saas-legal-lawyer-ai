// The dates the drafts list can save as a calendar file (piece N2). The list holds each draft's meta, not its matter,
// so a case here carries a neutral reference and no party names: the choice of the title and the names is offered
// only when the advocate turns it on, and the file therefore never writes a title or a name by default.
import { definitionFor } from '@arzi/core/buildDocument';
import { matchingTitleVariant } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { translate } from '@arzi/core/i18n';
import { NAME_NOT_RESTORED, restoreNames } from '@arzi/core/hearingSheet';
import { isIsoDate } from '@arzi/core/drafts';
import { isSampleMatter } from '@arzi/core/sampleCase';
import type { CalendarDateItem } from '@arzi/core/calendarFile';
import type { DraftMeta } from '@arzi/core/types';
import type { CalendarPanelCase } from './CalendarFilePanel';
import type { T } from '../../contractNext';
import { caseNumberOf, safeCourtName } from './caseReference';

/** A draft that is finished, archived or deleted is not a coming date: it is left out of the file. */
const isOpen = (meta: DraftMeta): boolean =>
  !meta.deleted && !isSampleMatter(meta) && meta.status !== 'filed' && meta.status !== 'archived';

const courtOf = (meta: DraftMeta): string | null => {
  const court = (meta.court ?? '').trim();
  return court === '' ? null : court;
};

/** The kind of paper a draft is, as the document type names it; an absent type is the version 1 petition.
 *  With `t` it is the name a Hindi screen shows; the exported file calls it without `t` and stays English.
 *  With `answers` a paper whose answer selects a title variant (an anticipatory bail application, a substitution
 *  application that also seeks setting aside of abatement) goes by the title the paper itself then carries. */
export const paperKindOf = (docType: string | undefined, t?: T, answers?: DocAnswers): string => {
  const id = (docType ?? '').trim();
  const definition = definitionFor(id === '' ? 'petition' : id);
  if (definition === null) return 'Draft';
  const variant = matchingTitleVariant(definition, answers);
  const key = variant === null ? `doctype.title.${definition.id}`
    : `doctype.title_variant.${definition.id}.${variant.question}.${variant.answer ? 'yes' : 'no'}`;
  const fallback = variant === null ? definition.title : variant.title;
  const word = t === undefined ? translate('en', key) : t(key);
  return word === key ? fallback : word;
};

export interface ReferenceOptions {
  /** The case number typed on an open draft. Kept only when its kind, number and year can be told apart safely. */
  caseNumber?: string | null;
  partyNames?: readonly string[];
  title?: string;
  /** The screen's words: with `t` the paper kind is read in the interface language, for the screen only. */
  t?: T;
  /** The draft's answers, so a paper whose answer selects a title variant goes by that title. */
  answers?: DocAnswers;
}

/**
 * The reference a calendar file shows by default: the safe case number part when the matter has one, else the kind
 * of paper and the court when one is named. It names no party and no free title, so it is safe for a calendar file
 * and a phone lock screen.
 */
export const neutralCaseReference = (
  docType: string | undefined,
  court: string | null,
  options: ReferenceOptions = {},
): string => {
  const names = options.partyNames ?? [];
  const casePart = caseNumberOf(options.caseNumber, names);
  if (casePart !== null) return casePart;
  const kind = paperKindOf(docType, options.t, options.answers);
  const named = safeCourtName(court, { partyNames: names, title: options.title });
  return named === null ? `${kind}, case number not entered` : `${kind}, ${named}, case number not entered`;
};

/** The English neutral reference of a draft: the words the exported calendar file always carries. */
const englishReference = (docType: string | undefined, court: string | null, options: ReferenceOptions): string =>
  neutralCaseReference(docType, court, { ...options, t: undefined });

/** The case reference of a draft whose matter is not open: no case number or party name is known here. */
export const calendarCaseOfMeta = (meta: DraftMeta, t?: T): CalendarPanelCase => {
  // A title that still holds a hidden-name mark cannot be put back without the register, so it is left out.
  const back = restoreNames(meta.title.trim(), []).trim();
  const title = back === NAME_NOT_RESTORED ? '' : back;
  // The title variant the draft's answer selected, kept beside the body; a damaged choice selects nothing.
  const variant: unknown = meta.titleVariant;
  const question = typeof variant === 'object' && variant !== null && typeof (variant as { question?: unknown }).question === 'string'
    ? (variant as { question: string }).question : '';
  const answer = typeof variant === 'object' && variant !== null && typeof (variant as { answer?: unknown }).answer === 'boolean'
    ? (variant as { answer: boolean }).answer : null;
  const answers: DocAnswers | undefined = question === '' || answer === null ? undefined : { [question]: answer };
  const court = safeCourtName(courtOf(meta), { title });
  const reference = neutralCaseReference(meta.docType, court, { title,
    ...(answers === undefined ? {} : { answers }), ...(t === undefined ? {} : { t }) });
  const base: CalendarPanelCase = {
    id: meta.id,
    reference,
    namedReference: title === '' ? reference : title,
    court,
    parties: [],
  };
  if (t === undefined) return base;
  const fileReference = englishReference(meta.docType, court, { title, ...(answers === undefined ? {} : { answers }) });
  return { ...base, namedReference: title === '' ? fileReference : title, fileReference };
};

export const calendarCasesOf = (drafts: readonly DraftMeta[], t?: T): CalendarPanelCase[] =>
  drafts.filter(isOpen).map((draft) => calendarCaseOfMeta(draft, t));

/**
 * The two dates of each open draft, as the list holds them: the next date the tracker reads, and the advocate's own due
 * date. One day makes one event, so a draft whose next date and due date fall on the same day is offered once.
 */
export const calendarItemsOf = (drafts: readonly DraftMeta[]): CalendarDateItem[] => {
  const seen = new Set<string>();
  const out: CalendarDateItem[] = [];
  const add = (caseId: string, date: string | null, kind: CalendarDateItem['kind']): void => {
    if (typeof date !== 'string' || !isIsoDate(date)) return;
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
