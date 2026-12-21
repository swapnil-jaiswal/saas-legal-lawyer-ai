// W2: the three global meters of the admin page. Each shows what is used against the ceiling of the period (the
// UTC month for drafting and Indian Kanoon, the UTC day for dictation seconds). Drafting and Indian Kanoon are money in
// micro-USD (the relay sends the month's model spend, not a number of drafts), shown in dollars. Counts only.
import type { FC } from 'react';
import type { AdminMeter, AdminMeters, AdminService } from '@arzi/core/apiAdmin';
import { dollars } from './adminAct';

const count = (value: number): string => Math.max(0, value).toLocaleString('en-IN');
const usd = (micro: number): string => dollars(Math.max(0, micro));

const LABEL: Readonly<Record<AdminService, string>> = {
  drafting: 'Drafting',
  ik: 'Indian Kanoon',
  dictation: 'Dictation',
};

const line = (service: AdminService, meter: AdminMeter): string => {
  const { used, ceiling } = meter;
  if (service === 'dictation') return `${count(used)} of ${count(ceiling)} seconds today`;
  return `${usd(used)} of ${usd(ceiling)} this month`;
};

const MeterCard: FC<{ service: AdminService; meter: AdminMeter }> = ({ service, meter }) => {
  const ceiling = Math.max(0, meter.ceiling);
  const used = Math.max(0, meter.used);
  const shown = Math.min(used, ceiling);
  const percent = ceiling === 0 ? 100 : Math.min(100, Math.round((shown / ceiling) * 100));
  const full = ceiling === 0 || used >= ceiling;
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
    </div>
  );
};

export interface MetersProps {
  meters: AdminMeters;
}

export const Meters: FC<MetersProps> = ({ meters }) => (
  <div className="admin-meters" aria-label="Global meters">
    <MeterCard service="drafting" meter={meters.drafting} />
    <MeterCard service="ik" meter={meters.ik} />
    <MeterCard service="dictation" meter={meters.dictation} />
  </div>
);
