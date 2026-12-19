// Admin page LATER item (15): one advocate's refusals in the last 14 days, codes and counts only.
import type { FC } from 'react';
import type { RefusalCode } from '@arzi/core/apiAdminLater';
import type { RefusalHistoryProps } from '../contractAdminLater';
import { formatDay } from './ErrorCounts';

// A plain cause for every refusal code an advocate can meet.
const CAUSE: Readonly<Record<RefusalCode, string>> = {
  not_allowed: 'this email is not allowed to use Arzi',
  quota_exceeded: 'monthly drafts or reviews used up',
  spend_ceiling_reached: "the month's model spend ceiling is reached",
  ik_cap_reached: 'the Indian Kanoon spend limit is reached',
  document_used_up: "this document's reading is used up",
  dictation_paused: 'dictation is paused for this account',
  dictation_service_busy: 'the dictation service is busy right now',
  service_paused: 'the owner paused the service',
  payload_too_large: 'the request was too large',
};

export const RefusalHistory: FC<RefusalHistoryProps> = ({ days }) => (
  <section className="admin-refusals" aria-labelledby="admin-refusals-title">
    <h3 id="admin-refusals-title" className="admin-subtitle">Refusals</h3>
    {days.length === 0 ? (
      <p className="admin-quiet">No refusals in the last 14 days.</p>
    ) : (
      <ul className="admin-refusals__days">
        {days.map((day) => {
          const entries = Object.entries(day.counts).flatMap(([code, count]) =>
            count === undefined || count <= 0 ? [] : [[code as RefusalCode, count] as const]);
          return (
            <li key={day.day} className="admin-refusals__day">
              <p className="admin-refusals__date">{formatDay(day.day)}</p>
              <ul className="admin-refusals__lines">
                {entries.map(([code, count]) => (
                  <li key={code} className="admin-refusals__line">
                    <span className="admin-refusals__code">{`${code} × ${count}`}</span>{' '}
                    <span className="admin-refusals__cause">{CAUSE[code]}</span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    )}
  </section>
);
