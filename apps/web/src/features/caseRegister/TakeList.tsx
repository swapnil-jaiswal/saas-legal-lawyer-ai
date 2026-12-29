// C5b: "From the case register". Controlled: a tick goes out through onChange and nothing is stored here. A tick
// counts only for the version it was made on, so a tick on words that have changed since shows as unticked.
import { useEffect, useRef, useState } from 'react';
import { screenDateBy } from '@arzi/core/screenDate';
import type { FC } from 'react';
import type { PaperOffer } from '@arzi/core/caseEntries';
import type { Take, TakeRefusal, TakeRow } from '@arzi/core/caseTaking';
import type { EntryContent } from '@arzi/core/caseTypes';
import type { T } from '../../contractNext';
import type { TakeListProps } from '../../contractCaseRegister';
import { stampDay } from './stampDay';
import './TakeList.css';

const REFUSAL_WORDS: Record<TakeRefusal, string> = {
  other_side_says: 'case_register.refused.other_side_says',
  disputed: 'case_register.refused.disputed',
  withdrawn: 'case_register.refused.withdrawn',
  conflict: 'case_register.conflict',
  unreadable: 'case_register.unreadable',
};

const offerKey = (offer: PaperOffer): string => `${offer.itemKind}:${offer.itemId}`;

const asOnOf = (content: EntryContent): string | null => (content.kind === 'order' ? null : content.asOn);

interface RowProps {
  t: T;
  row: TakeRow;
  value: readonly Take[];
  changed: boolean;
  heldOrder: string | null;
  onChange(next: readonly Take[]): void;
}

const Row: FC<RowProps> = ({ t, row, value, changed, heldOrder, onChange }) => {
  const version = row.version;
  const content = version === null ? null : version.content;
  // The choice made on this version, or null when nothing was chosen on it.
  const takenAs = version === null ? null
    : value.find((one) => one.entryId === row.entryId && one.versionId === version.id)?.as ?? null;
  const rest = value.filter((one) => one.entryId !== row.entryId);
  const asOn = content === null ? null : asOnOf(content);
  const kindWord = row.itemKind === null ? null : t(`case_register.kind.${row.itemKind}`);

  const toggle = (): void => {
    if (version === null || content === null) return;
    onChange(takenAs !== null ? rest
      : [...rest, { entryId: row.entryId, versionId: version.id, as: content.kind === 'date' ? 'date' : 'fact' }]);
  };
  // Only one order can be the impugned one, so this takes that choice off any other entry.
  const choose = (as: 'impugned_order' | 'date'): void => {
    if (version === null) return;
    const kept = as === 'impugned_order' ? rest.filter((one) => one.as !== 'impugned_order') : rest;
    onChange([...kept, { entryId: row.entryId, versionId: version.id, as }]);
  };
  // A press on the choice already made takes it back.
  const pick = (as: 'impugned_order' | 'date'): { onClick(): void; onChange(): void } => ({
    onClick: () => { if (takenAs === as) onChange(rest); },
    onChange: () => choose(as),
  });

  const details = version === null ? null : (
    <>
      <p className="take-list__meta">
        {kindWord === null ? null : <span>{kindWord}</span>}
        <span>{t(`case_register.standing.${version.standing}`)}</span>
        <span>{t('case_register.approved_on', { date: stampDay(version.approvedAt, t) })}</span>
      </p>
      <p className="take-list__source">
        {version.source.kind === 'paper'
          ? t('case_register.source_paper', { title: version.source.title })
          : version.source.document}
      </p>
      {asOn === null ? null : <p className="take-list__as-on">{t('case_register.take_as_on', { date: screenDateBy(asOn, t) })}</p>}
    </>
  );

  if (version === null || content === null) {
    return (
      <li className="take-list__row take-list__row--held">
        <p className="take-list__refusal">{t(REFUSAL_WORDS[row.refusal ?? 'unreadable'])}</p>
      </li>
    );
  }

  const alert = changed ? <p role="alert" className="take-list__changed">{t('case_register.take_changed')}</p> : null;

  if (row.way === 'order' && content.kind === 'order') {
    const name = `order-${row.entryId}`;
    return (
      <li className="take-list__row">
        <p className="take-list__words">{content.text}</p>
        <p className="take-list__meta">
          <span>{t(`case_register.order_state.${content.state}`)}</span>
          <span>{t(`case_register.order_finality.${content.finality}`)}</span>
        </p>
        {details}
        {heldOrder === null ? null : <p className="take-list__held">{t('case_register.take_order_held', { order: heldOrder })}</p>}
        <div role="radiogroup" aria-label={content.text} className="take-list__choices">
          <label className="take-list__choice">
            <input type="radio" name={name} checked={takenAs === 'impugned_order'} {...pick('impugned_order')} />
            <span>{t('case_register.take_order_impugned')}</span>
          </label>
          <label className="take-list__choice">
            <input type="radio" name={name} checked={takenAs === 'date'} {...pick('date')} />
            <span>{t('case_register.take_order_date')}</span>
          </label>
          <label className="take-list__choice">
            <input type="radio" name={name} checked={takenAs === null} onChange={() => onChange(rest)} />
            <span>{t('case_register.take_order_none')}</span>
          </label>
        </div>
        {alert}
      </li>
    );
  }

  if (row.way === 'tick') {
    return (
      <li className="take-list__row">
        <label className="take-list__tick">
          <input type="checkbox" checked={takenAs !== null} onChange={toggle} />
          <span className="take-list__words">{content.kind === 'date' && content.dateText !== '' ? `${content.dateText}: ` : null}{content.text}</span>
        </label>
        {details}
        {alert}
      </li>
    );
  }

  return (
    <li className="take-list__row take-list__row--held">
      <p className="take-list__words">{content.text}</p>
      {details}
      <p className="take-list__refusal">{t(REFUSAL_WORDS[row.refusal ?? 'unreadable'])}</p>
    </li>
  );
};

