// The party register editor. Controlled: every change leaves through onChange and nothing here keeps a copy of a
// name. Every party's name and aliases are always masked ([[PARTY_<n>]], n = 1.. over all parties by order), so the
// item shows the label code gives it and there is no control to turn that off.
import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { Party, PartyRole } from '@arzi/core/matter';
import type { PartyRegisterProps } from '../../contract';

const ROLES: readonly { value: PartyRole; label: string }[] = [
  { value: 'petitioner', label: 'Petitioner' },
  { value: 'respondent', label: 'Respondent' },
  { value: 'proforma_respondent', label: 'Proforma respondent' },
  { value: 'deponent', label: 'Deponent' },
  { value: 'other_person', label: 'Other person' },
];

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 12,
  padding: 12,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
};

const fieldStyle: CSSProperties = { marginBottom: 8, minWidth: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4, overflowWrap: 'anywhere' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
};

const maskStyle: CSSProperties = { display: 'block', fontSize: 13, color: '#555', overflowWrap: 'anywhere' };

const hintStyle: CSSProperties = { display: 'block', fontSize: 13, color: '#555', marginBottom: 6, overflowWrap: 'anywhere' };

// The particulars a party may carry. All three are optional and print in one place only: the affidavit's opening line
// names the deponent. A party who is not the deponent prints none of them.
const PARTICULARS: readonly { field: 'age' | 'parentage' | 'address'; label: string }[] = [
  { field: 'age', label: 'Age' },
  { field: 'parentage', label: 'Parentage (for example son of ...)' },
  { field: 'address', label: 'Address' },
];

const buttonStyle: CSSProperties = { minHeight: 44, padding: '6px 10px', fontSize: 14 };

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8 };

let sequence = 0;

// Ids for parties the advocate adds here. The workspace keeps whatever id arrives, so it only has to be unique.
const newPartyId = (): string => {
  sequence += 1;
  return `party-${Date.now().toString(36)}-${sequence.toString(36)}`;
};

// Display order is the register order, so a move changes `order` alone and never role, id or name.
const byOrder = (parties: readonly Party[]): Party[] => [...parties].sort((a, b) => a.order - b.order);

const renumbered = (parties: readonly Party[]): Party[] => parties.map((party, index) => ({ ...party, order: index + 1 }));

// One alias per line. Blank lines and lines of spaces are not aliases.
const parseAliases = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

// The token the masker gives this party: n counts all parties by order, aliases share it (masking.ts).
const maskLabel = (position: number): string => `[[PARTY_${position + 1}]]`;

interface PartyRowProps {
  party: Party;
  position: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onPatch(patch: Partial<Party>): void;
  onMove(by: -1 | 1): void;
  onRemove(): void;
}

const PartyRow = ({ party, position, canMoveUp, canMoveDown, onPatch, onMove, onRemove }: PartyRowProps) => {
  const fieldId = useId();

  return (
    <li style={cardStyle}>
      <span style={maskStyle}>{maskLabel(position)}</span>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-name`}>
          Name
        </label>
        <input
          id={`${fieldId}-name`}
          style={controlStyle}
          type="text"
          value={party.name}
          onChange={(event) => onPatch({ name: event.target.value })}
        />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-aliases`}>
          Aliases
        </label>
        <textarea
          id={`${fieldId}-aliases`}
          style={controlStyle}
          rows={3}
          value={party.aliases.join('\n')}
          onChange={(event) => onPatch({ aliases: parseAliases(event.target.value) })}
        />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-role`}>
          Role
        </label>
        <select
          id={`${fieldId}-role`}
          style={controlStyle}
          value={party.role}
          onChange={(event) => onPatch({ role: event.target.value as PartyRole })}
        >
          {ROLES.map((role) => (
            <option key={role.value} value={role.value}>
              {role.label}
            </option>
          ))}
        </select>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-description`}>
          Description
        </label>
        <input
          id={`${fieldId}-description`}
          style={controlStyle}
          type="text"
          value={party.description}
          onChange={(event) => onPatch({ description: event.target.value })}
        />
      </div>

      <span style={hintStyle} id={`${fieldId}-particulars-hint`}>
        These print only in the deponent's affidavit line.
      </span>
      {PARTICULARS.map(({ field, label }) => (
        <div style={fieldStyle} key={field}>
          <label style={labelStyle} htmlFor={`${fieldId}-${field}`}>
            {label}
          </label>
          <input
            id={`${fieldId}-${field}`}
            style={controlStyle}
            type="text"
            value={party[field] ?? ''}
            aria-describedby={`${fieldId}-particulars-hint`}
            onChange={(event) => onPatch({ [field]: event.target.value } as Partial<Party>)}
          />
        </div>
      ))}

      <div style={buttonRowStyle}>
        <button type="button" style={buttonStyle} disabled={!canMoveUp} onClick={() => onMove(-1)}>
          Move up
        </button>
        <button type="button" style={buttonStyle} disabled={!canMoveDown} onClick={() => onMove(1)}>
          Move down
        </button>
        <button type="button" style={buttonStyle} onClick={onRemove}>
          Remove
        </button>
      </div>
    </li>
  );
};

export const PartyRegister = ({ parties, onChange }: PartyRegisterProps) => {
  const ordered = byOrder(parties);

  const emit = (next: readonly Party[]) => onChange(renumbered(next));

  const patch = (id: string, change: Partial<Party>) =>
    emit(ordered.map((party) => (party.id === id ? { ...party, ...change } : party)));

  const move = (index: number, by: -1 | 1) => {
    const next = [...ordered];
    const from = next[index];
    const to = next[index + by];
    if (!from || !to) return;
    next[index] = to;
    next[index + by] = from;
    emit(next);
  };

  const remove = (id: string) => emit(ordered.filter((party) => party.id !== id));

  const add = () =>
    emit([
      ...ordered,
      { id: newPartyId(), role: 'other_person', order: ordered.length + 1, name: '', aliases: [], description: '' },
    ]);

  return (
    <div style={{ boxSizing: 'border-box', maxWidth: '100%' }}>
      <p style={{ margin: '0 0 8px', fontSize: 13, color: '#555' }}>
        Every name and alias here is always masked in anything sent out.
      </p>
      {ordered.length === 0 ? (
        <p style={{ margin: '0 0 8px', color: '#666' }}>No parties yet</p>
      ) : (
        <ul style={listStyle}>
          {ordered.map((party, index) => (
            <PartyRow
              key={party.id}
              party={party}
              position={index}
              canMoveUp={index > 0}
              canMoveDown={index < ordered.length - 1}
              onPatch={(change) => patch(party.id, change)}
              onMove={(by) => move(index, by)}
              onRemove={() => remove(party.id)}
            />
          ))}
        </ul>
      )}
      <button type="button" style={buttonStyle} onClick={add}>
        Add party
      </button>
    </div>
  );
};
