// The date a box holds, written out in words in a small line under it, so a day and a month swapped in a date box
// are seen at once. Text, never a live region: nothing is read aloud while the advocate types.
//
// A box that has a line points at it with aria-describedby, beside the ids it already points at (a message, say).
// `dateBoxDescribedBy` builds that list and leaves the line out when the box is empty, so an input never names an id
// that is not in the page.
import type { CSSProperties } from 'react';
import { dateInWords } from '@arzi/core/dateWords';
import { isIsoDate } from '@arzi/core/drafts';
import { useUiLang } from '../../i18n/language';

const lineStyle: CSSProperties = {
  margin: '2px 0 0',
  fontSize: 14,
  lineHeight: '18px',
  color: '#444',
  overflowWrap: 'anywhere',
};

export interface DateWordsProps {
  /** The id of the date box the line belongs to. The line itself is `${id}-words`. */
  id: string;
  /** The value the box holds, as the app stores it: YYYY-MM-DD, or empty. */
  value: string;
}

/** The id of the line of words that belongs to the box with this id. */
export const dateWordsId = (boxId: string): string => `${boxId}-words`;

/** True when a box holding this value carries a line of words under it. */
export const hasDateWords = (value: string): boolean => isIsoDate(value);

/**
 * The ids a date box hands to aria-describedby: the ones it already had, then its own line of words. A box with no
 * real date has no line, so its list is exactly what it was.
 */
export const dateBoxDescribedBy = (
  boxId: string,
  value: string,
  ...existing: readonly (string | null | undefined)[]
): string | undefined => {
  const ids = existing.filter((id): id is string => typeof id === 'string' && id !== '');
  if (hasDateWords(value)) ids.push(dateWordsId(boxId));
  return ids.length === 0 ? undefined : ids.join(' ');
};

export const DateWords = ({ id, value }: DateWordsProps) => {
  // The line follows the interface language, not the language of any draft: it is a word of the screen.
  const lang = useUiLang();
  const words = dateInWords(value, lang);
  // No value, or a typing mistake that is not a date: no line at all.
  if (words === null) return null;
  return (
    <p id={dateWordsId(id)} style={lineStyle}>
      {words}
    </p>
  );
};
