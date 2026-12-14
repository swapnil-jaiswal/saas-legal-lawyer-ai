// Judgment viewer: shows a fetched judgment, lets the advocate mark passages by
// offsets and hash, and shows where the text came from. It is controlled: every
// action is a prop and the parent owns the passes and the fetch state.
// Judgment text is only ever rendered from props. It is never copied into state,
// storage or a cache, and it is never shown when the terms do not permit it.
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, FC, ReactNode } from 'react';
import type { JudgmentViewerProps } from '../../contract';
import { useT } from '../../i18n/language';
import { IkCreditMark } from './IkNotice';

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
  fontSize: 13,
  color: '#555',
  overflowWrap: 'anywhere',
};

const textStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  maxHeight: '60vh',
  overflowY: 'auto',
  overflowX: 'hidden',
  padding: 10,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
  background: '#fcfcfc',
  font: '15px/1.5 Georgia, serif',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const markStyle: CSSProperties = {
  background: '#ffe08a',
  color: 'inherit',
  borderRadius: 2,
};

const listStyle: CSSProperties = {
  listStyle: 'none',
  margin: '8px 0 0',
  padding: 0,
  maxWidth: '100%',
};

const rowStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 6,
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  alignItems: 'baseline',
};

const excerptStyle: CSSProperties = {
  flex: '1 1 12rem',
  minWidth: 0,
  overflowWrap: 'anywhere',
  fontSize: 14,
  color: '#333',
};

const hintStyle: CSSProperties = { margin: '8px 0 0', fontSize: 13, color: '#666' };

const noticeStyle: CSSProperties = { margin: '0 0 8px', fontSize: 15, color: '#333' };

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
      <mark key={`mark-${index}`} style={markStyle}>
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
  if (selected.length === 0) return null;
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

export const JudgmentViewer: FC<JudgmentViewerProps> = ({
  authority,
  text,
  status,
  passages,
  attribution,
  onMark,
  onRemovePassage,
  onRetry,
}: JudgmentViewerProps) => {
  const t = useT();
  const headingId = useId();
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
  const spans = showsText ? markedSpans(text.length, passages) : [];
  const notice = statusKey(status);

  const handleMark = (): void => {
    const container = textRef.current;
    if (!container) return;
    const offsets = selectionOffsets(container);
    if (!offsets) return;
    onMark(offsets.start, offsets.end);
  };

  return (
    <section style={panelStyle} aria-labelledby={headingId}>
      <h2 id={headingId} style={{ margin: '0 0 4px', overflowWrap: 'anywhere' }}>
        {authority.title}
      </h2>
      <p style={metaStyle}>
        {[authority.citation, authority.court, authority.date].filter((part): part is string => Boolean(part)).join(' · ')}
      </p>

      {status === 'loading' ? <p role="status" style={noticeStyle}>{t('authorities.viewer.loading')}</p> : null}

      {notice ? (
        <p role={status === 'lookup_failed' || status === 'not_permitted' ? 'alert' : undefined} style={noticeStyle}>
          {t(notice)}
        </p>
      ) : null}

      {status === 'lookup_failed' ? (
        <button type="button" onClick={onRetry}>
          {t('authorities.viewer.retry')}
        </button>
      ) : null}

      {showsText ? (
        <>
          {/* Their terms: the logo stands on top of the judgment and of every passage marked in it, once for the view.
              The attribution line under the passages carries the same words, so the logo is drawn alone here. */}
          <IkCreditMark attribution={attribution} showWords={false} />
          <div ref={textRef} role="region" aria-label={t('authorities.viewer.text')} tabIndex={0} style={textStyle}
            onKeyDown={(event) => { if (event.key === 'Enter') handleMark(); }}>
            {splitText(text, spans)}
          </div>
          <button type="button" className={hasSelection ? 'btn-primary' : undefined} onClick={handleMark}
            disabled={passages.length >= MAX_MARKED_PASSAGES}>
            {t('authorities.viewer.mark')}
          </button>
          <p style={hintStyle}>{t('authorities.viewer.mark_hint', { action: t('authorities.viewer.mark') })}</p>
          <ul aria-label={t('authorities.viewer.marked')} style={listStyle}>
            {passages.map((passage) => (
              <li key={passage.id} style={rowStyle}>
                <span style={excerptStyle}>{excerptOf(text, passage.start, passage.end)}</span>
                <button type="button" onClick={() => onRemovePassage(passage.id)}>
                  {t('authorities.viewer.remove')}
                </button>
              </li>
            ))}
          </ul>
          {passages.length >= MAX_MARKED_PASSAGES ? (
            <p style={hintStyle}>{t(limitKey(passages.length), { max: MAX_MARKED_PASSAGES })}</p>
          ) : null}
          {attribution ? (
            <p style={hintStyle}>
              <a
                  style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }} href={attribution.url} target="_blank" rel="noreferrer noopener">
                {attribution.text}
              </a>
            </p>
          ) : null}
        </>
      ) : null}

      {status === 'not_found' ? <p style={noticeStyle}>{t('authorities.viewer.not_found_hint')}</p> : null}
      {status === 'not_permitted' ? (
        <p style={hintStyle}>{t('authorities.viewer.permitted_hint')}</p>
      ) : null}
    </section>
  );
};
