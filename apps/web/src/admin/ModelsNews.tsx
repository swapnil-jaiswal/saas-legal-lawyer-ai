// M3c: the AI models news part of the admin page. Shows the newer and ending AI versions the relay's
// POST /v1/admin/models-list answers, and one "Check now" button that asks the relay to read the provider's list
// again. Read-only: the button never switches or saves anything, and nothing here changes a setting.
// The page is English only, as the rest of the admin page is today. A 404 hides the part, never signs out.
import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import type { AdminModelsListAnswer, AdminVersionOffered, AdminVersionWarning } from '@arzi/core/limits';
import { toIndiaTime } from '@arzi/core/indiaTime';
import type { AdminCall } from '../contractAdmin';
import { indiaDate } from './spendText';
import './ModelsNews.css';

export interface ModelsNewsProps {
  /** POST /v1/admin/models-list: check false when the page opens, true for "Check now". */
  read(check: boolean): Promise<AdminCall<AdminModelsListAnswer>>;
}

/** The check failed line (the table's words). */
export const CHECK_FAILED_TEXT = 'The check failed. Nothing was changed.';

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** An instant in India time as "2 Jan 2027, 4:15 AM": the date from indiaDate, the time on the Indian clock. */
export const checkedAtText = (ms: number): string => {
  const india = toIndiaTime(ms);
  const hours = india.getUTCHours();
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const period = hours < 12 ? 'AM' : 'PM';
  return `${indiaDate(ms)}, ${hour12}:${pad2(india.getUTCMinutes())} ${period}`;
};

/** One offered version line. */
export const offeredLine = (version: AdminVersionOffered): string =>
  `New version available: ${version.displayName} (${version.id}), since ${indiaDate(Date.parse(version.createdAt))}.`;

/** One warning line, by kind. An unknown kind never reaches here (the strict parser refused the answer). */
export const warningLine = (warning: AdminVersionWarning): string => {
  switch (warning.kind) {
    case 'stops_on':
      return `${warning.model}: this version stops on ${warning.date ?? '—'}.`;
    case 'date_passed':
      return `${warning.model}: this version stops soon. Its date has passed.`;
    case 'stopped':
      return `${warning.model}: this version has stopped. Choose another.`;
    case 'not_listed':
      return `${warning.model}: this version isn't in the list any more. Please check.`;
  }
};

export const ModelsNews: FC<ModelsNewsProps> = ({ read }) => {
  const [answer, setAnswer] = useState<AdminModelsListAnswer | null>(null);
  const [gone, setGone] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  const openedRef = useRef(false);

  // Mounted flag first: a late answer after the part is closed changes nothing and shows no error.
  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const run = useCallback(async (check: boolean): Promise<void> => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    let result: AdminCall<AdminModelsListAnswer>;
    try {
      result = await read(check);
    } catch {
      result = { ok: false, kind: 'network' };
    }
    busyRef.current = false;
    if (!aliveRef.current) return;
    setBusy(false);
    if (result.ok) {
      setGone(false);
      setFailed(result.value.failed);
      setAnswer(result.value);
      return;
    }
    // 404: an older relay has no models-list path; the news part is hidden and the session stays.
    if (result.kind === 'gone') {
      setGone(true);
      setAnswer(null);
      setFailed(false);
      return;
    }
    // Network error, 503 or an unreadable answer: the failure line shows and the older news with its time stays.
    setFailed(true);
  }, [read]);

  // Page opens: one request {check: false}, after sign-in and once only, also when React runs effects twice.
  useEffect(() => {
    if (openedRef.current) return;
    openedRef.current = true;
    void run(false);
  }, [run]);

  if (gone) return null;

  const offered = answer?.news.offered ?? [];
  const warnings = answer?.news.warnings ?? [];
  const lastGoodAtMs = answer?.lastGoodAtMs ?? null;
  const summaryText = answer === null
    ? null
    : lastGoodAtMs === null
      ? (failed ? null : 'Not checked yet.')
      : offered.length === 0 && warnings.length === 0
        ? 'No new version. Nothing stops soon.'
        : null;

  return (
    <div className="admin-models-news">
      <div className="admin-models-news__bar">
        <button
          type="button"
          className="admin-btn"
          onClick={() => { void run(true); }}
          disabled={busy}
        >
          {busy ? 'Checking...' : 'Check now'}
        </button>
      </div>
      <div role="status" className="admin-models-news__status">
        {lastGoodAtMs !== null ? (
          <p className="admin-models-news__line">Last checked: {checkedAtText(lastGoodAtMs)}</p>
        ) : null}
        {summaryText !== null ? <p className="admin-models-news__line">{summaryText}</p> : null}
      </div>
      {offered.length > 0 ? (
        <ul className="admin-models-news__list admin-models-news__offered">
          {offered.map((version) => (
            <li key={version.id} className="admin-models-news__line">{offeredLine(version)}</li>
          ))}
        </ul>
      ) : null}
      {warnings.length > 0 ? (
        <ul className="admin-models-news__list admin-models-news__warnings">
          {warnings.map((warning) => (
            <li key={`${warning.model}-${warning.kind}`} className="admin-models-news__line">
              {warningLine(warning)}
            </li>
          ))}
        </ul>
      ) : null}
      {failed ? (
        <p className="admin-failure__text admin-models-news__failed" role="alert">{CHECK_FAILED_TEXT}</p>
      ) : null}
    </div>
  );
};
