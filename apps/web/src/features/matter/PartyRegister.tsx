// The party register editor. Controlled: every change leaves through onChange and nothing here keeps a copy of a
// name. Every party's name and aliases are always masked ([[PARTY_<n>]], n = 1.. over all parties by order), so the
// item shows the label code gives it and there is no control to turn that off.
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Party, PartyRole } from '@arzi/core/matter';
import type { PartyRegisterProps } from '../../contract';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';

// The role's value is what a matter stores and never changes with the language; labelKey is what the option shows.
const ROLES: readonly { value: PartyRole; labelKey: string }[] = [
  { value: 'petitioner', labelKey: 'parties.role.petitioner' },
  { value: 'respondent', labelKey: 'parties.role.respondent' },
  { value: 'proforma_respondent', labelKey: 'parties.role.proforma_respondent' },
  { value: 'deponent', labelKey: 'parties.role.deponent' },
  { value: 'other_person', labelKey: 'parties.role.other_person' },
];

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 0,
  padding: '12px 0',
  borderTop: '1px solid var(--line)',
};

const fieldStyle: CSSProperties = { marginBottom: 8, minWidth: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4, overflowWrap: 'anywhere' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
};

const maskStyle: CSSProperties = { justifySelf: 'start', fontSize: 13, marginBottom: 8, overflowWrap: 'anywhere' };

const hintStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 6, overflowWrap: 'anywhere' };

// The particulars a party may carry. All three are optional and print in one place only: the affidavit's opening line
// names the deponent. A party who is not the deponent prints none of them.
const PARTICULARS: readonly { field: 'age' | 'parentage' | 'address'; labelKey: string }[] = [
  { field: 'age', labelKey: 'parties.register.age' },
  { field: 'parentage', labelKey: 'parties.register.parentage' },
  { field: 'address', labelKey: 'parties.register.address' },
];

const buttonStyle: CSSProperties = { minHeight: 44, padding: '6px 10px', fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6 };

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
  const t = useT();
  // The aliases box keeps the text exactly as typed, so spaces and line breaks stay while the advocate types; the
  // stored list is parsed from it on each change and trimmed when the box is left.
  const [aliasDraft, setAliasDraft] = useState<string | null>(null);
  const storedAliases = party.aliases.join('\n');
  const aliasText = aliasDraft ?? storedAliases;
  const baseAliases = useRef(storedAliases);

  // A change of the stored aliases from outside replaces what is typed; our own edit coming back parses to the same
  // list as the text in hand, so the typed text stays.
  useEffect(() => {
    if (storedAliases === baseAliases.current) return;
    baseAliases.current = storedAliases;
    if (aliasDraft !== null && parseAliases(aliasDraft).join('\n') === storedAliases) return;
    setAliasDraft(null);
  }, [storedAliases, aliasDraft]);

  const changeAliases = (value: string) => {
    setAliasDraft(value);
    onPatch({ aliases: parseAliases(value) });
  };

  const commitAliases = () => {
    const aliases = parseAliases(aliasText);
    setAliasDraft(null);
    if (aliases.join('\n') !== storedAliases) onPatch({ aliases });
  };

  return (
    <li className="form-grid" style={cardStyle}>
      <span className="mask-token span-all" style={maskStyle}>{maskLabel(position)}</span>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-name`}>
          {t('parties.register.name')}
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
          {t('parties.register.aliases')}
        </label>
        <textarea
          id={`${fieldId}-aliases`}
          style={controlStyle}
          rows={3}
          value={aliasText}
          onChange={(event) => changeAliases(event.target.value)}
          onBlur={commitAliases}
        />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-role`}>
          {t('parties.register.role')}
        </label>
        <select
          id={`${fieldId}-role`}
          style={controlStyle}
          value={party.role}
          onChange={(event) => onPatch({ role: event.target.value as PartyRole })}
        >
          {ROLES.map((role) => (
            <option key={role.value} value={role.value}>
              {t(role.labelKey)}
            </option>
          ))}
        </select>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-description`}>
          {t('parties.register.description')}
        </label>
        <input
          id={`${fieldId}-description`}
          style={controlStyle}
          type="text"
          value={party.description}
          onChange={(event) => onPatch({ description: event.target.value })}
        />
      </div>

      <span className="muted span-all" style={hintStyle} id={`${fieldId}-particulars-hint`}>
        {t('parties.register.particulars_hint')}
      </span>
      {PARTICULARS.map(({ field, labelKey }) => (
        <div style={fieldStyle} key={field}>
          <label style={labelStyle} htmlFor={`${fieldId}-${field}`}>
            {t(labelKey)}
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

      <div className="span-all" style={buttonRowStyle}>
        <button type="button" style={buttonStyle} disabled={!canMoveUp} onClick={() => onMove(-1)}>
          <Icon name="arrow-up" size={16} />
          {t('parties.register.move_up')}
        </button>
        <button type="button" style={buttonStyle} disabled={!canMoveDown} onClick={() => onMove(1)}>
          <Icon name="arrow-down" size={16} />
          {t('parties.register.move_down')}
        </button>
        <button type="button" style={buttonStyle} onClick={onRemove}>
          <Icon name="trash-2" size={16} />
          {t('parties.register.remove')}
        </button>
      </div>
    </li>
  );
};

export const PartyRegister = ({ parties, onChange }: PartyRegisterProps) => {
  const t = useT();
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
    <div id="party-register" className="card" style={{ boxSizing: 'border-box', maxWidth: '100%', padding: 16 }}>
      <h3 className="section-title" style={{ margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="users" size={18} />
        {t('design_m.party_register')}
      </h3>
      <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>
        {t('parties.register.mask_note')}
      </p>
      {ordered.length === 0 ? (
        <p className="muted" style={{ margin: '0 0 8px' }}>{t('parties.register.empty')}</p>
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
      <button id="party-register-add" type="button" style={buttonStyle} onClick={add}>
        <Icon name="plus" size={16} />
        {t('parties.register.add')}
      </button>
    </div>
  );
};
