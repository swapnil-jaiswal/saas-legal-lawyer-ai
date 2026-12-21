// W2: the three global meters of the admin page. Each shows what is used against the ceiling of the period (the
// UTC month for drafting and Indian Kanoon, the UTC day for dictation seconds). Drafting and Indian Kanoon are money in
// micro-USD (the relay sends the month's model spend, not a number of drafts), shown in dollars. Counts only.
// S8: a card whose meter carries `limit` (the relay's sharedLimitInfo) offers "Change limit"; dictation also shows
// minutes beside seconds and when its day starts again (the UTC day: 05:30 IST).
import type { FC } from 'react';
import type { AdminMeter, AdminMeters, AdminService } from '@arzi/core/apiAdmin';
import type { SharedLimitName } from '@arzi/core/apiAdminLimits';
import { dollars } from './adminAct';

const count = (value: number): string => Math.max(0, value).toLocaleString('en-IN');
const usd = (micro: number): string => dollars(Math.max(0, micro));

/** Seconds as whole minutes (an exact minute first, else one decimal). */
export const minutesText = (seconds: number): string => {
  const minutes = Math.max(0, seconds) / 60;
  if (Number.isInteger(minutes)) return minutes.toLocaleString('en-IN');
  return minutes.toLocaleString('en-IN', { maximumFractionDigits: 1 });
};

const LABEL: Readonly<Record<AdminService, string>> = {
  drafting: 'Drafting',
  ik: 'Indian Kanoon',
  dictation: 'Dictation',
};

const line = (service: AdminService, meter: AdminMeter): string => {
  const { used, ceiling } = meter;
  if (service === 'dictation') {
    return `${count(used)} of ${count(ceiling)} seconds today (${minutesText(used)} of ${minutesText(ceiling)} minutes)`;
  }
  return `${usd(used)} of ${usd(ceiling)} this month`;
};

/** Where the ceiling came from, in the page's words: set on this page, or the server's default. */
const source = (meter: AdminMeter): string => (meter.limit?.stored === null ? 'This is the default.' : 'Set here on the admin page.');

export interface MetersProps {
  meters: AdminMeters;
  /** Opens the "Change limit" form for this card. Absent: the cards are read-only. */
  onChangeLimit?: (name: SharedLimitName) => void;
  /** Read-only: no "Change limit" button shows (e.g. the page has no later client that can save). */
  readOnly?: boolean;
  /** A change or a reload is in flight: no "Change limit" button shows. */
  busy?: boolean;
}

const MeterCard: FC<{
  service: AdminService;
  meter: AdminMeter;
  onChangeLimit?: (name: SharedLimitName) => void;
  readOnly: boolean;
  busy: boolean;
}> = ({ service, meter, onChangeLimit, readOnly, busy }) => {
  const ceiling = Math.max(0, meter.ceiling);
  const used = Math.max(0, meter.used);
  const shown = Math.min(used, ceiling);
  const percent = ceiling === 0 ? 100 : Math.min(100, Math.round((shown / ceiling) * 100));
  const full = ceiling === 0 || used >= ceiling;
  const canChange = meter.limit !== undefined && !readOnly && !busy && onChangeLimit !== undefined;
  return (
    <div className="admin-meter" data-testid={`meter-${service}`} data-full={String(full)}>
      <div className="admin-meter__head">
        <h3 className="admin-meter__label">{LABEL[service]}</h3>
        <span className="admin-meter__percent">{percent}%</span>
      </div>
      <div
        className="admin-meter__bar"
        role="progressbar"
        aria-label={LABEL[service]}
        aria-valuemin={0}
        aria-valuemax={ceiling}
        aria-valuenow={shown}
        aria-valuetext={line(service, meter)}
      >
        <span className="admin-meter__fill" style={{ width: `${percent}%` }} />
      </div>
      <p className="admin-meter__line">{line(service, meter)}</p>
      {service === 'dictation' ? <p className="admin-meter__reset">per day, starts again at 5:30 AM IST</p> : null}
      {meter.limit !== undefined ? <p className="admin-meter__source">{source(meter)}</p> : null}
      {canChange ? (
        <div className="admin-meter__actions">
          <button type="button" className="admin-btn admin-meter__change" onClick={() => onChangeLimit(service)}>
            Change limit
          </button>
        </div>
      ) : null}
    </div>
  );
};

export const Meters: FC<MetersProps> = ({ meters, onChangeLimit, readOnly = false, busy = false }) => (
  <div className="admin-meters" aria-label="Global meters">
    <MeterCard service="drafting" meter={meters.drafting} onChangeLimit={onChangeLimit} readOnly={readOnly} busy={busy} />
    <MeterCard service="ik" meter={meters.ik} onChangeLimit={onChangeLimit} readOnly={readOnly} busy={busy} />
    <MeterCard service="dictation" meter={meters.dictation} onChangeLimit={onChangeLimit} readOnly={readOnly} busy={busy} />
  </div>
);
