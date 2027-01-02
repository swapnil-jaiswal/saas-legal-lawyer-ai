// What one difference of the full final Word check says and shows: its place, its kind words, its marks and the
// pieces of each side with a few words of context from the neighbouring equal stretch. Nothing here holds state or
// draws: every helper takes the result, the item and the words of the interface language, so each rule is tested on
// its own. Invented data only.
import { CALCULATED_FIELDS } from '@arzi/core/wordFull/types';
import type { FieldInfo, ItemMark, Piece, WordCompare, WordItem } from '@arzi/core/wordFull/types';
import type { T } from '../../contractNext';

export type Side = 'draft' | 'file';

/** Up to this many words of context are shown on each side of a difference. */
export const CONTEXT_WORDS = 8;

// Calculated fields whose word of the screen is known; the rest show as {field CODE}.
const SHOWN_CALCULATED: readonly string[] = ['page_number', 'number_of_pages', 'date', 'time'];

const partNumber = (key: string): number => Number(key.split(':')[1] ?? 0);

/** The place of an item: the part it stands in and, where it has one, its paragraph, header, footer or note. */
export const placeText = (t: T, item: WordItem): string => {
  if (item.inside?.kind === 'box') return t('final_word.full.box', { n: item.inside.id });
  if (item.part === 'body') {
    // A side with no pieces of its own has no paragraph of its own: the other side's place is the one it meets.
    const p = item.draft.length > 0 ? item.paragraph.draft : item.paragraph.file;
    return t('final_word.full.body', { p });
  }
  if (item.part.startsWith('header:')) return t('final_word.full.header', { h: partNumber(item.part) });
  if (item.part.startsWith('footer:')) return t('final_word.full.footer', { f: partNumber(item.part) });
  if (item.part.startsWith('unused:')) return t('final_word.full.unused', { path: item.part.slice('unused:'.length) });
  const n = item.inside?.id ?? (item.draft.length > 0 ? item.paragraph.draft : item.paragraph.file);
  if (item.part === 'footnotes') return t('final_word.full.footnote', { n });
  if (item.part === 'endnotes') return t('final_word.full.endnote', { n });
  if (item.part === 'numbering') return t('final_word.full.numbering_label', { n });
  return t('final_word.full.comment', { n });
};

/** The words of the item's own kind; 'changed' is the plain case and needs none. */
export const kindText = (t: T, item: WordItem): string | null => {
  switch (item.kind) {
    case 'changed': return null;
    case 'tracked_deleted': return t('final_word.full.deleted');
    case 'tracked_inserted': return t('final_word.full.inserted');
    case 'comment': return item.anchoredTo === undefined || item.anchoredTo.trim() === ''
      ? t('final_word.full.comment_plain') : t('final_word.full.comment_on', { words: item.anchoredTo });
    case 'number_added': return t('final_word.full.number_added');
    case 'number_removed': return t('final_word.full.number_removed');
    case 'field_changed':
      return t('final_word.full.field_changed', {
        old: item.fields?.draft?.instruction ?? '',
        new: item.fields?.file?.instruction ?? '',
      });
    case 'part_added': return t('final_word.full.part_added');
    case 'part_removed': return t('final_word.full.part_removed');
  }
};

/** The word of one mark chip. */
export const markText = (t: T, mark: ItemMark): string => t(`final_word.full.mark_${mark}`);

/** How many items carry the 'small' mark; small is only a chip and never moves an item out of the list. */
export const smallCount = (result: WordCompare): number =>
  result.items.filter((item) => item.marks.includes('small')).length;

export interface SideToken {
  text: string;
  /** marker: a word for something that cannot be seen; note: what Word marked the piece as; text: the piece itself. */
  /** 'struck' is text Word keeps in the file but marks as deleted: it is drawn struck through. */
  role: 'text' | 'struck' | 'marker' | 'note';
}

/** The field a piece belongs to, when the item carries its side's field. */
const fieldOfPiece = (item: WordItem, piece: Piece, side: Side): FieldInfo | null => {
  if (piece.mark?.field === undefined) return null;
  return item.fields?.[side] ?? item.fields?.draft ?? item.fields?.file ?? null;
};

/** The word of a calculated field, or null for a field whose shown result is compared as text. */
const fieldWord = (t: T, info: FieldInfo): string | null => {
  if (!info.calculated) return null;
  const word = CALCULATED_FIELDS[info.code];
  if (word !== undefined && SHOWN_CALCULATED.includes(word)) return t(`final_word.full.${word}`);
  return t('final_word.full.field', { code: info.code });
};

/**
 * The pieces of one side as the screen shows them: a tab, a line break, a page break, a no-break space and a joiner
 * are words where they stand, each space of a small difference is [space], and a calculated field is its own word.
 * Text Word marks as tracked or hidden carries its note right after the piece it belongs to.
 */
