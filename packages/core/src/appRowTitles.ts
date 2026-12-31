// The titles the app writes on its own request rows belong to the app. An advocate's answered question, interview
// label or document answer whose title equals one of them goes out, in a new draft, with the advocate prefix so the
// model can always tell the two rows apart. An old draft (no paperLayout 2) keeps the bytes it sent before.
import { isNewPaperLayout } from './paperLayout';

export const APP_ROW_TITLES: readonly string[] = [
  'How this paper names the two sides',
  'How this notice names the two sides',
  'What the app prints in this notice',
  'Note for this section',
];

export const ADVOCATE_ROW_PREFIX = 'Question answered by the advocate: ';

// The rows whose words all came from the app itself, kept by identity. Such a row is frozen, so a copy or an edited
// row is never one of them.
const OWNED_ROWS = new WeakSet<object>();

/** Notes a row the builder made only from the app's own words and freezes it. Any other row comes back as it was. */
export const markRowWordsOwned = <T extends { question: string; answer: string }>(row: T, owned: boolean): T => {
  if (owned) OWNED_ROWS.add(Object.freeze(row));
  return row;
};

/** True only for the very row its builder noted as made of the app's own words. */
export const rowWordsOwnedByApp = (row: object): boolean => OWNED_ROWS.has(row);

// Spaces and capitals do not count when the two titles are compared.
const folded = (title: string): string => title.replace(/\s+/g, '').toLowerCase();

/** True when a row title equals, spaces and capitals ignored, one of the titles the app writes on its own rows. */
export const isAppRowTitle = (title: string): boolean =>
  APP_ROW_TITLES.some((one) => folded(one) === folded(title));

/**
 * The advocate's row with its title prefixed when it uses one of the titles the app inserts into this very request,
 * in a new draft only. The answer stays as it was and the row carries no app mark, so it is scanned for names as
 * always.
 */
export const advocateRowFor = <T extends { question: string; answer: string }>(
  matter: { paperLayout?: unknown }, row: T, appRowTitles: readonly string[],
): T => {
  if (!isNewPaperLayout(matter)) return row;
  const wanted = new Set(appRowTitles.map(folded));
  return wanted.has(folded(row.question)) ? { ...row, question: `${ADVOCATE_ROW_PREFIX}${row.question}` } : row;
};

/** Every advocate row of a request, each titled as advocateRowFor says for the app rows this request inserts. */
export const advocateRowsFor = <T extends { question: string; answer: string }>(
  matter: { paperLayout?: unknown }, rows: readonly T[], appRowTitles: readonly string[],
): T[] => rows.map((row) => advocateRowFor(matter, row, appRowTitles));
