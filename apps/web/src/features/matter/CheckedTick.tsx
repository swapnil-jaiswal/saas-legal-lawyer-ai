import { useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { Icon } from '../../ui/Icon';

// The tick that a preview asks for while it warns that a part of a name or a phone number can still be read. Sending
// waits for it. A tick counts only for the text it was given on: another text, or another warning, asks again.

const rowStyle: CSSProperties = {
  boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, maxWidth: '100%',
  fontWeight: 600, overflowWrap: 'anywhere',
};
const boxStyle: CSSProperties = { width: 22, height: 22, margin: 0, flex: '0 0 auto' };
const helpStyle: CSSProperties = { margin: '12px 0 0', color: 'var(--warn)', overflowWrap: 'anywhere' };

export interface CheckedState {
  /** The preview warns of something, so the tick is drawn. */
  needed: boolean;
  checked: boolean;
  /** True while sending has to wait for the tick. */
  waits: boolean;
  set(checked: boolean): void;
}

/** `warnedText` is all that the advocate is asked to check, with its warnings, or null when there is no warning. */
export const useChecked = (warnedText: string | null): CheckedState => {
  const [state, setState] = useState<{ text: string | null; ticked: boolean }>({ text: warnedText, ticked: false });
  // A tick that was taken away by a changed text or a changed warning does not come back when the old text returns.
  if (state.text !== warnedText) setState({ text: warnedText, ticked: false });
  const checked = warnedText !== null && state.text === warnedText && state.ticked;
  return {
    needed: warnedText !== null, checked, waits: warnedText !== null && !checked,
    set: (next) => setState({ text: warnedText, ticked: next && warnedText !== null }),
  };
};

export const CheckedTick = ({ state, t, disabled = false }:
{ state: CheckedState; t: (key: string) => string; disabled?: boolean }) => {
  const id = useId();
  if (!state.needed) return null;
  return (
    <div>
      <p id={`${id}-help`} style={helpStyle}>{t('masking.checked_help')}</p>
      <label style={rowStyle}>
        <input type="checkbox" style={boxStyle} checked={state.checked} disabled={disabled}
          aria-describedby={`${id}-help`} onChange={(event) => state.set(event.target.checked)} />
        <span style={state.checked ? { display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ok)' } : undefined}>
          {state.checked ? <Icon name="check" size={18} /> : null}
          {t('masking.checked')}
        </span>
      </label>
    </div>
  );
};
