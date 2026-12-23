// The register on the start screen of "New paper from this case": the ticks of the case register, and the items of the
// source paper that are not in the register yet. The register is read again before the new paper is made.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CaseMatter, CaseRecord } from '@arzi/core/caseTypes';
import { offersFromPaper } from '@arzi/core/caseEntries';
import type { PaperOffer } from '@arzi/core/caseEntries';
import { giveToRegister, applyGiven } from '@arzi/core/caseHostOps';
import type { GiveResult } from '@arzi/core/caseHostOps';
import { lookAlikesOf } from '@arzi/core/caseLookAlike';
import { entryState } from '@arzi/core/caseState';
import { takeFromRegister, takeRows } from '@arzi/core/caseTaking';
import type { Take, TakeRow } from '@arzi/core/caseTaking';
import { TakeList } from '../../features/caseRegister/TakeList';
import { stampFrom } from './contract';
import type { CaseHost, HostPaper, StartTakes } from './contract';

/** The ticks and the messages of one source paper and case. */
interface Held { key: string | null; ticks: Take[]; error: string | null; changed: string[] }
const empty = (key: string | null): Held => ({ key, ticks: [], error: null, changed: [] });

/** The values of the latest render, read by the callbacks, which may have been made by an older one. */
interface Live { key: string | null; source: HostPaper | null; replacing: { host: CaseHost; caseId: string } | null
  held: Take[] }

export const useStartTakes = ({ host, source }: { host: CaseHost | undefined; source: HostPaper | null }): StartTakes => {
  const key = source === null ? null : `${source.draftId}\u0000${host?.caseId ?? ''}`;
  const [held, setHeld] = useState<Held>(() => empty(key));
  // Ticks of another paper or case start empty, already in this render.
  if (held.key !== key) setHeld(empty(key));
  const base = held.key === key ? held : empty(key);

  const caseId = host?.caseId ?? null;
  const record = host?.state.record ?? null;
  const replacing = host !== undefined && source !== null && caseId !== null && typeof record === 'object' && record !== null
    && !record.deleted ? { host, caseId } : null;
  const drawn: TakeRow[] = replacing === null || typeof record !== 'object' || record === null ? [] : takeRows(record, null);
  // The ticks the list shows: a held tick shows only while its row is drawn with the same version. Held ticks stay in
  // the state until the lawyer takes them back and apply() sends all of them, so a changed row is refused there.
  const ticks = base.ticks.filter((tick) => drawn.some((row) => row.entryId === tick.entryId && row.way !== 'none'
    && row.version?.id === tick.versionId));
  const notYet = replacing === null || source === null ? [] : offersFromPaper(source.matter).filter((offer) => offer.link === null);

  const current: Live = { key, source, replacing, held: base.ticks };
  const live = useRef<Live>(current);
  live.current = current;
  const alive = useRef(false);
  const busy = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  /** Changes the state for the paper and case the call started with, and only while the view is still there. */
  const edit = (start: string | null, change: (h: Held) => Held): void => {
    if (!alive.current || live.current.key !== start) return;
    setHeld((prev) => change(prev.key === start ? prev : empty(start)));
  };

  const onChange = (next: readonly Take[]): void => {
    // A held tick the list did not show is kept, so Create can say that its entry has changed.
    const shown = new Set(ticks.map((tick) => tick.entryId));
    edit(key, (h) => ({ ...h, ticks: [...next, ...h.ticks.filter((tick) => !shown.has(tick.entryId)
      && !next.some((one) => one.entryId === tick.entryId))] }));
  };

  const onAddAndTake = async (offer: PaperOffer): Promise<boolean> => {
    const now = live.current;
    if (busy.current || now.replacing === null || now.source === null) return false;
    const { host: h } = now.replacing;
    const src = now.source;
    const start = now.key;
    const notSaved = h.t('case_register.error.not_saved');
    busy.current = true;
    try {
      let outcome = null as GiveResult | null;
      let stored = false;
      try {
        stored = await h.state.change((record) => {
          const ids = lookAlikesOf(offer.content, record);
          const one = ids.length === 1 ? record.entries.find((entry) => entry.id === ids[0]) : undefined;
          const state = one === undefined ? null : entryState(one);
          const as = state !== null && state.kind === 'usable' && state.version.standing === 'ours'
            ? { kind: 'same' as const, entryId: ids[0]! } : { kind: 'new' as const };
          const result = giveToRegister({ record, matter: src.matter, draftId: src.draftId, title: src.title,
            items: [{ offer, standing: 'ours', by: null, as }], stamp: stampFrom(h) });
          outcome = result;
          return result.ok ? result.record : record;
        });
      } catch {
        stored = false;
      }
      if (!stored || outcome === null || !outcome.ok) {
        edit(start, (h2) => ({ ...h2, error: notSaved }));
        return false;
      }
      const got = outcome.given[0]!;
      // The register is stored, so the paper is changed only now, from the body it holds at this moment.
      if (!src.edit((current) => applyGiven(current, [got], h.now()))) {
        edit(start, (h2) => ({ ...h2, error: notSaved }));
        return false;
      }
      // An order is only given, never ticked.
      const as: Take['as'] | null = offer.itemKind === 'fact' ? 'fact' : offer.itemKind === 'date' ? 'date' : null;
      edit(start, (h2) => ({ ...h2, error: null, ticks: as === null ? h2.ticks
        : [...h2.ticks.filter((tick) => tick.entryId !== got.entryId), { entryId: got.entryId, versionId: got.version.id, as }] }));
      return true;
    } finally {
      busy.current = false;
    }
  };

  const apply = async (startBody: CaseMatter): Promise<CaseMatter | null> => {
    const now = live.current;
    const start = now.key;
    edit(start, (h) => ({ ...h, error: null, changed: [] }));
    if (now.replacing === null) return startBody;
    const { host: h, caseId: id } = now.replacing;
    let fresh: CaseRecord | null;
    try {
      fresh = await h.withStore((store) => store.get(id));
    } catch {
      fresh = null;
    }
    if (fresh === null || fresh.deleted) {
      edit(start, (x) => ({ ...x, error: h.t('case_register.error.not_read') }));
      return null;
    }
    if (now.held.length === 0) return startBody;
    const result = takeFromRegister({ matter: startBody, record: fresh, takes: now.held, replaceOrder: true, stamp: stampFrom(h) });
    if (!result.ok) {
      const refused = result.entryIds;
      edit(start, (x) => ({ ...x, changed: refused, ticks: x.ticks.filter((tick) => !refused.includes(tick.entryId)),
        error: h.t('case_register.take_changed') }));
      h.reload();
      return null;
    }
    return result.matter;
  };

  // A paper in a case whose register could not be read says so, and does not copy its facts without links in silence.
  const unreadHost = host !== undefined && source !== null && caseId !== null && record === null && host.state.error !== null
    ? host : null;
  const unreadSlot: ReactNode = unreadHost === null ? null : (
    <div>
      <p role="alert">{unreadHost.t('case_register.start_unread')}</p>
      <button type="button" style={{ minHeight: 44 }} onClick={() => unreadHost.reload()}>
        {unreadHost.t('case_register.read_again')}
      </button>
    </div>
  );
  const slot: ReactNode = replacing === null ? unreadSlot : <TakeList t={replacing.host.t} rows={drawn} value={ticks}
    lastSyncedAt={replacing.host.state.lastSyncedAt} heldOrder={null} notYet={notYet} onChange={onChange}
    onAddAndTake={onAddAndTake} changed={base.changed} />;
  return { slot, replacesPlainTicks: replacing !== null, apply, error: base.error };
};
