// The question for a paper: one row for each word, every sentence shown and nothing goes on while a row is open.
import { useId, useRef } from 'react';
import './names.css';
import type { T } from '../../../contractNext';
import type { AskRow, HideOrLeaveCardProps, RowAnswer } from './contract';
import { MarkedSentence } from './MarkedSentence';
import { CardActions, Choice, focusFirstOpen, joinNames, useCardFocus } from './cardParts';

interface RowProps { t: T; row: AskRow; busy: boolean; onAnswer(rowId: string, answer: RowAnswer): void }

const AskRowItem = ({ t, row, busy, onAnswer }: RowProps) => {
  const name = useId();
  const open = row.answer === null;
  // A row about longer words names them; the hidden word they begin with stands in the line below.
  const asked = row.joined.length > 0 ? row.joined.join(', ') : row.word;
  return (
    <li>
      <fieldset aria-describedby={`${name}-text`} className={open ? 'case-names__item case-names__item--open' : 'case-names__item'}>
        <legend className="case-names__legend">{t('case_names.ask.group', { word: asked })}</legend>
        {row.people.length === 1 ? <p>{t('case_names.ask.may_be', { name: row.people.join('') })}</p> : null}
        {row.people.length >= 2 ? <p>{t('case_names.ask.shared', { names: joinNames(row.people, t) })}</p> : null}
        {row.alsoVisible !== null ? <p>{t('case_names.ask.also_visible', { name: row.alsoVisible })}</p> : null}
        {row.joined.length > 0 ? <p>{t('case_names.ask.joined', { word: row.word })}</p> : null}
        {row.askedAgain ? <p className="callout callout--warn">{t('case_names.ask.again')}</p> : null}
        <p>{row.sentences.length === 1
          ? t('case_names.ask.sentences_one')
          : t('case_names.ask.sentences_many', { count: row.sentences.length })}</p>
        <ul id={`${name}-text`} className="case-names__list">
          {row.sentences.map((piece, index) => (
            <li key={index} className="case-names__sentence">
              <MarkedSentence piece={piece} />
            </li>
          ))}
        </ul>
        <div className="case-names__choices">
          <Choice name={name} checked={row.answer === 'hide'} disabled={busy} text={t('case_names.ask.hide')}
            onPick={() => onAnswer(row.id, 'hide')} />
          <Choice name={name} checked={row.answer === 'leave'} disabled={busy} text={t('case_names.ask.leave')}
            onPick={() => onAnswer(row.id, 'leave')} />
        </div>
      </fieldset>
    </li>
  );
};

export const HideOrLeaveCard = ({ t, rows, busy, onAnswer, onContinue, onCancel }: HideOrLeaveCardProps) => {
  const headingId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  useCardFocus(boxRef);
  const open = rows.filter((row) => row.answer === null).length;
  const go = () => {
    if (open > 0) {
      focusFirstOpen(boxRef.current);
      return;
    }
    onContinue();
  };
  return (
    <div
      ref={boxRef}
      role="region"
      aria-labelledby={headingId}
      tabIndex={-1}
      className="card case-names"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <h3 id={headingId} className="section-title">{t('case_names.ask.heading')}</h3>
      <p className="muted">{t('case_names.ask.help')}</p>
      {rows.length === 0 ? <p>{t('case_names.ask.none')}</p> : (
        <>
          <ul className="case-names__list">
            {rows.map((row) => (
              <AskRowItem key={row.id} t={t} row={row} busy={busy} onAnswer={onAnswer} />
            ))}
          </ul>
          <p role="status">
            {open === 0 ? t('case_names.all_answered')
              : open === 1 ? t('case_names.open_one')
                : t('case_names.open_many', { count: open })}
          </p>
        </>
      )}
      <CardActions t={t} busy={busy} onGo={() => { if (!busy) go(); }} onCancel={onCancel} />
    </div>
  );
};