export const sideTokens = (t: T, item: WordItem, side: Side): SideToken[] => {
  const out: SideToken[] = [];
  const small = item.marks.includes('small');
  // The note of a run of pieces Word marked the same way is said once, after the run.
  let lastNote = '';
  const pushNote = (key: string): void => {
    const text = t(key);
    if (text === lastNote) return;
    lastNote = text;
    out.push({ text, role: 'note' });
  };
  for (const piece of side === 'draft' ? item.draft : item.file) {
    if (piece.kind === 'text') {
      let run = '';
      const struck = piece.mark?.tracked === 'deleted' || piece.mark?.tracked === 'moved_from';
      const flush = (): void => {
        if (run !== '') out.push({ text: run, role: struck ? 'struck' : 'text' });
        run = '';
      };
      for (const ch of piece.text) {
        if (ch === '\u00a0') { flush(); out.push({ text: t('final_word.full.nbsp'), role: 'marker' }); }
        else if (ch === '\u200d') { flush(); out.push({ text: t('final_word.full.joiner'), role: 'marker' }); }
        else if (small && ch === ' ') { flush(); out.push({ text: t('final_word.full.space'), role: 'marker' }); }
        else run += ch;
      }
      flush();
    } else if (piece.kind === 'tab') {
      out.push({ text: t('final_word.full.tab'), role: 'marker' });
    } else if (piece.kind === 'line_break' || piece.kind === 'column_break') {
      out.push({ text: t('final_word.full.line_break'), role: 'marker' });
    } else if (piece.kind === 'page_break') {
      out.push({ text: t('final_word.full.page_break'), role: 'marker' });
    } else if (piece.kind === 'field_start') {
      const info = fieldOfPiece(item, piece, side);
      const word = info === null ? null : fieldWord(t, info);
      if (word !== null) out.push({ text: word, role: 'marker' });
    } else if (piece.kind === 'symbol' || piece.kind === 'no_break_hyphen' || piece.kind === 'soft_hyphen') {
      if (piece.text !== '') out.push({ text: piece.text, role: 'text' });
    }
    // Everything else (paragraph, cell and row ends, text box and note marks, comment marks, field ends) holds no
    // text of its own on this screen: the item's place and kind words say what it is.
    const tracked = piece.mark?.tracked;
    const hasNote = tracked === 'deleted' || tracked === 'moved_from' || tracked === 'inserted'
      || tracked === 'moved_to' || piece.mark?.hidden === true;
    if (!hasNote) lastNote = '';
    if (tracked === 'deleted' || tracked === 'moved_from') pushNote('final_word.full.deleted');
    else if (tracked === 'inserted' || tracked === 'moved_to') pushNote('final_word.full.inserted');
    if (piece.mark?.hidden === true) pushNote('final_word.full.hidden');
  }
  return out;
};

/** The plain text of equal pieces, for a few words of context. */
const plainText = (pieces: readonly Piece[]): string => pieces.map((piece) => {
  if (piece.kind === 'tab' || piece.kind === 'line_break' || piece.kind === 'column_break'
    || piece.kind === 'paragraph_end' || piece.kind === 'page_break') return ' ';
  if (piece.kind === 'text' || piece.kind === 'symbol' || piece.kind === 'no_break_hyphen'
    || piece.kind === 'soft_hyphen') return piece.text;
  return '';
}).join('');

// The context keeps the space, or the want of one, where it meets the item: an item cut inside a word, such as the
// 5 of Rs. 5,000, reads as one word with its context.
const contextWords = (pieces: readonly Piece[], from: 'start' | 'end'): string => {
  const text = plainText(pieces);
  const words = text.split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return text === '' ? '' : ' ';
  const kept = from === 'start' ? words.slice(0, CONTEXT_WORDS) : words.slice(-CONTEXT_WORDS);
  const cut = words.length > kept.length;
  if (from === 'start') return `${/^\s/.test(text) ? ' ' : ''}${kept.join(' ')}${cut ? ' …' : ''}`;
  return `${cut ? '… ' : ''}${kept.join(' ')}${/\s$/.test(text) ? ' ' : ''}`;
};

export interface SideContext {
  before: string;
  after: string;
}

/**
 * A few words from the equal stretches just before and just after the item, on its own side and in the same part.
 * The equal stretch keeps both sides' pieces, so each side reads its own characters.
 */
export const neighbourContext = (result: WordCompare, item: WordItem, side: Side): SideContext => {
  const part = result.parts.find((candidate) => candidate.key === item.part);
  if (part === undefined) return { before: '', after: '' };
  const at = part.stretches.findIndex((stretch) => !stretch.same && stretch.item === item.index);
  if (at < 0) return { before: '', after: '' };
  const pieces = (stretch: (typeof part.stretches)[number]): readonly Piece[] =>
    (stretch.same ? (side === 'draft' ? stretch.draft : stretch.file) : []);
  const previous = at > 0 ? part.stretches[at - 1] : undefined;
  const next = at + 1 < part.stretches.length ? part.stretches[at + 1] : undefined;
  return {
    before: previous !== undefined && previous.same ? contextWords(pieces(previous), 'end') : '',
    after: next !== undefined && next.same ? contextWords(pieces(next), 'start') : '',
  };
};
