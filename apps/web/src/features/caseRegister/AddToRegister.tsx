// C3b-3: giving a paper's items to the register. Nothing is ticked at the start, and each item shows its standing, with
// 'ours' first. A look-alike is answered before anything is added. Typed "by whom" and "where" words are reported as
// unsaved until they are saved or discarded, so closing the screen asks first.
import { useContext, useEffect, useId, useRef, useState } from 'react';
import type { FC } from 'react';
import type { CaseEntry, Standing } from '@arzi/core/caseTypes';
import { entryState } from '@arzi/core/caseState';
import { UnsavedEditsContext, useReportUnsaved } from '../../app/unsavedEdits';
import type { AddItem, AddToRegisterProps } from '../../contractCaseRegister';
import { stampDay } from './stampDay';
import './addToRegister.css';

const STANDINGS: readonly Standing[] = ['ours', 'admitted', 'other_side_says', 'disputed'];
const ID = 'edit:add-to-register';
type Offer = AddToRegisterProps['offers'][number];
// The look-alike choice is one key: 'new', or 'same:<entry id>' or 'version:<entry id>' for each look-alike shown.
// `on` is the offer's content the choice was made on, and `asOn` the look-alikes the look-alike choice was made on:
// a choice made on other words, or against other look-alikes, is not taken as answered.
interface Choice { ticked: boolean; standing: Standing; who: string; where: string; as: string | null;
  on: string | null; asOn: string | null; shown: Offer | null }
type Problem = 'look_alike' | 'no_by_whom' | 'not_saved' | null;

const blankChoice: Choice = { ticked: false, standing: 'ours', who: '', where: '', as: null, on: null, asOn: null, shown: null };
const choiceOf = (all: Record<string, Choice>, id: string): Choice => all[id] ?? blankChoice;
const contentOf = (offer: Offer): string => JSON.stringify([offer.itemKind, offer.content, offer.link]);
// The look-alikes as shown, by entry id and the words each one holds, so an edit to the entry under the same id
// asks the question again rather than keeping an old answer.
const lookWords = (entry: CaseEntry): string => {
  const state = entryState(entry);
  if (state.kind === 'conflict') return state.versions.map((v) => `${v.id}:${v.content.text}`).join('|');
  if (state.kind === 'unreadable') return 'unreadable';
  return `${state.version.id}:${state.version.content.text}`;
};
const lookKey = (looks: readonly CaseEntry[]): string => looks.map((entry) => `${entry.id}:${lookWords(entry)}`).join(',');
const typedWords = (c: Choice): boolean => c.standing !== 'ours' && (c.who !== '' || c.where !== '');

/** The choice as it stands for this offer. A tick, standing and look-alike choice made on other words go; typed words stay. */
const choiceFor = (all: Record<string, Choice>, offer: Offer): Choice => {
  const c = choiceOf(all, offer.itemId);
  const on = contentOf(offer);
  if (c.on === on) return c;
  return { ...c, on, ticked: false, standing: 'ours', as: null, asOn: null, shown: offer };
};

/** The look-alike choice that counts now: only one made against the look-alikes shown. */
const answerOf = (c: Choice, looks: readonly CaseEntry[]): string | null => (c.asOn === lookKey(looks) ? c.as : null);
/** Whether the look-alike question applies: a look-alike is shown, or the answer was given on look-alikes that have changed. */
const lookAsked = (c: Choice, looks: readonly CaseEntry[]): boolean => looks.length > 0 || (c.asOn !== null && c.asOn !== lookKey(looks));

