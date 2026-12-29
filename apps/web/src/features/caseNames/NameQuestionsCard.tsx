// The card that asks about each word of a paper that may be a person's name: one row for each word, with the
// sentences it stands in and two answers, Hide or Leave. Nothing is stored here; an answer goes out through its prop.
import { useEffect, useId, useRef, useState } from 'react';
import type { FC, ReactNode } from 'react';
import type { OpenNameWord } from '@arzi/core/caseNameDecisions';
import { useT } from '../../i18n/language';
import './nameQuestionsCard.css';

export interface NameQuestionsCardProps {
  open: OpenNameWord[];
  /** True when the answers cannot be saved on this device and are kept for this session only. */
  storageRefused?: boolean;
  /** Words left in this paper before, asked again because they stand in other sentences too. */
  answeredBefore?: readonly string[];
  /** Words whose Hide holds in this paper only: the case keeps no choice for them. */
  paperOnly?: readonly string[];
  onHide(word: string): void;
  onLeave(word: string): void;
  onHideAll(): void;
  onCancel(): void;
}

/** What to do about words that cannot be hidden: only the draft's own text is the advocate's to change. */
const stuckWords = (one: OpenNameWord): string => (one.where === 'judgment' ? 'case_names.place_stuck_judgment'
  : one.where === 'document' ? 'case_names.place_stuck_document' : 'case_names.place_stuck');

const rowKey = (one: OpenNameWord): string => JSON.stringify([one.word, one.sentences, one.place ?? null, one.stuck === true]);
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]';
const THREE_SENTENCES = 3;

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The sentence with every standing of the word marked, or the plain sentence when it is not found in it. */
const markedSentence = (sentence: string, word: string, shown: string, rowKey: string): ReactNode => {
  const folded = sentence.toLocaleLowerCase();
  const needle = [shown, word].find((one) => one.trim() !== '' && folded.includes(one.toLocaleLowerCase()));
  if (needle === undefined) return sentence;
  const re = new RegExp(escapeRegExp(needle), 'giu');
  const parts: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = re.exec(sentence)) !== null) {
    if (match.index > last) parts.push(sentence.slice(last, match.index));
    parts.push(<mark key={`${rowKey}-${index}`}>{match[0]}</mark>);
    last = match.index + match[0].length;
    index += 1;
  }
  if (last < sentence.length) parts.push(sentence.slice(last));
  return <>{parts}</>;
};

const focusableIn = (card: HTMLElement): HTMLElement[] =>
  [...card.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) =>
      element.tabIndex >= 0 &&
      !(element as HTMLButtonElement).disabled &&
      element.closest('[hidden]') === null,
  );

