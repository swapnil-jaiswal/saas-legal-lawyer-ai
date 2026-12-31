// Piece N-8-tracker-web: one table row per TrackerRow, in the order given. Rows arrive computed; nothing here sorts
// or filters. Text arrives through `t`, and the document type is shown by its title, as the picker and the workspace
// show it; a type this build has no definition for is shown by the id it was stored with.
import { useEffect, useRef, useState } from 'react';
import { screenDateBy } from '@arzi/core/screenDate';
import type { CSSProperties } from 'react';
import type { IsoDate } from '@arzi/core/types';
import type { TrackerRow } from '@arzi/core/signaturesNext';
import type { TrackerTableProps } from '../../contractNext';
import { definitionFor } from '@arzi/core/buildDocument';
import type { DocTypeId } from '@arzi/core/doctype';
import { EmptyState } from '../../ui/EmptyState';
import './TrackerTable.css';

/**
 * The words for a document type on the screen: the catalogue's word for a type this build knows, else its
 * definition's title, else the id itself. The stored id and the printed title never change with the language.
 */
export const docTypeTitle = (docType: DocTypeId, t?: TrackerTableProps['t']): string => {
  const definition = definitionFor(docType);
  if (definition === null) return docType;
  const key = `doctype.title.${docType}`;
  const word = t === undefined ? key : t(key);
  return word === key ? definition.title : word;
};

const wrapperStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', overflowX: 'auto' };

// Fixed layout and wrapping cells keep seven columns inside the page on a phone; the wrapper scrolls if a value
// still cannot wrap, so the page itself never widens.
const tableStyle: CSSProperties = {
  boxSizing: 'border-box',
  width: '100%',
  tableLayout: 'fixed',
  fontSize: '0.875rem',
};

const headStyle: CSSProperties = {
  verticalAlign: 'bottom',
  padding: '6px',
  overflowWrap: 'anywhere',
};

const cellStyle: CSSProperties = {
  verticalAlign: 'top',
  padding: '6px',
  overflowWrap: 'anywhere',
};

// The title reads as a title and shows it is a control when pointed at, through the shared class.
const titleButtonStyle: CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  textAlign: 'left',
  cursor: 'pointer',
  wordBreak: 'break-word',
};

const badgeStyle: CSSProperties = { fontSize: 'var(--small-text, 13px)', marginTop: 2 };

// The row is overdue when either of its dates has gone; the word stands beside the date that has, never beside the other.
// Finished business (filed or archived) is never overdue, as in the list of drafts.
const hasGone = (row: TrackerRow, date: IsoDate | null, today: IsoDate): boolean =>
  row.overdue && row.meta.status !== 'filed' && row.meta.status !== 'archived' && date !== null && date < today;

const goneStyle: CSSProperties = { ...cellStyle, color: 'var(--danger)', fontWeight: 600 };

// A date already gone reads in the alert colour, and a due date that is today is picked out without adding a word.
const dueCellStyle = (row: TrackerRow, today: IsoDate): CSSProperties => {
  if (hasGone(row, row.meta.dueDate, today)) return goneStyle;
  if (row.meta.dueDate !== null && row.meta.dueDate === today) return { ...cellStyle, fontWeight: 700 };
  return cellStyle;
};

const columns = (t: TrackerTableProps['t']): { key: string; label: string }[] => [
  { key: 'title', label: t('tracker.col.title') },
  { key: 'doc_type', label: t('tracker.col.doc_type') },
  { key: 'court', label: t('tracker.col.court') },
  { key: 'status', label: t('tracker.col.status') },
  { key: 'due', label: t('tracker.col.due') },
  { key: 'next_date', label: t('tracker.col.next_date') },
  { key: 'order_note', label: t('tracker.col.order_note') },
];

// The list hands openDraft the clicked row, so the keyboard returns to it even when the click did not focus it.
type OpenDraft = (id: string, opener?: HTMLElement | null) => void;

export const TrackerTable = ({ t, rows, today, onOpen }: Omit<TrackerTableProps, 'onOpen'> & { onOpen: OpenDraft }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const [scrolls, setScrolls] = useState(false);
  const count = rows.length;

  // The wrapper is a tab stop only while it really scrolls sideways: its computed overflow-x must allow scrolling and
  // its content must be wider than it. A phone stacks the rows as cards and turns the sideways scroll off, so the
  // wrapper there is no tab stop even if something overflows. A ResizeObserver on the wrapper and the table re-checks
  // after a language switch, a same-count filter or a late font load, none of which changes the row count.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (wrap === null) return undefined;
    const check = (): void => {
      const overflowX = getComputedStyle(wrap).overflowX;
      const canScroll = overflowX === 'auto' || overflowX === 'scroll';
      setScrolls(canScroll && wrap.scrollWidth > wrap.clientWidth + 1);
    };
    check();
    window.addEventListener('resize', check);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(check);
      observer.observe(wrap);
      if (tableRef.current !== null) observer.observe(tableRef.current);
    }
    return () => {
      window.removeEventListener('resize', check);
      observer?.disconnect();
    };
  }, [count, t]);

  if (rows.length === 0) {
    return (
      <div className="tracker-table">
        <EmptyState icon="files" text={t('tracker.no_drafts')} />
      </div>
    );
  }

  const labels = columns(t);
  const labelOf = (key: string): string => labels.find((column) => column.key === key)?.label ?? '';

  return (
    // The wrapper is a tab stop only while it really scrolls sideways, so a keyboard can scroll the columns that do
    // not fit; a phone stacks the rows as cards and has none.
    <div
      ref={wrapRef}
      className="tracker-table-wrap"
      style={wrapperStyle}
      {...(scrolls ? { role: 'region', 'aria-label': t('nav.drafts'), tabIndex: 0 } : {})}
    >
      <table ref={tableRef} className="table tracker-table" style={tableStyle}>
        <thead>
          <tr>
            {labels.map((column) => (
              <th key={column.key} scope="col" style={headStyle}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.meta.id}>
              <td style={cellStyle} data-label={labelOf('title')}>
                <button type="button" className="title-link tracker-title-button" style={titleButtonStyle} onClick={(event) => onOpen(row.meta.id, event.currentTarget)}>
                  {row.meta.title}
                </button>
                {row.meta.urgent ? <span className="badge badge--danger" style={badgeStyle}>{t('tracker.urgent')}</span> : null}
              </td>
              <td style={cellStyle} data-label={labelOf('doc_type')}>{docTypeTitle(row.docType, t)}</td>
              <td style={cellStyle} data-label={labelOf('court')}>{row.court ?? ''}</td>
              <td style={cellStyle} data-label={labelOf('status')}>{t(`status.${row.meta.status}`)}</td>
              <td style={dueCellStyle(row, today)} data-label={labelOf('due')}>
                {/* The draft's own due date, never the nearer of the two dates the row is sorted by. */}
                <span className="figures">{screenDateBy(row.meta.dueDate, t)}</span>
                {hasGone(row, row.meta.dueDate, today)
                  ? <span className="badge badge--danger" style={badgeStyle}>{t('tracker.overdue')}</span> : null}
              </td>
              <td style={hasGone(row, row.meta.nextDate, today) ? goneStyle : cellStyle} data-label={labelOf('next_date')}>
                <span className="figures">{screenDateBy(row.meta.nextDate, t)}</span>
                {hasGone(row, row.meta.nextDate, today)
                  ? <span className="badge badge--danger" style={badgeStyle}>{t('tracker.overdue')}</span> : null}
              </td>
              <td style={cellStyle} data-label={labelOf('order_note')}>{row.meta.orderNote}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
