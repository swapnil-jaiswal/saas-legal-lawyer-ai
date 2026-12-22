// C5b: "From the case register". Controlled: a tick goes out through onChange and nothing is stored here. A tick
// counts only for the version it was made on, so a tick on words that have changed since shows as unticked.
import { useEffect, useState } from 'react';
import type { FC } from 'react';
import type { PaperOffer } from '@arzi/core/caseEntries';
import type { Take, TakeRefusal, TakeRow } from '@arzi/core/caseTaking';
import type { EntryContent } from '@arzi/core/caseTypes';
import type { T } from '../../contractNext';
import type { TakeListProps } from '../../contractCaseRegister';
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
  const choose = (as: 'impugned_order' | 'date'): void => {
    if (version === null) return;
    onChange([...rest, { entryId: row.entryId, versionId: version.id, as }]);
  };

  const details = version === null ? null : (
    <>
      <p className="take-list__meta">
        {kindWord === null ? null : <span>{kindWord}</span>}
        <span>{t(`case_register.standing.${version.standing}`)}</span>
        <span>{t('case_register.approved_on', { date: version.approvedAt.slice(0, 10) })}</span>
      </p>
      <p className="take-list__source">
        {version.source.kind === 'paper'
          ? t('case_register.source_paper', { title: version.source.title })
          : version.source.document}
      </p>
      {asOn === null ? null : <p className="take-list__as-on">{t('case_register.take_as_on', { date: asOn })}</p>}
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
            <input type="radio" name={name} checked={takenAs === 'impugned_order'} onChange={() => choose('impugned_order')} />
            <span>{t('case_register.take_order_impugned')}</span>
          </label>
          <label className="take-list__choice">
            <input type="radio" name={name} checked={takenAs === 'date'} onChange={() => choose('date')} />
            <span>{t('case_register.take_order_date')}</span>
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
          <span className="take-list__words">{content.kind === 'date' ? content.dateText : null}{content.text}</span>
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
  // The offer just sent is disabled until the list of offers changes, so a double press adds it once.
  const [sent, setSent] = useState<string | null>(null);
  useEffect(() => { setSent(null); }, [notYet]);

  return (
    <section className="take-list" aria-labelledby="take-list-heading">
      <h2 id="take-list-heading" className="take-list__heading">{t('case_register.take_heading')}</h2>
      <p className="take-list__intro">{t('case_register.take_intro')}</p>
      {lastSyncedAt === null ? null : (
        <p className="take-list__synced">{t('case_register.last_synced', { when: lastSyncedAt.slice(0, 10) })}</p>
      )}
      <ul className="take-list__rows">
        {rows.map((row) => (
          <Row key={row.entryId} t={t} row={row} value={value} changed={changed.includes(row.entryId)}
            heldOrder={heldOrder} onChange={onChange} />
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
                    <input type="checkbox" checked={false} disabled={sent === key}
                      onChange={() => {
                        if (sent !== null) return;
                        setSent(key);
                        onAddAndTake(offer);
                      }} />
                    <span className="take-list__words">{offer.content.kind === 'date' ? offer.content.dateText : null}{offer.content.text}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </section>
  );
};
