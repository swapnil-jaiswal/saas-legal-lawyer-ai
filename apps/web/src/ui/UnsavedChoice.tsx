// "You have an unfinished edit." on --warn-bg with Save changes, Keep editing (focused first) and Discard changes
// (decision 6.6). It is a group named by that sentence, not an alertdialog: the page behind stays reachable, and the
// sentence is announced once through the app's live region. Nothing is saved or dropped until one of the buttons is
// pressed; the caller decides what each answer does.
//
// It says which edit it is about (review 6b): the registration's label, or the kind of edit when there is none. With
// several pending it says how many and offers Save all and Discard all, each naming the count in its own words.
import { useEffect, useId, useRef } from 'react';
import { useT } from '../i18n/language';
import { announce } from './announce';
import './unsavedChoice.css';

export type UnsavedChoiceKind = 'paragraph' | 'question' | 'instruction' | 'edit';

export interface UnsavedChoiceProps {
  onSave(): void;
  onKeep(): void;
  onDiscard(): void;
  /** The edit asked about: its own label (a paragraph, question or section label) wins over the kind word. */
  label?: string;
  kind?: UnsavedChoiceKind;
  /** How many edits are pending in all; above one, the count and the all-at-once actions show. */
  count?: number;
  /** Why Save is not offered now (the reference-papers switch is off). Shown in place of Save; Keep and Discard stay. */
  blocked?: string;
  onSaveAll?(): void;
  onDiscardAll?(): void;
}

export function UnsavedChoice({ onSave, onKeep, onDiscard, label, kind, count = 1, blocked, onSaveAll, onDiscardAll }:
  UnsavedChoiceProps) {
  const t = useT();
  const sentenceId = useId();
  const aboutId = useId();
  const blockedId = useId();
  const keepRef = useRef<HTMLButtonElement | null>(null);
  const sentence = t('stagesix_unsaved.unfinished');
  const named = label !== undefined && label.trim() !== '';
  const about = named || kind !== undefined
    ? (named ? t('stagesix_unsaved.about_label', { label: label.trim() }) : t(`stagesix_unsaved.kind.${kind ?? 'edit'}`))
    : null;
  const blockedWords = blocked !== undefined && blocked.trim() !== '' ? blocked.trim() : null;
  const several = count > 1;
  const countWords = several ? t('stagesix_unsaved.count', { count: String(count) }) : null;
  const spoken = [sentence, about, blockedWords, countWords].filter((part) => part !== null).join(' ');
  // Read the sentence aloud and put focus on Keep editing, the answer that loses nothing. When the words change while
  // the advocate types on the page behind, they are only read aloud: the focus is never taken out of a field.
  const groupRef = useRef<HTMLDivElement | null>(null);
  const shown = useRef(false);
  useEffect(() => {
    announce(spoken);
    const at = document.activeElement;
    const elsewhere = at !== null && at !== document.body && groupRef.current?.contains(at) !== true;
    // Only the first showing may scroll the page to the choice: later, the advocate may be far down a long draft.
    if (!shown.current || !elsewhere) keepRef.current?.focus({ preventScroll: shown.current });
    shown.current = true;
  }, [spoken]);
  return (
    <div ref={groupRef} role="group" aria-labelledby={sentenceId}
      // Escape closes the question with the answer that loses nothing.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onKeep();
      }}
      aria-describedby={[about === null ? null : aboutId, blockedWords === null ? null : blockedId].filter((id) => id !== null).join(' ') || undefined}
      className="callout callout--warn unsaved-choice">
      <p id={sentenceId} className="unsaved-choice__text">{sentence}</p>
      {about === null ? null : (
        <p id={aboutId} className="unsaved-choice__about">
          {about}{countWords === null ? null : <><br />{countWords}</>}
        </p>
      )}
      <div className="unsaved-choice__buttons">
        {blockedWords === null ? (
          <button type="button" onClick={onSave}>{t('stagesix_unsaved.save')}</button>
        ) : null}
        <button type="button" ref={keepRef} onClick={onKeep}>{t('stagesix_unsaved.keep')}</button>
        <button type="button" className="unsaved-choice__discard" onClick={onDiscard}>
          {t('stagesix_unsaved.discard')}
        </button>
      </div>
      {blockedWords === null ? null : (
        <p id={blockedId} className="unsaved-choice__about">{blockedWords}</p>
      )}
      {several && (onSaveAll !== undefined || onDiscardAll !== undefined) ? (
        <div className="unsaved-choice__buttons unsaved-choice__all">
          {onSaveAll === undefined || blockedWords !== null ? null : (
            <button type="button" onClick={onSaveAll}>{t('stagesix_unsaved.save_all', { count: String(count) })}</button>
          )}
          {onDiscardAll === undefined ? null : (
            <button type="button" className="unsaved-choice__discard" onClick={onDiscardAll}>
              {t('stagesix_unsaved.discard_all', { count: String(count) })}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