export const TakeList: FC<TakeListProps> = ({ t, rows, value, lastSyncedAt, heldOrder, notYet, onChange, onAddAndTake, changed }) => {
  // An offer being saved, or saved and still in the list, is disabled, and a press on it does nothing. This holds however
  // slow the answer is, and each offer is held on its own, so a double press adds it once.
  const [stored, setStored] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const busy = useRef(new Set<string>());
  // The offers whose save has no answer yet stay held even when the list leaves them out for a moment.
  const waiting = useRef(new Set<string>());
  const listed = useRef<ReadonlySet<string>>(new Set());
  // An answer that comes after the list has gone sets no state.
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const offered = new Set(notYet.map(offerKey));
    listed.current = offered;
    for (const key of busy.current) if (!offered.has(key) && !waiting.current.has(key)) busy.current.delete(key);
    setStored((before) => new Set([...before].filter((key) => offered.has(key))));
  }, [notYet]);
  // A failed save belongs to the offers it was raised for, so another paper's offers never show that alert. It stays
  // while the same offers are given again, which happens on every render, and goes only when the set of offers changes.
  const offerSet = notYet.map(offerKey).sort().join('\n');
  useEffect(() => { setFailed(new Set()); }, [offerSet]);
  // The alert shows while a failed offer is still listed and not saved; a save of another offer leaves it.
  const offeredKeys = new Set(notYet.map(offerKey));
  const someFailed = [...failed].some((key) => offeredKeys.has(key) && !stored.has(key));

  // Only takes that still stand on the screen go out: the same version, and a row that may be taken.
  const stands = (one: Take): boolean => rows.some((row) => row.entryId === one.entryId && row.version?.id === one.versionId
    && (row.way === 'order' ? one.as !== 'fact' : row.way === 'tick' && one.as !== 'impugned_order'));
  const send = (next: readonly Take[]): void => onChange(next.filter(stands));

  const add = (offer: PaperOffer): void => {
    const key = offerKey(offer);
    if (busy.current.has(key)) return;
    busy.current.add(key);
    waiting.current.add(key);
    // A press on this offer clears only this offer's failure.
    setFailed((before) => new Set([...before].filter((other) => other !== key)));
    const finish = (saved: boolean): void => {
      waiting.current.delete(key);
      // Not stored, or no longer offered: the offer can be pressed again at once.
      if (!saved || !listed.current.has(key)) busy.current.delete(key);
      if (!alive.current) return;
      if (!saved) setFailed((before) => new Set(before).add(key));
      else if (listed.current.has(key)) setStored((before) => new Set(before).add(key));
    };
    onAddAndTake(offer).then(finish, () => finish(false));
  };

  return (
    <section className="take-list" aria-labelledby="take-list-heading">
      <h2 id="take-list-heading" className="take-list__heading">{t('case_register.take_heading')}</h2>
      <p className="take-list__intro">{t('case_register.take_intro')}</p>
      {lastSyncedAt === null ? null : (
        <p className="take-list__synced">{t('case_register.last_synced', { when: stampDay(lastSyncedAt, t) })}</p>
      )}
      <ul className="take-list__rows">
        {rows.map((row) => (
          <Row key={row.entryId} t={t} row={row} value={value} changed={changed.includes(row.entryId)}
            heldOrder={heldOrder} onChange={send} />
        ))}
      </ul>
      {notYet.length === 0 ? null : (
        <section className="take-list__not-yet" aria-labelledby="take-list-not-yet">
          <h3 id="take-list-not-yet" className="take-list__subheading">{t('case_register.take_not_yet')}</h3>
          <ul className="take-list__rows">
            {notYet.map((offer) => {
              const key = offerKey(offer);
              return (
                <li key={key} className="take-list__row">
                  <label className="take-list__tick">
                    <input type="checkbox" checked={false} aria-disabled={stored.has(key)} onChange={() => add(offer)} />
                    <span className="take-list__words">{offer.content.kind === 'date' && offer.content.dateText !== '' ? `${offer.content.dateText}: ` : null}{offer.content.text}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          {someFailed ? <p role="alert" className="take-list__refusal">{t('case_register.error.not_saved')}</p> : null}
        </section>
      )}
    </section>
  );
};
