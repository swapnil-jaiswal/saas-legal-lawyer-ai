// T4 (PR 2a, B): the alert banner above the meters. Pure from the meters' effective ceiling: one line per service at
// the highest step crossed of 90, 75 and 50 percent, or the "reached" line at 100 or more. The percent is rounded
// DOWN, so 89.9% never reads as 90%. One wrapper with role="status" is always in the page (empty when nothing is
// crossed), so a screen reader hears a change. No backend change; nothing here knows an advocate or a company.
import type { FC } from 'react';
import type { AdminMeter, AdminService } from '@arzi/core/apiAdmin';
import type { AlertBannerProps } from '../contractAdminLater';
import { dollars } from './adminAct';

const SERVICES: readonly AdminService[] = ['drafting', 'ik', 'dictation'];

const NAME: Readonly<Record<AdminService, string>> = {
  drafting: 'Drafting',
  ik: 'Indian Kanoon',
  dictation: 'Dictation',
};

/** Seconds as whole minutes (an exact minute first, else one decimal), the same shape the meters use. */
const minutesText = (seconds: number): string => {
  const minutes = Math.max(0, seconds) / 60;
  if (Number.isInteger(minutes)) return minutes.toLocaleString('en-IN');
  return minutes.toLocaleString('en-IN', { maximumFractionDigits: 1 });
};

interface AlertLine {
  level: 50 | 75 | 90 | 100;
  text: string;
}

/** The one line for this service at its highest crossed step, or null below 50 percent (or a ceiling of 0). */
export const alertLine = (service: AdminService, meter: AdminMeter): AlertLine | null => {
  const ceiling = meter.ceiling;
  if (!(ceiling > 0)) return null;
  const used = Math.max(0, meter.used);
  // Rounded down: 89.9% is 89, never 90.
  const percent = Math.floor((used * 100) / ceiling);
  const level: AlertLine['level'] | 0 = percent >= 100 ? 100 : percent >= 90 ? 90 : percent >= 75 ? 75 : percent >= 50 ? 50 : 0;
  if (level === 0) return null;
  const name = NAME[service];
  if (service === 'dictation') {
    const a = minutesText(used);
    const b = minutesText(ceiling);
    return {
      level,
      text: level === 100
        ? `${name} has reached today's limit: ${a} of ${b} minutes.`
        : `${name} has used ${percent}% of today's limit: ${a} of ${b} minutes.`,
    };
  }
  const a = dollars(used);
  const b = dollars(ceiling);
  return {
    level,
    text: level === 100
      ? `${name} has reached this month's limit: ${a} of ${b}.`
      : `${name} has used ${percent}% of this month's limit: ${a} of ${b}.`,
  };
};

export const AlertBanner: FC<AlertBannerProps> = ({ meters }) => {
  const lines: AlertLine[] = [];
  for (const service of SERVICES) {
    const line = alertLine(service, meters[service]);
    if (line !== null) lines.push(line);
  }
  const top = lines.reduce<AlertLine['level'] | 0>((max, line) => (line.level > max ? line.level : max), 0);
  return (
    <div className="admin-alert" role="status" aria-label="Limit alerts" data-level={String(top)}>
      {lines.map((line) => (
        <p key={line.text} className="admin-alert__line">
          {line.text}
        </p>
      ))}
    </div>
  );
};
