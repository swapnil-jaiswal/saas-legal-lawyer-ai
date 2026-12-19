// W2: the admin page frame: bar, last five actions, the three meters with their pause switches, the advocate
// section (W3's table, add form and drawer, given the rows through renderAdvocates) and the full audit list.
// Counts only, never content. Any 404 from the relay means the page is not available: the token is cleared.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import type { AdminOverviewResponse, AdminService, AuditRow } from '@arzi/core/apiAdmin';
import type { AdminAppProps } from '../contractAdmin';
import { Meters } from './Meters';
import { PauseSwitches, type PauseResult } from './PauseSwitches';
import { AuditRows, AuditStrip, formatIst } from './AuditStrip';

/** A made-up v4 UUID for the idempotency key of one admin change, or null when the browser has no secure random
 *  source (decision AF3, Fable L4: no fixed-UUID fallback; the page refuses and shows an error instead). */
const newId = (): string | null => {
  const c = globalThis.crypto;
  if (c !== undefined && typeof c.randomUUID === 'function') return c.randomUUID();
  return null;
};

const codeMessage = (code: string, status: number): string => {
  if (code === 'rate_limited') return 'Too many changes in a short time. Try again later.';
  if (code === 'bonus_cap_reached') return 'That extra allowance is past the cap, or too many advocates have one this month.';
  if (code === 'service_paused') return 'That service is paused.';
  if (status >= 500) return 'The change did not go through. Try again.';
  return 'The change did not go through.';
};

const timeIst = (atMs: number): string => formatIst(atMs).split(', ')[1] ?? '';

// The props (AdminAppProps) are stated in ../contractAdmin.ts, shared with main.tsx, which renders AdminApp.

type View = 'overview' | 'audit';

