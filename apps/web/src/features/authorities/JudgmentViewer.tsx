// Judgment viewer: shows a fetched judgment, lets the advocate mark passages by
// offsets and hash, and shows where the text came from. It is controlled: every
// action is a prop and the parent owns the passes and the fetch state.
// Judgment text is only ever rendered from props. It is never copied into state,
// storage or a cache, and it is never shown when the terms do not permit it.
import { useEffect, useId, useRef, useState } from 'react';
import { screenDateBy } from '@arzi/core/screenDate';
import type { CSSProperties, FC, ReactNode } from 'react';
import type { JudgmentViewerProps } from '../../contract';
import { useT } from '../../i18n/language';
import { IkCreditMark, safeHref } from './IkNotice';
import { Icon } from '../../ui/Icon';
import { announce } from '../../ui/announce';
import { orderCitationText } from '@arzi/core/reportOrder';
import { useReportOrder } from '../settings/reportOrderStore';
import { goToDraftTab, requestCardsView, requestReviseGrounds, usePetitionJudgments } from './petitionJudgmentsStore';

type Passages = JudgmentViewerProps['passages'];
type ViewerStatus = JudgmentViewerProps['status'];

interface Span {
  start: number;
  end: number;
}

const MAX_MARKED_PASSAGES = 50;

const panelStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
};

const metaStyle: CSSProperties = {
  margin: '0 0 8px',
  fontSize: 'var(--small-text, 13px)',
  overflowWrap: 'anywhere',
};

// The judgment reads like a sheet of paper: its own scroll, height and text flow stay inline, the paper look comes
// from the shared sheet classes.
const textStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  maxHeight: '60vh',
  overflowY: 'auto',
  overflowX: 'hidden',
  padding: 10,
  fontSize: '0.9375rem',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const listStyle: CSSProperties = {
  listStyle: 'none',
  margin: '8px 0 0',
  padding: 0,
  maxWidth: '100%',
};

// The rows sit in the card below the sheet: the card draws the edge, only the lines between rows remain.
const rowListStyle: CSSProperties = {
  ...listStyle,
  background: 'transparent',
  border: 'none',
  borderRadius: 0,
  boxShadow: 'none',
};

const rowStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  padding: '8px 0',
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  alignItems: 'baseline',
};

const excerptStyle: CSSProperties = {
  flex: '1 1 12rem',
  minWidth: 0,
  overflowWrap: 'anywhere',
  fontSize: '0.875rem',
  color: 'var(--ink)',
};

const hintStyle: CSSProperties = { margin: '8px 0 0', fontSize: 'var(--small-text, 13px)' };

const noticeStyle: CSSProperties = { margin: '0 0 8px', fontSize: '0.9375rem', color: 'var(--ink)' };

/**
 * The ranges to highlight, as a sorted union. Overlapping or touching passages
 * become one span so the text is never rendered twice and the reader never sees
 * a doubled word. Ranges outside the text, backwards or empty are dropped: an
 * offset that no longer fits the shown text must not break the page.
 */
const markedSpans = (textLength: number, passages: Passages): Span[] => {
  const valid: Span[] = [];
  for (const passage of passages) {
    const { start, end } = passage;
    if (!Number.isInteger(start) || !Number.isInteger(end)) continue;
    if (start < 0 || end > textLength || start >= end) continue;
    valid.push({ start, end });
  }
  valid.sort((a, b) => a.start - b.start || a.end - b.end);

  const merged: Span[] = [];
  for (const span of valid) {
    const last = merged.length > 0 ? merged[merged.length - 1] : undefined;
    if (last && span.start <= last.end) {
      last.end = Math.max(last.end, span.end);
    } else {
      merged.push({ start: span.start, end: span.end });
    }
  }
  return merged;
};

/** Splits the text into plain and highlighted pieces; together they are the text. */
const splitText = (text: string, spans: Span[]): ReactNode[] => {
  const nodes: ReactNode[] = [];
  let at = 0;
  spans.forEach((span, index) => {
    if (span.start > at) nodes.push(text.slice(at, span.start));
    nodes.push(
      <mark key={`mark-${index}`} className="mark-passage">
        {text.slice(span.start, span.end)}
      </mark>,
    );
    at = span.end;
  });
  if (at < text.length) nodes.push(text.slice(at));
  return nodes;
};

