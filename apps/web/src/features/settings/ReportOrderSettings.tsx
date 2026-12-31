// The "Order of law reports" setting: the reports in the order the advocate wants a judgment's citations shown and
// printed, with a Move up and Move down control on each row. The order stays on this device with the other settings and
// travels in a backup file.
import { useEffect, useId, useRef } from 'react';
import type { CSSProperties, FC } from 'react';
import type { CitationReport } from '@arzi/core/citations';
import type { T } from '../../contractNext';
import { useReportOrder } from './reportOrderStore';

const styles = {
  panel: { boxSizing: 'border-box', maxWidth: '100%', padding: 16, margin: '0 0 16px' },
  legend: { margin: '0 0 6px', fontSize: '0.9375rem', fontWeight: 600 },
  note: { margin: '0 0 10px', maxWidth: '100%', overflowWrap: 'anywhere' },
  list: { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' },
  row: { display: 'flex', alignItems: 'center', gap: 8, minHeight: 'var(--tap-row, 0px)', margin: '0 0 6px', minWidth: 0 },
  name: { flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere' },
  button: { flex: '0 0 auto', minWidth: 44, minHeight: 44 },
} as const satisfies Record<string, CSSProperties>;

export interface ReportOrderSettingsProps { t: T }

const labelOf = (report: CitationReport, t: T): string =>
  report === 'neutral' ? t('settings.report_order.neutral') : report;

export const ReportOrderSettings: FC<ReportOrderSettingsProps> = ({ t }) => {
  const headingId = useId();
  const [order, setOrder] = useReportOrder();
  const moveButtons = useRef(new Map<string, HTMLButtonElement>());
  const focusAfterMove = useRef<string | null>(null);

  // After a move the keyboard stays on the row that moved: when the pressed button can go that way no further and is
  // drawn disabled, the other Move button of the same row takes the focus, so the keyboard never drops to the page.
  useEffect(() => {
    const key = focusAfterMove.current;
    if (key === null) return;
    focusAfterMove.current = null;
    moveButtons.current.get(key)?.focus();
  }, [order]);

  const move = (index: number, step: -1 | 1): void => {
    const target = index + step;
    if (target < 0 || target >= order.length) return;
    const next = [...order];
    const held = next[index] as CitationReport;
    next[index] = next[target] as CitationReport;
    next[target] = held;
    const stopped = step === -1 ? target === 0 : target === order.length - 1;
    const button = stopped ? (step === -1 ? 'down' : 'up') : (step === -1 ? 'up' : 'down');
    focusAfterMove.current = `${String(held)}:${button}`;
    setOrder(next);
  };

  return (
    <section className="card" style={styles.panel} aria-labelledby={headingId}>
      <h2 id={headingId} style={styles.legend}>{t('settings.report_order')}</h2>
      <p className="muted" style={styles.note}>{t('settings.report_order.note')}</p>
      <ol style={styles.list} aria-labelledby={headingId}>
        {order.map((report, index) => {
          const label = labelOf(report, t);
          return (
            <li key={report} style={styles.row}>
              <span style={styles.name}>{label}</span>
              <button
                type="button"
                style={styles.button}
                disabled={index === 0}
                aria-label={t('settings.report_order.move_up', { report: label })}
                ref={(node) => {
                  const key = `${String(report)}:up`;
                  if (node === null) moveButtons.current.delete(key);
                  else moveButtons.current.set(key, node);
                }}
                onClick={() => { move(index, -1); }}
              >
                ↑
              </button>
              <button
                type="button"
                style={styles.button}
                disabled={index === order.length - 1}
                aria-label={t('settings.report_order.move_down', { report: label })}
                ref={(node) => {
                  const key = `${String(report)}:down`;
                  if (node === null) moveButtons.current.delete(key);
                  else moveButtons.current.set(key, node);
                }}
                onClick={() => { move(index, 1); }}
              >
                ↓
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
