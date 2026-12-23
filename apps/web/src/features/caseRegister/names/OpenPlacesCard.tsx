// A request that was held back: each place where a name can still be read, and what may be done with it.
import { useId, useRef } from 'react';
import './names.css';
import type { T } from '../../../contractNext';
import type { OpenPlace, OpenPlacesCardProps, PlaceAnswer } from './contract';
import { MarkedSentence } from './MarkedSentence';
import { CardActions, Choice, focusFirstOpen, useCardFocus } from './cardParts';

// The answers a place offers: own words only hide, any other text hides as a whole or is left out.
const offered = (place: OpenPlace): readonly PlaceAnswer[] => (place.own ? ['hide_words'] : ['hide_value', 'leave_out']);
// An answer the place does not offer counts as no answer.
const isAnswered = (place: OpenPlace): boolean => place.answer !== null && offered(place).includes(place.answer);

interface RowProps { t: T; place: OpenPlace; busy: boolean; onAnswer(placeId: string, answer: PlaceAnswer): void }

const PlaceRow = ({ t, place, busy, onAnswer }: RowProps) => {
  const name = useId();
  const open = !isAnswered(place);
  return (
    <li>
      <fieldset aria-describedby={`${name}-text`} className={open ? 'case-names__item case-names__item--open' : 'case-names__item'}>
        <legend className="case-names__legend">{t('case_names.places.group', { where: place.where })}</legend>
        <p id={`${name}-text`} className="case-names__sentence">
          <MarkedSentence piece={place.piece} />
        </p>
        {place.own ? null : <p>{t('case_names.places.not_own')}</p>}
        <div className="case-names__choices">
          {place.own ? (
            <Choice name={name} checked={place.answer === 'hide_words'} disabled={busy}
              text={t('case_names.places.hide_words')} onPick={() => onAnswer(place.id, 'hide_words')} />
          ) : (
            <>
              <Choice name={name} checked={place.answer === 'hide_value'} disabled={busy}
                text={t('case_names.places.hide_value')} onPick={() => onAnswer(place.id, 'hide_value')} />
              <Choice name={name} checked={place.answer === 'leave_out'} disabled={busy}
                text={t('case_names.places.leave_out')} onPick={() => onAnswer(place.id, 'leave_out')} />
            </>
          )}
        </div>
      </fieldset>
    </li>
  );
};

export const OpenPlacesCard = ({ t, places, busy, onAnswer, onContinue, onCancel }: OpenPlacesCardProps) => {
  const headingId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  useCardFocus(boxRef);
  const open = places.filter((place) => !isAnswered(place)).length;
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
      <h3 id={headingId} className="section-title">{t('case_names.places.heading')}</h3>
      <p className="muted">{t('case_names.places.help')}</p>
      {places.length === 0 ? <p>{t('case_names.places.none')}</p> : (
        <>
          <ul className="case-names__list">
            {places.map((place) => (
              <PlaceRow key={place.id} t={t} place={place} busy={busy} onAnswer={onAnswer} />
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