/** Character offsets of the selection inside `container`, or null when it is not in it. */
const selectionOffsets = (container: HTMLElement): { start: number; end: number } | null => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) return null;

  const before = document.createRange();
  before.selectNodeContents(container);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  const selected = range.toString();
  // A blank line or a run of spaces is no passage.
  if (selected.trim() === '') return null;
  return { start, end: start + selected.length };
};

const excerptOf = (text: string, start: number, end: number): string => {
  const source = text.slice(start, end).replace(/\s+/g, ' ').trim();
  if (source.length <= 80) return source;
  return `${source.slice(0, 77)}...`;
};

/** The key of the line a status shows, or null when the status shows none. The words are read at render. */
const statusKey = (status: ViewerStatus): string | null => {
  switch (status) {
    case 'loading':
      return null;
    case 'lookup_failed':
      return 'authorities.viewer.lookup_failed';
    case 'not_found':
      return 'authorities.viewer.not_found';
    case 'not_permitted':
      return 'authorities.viewer.not_permitted';
    case 'ready':
      return null;
  }
};

/** The limit is a number with a sentence of its own for one and for many. */
const limitKey = (count: number): string =>
  count === 1 ? 'authorities.viewer.limit.one' : 'authorities.viewer.limit.many';

/**
 * Where the judgment was opened from, when it was opened from a citation on paper: the caller names the section and
 * paragraph, and the link above the judgment reads "Back to <section> ¶<n>". The caller owns the move back.
 */
export interface JudgmentBack {
  section: string;
  paragraph: number | string;
  onBack: () => void;
}

