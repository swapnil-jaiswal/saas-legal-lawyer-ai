// Piece N-8-tracker-web: one table row per TrackerRow, in the order given. Rows arrive computed; nothing here sorts
// or filters. Text arrives through `t`, and the document type is shown by its title, as the picker and the workspace
// show it; a type this build has no definition for is shown by the id it was stored with.
import type { CSSProperties } from 'react';
import type { IsoDate } from '@arzi/core/types';
import type { TrackerRow } from '@arzi/core/signaturesNext';
import type { TrackerTableProps } from '../../contractNext';
import { definitionFor } from '@arzi/core/buildDocument';
import type { DocTypeId } from '@arzi/core/doctype';
import { Icon } from '../../ui/Icon';

/** The words for a document type: its definition's title, or the id itself when this build knows no such type. */
export const docTypeTitle = (docType: DocTypeId): string => definitionFor(docType)?.title ?? docType;

const wrapperStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', overflowX: 'auto' };

// Fixed layout and wrapping cells keep seven columns inside the page on a phone; the wrapper scrolls if a value
// still cannot wrap, so the page itself never widens.
const tableStyle: CSSProperties = {
  boxSizing: 'border-box',
  width: '100%',
  tableLayout: 'fixed',
  fontSize: 14,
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

const badgeStyle: CSSProperties = { fontSize: 12, marginTop: 2 };

// A due date already gone reads in the alert colour, and one that is today is picked out without adding a word.
const dueCellStyle = (row: TrackerRow, today: IsoDate): CSSProperties => {
  if (row.overdue) return { ...cellStyle, color: 'var(--danger)', fontWeight: 600 };
  if (row.due !== null && row.due === today) return { ...cellStyle, fontWeight: 700 };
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

export const TrackerTable = ({ t, rows, today, onOpen }: TrackerTableProps) => {
  if (rows.length === 0) {
    return (
      <p className="empty-state" style={{ margin: 0 }}>
        <Icon name="files" size={18} />
        <span>{t('tracker.no_drafts')}</span>
      </p>
    );
  }

  return (
    // Focusable, so a keyboard can scroll the columns that do not fit on a phone.
    <div style={wrapperStyle} role="region" aria-label={t('nav.drafts')} tabIndex={0}>
      <table className="table" style={tableStyle}>
        <thead>
          <tr>
            {columns(t).map((column) => (
              <th key={column.key} scope="col" style={headStyle}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.meta.id}>
              <td style={cellStyle}>
                <button type="button" className="title-link" style={titleButtonStyle} onClick={() => onOpen(row.meta.id)}>
                  {row.meta.title}
                </button>
                {row.meta.urgent ? <span className="badge badge--danger" style={badgeStyle}>{t('tracker.urgent')}</span> : null}
              </td>
              <td style={cellStyle}>{docTypeTitle(row.docType)}</td>
              <td style={cellStyle}>{row.court ?? ''}</td>
              <td style={cellStyle}>{t(`status.${row.meta.status}`)}</td>
              <td style={dueCellStyle(row, today)}>
                <span className="figures">{row.due ?? ''}</span>
                {row.overdue ? <span className="badge badge--danger" style={badgeStyle}>{t('tracker.overdue')}</span> : null}
              </td>
              <td style={cellStyle}><span className="figures">{row.meta.nextDate ?? ''}</span></td>
              <td style={cellStyle}>{row.meta.orderNote}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
