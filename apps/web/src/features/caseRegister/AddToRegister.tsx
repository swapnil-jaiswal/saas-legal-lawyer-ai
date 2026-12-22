// C3b-3: giving a paper's items to the register. Nothing is ticked at the start, and each item shows its standing, with
// 'ours' first. A look-alike is answered before anything is added. Typed "by whom" and "where" words are reported as
// unsaved until they are saved or discarded, so closing the screen asks first.
import { useEffect, useId, useRef, useState } from 'react';
import type { FC } from 'react';
import type { CaseEntry, Standing } from '@arzi/core/caseTypes';
import { entryState } from '@arzi/core/caseState';
import { useReportUnsaved } from '../../app/unsavedEdits';
import type { AddItem, AddToRegisterProps } from '../../contractCaseRegister';
import './addToRegister.css';

const STANDINGS: readonly Standing[] = ['ours', 'admitted', 'other_side_says', 'disputed'];
// The look-alike choice is one key: 'new', or 'same:<entry id>' or 'version:<entry id>' for each look-alike shown.
interface Choice { ticked: boolean; standing: Standing; who: string; where: string; as: string | null }
type Problem = 'look_alike' | 'no_by_whom' | 'not_saved' | null;

const blankChoice: Choice = { ticked: false, standing: 'ours', who: '', where: '', as: null };
const choiceOf = (all: Record<string, Choice>, id: string): Choice => all[id] ?? blankChoice;

/** The words of a look-alike, with its source and approval date, so each option can be told apart. */
const detailOf = (entry: CaseEntry, t: AddToRegisterProps['t']): string => {
  const state = entryState(entry);
  const version = state.kind === 'conflict' ? state.versions[0] : state.kind === 'unreadable' ? undefined : state.version;
  if (version === undefined) return entry.id;
  const source = version.source.kind === 'paper' ? t('case_register.source_paper', { title: version.source.title })
    : version.source.document;
  return `${version.content.text} (${source}. ${t('case_register.approved_on', { date: version.approvedAt.slice(0, 10) })})`;
};

/** The entry a look-alike choice names, or null when the choice does not match one of the look-alikes shown. */
const asOf = (key: string | null, looks: readonly CaseEntry[]): AddItem['as'] | null => {
  if (key === 'new') return { kind: 'new' };
  for (const entry of looks) {
    if (key === `same:${entry.id}`) return { kind: 'same', entryId: entry.id };
    if (key === `version:${entry.id}`) return { kind: 'version', entryId: entry.id };
  }
  return null;
};

export const AddToRegister: FC<AddToRegisterProps> = ({ t, offers, lookAlikesOf, onAdd, onCancel }) => {
  const [picks, setPicks] = useState<Record<string, Choice>>({});
  const [problem, setProblem] = useState<Problem>(null);
  // A save that is running holds the form: a press does nothing until its answer comes.
  const busy = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  const base = useId();

  const change = (id: string, next: Partial<Choice>) => {
    setProblem(null);
    setPicks((all) => ({ ...all, [id]: { ...choiceOf(all, id), ...next } }));
  };

  const tickedCount = offers.filter((o) => choiceOf(picks, o.itemId).ticked).length;
  const typed = offers.some((o) => {
    const c = choiceOf(picks, o.itemId);
    return c.who !== '' || c.where !== '';
  });

  // Starts the save and answers whether it was started. The answer comes later: a stored save lets the ticked words go,
  // a refused or failed one shows the not-saved words and keeps everything typed.
  const send = (): boolean => {
    if (busy.current || tickedCount === 0) return false;
    const items: AddItem[] = [];
    let blocked: Problem = null;
    for (const offer of offers) {
      const c = choiceOf(picks, offer.itemId);
      if (!c.ticked) continue;
      const looks = lookAlikesOf(offer);
      let as: AddItem['as'] = { kind: 'new' };
      if (looks.length > 0) {
        const picked = asOf(c.as, looks);
        if (picked === null) { blocked = blocked ?? 'look_alike'; continue; }
        as = picked;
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
    busy.current = true;
    setProblem(null);
    const held = picks;
    const saved = offers.filter((o) => choiceOf(picks, o.itemId).ticked).map((o) => o.itemId);
    let answer: Promise<boolean>;
    try {
      answer = Promise.resolve(onAdd(items));
    } catch {
      answer = Promise.resolve(false);
    }
    const finish = (ok: boolean) => {
      busy.current = false;
      if (!live.current) return;
      if (!ok) {
        setProblem('not_saved');
        return;
      }
      setPicks((all) => {
        const next = { ...all };
        for (const id of saved) if (all[id] === held[id]) delete next[id];
        return next;
      });
    };
    answer.then((ok) => finish(ok === true), () => finish(false));
    return true;
  };

  const discard = () => {
    setPicks((all) => Object.fromEntries(Object.entries(all).map(([id, c]) => [id, { ...c, who: '', where: '' }])));
  };

  // The guard's save starts the save and answers false: the words go once it is stored, and the next press goes through.
  useReportUnsaved('edit:add-to-register', typed ? {
    save: () => { send(); return false; },
    discard,
    label: t('case_register.add_to_register'),
  } : null);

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
                  {looks.length !== 1 ? null : <span id={`${ids}-words`} className="muted">{detailOf(looks[0]!, t)}</span>}
                  {/* One look-alike: its words, source and date are read with each option. Two or more: each option names its entry. */}
                  {looks.flatMap((entry) => (['same', 'version'] as const).map((k) => (
                    <label key={`${k}-${entry.id}`}>
                      <input type="radio" name={`${ids}-look`} checked={c.as === `${k}:${entry.id}`}
                        aria-describedby={looks.length === 1 ? `${ids}-words` : undefined}
                        onChange={() => change(offer.itemId, { as: `${k}:${entry.id}` })} />
                      {looks.length === 1
                        ? t(`case_register.look_alike.${k}`)
                        : `${t(`case_register.look_alike.${k}`)}: ${detailOf(entry, t)}`}
                    </label>
                  )))}
                  <label>
                    <input type="radio" name={`${ids}-look`} checked={c.as === 'new'}
                      onChange={() => change(offer.itemId, { as: 'new' })} />
                    {t('case_register.look_alike.new')}
                  </label>
                </fieldset>
              )}
            </li>
          );
        })}
      </ul>
      {problem === null ? null : (
        <p role="alert">{t(problem === 'look_alike' ? 'case_register.look_alike'
          : problem === 'not_saved' ? 'case_register.error.not_saved' : 'case_register.error.no_by_whom')}</p>
      )}
      <div className="case-register-actions">
        <button type="button" disabled={tickedCount === 0} onClick={() => { send(); }}>
          {t('case_register.add_to_register')}
        </button>
        <button type="button" onClick={onCancel}>{t('case_register.cancel')}</button>
      </div>
    </section>
  );
};
