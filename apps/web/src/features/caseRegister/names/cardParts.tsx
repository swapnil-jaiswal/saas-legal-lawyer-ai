// Parts the two question cards share: focus in and out, the way on, the answer radios and the joined names.
import { useEffect } from 'react';
import type { RefObject } from 'react';
import type { T } from '../../../contractNext';

/** Focus goes into the card when it opens and back to the control that opened it when it goes away. */
export const useCardFocus = (boxRef: RefObject<HTMLDivElement | null>) => {
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    boxRef.current?.focus();
    return () => {
      if (opener !== null && document.contains(opener)) opener.focus();
    };
  }, [boxRef]);
};

/** Moves the focus to the first radio of the first open row and brings it into view. */
export const focusFirstOpen = (root: HTMLElement | null) => {
  const first = root?.querySelector<HTMLInputElement>('.case-names__item--open input[type="radio"]');
  if (!first) return;
  first.focus();
  first.scrollIntoView?.({ block: 'center' });
};

/** "A, B and C", with the joining word taken from the catalogue. */
export const joinNames = (names: readonly string[], t: T): string => {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')}${t('citations.list_and')}${names[names.length - 1]}`;
};

/** One answer as a radio with its text. Controlled: checked comes from the props only. */
export const Choice = ({ name, checked, disabled, text, onPick }: {
  name: string; checked: boolean; disabled: boolean; text: string; onPick(): void
}) => (
  <label className="case-names__choice">
    <input type="radio" name={name} checked={checked} disabled={disabled} onChange={() => onPick()} />
    {text}
  </label>
);

/** Continue and Cancel. Continue is never disabled: while busy it says so and does nothing. Cancel always works. */
export const CardActions = ({ t, busy, onGo, onCancel }: {
  t: T; busy: boolean; onGo(): void; onCancel(): void
}) => (
  <div className="case-names__actions">
    <button type="button" className="btn-primary" aria-disabled={busy ? 'true' : undefined}
      onClick={() => { if (!busy) onGo(); }}>
      {busy ? t('case_names.busy') : t('case_names.continue')}
    </button>
    <button type="button" onClick={onCancel}>{t('case_names.cancel')}</button>
  </div>
);
