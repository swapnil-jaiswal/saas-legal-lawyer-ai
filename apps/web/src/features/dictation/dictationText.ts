// Text helpers the single Dictate bar shares: the device keys for the first-use notice and the language, and the
// failed-part markers. Moved out of the old per-box Dictate button so that file can go.

export const DICTATION_NOTICE_KEY = 'arzi.dictation.notice'
export const DICTATION_LANGUAGE_KEY = 'arzi.dictation.language'

/** The words of a failed piece's marker; the id keeps it tied to its own part. */
export const FAILED_PART_MARKER = '[not transcribed]';

// A failed part's marker is wrapped in private-use characters the advocate cannot type, so it never matches
// their own bracketed text such as "[Exhibit #4]".
const MARKER_START = '\uE000';
const MARKER_END = '\uE001';

export const partMarker = (id: number, label: string): string => `${MARKER_START}${label} #${id}${MARKER_END}`;

/** Widens a span over one neighbouring space on the same line, never over a line break. */
export const spanWithSpace = (text: string, start: number, end: number): { start: number; end: number } => {
  if (text[end] === ' ') return { start, end: end + 1 };
  if (start > 0 && text[start - 1] === ' ') return { start: start - 1, end };
  return { start, end };
};

/** Removes only failed-part markers (private-use wrapped); the advocate's own brackets stay. */
export const stripFailedMarkers = (text: string): string => {
  let result = text;
  let from = 0;
  for (;;) {
    const start = result.indexOf(MARKER_START, from);
    if (start < 0) break;
    const end = result.indexOf(MARKER_END, start + 1);
    if (end < 0) {
      // An unclosed private-use character is not a marker: step past it by a whole character.
      const code = result.codePointAt(start) ?? 0;
      from = start + (code > 0xffff ? 2 : 1);
      continue;
    }
    const span = spanWithSpace(result, start, end + 1);
    result = result.slice(0, span.start) + result.slice(span.end);
    from = 0;
  }
  return result;
};
