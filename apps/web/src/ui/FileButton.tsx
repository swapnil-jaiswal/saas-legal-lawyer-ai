// A file picker whose words come from the catalogue, so a Hindi screen shows no English "Choose File". One tab
// stop: the visible button. The real file input stays in the page (visually hidden, aria-hidden, out of the tab
// order and still reached by tests through its aria-label) and the button opens its picker. Contract written first;
// piece U finishes it. Existing props must not change; an optional describedBy is added for the held-file line.
import { useId, useState } from 'react';
import type { ChangeEvent, Ref } from 'react';
import { Icon } from './Icon';

export interface FileButtonProps {
  /** The words on the button; also the input's accessible name. */
  label: string;
  /** Shown beside the button: the chosen file's name, or the words for "no file chosen". */
  chosen?: string | null;
  /** The id of the line that describes this control; a screen reader reads it with the button. */
  describedBy?: string;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  id?: string;
  inputRef?: Ref<HTMLInputElement>;
  onChange(event: ChangeEvent<HTMLInputElement>): void;
}

export function FileButton({ label, chosen, describedBy, accept, multiple, disabled, id, inputRef, onChange }: FileButtonProps) {
  const own = useId();
  const inputId = id ?? `${own}-file`;
  const [focused, setFocused] = useState(false);
  return (
    <span className={focused ? 'file-button file-button--focused' : 'file-button'}
      style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, maxWidth: '100%' }}>
      <input ref={inputRef} id={inputId} type="file" className="visually-hidden" accept={accept} multiple={multiple}
        disabled={disabled} onChange={onChange} tabIndex={-1} aria-hidden="true" aria-label={label} />
      <button type="button" className="file-button__label" disabled={disabled}
        aria-describedby={describedBy}
        onClick={() => document.getElementById(inputId)?.click()}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 12px' }}>
        <Icon name="upload" size={18} />
        {label}
      </button>
      {chosen === undefined || chosen === null ? null : <span className="muted file-button__chosen" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{chosen}</span>}
    </span>
  );
}
