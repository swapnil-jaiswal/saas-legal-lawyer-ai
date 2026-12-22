// Admin page v1, piece W3: the advocate table. Blocked rows first, each row showing access, the nearest limit and the
// plain-word reason the next call would be refused. Counts and emails only: the row shape carries nothing else.
import { useMemo, type FC } from 'react';
import type {
  AdminService, AdvocateCounts, AdvocateRefusals, AdvocateRow, BonusKind, RefusedBy,
} from '@arzi/core/apiAdmin';
import { useT } from '../i18n/language';
import { formatCount, kindLabel, refusalLabel, unitSuffix } from './adminAct';

export interface AdvocateTableProps {
  rows: readonly AdvocateRow[];
  /** Find by email: hidden unless the email contains this text, ignoring case. */
  query?: string;
  /** Show only rows blocked on at least one service. */
  blockedOnly?: boolean;
  /** The row whose drawer is open. */
  selectedEmail?: string | null;
  onSelect(email: string): void;
}

export interface NearestLimit {
  kind: BonusKind;
  used: number;
  limit: number;
  /** used / limit; 1 when the limit is zero, because a zero limit leaves no room. */
  share: number;
}

const KINDS: readonly BonusKind[] = ['drafts', 'summaryReview', 'ikMicroUsd', 'dictationSeconds'];
const SERVICES: readonly AdminService[] = ['drafting', 'ik', 'dictation'];
const SERVICE_LABEL: Record<AdminService, string> = { drafting: 'Drafting', ik: 'IK', dictation: 'Dictation' };

/** The limit closest to its ceiling; ties go in the order drafts, summary review, IK, dictation. */
export const nearestLimit = (counts: AdvocateCounts): NearestLimit => {
  let best: NearestLimit = { kind: 'drafts', used: 0, limit: 0, share: -1 };
  for (const kind of KINDS) {
    const count = counts[kind];
    const share = count.limit > 0 ? count.used / count.limit : 1;
    if (share > best.share) best = { kind, used: count.used, limit: count.limit, share };
  }
  return best;
};

export const isBlocked = (row: AdvocateRow): boolean => SERVICES.some((service) => row.refusedBy[service] !== null);

/** One service's refusal, or all of them with their service named when more than one is refused. */
export const refusalText = (refusedBy: AdvocateRefusals): string => {
  const hit = SERVICES.filter((service) => refusedBy[service] !== null);
  if (hit.length === 0) return '—';
  const reason = (reason: RefusedBy): string => (reason === null ? '' : refusalLabel(reason));
  const [first, second] = hit;
  if (hit.length === 1 && first !== undefined) return reason(refusedBy[first]);
  if (second === undefined) return '—';
  return hit.map((service) => `${SERVICE_LABEL[service]}: ${reason(refusedBy[service])}`).join('; ');
};

const accessText = (row: AdvocateRow): string => {
  if (SERVICES.some((service) => row.refusedBy[service] === 'not_allowed')) return 'Not allowed';
  return row.bound ? 'Signed in' : 'Invited';
};

/** Blocked first, then by email. */
export const sortAdvocates = (rows: readonly AdvocateRow[]): AdvocateRow[] =>
  [...rows].sort((a, b) => {
    const blocked = Number(isBlocked(b)) - Number(isBlocked(a));
    if (blocked !== 0) return blocked;
    if (a.email < b.email) return -1;
    if (a.email > b.email) return 1;
    return 0;
  });

/** Finds by email or by the admin's note, ignoring case. */
export const filterAdvocates = (rows: readonly AdvocateRow[], query: string, blockedOnly: boolean): AdvocateRow[] => {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (blockedOnly && !isBlocked(row)) return false;
    if (needle === '') return true;
    if (row.email.toLowerCase().includes(needle)) return true;
    return row.note !== undefined && row.note.toLowerCase().includes(needle);
  });
};

const limitText = (near: NearestLimit): string =>
  `${kindLabel(near.kind)} ${formatCount(near.kind, near.used)} of ${formatCount(near.kind, near.limit)}${unitSuffix(near.kind)}`;

export const AdvocateTable: FC<AdvocateTableProps> = ({
  rows,
  query = '',
  blockedOnly = false,
  selectedEmail = null,
  onSelect,
}) => {
  const shown = useMemo(() => sortAdvocates(filterAdvocates(rows, query, blockedOnly)), [rows, query, blockedOnly]);
  const t = useT();

  if (rows.length === 0) {
    return <p className="admin-advocates__empty">No advocates yet.</p>;
  }

  return (
    <div className="admin-advocates">
      <table className="admin-advocates__table">
        <caption>Advocates</caption>
        <thead>
          <tr>
            <th scope="col">Email</th>
            <th scope="col">Access</th>
            <th scope="col">Nearest limit</th>
            <th scope="col">Refused by</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => {
            const blocked = isBlocked(row);
            return (
              <tr
                key={row.email}
                className={blocked ? 'admin-advocates__row admin-advocates__row--blocked' : 'admin-advocates__row'}
                aria-current={selectedEmail === row.email ? 'true' : undefined}
              >
                <td>
                  <button type="button" className="admin-advocates__open" onClick={() => onSelect(row.email)}>
                    {row.email}
                  </button>
                  {row.note !== undefined && row.note !== '' ? (
                    // PR 2a: the admin's note under the email, one cut line; the full text is in the title.
                    <span className="admin-advocates__note" title={row.note}>{row.note}</span>
                  ) : null}
                </td>
                <td>{accessText(row)}</td>
                <td>{limitText(nearestLimit(row.counts))}</td>
                <td>
                  {row.draftingUnreadable === true
                    ? t('admin.refusal.unreadable')
                    : (
                      <>
                        {refusalText(row.refusedBy)}
                        {row.draftingNewMatterOnly === true ? (
                          <span className="admin-advocates__note">{t('admin.refusal.drafts_new_matter')}</span>
                        ) : null}
                        {row.draftingSmallestDraft === true ? (
                          <span className="admin-advocates__note">{t('admin.refusal.smallest_draft')}</span>
                        ) : null}
                      </>
                    )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {shown.length === 0 && <p className="admin-advocates__none">No advocate matches.</p>}
    </div>
  );
};
