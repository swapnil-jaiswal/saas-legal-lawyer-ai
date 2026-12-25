// Asked before a draft is left while one of its sections is being drafted, in the shape of UnsavedChoice: a named
// group, read aloud once, with the keyboard on Stay here, the answer that loses nothing.
import { useEffect, useId, useRef } from 'react';
import { useT } from '../i18n/language';
import { announce } from './announce';
import './unsavedChoice.css';

export function LeaveDraftingChoice({ refused, onStay, onLeave }:
  { refused: boolean; onStay(): void; onLeave(): void }) {
  const t = useT();
  const id = useId();
  const stayRef = useRef<HTMLButtonElement | null>(null);
  const sentence = t('stagesix_unsaved.drafting');
  useEffect(() => {
    announce(sentence);
    stayRef.current?.focus();
  }, [sentence]);
  return (
    <div role="group" aria-labelledby={id} className="callout callout--warn unsaved-choice">
      <p id={id} className="unsaved-choice__text">{sentence}</p>
      <div className="unsaved-choice__buttons">
        <button type="button" ref={stayRef} onClick={onStay}>{t('stagesix_unsaved.stay')}</button>
        <button type="button" className="unsaved-choice__discard" onClick={onLeave}>{t('stagesix_unsaved.leave')}</button>
      </div>
      {refused ? <p className="muted">{t('design_n.answer_open_question_first')}</p> : null}
    </div>
  );
}
