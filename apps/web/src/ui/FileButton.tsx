// A file picker whose words come from the catalogue, so a Hindi screen shows no English "Choose File". A real file
// input stays in the page (visually hidden, still reached by Tab and by tests through its label). Contract written
// first; piece U finishes it. Props must not change.
import { useId } from 'react';
import type { ChangeEvent, Ref } from 'react';
import { Icon } from './Icon';

export interface FileButtonProps {
  /** The words on the button; also the input's accessible name. */
  label: string;
  /** Shown beside the button: the chosen file's name, or the words for "no file chosen". */
  chosen?: string | null;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  id?: string;
  inputRef?: Ref<HTMLInputElement>;
  onChange(event: ChangeEvent<HTMLInputElement>): void;
}

export function FileButton({ label, chosen, accept, multiple, disabled, id, inputRef, onChange }: FileButtonProps) {
  const own = useId();
  const inputId = id ?? `${own}-file`;
  return (
    <span className="file-button" style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, maxWidth: '100%' }}>
      <input ref={inputRef} id={inputId} type="file" className="visually-hidden" accept={accept} multiple={multiple}
        disabled={disabled} onChange={onChange} />
      <label htmlFor={inputId} className="file-button__label" aria-hidden="true"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 12px' }}>
        <Icon name="file-text" size={18} />
        {label}
      </label>
      {chosen === undefined || chosen === null ? null : <span className="muted" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{chosen}</span>}
    </span>
  );
}