export const NameQuestionsCard: FC<NameQuestionsCardProps> = ({ open, storageRefused = false, answeredBefore = [], paperOnly = [], onHide, onLeave, onHideAll, onCancel }) => {
  const t = useT();
  const titleId = useId();
  const baseId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const [showedAll, setShowedAll] = useState<ReadonlySet<string>>(new Set());
  // The rows whose sentences have all been opened. Leave covers every one of them, so it waits until then; a row
  // that comes with other sentences starts again.
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());
  const hasRows = open.length > 0;
  // An answered row goes away with the button that had the focus. The next row's word takes it, never a button: a key
  // still held down would answer that row too.
  const rowsBefore = useRef<readonly string[]>([]);
  useEffect(() => {
    const now = open.map(rowKey);
    const before = rowsBefore.current;
    rowsBefore.current = now;
    const at = before.findIndex((key) => !now.includes(key));
    if (at < 0 || now.length === 0) return;
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    const words = rootRef.current?.querySelectorAll<HTMLElement>('.name-questions__word');
    words?.[Math.min(at, words.length - 1)]?.focus();
  }, [open]);

  // The card is the one modal in front while the questions are open: the page behind it, a preview sheet included, is
  // inert, the title takes the focus and gets it back from anywhere behind, Tab stays inside, Escape means Cancel
  // from wherever the focus is, and the focus goes back where it was when the card closes.
  useEffect(() => {
    if (!hasRows) return undefined;
    const opener = document.activeElement;
    const root = rootRef.current;
    const changed: HTMLElement[] = [];
    if (root !== null) {
      let node: HTMLElement | null = root;
      while (node !== null && node !== document.body && node.parentElement !== null) {
        const parent: HTMLElement = node.parentElement;
        for (const sibling of Array.from(parent.children)) {
          if (sibling === node || !(sibling instanceof HTMLElement)) continue;
          if (sibling.hasAttribute('aria-live')) continue;
          if (!sibling.hasAttribute('inert')) {
            sibling.setAttribute('inert', '');
            changed.push(sibling);
          }
        }
        node = parent;
      }
    }
    titleRef.current?.focus();
    // A focus that lands behind the card is brought back: inert holds in a browser, and this holds where it does not.
    const onFocusIn = (event: FocusEvent): void => {
      const card = rootRef.current;
      if (card === null) return;
      const target = event.target;
      if (target instanceof Node && card.contains(target)) return;
      // A dialog standing in front of this card keeps its own focus; what sits behind is inert and gets none.
      if (target instanceof Element && target.closest('[inert]') === null
        && target.closest('[role="dialog"][aria-modal="true"]') !== null) return;
      titleRef.current?.focus();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        if (event.isComposing || event.keyCode === 229) return;
        // A dialog standing in front of the card closes by its own Escape.
        const at = document.activeElement;
        if (at instanceof HTMLElement && rootRef.current?.contains(at) !== true
          && at.closest('[inert]') === null && at.closest('[role="dialog"][aria-modal="true"]') !== null) return;
        event.preventDefault();
        event.stopPropagation();
        cancelRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      // The card owns Tab while it is open: a sheet behind it must not pull the focus back.
      event.stopPropagation();
      const card = rootRef.current;
      if (card === null) return;
      const items = focusableIn(card);
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      const inside = active !== null && card.contains(active);
      if (event.shiftKey) {
        // From a heading that stands before the first button, Tab backwards would leave the card.
        const beforeFirst = active !== null
          && (active.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        if (!inside || active === first || beforeFirst) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('keydown', onKeyDown, true);
      for (const element of changed) element.removeAttribute('inert');
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) opener.focus();
    };
  }, [hasRows]);

  if (!hasRows) return null;

  // The line about hiding a left word later is shown only when it is true of every word asked about.
  const asked = open.filter((one) => one.place === undefined);

  const toggleAll = (one: OpenNameWord): void => {
    const key = rowKey(one);
    setRead((before) => new Set(before).add(key));
    setShowedAll((before) => {
      const next = new Set(before);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div
      ref={rootRef}
      className="card name-questions"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <h2 id={titleId} ref={titleRef} tabIndex={-1} className="section-title name-questions__title">
        {t('case_names.title')}
      </h2>

      <ol className="name-questions__rows">
        {open.map((one) => {
          const expanded = showedAll.has(rowKey(one));
          const sentencesId = `${baseId}-sentences-${one.word}`;
          const shown = expanded ? one.sentences : one.sentences.slice(0, THREE_SENTENCES);
          const people = one.people.join(', ');
          const unread = one.place === undefined && one.sentences.length > THREE_SENTENCES && !read.has(rowKey(one));
          const unreadId = `${baseId}-unread-${one.word}`;
          return (
            <li className="name-questions__row" key={rowKey(one)}>
              <h3 className="name-questions__word" tabIndex={-1}>{one.shown}</h3>

              {answeredBefore.includes(one.word) ? (
                <p className="name-questions__note">{t('case_names.answered_before')}</p>
              ) : null}

              {one.sentences.length === 0 ? null : (
                <>
                  <ul id={sentencesId} className="name-questions__sentences">
                    {shown.map((sentence, index) => {
                      const count = one.sentenceCounts?.[index] ?? 1;
                      return (
                        <li key={index}>
                          {markedSentence(sentence, one.word, one.shown, one.word)}
                          {count > 1 ? (
                            <span className="name-questions__count">
                              {' '}{t('case_names.places_count', { count })}
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                  {one.sentences.length > THREE_SENTENCES ? (
                    <button
                      type="button"
                      className="btn-quiet name-questions__more"
                      aria-expanded={expanded}
                      aria-controls={sentencesId}
                      onClick={() => toggleAll(one)}
                    >
                      {expanded ? t('case_names.show_fewer') : t('case_names.show_all', { count: one.sentences.length })}
                    </button>
                  ) : null}
                </>
              )}

              {one.people.length > 0 ? (
                <p className="name-questions__note">{t('case_names.may_be_people', { people })}</p>
              ) : null}
              {one.visibleParty !== null ? (
                <p className="name-questions__note name-questions__note--party">
                  {t('case_names.visible_party_note', { party: one.visibleParty })}
                </p>
              ) : null}
              {one.people.length >= 2 ? (
                <p className="name-questions__note name-questions__note--shared">
                  {t('case_names.shared_note', { people })}
                </p>
              ) : null}
              {one.place !== undefined ? (
                <p className="name-questions__note name-questions__note--refused">
                  {t(one.stuck === true ? stuckWords(one) : 'case_names.refused_place', { piece: one.place })}
                </p>
              ) : null}
              {one.joined.length > 0 && one.place === undefined ? (
                <p className="name-questions__note name-questions__note--joined">
                  {t('case_names.joined', { words: one.joined.join(', ') })}
                </p>
              ) : null}

              {unread ? (
                <p id={unreadId} className="name-questions__note">
                  {t('case_names.read_all_first', { count: one.sentences.length })}
                </p>
              ) : null}
              <div className="name-questions__answers">
                {one.stuck === true ? null : <button
                  type="button"
                  className="btn-primary"
                  aria-label={one.place !== undefined
                    ? t('case_names.hide_these_words')
                    : t(paperOnly.includes(one.word) ? 'case_names.hide_paper_word' : 'case_names.hide_word', { word: one.shown })}
                  onClick={() => onHide(one.word)}
                >
                  {t(one.place !== undefined ? 'case_names.hide_these_words'
                    : paperOnly.includes(one.word) ? 'case_names.hide_paper' : 'case_names.hide')}
                </button>}
                {one.place === undefined ? (
                  <button
                    type="button"
                    aria-label={t('case_names.leave_word', { word: one.shown })}
                    disabled={unread}
                    aria-describedby={unread ? unreadId : undefined}
                    onClick={() => onLeave(one.word)}
                  >
                    {t('case_names.leave')}
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>

      <p className="name-questions__line">{t('case_names.nothing_sent')}</p>
      {asked.length > 0 && asked.every((one) => one.joined.length === 0 && !paperOnly.includes(one.word)) ? (
        <p className="name-questions__line">{t('case_names.change_later')}</p>
      ) : null}
      {storageRefused ? (
        <p className="name-questions__note name-questions__note--refused" role="status">
          {t('case_names.not_saved_device')}
        </p>
      ) : null}
      <div className="name-questions__foot">
        {open.every((one) => one.stuck === true) ? null : (
          <button type="button" onClick={onHideAll}>{t('case_names.hide_all')}</button>
        )}
        <button type="button" onClick={onCancel}>{t('case_names.cancel')}</button>
      </div>
    </div>
  );
};
