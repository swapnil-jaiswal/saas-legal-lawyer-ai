// A fold: a heading with a button that opens and closes the part below it, and an optional one-line summary that
// stays in sight while it is closed. Shared by Entry groups, the new-draft form, the filters, the typing options and
// long lists in Export. Contract written first; piece U finishes it (looks, tests). Props must not change.
import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from './Icon';

export interface FoldProps {
  /** The words of the heading button. */
  title: ReactNode;
  /** One line under the heading, shown open or closed: what is done, what is missing. */
  summary?: ReactNode;
  /** A status word with its icon beside the title, e.g. <><Icon name="circle-check" size={16} /> Done</>. */
  status?: ReactNode;
  /** Open at first when uncontrolled. */
  defaultOpen?: boolean;
  /** Controlled: give both open and onToggle. */
  open?: boolean;
  onToggle?(open: boolean): void;
  /** Heading level of the title, 2 or 3 (default 3). */
  level?: 2 | 3;
  /** id of the part that opens, for links that must reach into it. */
  id?: string;
  children: ReactNode;
}

export function Fold({ title, summary, status, defaultOpen = false, open, onToggle, level = 3, id, children }: FoldProps) {
  const own = useId();
  const bodyId = id ?? `${own}-fold`;
  const buttonId = `${own}-fold-button`;
  const [held, setHeld] = useState(defaultOpen);
  // A fold whose condition becomes true after mount (a new party chosen as Respondent) opens then; a later press
  // can still close it while that condition stays true.
  useEffect(() => {
    if (defaultOpen) setHeld(true);
  }, [defaultOpen]);
  const isOpen = open ?? held;
  const toggle = (): void => {
    if (open === undefined) setHeld(!isOpen);
    onToggle?.(!isOpen);
  };
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <section className="card fold" style={{ boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, padding: 0, marginBottom: 12 }}>
      <Heading className="section-title" style={{ margin: 0, fontSize: 'inherit' }}>
        <button type="button" id={buttonId} className="fold__button" aria-expanded={isOpen} aria-controls={bodyId} onClick={toggle}
          style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 'var(--tap-target, 44px)', padding: '12px 16px',
            textAlign: 'start', overflowWrap: 'anywhere' }}>
          <Icon name={isOpen ? 'chevron-down' : 'chevron-right'} size={18} />
          <span style={{ flex: '1 1 auto', minWidth: 0 }}>{title}</span>
          {status === undefined ? null : <span className="muted fold__status" style={{ flex: '0 1 auto', minWidth: 0 }}>{status}</span>}
        </button>
      </Heading>
      {summary === undefined ? null : <p className="muted fold__summary" style={{ margin: 0, padding: '0 16px 10px', overflowWrap: 'anywhere' }}>{summary}</p>}
      {/* The body stays mounted while closed, hidden with the `hidden` attribute: typed text and a shown error survive a fold. */}
      <div id={bodyId} role="region" aria-labelledby={buttonId} className="fold__body" hidden={!isOpen} style={{ padding: '12px 16px 16px', minWidth: 0 }}>{children}</div>
    </section>
  );
}