export const AdminApp: FC<AdminAppProps> = ({ client, onSignOut, now = Date.now, renderAdvocates }) => {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [view, setView] = useState<View>('overview');
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [auditNext, setAuditNext] = useState<string | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const goneRef = useRef(false);
  const pendingIds = useRef(new Map<string, string>());

  const failClosed = useCallback((): void => {
    if (goneRef.current) return;
    goneRef.current = true;
    setGone(true);
    onSignOut();
  }, [onSignOut]);

  const load = useCallback(async (): Promise<void> => {
    // Decision (AF3, Fable M4 and Opus M5): an overview reload drops every pending pause id; only the failure's own
    // Retry may still reuse one, so a stale id can never turn a later pause into a silent repeat.
    pendingIds.current.clear();
    setLoading(true);
    setLoadError(null);
    const answer = await client.overview();
    if (goneRef.current) return;
    if (answer.ok) {
      setOverview(answer.value);
      setLoading(false);
      return;
    }
    if (answer.kind === 'gone') {
      failClosed();
      return;
    }
    setLoading(false);
    setLoadError(answer.kind === 'refused' ? codeMessage(answer.code, answer.status)
      : 'Could not reach the relay. Try again.');
  }, [client, failClosed]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAudit = useCallback(async (cursor?: string): Promise<void> => {
    setAuditLoading(true);
    setAuditError(null);
    if (cursor === undefined) {
      setView('audit');
      setAuditRows([]);
      setAuditNext(null);
    }
    const answer = await client.audit(cursor === undefined ? {} : { cursor });
    if (goneRef.current) return;
    setAuditLoading(false);
    if (answer.ok) {
      setAuditRows((prev) => (cursor === undefined ? answer.value.rows : [...prev, ...answer.value.rows]));
      setAuditNext(answer.value.next);
      return;
    }
    if (answer.kind === 'gone') {
      failClosed();
      return;
    }
    setAuditError(answer.kind === 'refused' ? codeMessage(answer.code, answer.status)
      : 'Could not reach the relay. Try again.');
  }, [client, failClosed]);

  const pause = useCallback(async (service: AdminService, value: boolean, retry = false): Promise<PauseResult> => {
    const key = `${service}:${String(value)}`;
    // Only this failure's Retry (retry true) reuses the pending id; a new confirm always mints a new one.
    let id = retry ? pendingIds.current.get(key) : undefined;
    if (id === undefined) {
      const fresh = newId();
      if (fresh === null) {
        return { ok: false, message: 'This browser cannot generate a safe request id. Use a current browser and try again.' };
      }
      id = fresh;
      pendingIds.current.set(key, id);
    }
    const answer = await client.pause({ service, paused: value, idempotencyId: id });
    if (goneRef.current) return { ok: false, message: 'This page is not available.' };
    if (answer.ok) {
      pendingIds.current.delete(key);
      await load();
      return { ok: true };
    }
    if (answer.kind === 'gone') {
      failClosed();
      return { ok: false, message: 'This page is not available.' };
    }
    // Decision (AF3, Opus M6): keep the id on a network failure, a 503 and a 429, so a retry repeats the same change.
    const keep = answer.kind === 'network'
      || (answer.kind === 'refused' && (answer.status === 503 || answer.status === 429));
    if (!keep) pendingIds.current.delete(key);
    return {
      ok: false,
      message: answer.kind === 'refused' ? codeMessage(answer.code, answer.status)
        : 'Could not reach the relay. Try again.',
    };
  }, [client, failClosed, load]);

  if (gone) {
    return (
      <main className="admin-page">
        <div className="admin-gone" role="alert">This page is not available.</div>
      </main>
    );
  }

  return (
    <div className="admin-shell">
      <header className="admin-bar">
        <h1 className="admin-bar__title">Arzi Admin</h1>
        <span className="admin-bar__refreshed" aria-live="polite">
          {overview !== null ? `refreshed ${timeIst(overview.refreshedAtMs)}` : `refreshed ${timeIst(now())}`}
        </span>
        <div className="admin-bar__actions">
          <button type="button" className="admin-btn" onClick={() => { void load(); }} disabled={loading}>Refresh</button>
          <button type="button" className="admin-btn" onClick={() => { setView('overview'); void openAudit(); }}>Audit</button>
          <button type="button" className="admin-btn" onClick={onSignOut}>Sign out</button>
        </div>
      </header>

      <main className="admin-main">
        {gone ? null : loading && overview === null ? (
          <p className="admin-quiet" role="status">Loading…</p>
        ) : null}
        {loadError !== null && overview === null ? (
          <div className="admin-failure" role="alert">
            <p className="admin-failure__text">{loadError}</p>
            <button type="button" className="admin-btn" onClick={() => { void load(); }}>Try again</button>
          </div>
        ) : null}

        {overview !== null && view === 'overview' ? (
          <>
            <AuditStrip rows={overview.audit} onShowAll={() => { void openAudit(); }} />
            <section className="admin-section" aria-label="Meters and pauses">
              <Meters meters={overview.meters} />
              <PauseSwitches paused={overview.paused} onPause={pause} />
            </section>
            {renderAdvocates !== undefined ? (
              <section className="admin-section" aria-label="Advocates">
                {renderAdvocates({ rows: overview.advocates, reload: () => { void load(); } })}
              </section>
            ) : null}
          </>
        ) : null}

        {view === 'audit' ? (
          <section className="admin-section" aria-label="Audit">
            <div className="admin-section__head">
              <h2 className="admin-section__title">Audit</h2>
              <button type="button" className="admin-btn" onClick={() => { setView('overview'); }}>Back</button>
            </div>
            {auditError !== null ? (
              <div className="admin-failure" role="alert">
                <p className="admin-failure__text">{auditError}</p>
                <button type="button" className="admin-btn" onClick={() => { void openAudit(); }}>Try again</button>
              </div>
            ) : null}
            <AuditRows rows={auditRows} full />
            {auditLoading ? <p className="admin-quiet" role="status">Loading…</p> : null}
            {!auditLoading && auditNext !== null ? (
              <button type="button" className="admin-btn" onClick={() => { void openAudit(auditNext); }}>Older</button>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
  );
};

