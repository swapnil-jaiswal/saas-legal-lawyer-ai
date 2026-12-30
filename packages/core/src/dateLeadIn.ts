// The lead-in words that may stand before one clear full date in a date box without changing it: "dt." or "dated"
// (and "dtd.", "दिनांक", "दि.", "दि॰") before the date. One reader for every date check, so they all take the same words.
const DATE_LEAD = /^(?:(?:dt\.|dtd\.|दि[.०0॰]|(?:dt|dtd|dated|दिनांक)(?![\p{L}\p{M}]))\s*(?::-?|-)?\s*)/iu

/** A date box's text with any lead-in word before the date removed and the ends trimmed. */
export const withoutDateLead = (text: string): string => text.trim().replace(DATE_LEAD, '')
