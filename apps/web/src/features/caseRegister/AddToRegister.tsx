// C3b-3: giving a paper's items to the register. Nothing is ticked at the start, and each item shows its standing, with
// 'ours' first. A look-alike is answered before anything is added. Typed "by whom" and "where" words are reported as
// unsaved until they are saved or discarded, so closing the screen asks first.
import { useId, useRef, useState } from 'react';
import type { FC } from 'react';
import type { Standing } from '@arzi/core/caseTypes';
import { useReportUnsaved } from '../../app/unsavedEdits';
import type { AddItem, AddToRegisterProps } from '../../contractCaseRegister';
import './addToRegister.css';

const STANDINGS: readonly Standing[] = ['ours', 'admitted', 'other_side_says', 'disputed'];
const LOOK_ALIKE_CHOICES = ['same', 'version', 'new'] as const;

interface Choice { ticked: boolean; standing: Standing; who: string; where: string; as: 'new' | 'same' | 'version' | null }
type Problem = 'look_alike' | 'no_by_whom' | null;

const blankChoice: Choice = { ticked: false, standing: 'ours', who: '', where: '', as: null };
const choiceOf = (all: Record<string, Choice>, id: string): Choice => all[id] ?? blankChoice;

export const AddToRegister: FC<AddToRegisterProps> = ({ t, offers, lookAlikesOf, onAdd, onCancel }) => {
  const [picks, setPicks] = useState<Record<string, Choice>>({});
  const [problem, setProblem] = useState<Problem>(null);
  // A press after the first one, with no change of a choice in between, does nothing.
  const sent = useRef(false);
  const base = useId();

  const change = (id: string, next: Partial<Choice>) => {
    sent.current = false;
    setProblem(null);
    setPicks((all) => ({ ...all, [id]: { ...choiceOf(all, id), ...next } }));
  };

  const tickedCount = offers.filter((o) => choiceOf(picks, o.itemId).ticked).length;
  const typed = offers.some((o) => {
    const c = choiceOf(picks, o.itemId);
    return c.who !== '' || c.where !== '';
  });

  const submit = (): boolean => {
    if (sent.current || tickedCount === 0) return false;
    const items: AddItem[] = [];
    let blocked: Problem = null;
    for (const offer of offers) {
      const c = choiceOf(picks, offer.itemId);
      if (!c.ticked) continue;
      const looks = lookAlikesOf(offer);
      const first = looks[0];
      let as: AddItem['as'] = { kind: 'new' };
      if (first !== undefined) {
        if (c.as === null) { blocked = blocked ?? 'look_alike'; continue; }
        as = c.as === 'new' ? { kind: 'new' } : { kind: c.as, entryId: first.id };
      }
      let by: AddItem['by'] = null;
      if (c.standing !== 'ours') {
        const who = c.who.trim();
        const where = c.standing === 'admitted' ? c.where.trim() : '';
        if (who === '' || (c.standing === 'admitted' && where === '')) { blocked = blocked ?? 'no_by_whom'; continue; }
        by = { who, where };
      }
      items.push({ offer, standing: c.standing, by, as });
    }
    if (blocked !== null) {
      setProblem(blocked);
      return false;
    }
    sent.current = true;
    onAdd(items);
    return true;
  };

  const discard = () => {
    sent.current = false;
    setPicks((all) => Object.fromEntries(Object.entries(all).map(([id, c]) => [id, { ...c, who: '', where: '' }])));
  };

  useReportUnsaved('edit:add-to-register', typed ? { save: submit, discard, label: t('case_register.add_to_register') } : null);

  return (
    <section className="case-register-form">
      <ul className="case-register-list">
        {offers.map((offer, i) => {
          const c = choiceOf(picks, offer.itemId);
          const looks = lookAlikesOf(offer);
          const ids = `${base}-${i}`;
          return (
            <li key={offer.itemId}>
              <span className="case-register-kind">{t(`case_register.kind.${offer.itemKind}`)}</span>
              <input id={`${ids}-tick`} type="checkbox" checked={c.ticked}
                onChange={(e) => change(offer.itemId, { ticked: e.target.checked })} />
              <label htmlFor={`${ids}-tick`}>{offer.content.text}</label>
              {offer.content.kind === 'date' ? <span className="muted">{offer.content.dateText}</span> : null}
              <label htmlFor={`${ids}-standing`}>{t('case_register.field.standing')}</label>
              <select id={`${ids}-standing`} value={c.standing}
                onChange={(e) => change(offer.itemId, { standing: e.target.value as Standing })}>
                {STANDINGS.map((s) => <option key={s} value={s}>{t(`case_register.standing.${s}`)}</option>)}
              </select>
              {c.standing === 'ours' ? null : (
                <>
                  <label htmlFor={`${ids}-who`}>{t('case_register.field.who')}</label>
                  <input id={`${ids}-who`} type="text" value={c.who}
                    onChange={(e) => change(offer.itemId, { who: e.target.value })} />
                </>
              )}
              {c.standing !== 'admitted' ? null : (
                <>
                  <label htmlFor={`${ids}-where`}>{t('case_register.field.where')}</label>
                  <input id={`${ids}-where`} type="text" value={c.where}
                    onChange={(e) => change(offer.itemId, { where: e.target.value })} />
                </>
              )}
              {!c.ticked || looks.length === 0 ? null : (
                <fieldset>
                  <legend>{t('case_register.look_alike')}</legend>
                  {LOOK_ALIKE_CHOICES.map((k) => (
                    <label key={k}>
                      <input type="radio" name={`${ids}-look`} checked={c.as === k}
                        onChange={() => change(offer.itemId, { as: k })} />
                      {t(`case_register.look_alike.${k}`)}
                    </label>
                  ))}
                </fieldset>
              )}
            </li>
          );
        })}
      </ul>
      {problem === null ? null : (
        <p role="alert">{t(problem === 'look_alike' ? 'case_register.look_alike' : 'case_register.error.no_by_whom')}</p>
      )}
      <div className="case-register-actions">
        <button type="button" disabled={tickedCount === 0} onClick={() => { submit(); }}>
          {t('case_register.add_to_register')}
        </button>
        <button type="button" onClick={onCancel}>{t('case_register.cancel')}</button>
      </div>
    </section>
  );
};
