// The one look of an empty list: an icon, one sentence and at most one next action. Contract written first; piece U
// finishes it. Props must not change.
import type { ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from './icons';

export interface EmptyStateProps {
  icon?: IconName;
  /** One sentence: what is empty and why that is fine or what to do. */
  text: ReactNode;
  /** The one next action, usually a button. */
  action?: ReactNode;
}

export function EmptyState({ icon = 'info', text, action }: EmptyStateProps) {
  return (
    <div className="empty-state" style={{ boxSizing: 'border-box', maxWidth: '100%' }}>
      <div className="empty-state__row">
        <Icon name={icon} size={24} />
        <p className="empty-state__text" style={{ margin: 0, overflowWrap: 'anywhere' }}>{text}</p>
      </div>
      {action === undefined ? null : <div className="empty-state__action">{action}</div>}
    </div>
  );
}
