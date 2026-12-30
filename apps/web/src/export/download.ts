// P4-WEB-DOWNLOAD: turns export bytes into a local file, and a title into a safe, sortable file name.
// The work stays in the browser: nothing here calls the relay, and no title or file name reaches a log.
import type { ExportFileNameFn, SaveFileFn } from '../contract45';

const SUFFIX = '.docx';
const MAX_BEFORE_SUFFIX = 80;                                   // characters the stem may use, suffix excluded
const REFUSED = /[/\\:*?"<>|]/g;                                // characters a file system refuses
const FALLBACK = 'draft';
const RESERVED_NAME = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)$/i;  // Windows device names
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g; // unpaired halves

// Control characters (newline, tab, DEL) would reach the file system as surprises, so each becomes a space.
const noControl = (s: string): string => Array.from(s, (c) => {
  const code = c.charCodeAt(0);
  return code < 32 || code === 127 ? ' ' : c;
}).join('');

// One pass keeps a name stable: refused characters and control characters become separators, runs of spaces and
// separators collapse to one dash, and leading or trailing dashes and dots go (Windows trims dots, a leading dot hides).
const safe = (s: string): string => noControl(s).replace(LONE_SURROGATE, '').replace(REFUSED, ' ')
  .replace(/[.\s]+/g, ' ').trim().replace(/[ -]+/g, '-').replace(/^-+|-+$/g, '');

// Cut to the room the date leaves by whole grapheme clusters, so an emoji sequence, an accented letter or a Hindi
// syllable is never split in two, then drop a dash the cut may have left at the end.
const segmenter = new Intl.Segmenter('hi', { granularity: 'grapheme' });
const fit = (s: string, room: number): string => {
  if (room <= 0) return '';
  let out = '';
  for (const { segment } of segmenter.segment(s)) {
    if (out.length + segment.length > room) break;
    out += segment;
  }
  return out.replace(/-+$/, '');
};

export const exportFileName: ExportFileNameFn = (title, document, date) => {
  const day = fit(safe(date), MAX_BEFORE_SUFFIX);
  const kind = document === 'stay' ? 'stay-application' : '';
  const named = safe(title);
  // A petition and the stay application of one case carry the same title, so the stay file always says what it is
  // before the date. A title that already ends in 'stay application' repeats the words rather than colliding with
  // the petition's own file name, which carries the same title without the suffix.
  const mark = kind === '' ? '' : `-${kind}`;
  const room = MAX_BEFORE_SUFFIX - (day.length + 1);
  let base = fit(named, room - mark.length) || fit(safe(FALLBACK), room - mark.length) || FALLBACK;
  const tail = `${mark}${day ? `-${day}` : ''}`;
  // Only a bare stem can be a device name; the date or the stay mark already keeps it clear of one.
  if (tail === '' && RESERVED_NAME.test(base)) base = fit(`${base}-draft`, room - mark.length) || FALLBACK;
  return `${base}${tail}${SUFFIX}`;
};

// The same name for the sample case: the Word file's name starts with SAMPLE, always. The rest follows the ordinary
// safe naming rule, so the date and the document stay where the advocate expects them.
export const sampleExportFileName = (title: string, document: Parameters<ExportFileNameFn>[1], date: string): string =>
  `SAMPLE-${exportFileName(title, document, date)}`;

// A block is built, one click hands the bytes to the browser, and the object URL is revoked whatever the click does,
// so a refused download cannot leak the URL. The file name rides on the click, never on a log line.
export const saveFile: SaveFileFn = (i, d) => {
  // A copy of the bytes: the Blob then owns a plain ArrayBuffer and no later edit of the source can change the file.
  const url = d.createUrl(new Blob([new Uint8Array(i.bytes)], { type: i.mime }));
  try {
    d.click(url, i.fileName);
  } finally {
    d.revokeUrl(url);
  }
};
