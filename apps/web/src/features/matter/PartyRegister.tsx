// The party register: one row per party ("Petitioner 1 · name · Edit") with the mask label as a small badge. Edit
// opens the party in a side sheet for that party alone. Controlled: every change leaves through onChange and nothing
// here keeps a copy of a name. Every party's name and aliases are always masked ([[PARTY_<n>]], n = 1.. over all
// parties by order), so the row shows the label code gives it and there is no control to turn that off.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Party, PartyRole } from '@arzi/core/matter';
import type { PartyRegisterProps } from '../../contract';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { PARTY_ROLES, PartySheet } from './PartySheet';
import './parties.css';

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 0,
  padding: '12px 0',
  borderTop: '1px solid var(--line)',
};

const rowMainStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  minWidth: 0,
  maxWidth: '100%',
  overflowWrap: 'anywhere',
};

const nameStyle: CSSProperties = { fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' };

const maskStyle: CSSProperties = { overflowWrap: 'anywhere' };

const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  minHeight: 44,
  padding: '6px 10px',
  fontSize: 14,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
};

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 };

let sequence = 0;

// Ids for parties the advocate adds here. The workspace keeps whatever id arrives, so it only has to be unique.
const newPartyId = (): string => {
  sequence += 1;
  return `party-${Date.now().toString(36)}-${sequence.toString(36)}`;
};

// Display order is the register order, so a move changes `order` alone and never role, id or name.
const byOrder = (parties: readonly Party[]): Party[] => [...parties].sort((a, b) => a.order - b.order);

const renumbered = (parties: readonly Party[]): Party[] => parties.map((party, index) => ({ ...party, order: index + 1 }));

// The token the masker gives this party: n counts all parties by order, aliases share it (masking.ts).
const maskLabel = (position: number): string => `[[PARTY_${position + 1}]]`;

const roleLabelKey = (role: PartyRole): string =>
  PARTY_ROLES.find((entry) => entry.value === role)?.labelKey ?? 'parties.role.other_person';

interface PartyRowProps {
  party: Party;
  position: number;
  // The role word with its number ("Petitioner 1"), or null while a new party still waits for its role.
  roleText: string | null;
  canMoveUp: boolean;
  canMoveDown: boolean;
  editRef(button: HTMLButtonElement | null): void;
  onEdit(): void;
  onMove(by: -1 | 1): void;
  onRemove(): void;
}

const PartyRow = ({ party, position, roleText, canMoveUp, canMoveDown, editRef, onEdit, onMove, onRemove }: PartyRowProps) => {
  const t = useT();
  const unchosen = roleText === null;
  return (
    <li className="party-row" data-role-chosen={unchosen ? 'false' : 'true'} style={cardStyle}>
      <div className="party-row__main" style={rowMainStyle}>
        <span className={unchosen ? 'party-row__role party-row__role--pending' : 'party-row__role'}>
          {roleText ?? t('design_ff.role_not_chosen')}
        </span>
        <span aria-hidden="true">·</span>
        <span className="party-row__name" style={nameStyle}>{party.name}</span>
        <span aria-hidden="true">·</span>
        <button type="button" ref={editRef} style={buttonStyle} onClick={onEdit}>
          <Icon name="pencil" size={16} />
          {t('stagesix_parties.edit')}
        </button>
        <span className="badge mask-token" style={maskStyle}>{maskLabel(position)}</span>
      </div>

      <div className="party-row__actions" style={buttonRowStyle}>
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const editRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const returnFocusId = useRef<string | null>(null);

  // Closing the sheet returns the focus to the Edit button that opened it.
  useEffect(() => {
    if (editingId !== null || returnFocusId.current === null) return;
    const button = editRefs.current[returnFocusId.current];
    returnFocusId.current = null;
    button?.focus();
  }, [editingId]);

  const emit = (next: readonly Party[]) => onChange(renumbered(next));

  // The unchosen flag lives on the stored party (matter.ts roleChosen), so it survives a reload and a draft switch.
  // Choosing a role clears the flag and leaves the party exactly as a party whose role was always chosen.
  const patch = (id: string, change: Partial<Party>) => {
    emit(ordered.map((party) => {
      if (party.id !== id) return party;
      const next: Party = { ...party, ...change };
      if (change.role !== undefined && next.roleChosen === false) delete next.roleChosen;
      return next;
    }));
  };

  const move = (index: number, by: -1 | 1) => {
    const next = [...ordered];
    const from = next[index];
    const to = next[index + by];
    if (!from || !to) return;
    next[index] = to;
    next[index + by] = from;
    emit(next);
  };

  const remove = (id: string) => {
    emit(ordered.filter((party) => party.id !== id));
    if (editingId === id) setEditingId(null);
  };

  const openEdit = (id: string) => {
    returnFocusId.current = null;
    setEditingId(id);
  };

  const closeEdit = () => {
    returnFocusId.current = editingId;
    setEditingId(null);
  };

  const add = () => {
    const id = newPartyId();
    // A core Party needs a role value, so the stored role starts on the old default (Other person) as a placeholder;
    // roleChosen: false is stored with it, so the sheet asks for a role, the row does not count as one of that role
    // and the mark survives a reload until the advocate chooses.
    const added: Party = { id, role: 'other_person', order: ordered.length + 1, name: '', aliases: [], description: '',
      roleChosen: false };
    emit([...ordered, added]);
    returnFocusId.current = null;
    setEditingId(id);
  };

  // A row still waiting for its role is not counted as a party of the placeholder role.
  const roleCounts = new Map<PartyRole, number>();
  const rows = ordered.map((party, index) => {
    if (party.roleChosen === false) {
      return { party, position: index, roleText: null as string | null };
    }
    const ordinal = (roleCounts.get(party.role) ?? 0) + 1;
    roleCounts.set(party.role, ordinal);
    return { party, position: index, roleText: `${t(roleLabelKey(party.role))} ${ordinal}` };
  });

  const editing = ordered.find((party) => party.id === editingId) ?? null;
  const editingRoleChosen = editing === null ? true : editing.roleChosen !== false;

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
          {rows.map(({ party, position, roleText }) => (
            <PartyRow
              key={party.id}
              party={party}
              position={position}
              roleText={roleText}
              canMoveUp={position > 0}
              canMoveDown={position < ordered.length - 1}
              editRef={(button) => { editRefs.current[party.id] = button; }}
              onEdit={() => openEdit(party.id)}
              onMove={(by) => move(position, by)}
              onRemove={() => remove(party.id)}
            />
          ))}
        </ul>
      )}
      <button id="party-register-add" type="button" style={buttonStyle} onClick={add}>
        <Icon name="plus" size={16} />
        {t('parties.register.add')}
      </button>
      <PartySheet
        open={editing !== null}
        party={editing}
        roleChosen={editingRoleChosen}
        onPatch={(change) => {
          if (editing !== null) patch(editing.id, change);
        }}
        onClose={closeEdit}
      />
    </div>
  );
};
