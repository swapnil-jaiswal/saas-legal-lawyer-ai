// Asked before a draft is left while one of its sections is being drafted or the facts are being read, in the shape of UnsavedChoice: a named
// group, read aloud once, with the keyboard on Stay here, the answer that loses nothing.
import { useEffect, useId, useRef } from 'react';
import { useT } from '../i18n/language';
import { announce } from './announce';
import './unsavedChoice.css';

export function LeaveDraftingChoice({ facts = false, document = false, onStay, onLeave }:
  { facts?: boolean; document?: boolean; onStay(): void; onLeave(): void }) {
  const t = useT();
  const id = useId();
  const stayRef = useRef<HTMLButtonElement | null>(null);
  const sentence = t(document ? 'stagesix_unsaved.docreading' : facts ? 'stagesix_unsaved.reading' : 'stagesix_unsaved.drafting');
  useEffect(() => {
    announce(sentence);
    stayRef.current?.focus();
  }, [sentence]);
  return (
    <div role="group" aria-labelledby={id} className="callout callout--warn unsaved-choice"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onStay();
      }}>
      <p id={id} className="unsaved-choice__text">{sentence}</p>
      <div className="unsaved-choice__buttons">
        <button type="button" ref={stayRef} onClick={onStay}>{t('stagesix_unsaved.stay')}</button>
        <button type="button" className="unsaved-choice__discard" onClick={onLeave}>{t('stagesix_unsaved.leave')}</button>
      </div>
    </div>
  );
}