export const JudgmentViewer: FC<JudgmentViewerProps & { backTo?: JudgmentBack }> = ({
  authority,
  text,
  status,
  passages,
  attribution,
  onMark,
  onRemovePassage,
  onRetry,
  backTo,
}: JudgmentViewerProps & { backTo?: JudgmentBack }) => {
  const t = useT();
  const [reportOrder] = useReportOrder();
  const petition = usePetitionJudgments();
  const outsidePetition = petition.outside.filter((one) => one.authorityId === authority.id);
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const textRef = useRef<HTMLDivElement | null>(null);
  const showsText = status === 'ready' && text !== null;
  // Whether a passage of the text is selected. Marking is the next step only while one is, so the panel reads the
  // selection as it is made instead of waiting for the press that marks it.
  const [hasSelection, setHasSelection] = useState(false);

  useEffect(() => {
    if (!showsText) return;
    const read = (): void => {
      const container = textRef.current;
      setHasSelection(container !== null && selectionOffsets(container) !== null);
    };
    // selectionchange is the one event a browser fires when a selection is made, whichever way it was made, and when
    // it is dropped again.
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, [showsText]);
  // The mark that was asked for is stored a moment later: the row it adds is what is announced.
  const asked = useRef<{ id: string; count: number } | null>(null);
  useEffect(() => {
    const press = asked.current;
    if (press === null || press.id !== authority.id || passages.length <= press.count) return;
    asked.current = null;
    announce(`${t('authorities.viewer.marked')}: ${passages.length}`);
  }, [authority.id, passages.length, t]);
  const spans = showsText ? markedSpans(text.length, passages) : [];
  const notice = statusKey(status);
  const attributionHref = attribution === null ? null : safeHref(attribution.url);

  const handleMark = (): void => {
    // The limit holds whichever way a passage is marked: the button is disabled and the keyboard path must stop too.
    if (passages.length >= MAX_MARKED_PASSAGES) return;
    const container = textRef.current;
    if (!container) return;
    const offsets = selectionOffsets(container);
    if (!offsets) return;
    asked.current = { id: authority.id, count: passages.length };
    onMark(offsets.start, offsets.end);
  };

  return (
    <section className="card" style={{ ...panelStyle, padding: 16 }} aria-labelledby={headingId}>
      {backTo === undefined ? null : (
        <button
          type="button"
          className="link-button"
          onClick={backTo.onBack}
          style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, margin: '0 0 4px', padding: 0, background: 'none', border: 0, color: 'var(--accent)', textDecoration: 'underline', cursor: 'pointer', textAlign: 'left', fontSize: '0.9375rem', overflowWrap: 'anywhere' }}
        >
          {t('polish_q.back_to', { section: backTo.section, n: backTo.paragraph })}
        </button>
      )}
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className="section-title" style={{ margin: '0 0 4px', overflowWrap: 'anywhere', display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="scale" size={18} />
        {authority.title}
      </h2>
      <p className="muted figures" style={metaStyle}>
        {[orderCitationText(authority.citation, reportOrder), authority.court, screenDateBy(authority.date, t)].filter((part): part is string => Boolean(part)).join(' · ')}
      </p>

      {status === 'loading' ? <p role="status" style={noticeStyle}>{t('authorities.viewer.loading')}</p> : null}

      {notice ? (
        <p role={status === 'lookup_failed' || status === 'not_permitted' ? 'alert' : undefined} style={noticeStyle}>
          {t(notice)}
        </p>
      ) : null}

      {status === 'lookup_failed' ? (
        <button type="button" onClick={() => { headingRef.current?.focus({ preventScroll: true }); onRetry(); }}>
          {t('authorities.viewer.retry')}
        </button>
      ) : null}

      {showsText ? (
        <>
          {/* Their terms: the logo stands on top of the judgment and of every passage marked in it, once for the view.
              The attribution line under the passages carries the same words, so the logo is drawn alone here. */}
          <IkCreditMark attribution={attribution} showWords={false} />
          <div ref={textRef} role="region" aria-label={t('authorities.viewer.text')} tabIndex={0}
            className="sheet sheet-text" style={textStyle}
            onKeyDown={(event) => { if (event.key === 'Enter') handleMark(); }}>
            {splitText(text, spans)}
          </div>
          <button type="button" className={hasSelection ? 'btn-primary' : undefined} onClick={handleMark}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 12 }}
            disabled={passages.length >= MAX_MARKED_PASSAGES}>
            <Icon name="pencil" size={18} />
            {t('authorities.viewer.mark')}
          </button>
          <p className="muted" style={hintStyle}>{t('polish_q.mark_helper')}</p>
          <ul aria-label={t('authorities.viewer.marked')} className="row-list" style={rowListStyle}>
            {passages.map((passage) => (
              <li key={passage.id} style={rowStyle}>
                <span style={excerptStyle}>{excerptOf(text, passage.start, passage.end)}</span>
                <button type="button" onClick={() => { textRef.current?.focus({ preventScroll: true }); onRemovePassage(passage.id); }}>
                  {t('authorities.viewer.remove')}
                </button>
                {outsidePetition.some((one) => one.passageId === passage.id) ? (
                  <div style={{ marginTop: 8 }}>
                    <p role="status" style={noticeStyle}>{t('authorities.petition.marked_not_in_petition')}</p>
                    <button type="button" className="btn-primary"
                      onClick={() => { requestReviseGrounds(authority.title,
                        { id: passage.id, excerpt: excerptOf(text, passage.start, passage.end) }); requestCardsView(); goToDraftTab(); }}>
                      {t('authorities.petition.revise_grounds')}
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          {passages.length >= MAX_MARKED_PASSAGES ? (
            <p className="muted" style={hintStyle}>{t(limitKey(passages.length), { max: MAX_MARKED_PASSAGES })}</p>
          ) : null}
          {attribution ? (
            <p className="muted" style={hintStyle}>
              {attributionHref === null ? <span>{attribution.text}</span> : (
                <a
                    style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }} href={attributionHref} target="_blank" rel="noreferrer noopener">
                  {attribution.text}
                </a>
              )}
            </p>
          ) : null}
        </>
      ) : null}

      {status === 'not_found' ? <p style={noticeStyle}>{t('authorities.viewer.not_found_hint')}</p> : null}
      {status === 'not_permitted' ? (
        <p className="muted" style={hintStyle}>{t('authorities.viewer.permitted_hint')}</p>
      ) : null}
    </section>
  );
};