/** The words of a look-alike, with its source and approval date, so each option can be told apart. */
const detailOf = (entry: CaseEntry, t: AddToRegisterProps['t']): string => {
  const state = entryState(entry);
  const version = state.kind === 'conflict' ? state.versions[0] : state.kind === 'unreadable' ? undefined : state.version;
  if (version === undefined) return entry.id;
  const source = version.source.kind === 'paper' ? t('case_register.source_paper', { title: version.source.title })
    : version.source.document;
  return `${version.content.text} (${source}. ${t('case_register.approved_on', { date: stampDay(version.approvedAt, t) })})`;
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
  // The choices as last shown, read by an answer that comes after the screen has closed.
  const latest = useRef(picks);
  latest.current = picks;
  const [problem, setProblem] = useState<Problem>(null);
  const edits = useContext(UnsavedEditsContext);
  // A save that is running holds the form: a press does nothing until its answer comes.
  const busy = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  const base = useId();

  const change = (offer: Offer, next: Partial<Choice>) => {
    setProblem(null);
    const asOn = 'as' in next ? lookKey(lookAlikesOf(offer)) : null;
    setPicks((all) => {
      const c = choiceFor(all, offer);
      // By whom and where belong to a standing other than 'ours', so going back to 'ours' clears them.
      const cleared = next.standing === 'ours' ? { who: '', where: '' } : {};
      return { ...all, [offer.itemId]: { ...c, ...next, ...cleared, asOn: asOn ?? c.asOn, shown: offer } };
    });
  };

  const offerIds = new Set(offers.map((o) => o.itemId));
  const tickedCount = offers.filter((o) => choiceFor(picks, o).ticked).length;
  // Words typed for an offer that has dropped out of the list stay reported and on screen until saved or discarded.
  const kept = Object.entries(picks).flatMap(([id, c]) => (!offerIds.has(id) && typedWords(c) && c.shown !== null ? [{ id, c, offer: c.shown }] : []));
  const typed = Object.values(picks).some(typedWords);
  const empty = offers.length === 0 && kept.length === 0;

  // Starts the save and answers whether it was started. The answer comes later: a stored save lets the ticked words go,
  // a refused or failed one shows the not-saved words and keeps everything typed. A screen that has closed saves nothing.
  const send = (): boolean => {
    if (!live.current || busy.current || tickedCount === 0) return false;
    const items: AddItem[] = [];
    let blocked: Problem = null;
    for (const offer of offers) {
      const c = choiceFor(picks, offer);
      if (!c.ticked) continue;
      const looks = lookAlikesOf(offer);
      let as: AddItem['as'] = { kind: 'new' };
      if (lookAsked(c, looks)) {
        const picked = asOf(answerOf(c, looks), looks);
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
    const saved = offers.filter((o) => choiceFor(picks, o).ticked).map((o) => o.itemId);
    let answer: Promise<boolean>;
    try {
      answer = Promise.resolve(onAdd(items));
    } catch {
      answer = Promise.resolve(false);
    }
    const finish = (ok: boolean) => {
      busy.current = false;
      if (!live.current) {
        // The screen has gone. With no typed words left beyond the stored ones, its entry goes too, so no later save runs.
        const left = Object.entries(latest.current).some(([id, c]) => typedWords(c) && !(saved.includes(id) && c === held[id]));
        if (ok && !left) edits?.report(ID, null);
        return;
      }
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
  useReportUnsaved(ID, typed ? {
    save: () => { send(); return false; },
    discard,
    label: t('case_register.add_to_register'),
  } : null);

  if (empty) {
    return (
      <section className="case-register-form">
        <p>{t('case_register.nothing_to_give')}</p>
        <div className="case-register-actions">
          <button type="button" onClick={onCancel}>{t('case_register.cancel')}</button>
        </div>
      </section>
    );
  }

  return (
    <section className="case-register-form">
      <ul className="case-register-list">
        {offers.map((offer, i) => {
          const c = choiceFor(picks, offer);
          const looks = lookAlikesOf(offer);
          const answer = answerOf(c, looks);
          const ids = `${base}-${i}`;
          return (
            <li key={offer.itemId}>
              <span className="case-register-kind">{t(`case_register.kind.${offer.itemKind}`)}</span>
              <input id={`${ids}-tick`} type="checkbox" checked={c.ticked}
                onChange={(e) => change(offer, { ticked: e.target.checked })} />
              <label htmlFor={`${ids}-tick`}>{offer.content.text}</label>
              {offer.content.kind === 'date' ? <span className="muted">{offer.content.dateText}</span> : null}
              <label htmlFor={`${ids}-standing`}>{t('case_register.field.standing')}</label>
              <select id={`${ids}-standing`} value={c.standing}
                onChange={(e) => change(offer, { standing: e.target.value as Standing })}>
                {STANDINGS.map((s) => <option key={s} value={s}>{t(`case_register.standing.${s}`)}</option>)}
              </select>
              {c.standing === 'ours' ? null : (
                <>
                  <label htmlFor={`${ids}-who`}>{t('case_register.field.who')}</label>
                  <input id={`${ids}-who`} type="text" value={c.who}
                    onChange={(e) => change(offer, { who: e.target.value })} />
                </>
              )}
              {c.standing !== 'admitted' && c.where === '' ? null : (
                <>
                  <label htmlFor={`${ids}-where`}>{t('case_register.field.where')}</label>
                  <input id={`${ids}-where`} type="text" value={c.where}
                    onChange={(e) => change(offer, { where: e.target.value })} />
                </>
              )}
              {!c.ticked || !lookAsked(c, looks) ? null : (
                <fieldset>
                  <legend>{t('case_register.look_alike')}</legend>
                  {looks.length !== 1 ? null : <span id={`${ids}-words`} className="muted">{detailOf(looks[0]!, t)}</span>}
                  {/* One look-alike: its words, source and date are read with each option. Two or more: each option names its entry. */}
                  {looks.flatMap((entry) => (['same', 'version'] as const).map((k) => (
                    <label key={`${k}-${entry.id}`}>
                      <input type="radio" name={`${ids}-look`} checked={answer === `${k}:${entry.id}`}
                        aria-describedby={looks.length === 1 ? `${ids}-words` : undefined}
                        onChange={() => change(offer, { as: `${k}:${entry.id}` })} />
                      {looks.length === 1
                        ? t(`case_register.look_alike.${k}`)
                        : `${t(`case_register.look_alike.${k}`)}: ${detailOf(entry, t)}`}
                    </label>
                  )))}
                  <label>
                    <input type="radio" name={`${ids}-look`} checked={answer === 'new'}
                      onChange={() => change(offer, { as: 'new' })} />
                    {t('case_register.look_alike.new')}
                  </label>
                </fieldset>
              )}
            </li>
          );
        })}
        {kept.map(({ id, c, offer }) => (
          <li key={`kept-${id}`}>
            <span className="case-register-kind">{t(`case_register.kind.${offer.itemKind}`)}</span>
            <span>{offer.content.text}</span>
            <span className="muted">{[c.who, c.where].filter((w) => w !== '').join(', ')}</span>
          </li>
        ))}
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
