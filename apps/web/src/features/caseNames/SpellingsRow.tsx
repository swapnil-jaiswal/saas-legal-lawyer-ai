// The spellings row of the person form: the proposed spellings with Confirm, a box to add one, one choice for each
// single word, and the words that are not looked for alone. Controlled: every change goes out through its prop.
import { useEffect, useId, useRef, useState } from 'react';
import type { FC } from 'react';
import type { CasePerson } from '@arzi/core/caseTypes';
import { useT } from '../../i18n/language';
import './spellingsRow.css';

export interface SpellingsRowWord {
  word: string;
  choice: 'hide' | 'ask';
}

export interface SpellingsRowProps {
  person: CasePerson;
  proposals: string[];
  confirmed: string[];
  words: SpellingsRowWord[];
  notLookedForAlone: string[];
  onConfirm(spelling: string): void;
  /** The box is emptied only when the spelling was kept: false, or a promise of false, leaves it as typed. */
  onAdd(spelling: string): void | Promise<boolean>;
  onChoice(word: string, choice: 'hide' | 'ask'): void;
  /** True once the advocate has said that this person's spellings are checked. */
  checked?: boolean;
  /** The advocate has checked the spellings. Absent: the row does not ask. */
  onChecked?(): void | Promise<boolean>;
}

const unique = (list: readonly string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const one of list) {
    if (one.trim() === '' || seen.has(one)) continue;
    seen.add(one);
    out.push(one);
  }
  return out;
};

export const SpellingsRow: FC<SpellingsRowProps> = ({ person, proposals, confirmed, words, notLookedForAlone,
  onConfirm, onAdd, onChoice, checked = false, onChecked }) => {
  const t = useT();
  const baseId = useId();
  const headingId = `${baseId}-heading`;
  const addId = `${baseId}-add`;
  const [typed, setTyped] = useState('');

  // The button goes away once the check is kept. The person's heading takes the keyboard, so the place is not lost.
  const heading = useRef<HTMLHeadingElement | null>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (!checked || !pressed.current) return;
    pressed.current = false;
    const active = document.activeElement;
    if (active === null || active === document.body) heading.current?.focus();
  }, [checked]);
  const waitsId = `${baseId}-waits`;
  const waits = typed.trim() !== '';

  const confirmedNow = unique(confirmed);
  const already = new Set(confirmedNow);
  const pending = unique(proposals).filter((one) => !already.has(one));

  const add = (): void => {
    const value = typed.trim();
    if (value === '') return;
    const kept = onAdd(value);
    if (kept === undefined) {
      setTyped('');
      return;
    }
    void kept.then((ok) => {
      if (ok) setTyped((now) => (now.trim() === value ? '' : now));
    });
  };

  return (
    <section className="card spellings-row" aria-labelledby={headingId}>
      <h3 id={headingId} ref={heading} tabIndex={-1} className="section-title spellings-row__title">
        {t('case_names.spellings_for', { name: person.name })}
      </h3>

      {pending.length === 0 ? null : (
        <div className="spellings-row__block">
          <h4 className="spellings-row__label">{t('case_names.proposed')}</h4>
          <ul className="spellings-row__list">
            {pending.map((spelling) => (
              <li className="spellings-row__item" key={spelling}>
                <span className="spellings-row__spelling">{spelling}</span>
                <button
                  type="button"
                  className="btn-primary spellings-row__confirm"
                  aria-label={t('case_names.confirm_word', { spelling })}
                  onClick={() => onConfirm(spelling)}
                >
                  {t('case_names.confirm')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {confirmedNow.length === 0 ? null : (
        <div className="spellings-row__block">
          <h4 className="spellings-row__label">{t('case_names.confirmed_list')}</h4>
          <ul className="spellings-row__list spellings-row__list--confirmed">
            {confirmedNow.map((spelling) => (
              <li className="spellings-row__item" key={spelling}>
                <span className="spellings-row__spelling">{spelling}</span>
                <span className="badge">{t('case_names.confirmed')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="spellings-row__block spellings-row__add">
        <label htmlFor={addId} className="spellings-row__label">{t('case_names.add_spelling')}</label>
        <div className="spellings-row__add-row">
          <input
            id={addId}
            type="text"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              add();
            }}
          />
          <button type="button" onClick={add} disabled={typed.trim() === ''}>{t('case_names.add')}</button>
        </div>
      </div>

      {words.length === 0 ? null : (
        <div className="spellings-row__block">
          <h4 className="spellings-row__label">{t('case_names.single_words')}</h4>
          <p className="spellings-row__not-found">{t('case_names.kept_hidden')}</p>
          <div className="spellings-row__words">
            {words.map((one, index) => {
              const name = `${baseId}-word-${index}`;
              return (
                <fieldset className="spellings-row__word" key={one.word}>
                  <legend className="spellings-row__word-name">{one.word}</legend>
                  <label className="spellings-row__choice">
                    <input
                      type="radio"
                      name={name}
                      value="hide"
                      checked={one.choice === 'hide'}
                      onChange={() => onChoice(one.word, 'hide')}
                    />
                    <span>{t('case_names.hide_wherever')}</span>
                  </label>
                  <label className="spellings-row__choice">
                    <input
                      type="radio"
                      name={name}
                      value="ask"
                      checked={one.choice === 'ask'}
                      onChange={() => onChoice(one.word, 'ask')}
                    />
                    <span>{t('case_names.ask_each')}</span>
                  </label>
                </fieldset>
              );
            })}
          </div>
        </div>
      )}

      {notLookedForAlone.length === 0 ? null : (
        <div className="spellings-row__block spellings-row__alone">
          <h4 className="spellings-row__label">{t('case_names.not_looked_alone')}</h4>
          <ul className="spellings-row__alone-words">
            {notLookedForAlone.map((word) => <li key={word}>{word}</li>)}
          </ul>
        </div>
      )}

      <p className="spellings-row__not-found">{t('case_names.not_found_line')}</p>

      {/* The status stands empty before the check, so that a screen reader hears the words come in. */}
      {onChecked === undefined ? null : (
        <p role="status" className={checked ? 'spellings-row__check' : 'spellings-row__status'}>
          {checked ? <span className="badge badge--ok">{t('case_names.checked')}</span> : null}
        </p>
      )}
      {onChecked === undefined || checked ? null : (
        <div className="spellings-row__check">
          <button
            type="button"
            aria-label={t('case_names.mark_checked_of', { name: person.name })}
            aria-describedby={waits ? waitsId : undefined}
            disabled={waits}
            onClick={() => {
              pressed.current = true;
              void Promise.resolve(onChecked()).then((kept) => { if (kept === false) pressed.current = false; });
            }}
          >
            {t('case_names.mark_checked')}
          </button>
          {waits ? <p id={waitsId} className="spellings-row__not-found">{t('case_names.add_first')}</p> : null}
        </div>
      )}
    </section>
  );
};
