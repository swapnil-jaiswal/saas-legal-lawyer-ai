// The party register: one row per party (role line, then the name beside the brass "Masked" chip and Edit at right).
// Edit opens the party in a side sheet for that party alone; moving and removing live in that sheet, and so does the
// mask code (final polish). Controlled: every change leaves through onChange and nothing
// here keeps a copy of a name. Every party's name and aliases are always masked ([[PARTY_<n>]], n = 1.. over all
// parties by order), so the row shows the label code gives it and there is no control to turn that off.
import { useEffect, useRef, useState, useId } from 'react';
import type { CSSProperties } from 'react';
import type { Party, PartyRole } from '@arzi/core/matter';
import { definitionFor } from '@arzi/core/buildDocument';
import type { PartyRegisterProps } from '../../contract';
import { byRegisterOrder } from '@arzi/core/printedTexts';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { PartySheet, roleLabelKeyFor } from './PartySheet';
import { applicationSidesOfParty } from '@arzi/core/causeLabels';
import type { PartyRowPersonsQuestion, RowPersons } from '@arzi/core/partyRowPersons';
import { roleChoicesFor } from './roleAsk';
import './parties.css';

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  gap: 2,
  maxWidth: '100%',
  minHeight: 64,
  marginBottom: 0,
  padding: '8px 0',
  borderTop: '1px solid var(--line)',
};

const roleStyle: CSSProperties = { minWidth: 0, overflowWrap: 'anywhere' };

const rowMainStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  minWidth: 0,
  maxWidth: '100%',
  overflowWrap: 'anywhere',
};

// The name and its chip share the row's free width; the name gives way (wrapping between its words) so the chip and
// Edit keep their place on the same line at 375 px. The pair is never narrower than the name's longest word and the
// chip: when those do not fit beside Edit (Hindi on a 360 px phone), Edit moves to the next line, and only a word wider
// than the whole row is cut. Its basis is in em, so large text (200%) moves Edit down in the same way.
const namesStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  flex: '1 1 9em',
  maxWidth: '100%',
  overflowWrap: 'break-word',
};

const nameStyle: CSSProperties = { fontWeight: 600, minWidth: 0, overflowWrap: 'break-word', flex: '0 1 auto' };

// The masking chip: the crossed-eye icon of the send sheet and the word, in the brass of the mask tokens.
const maskStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  flex: '0 0 auto',
  fontSize: 'var(--small-text, 13px)',
  lineHeight: 1.4,
  color: 'var(--brass)',
  background: 'var(--card)',
  border: '1px solid var(--brass)',
  borderRadius: 4,
  padding: '0 6px',
  whiteSpace: 'nowrap',
};

const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  minHeight: 44,
  padding: '6px 10px',
  fontSize: '0.875rem',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
};

const editStyle: CSSProperties = { ...buttonStyle, flex: '0 0 auto', marginInlineStart: 'auto' };

// Names a reading found in the text: one line per name with its role buttons right under it, one tap per role.
const foundNamesStyle: CSSProperties = { margin: '0 0 12px', padding: 0, border: 'none', minWidth: 0 };
const foundLegendStyle: CSSProperties = { display: 'block', fontSize: '0.9375rem', fontWeight: 600, marginBottom: 4, padding: 0 };
const foundRowStyle: CSSProperties = { marginBottom: 8, minWidth: 0 };
const foundNameStyle: CSSProperties = { display: 'block', fontWeight: 600, marginBottom: 4, overflowWrap: 'anywhere' };

let sequence = 0;

// Ids for parties the advocate adds here. The workspace keeps whatever id arrives, so it only has to be unique.
const newPartyId = (): string => {
  sequence += 1;
  return `party-${Date.now().toString(36)}-${sequence.toString(36)}`;
};

// Display order is the register order the paper and the checks use (by order, then by id), so "Party register, row n"
// names the same party the advocate sees in row n.
const byOrder = (parties: readonly Party[]): Party[] => [...parties].sort(byRegisterOrder);

const renumbered = (parties: readonly Party[]): Party[] => parties.map((party, index) => ({ ...party, order: index + 1 }));

// The token the masker gives this party: n counts all parties by order, aliases share it (masking.ts).
const maskLabel = (position: number): string => `[[PARTY_${position + 1}]]`;

interface PartyRowProps {
  party: Party;
  // The role word with its number ("Petitioner 1"), or null while a new party still waits for its role.
  roleText: string | null;
  editRef(button: HTMLButtonElement | null): void;
  onEdit(): void;
}

const PartyRow = ({ party, roleText, editRef, onEdit }: PartyRowProps) => {
  const t = useT();
  const rowId = useId();
  const unchosen = roleText === null;
  return (
    <li className="party-row" data-role-chosen={unchosen ? 'false' : 'true'} style={cardStyle}>
      <span id={`${rowId}-role`} className={unchosen ? 'party-row__role party-row__role--pending' : 'party-row__role'} style={roleStyle}>
        {roleText ?? t('design_ff.role_not_chosen')}
      </span>
      <div className="party-row__main" style={rowMainStyle}>
        <div className="party-row__names" style={namesStyle}>
          <span id={`${rowId}-name`} className="party-row__name" style={nameStyle}>{party.name}</span>
          {/* Every party is masked; the row says so in a brass chip and the sheet shows the code. */}
          <span className="party-row__masked" style={maskStyle}>
            <Icon name="eye-off" size={14} />
            {t('design_p.masked')}
          </span>
        </div>
        <button id={`party-edit-${party.id}`} type="button" ref={editRef} style={editStyle} onClick={onEdit}
          aria-describedby={party.name.trim() === '' ? `${rowId}-role` : `${rowId}-role ${rowId}-name`}>
          <Icon name="pencil" size={16} />
          {t('stagesix_parties.edit')}
        </button>
      </div>
    </li>
  );
};

interface OpenPartyDetail {
  partyId: string;
  field: string;
  nonce: number;
}

export const PartyRegister = ({ parties, onChange, onSheetClose, paper, applicationSides, openDetail = null,
  addRoleRequest, suggestedNames, foundText, onAddNameRole, newDraft = false, printsDeponentParticulars = false,
  rowPersonsQuestion = null, onRowPersons }:
  PartyRegisterProps & { paper?: string; applicationSides?: boolean; openDetail?: OpenPartyDetail | null;
  /** True for a new draft (paperLayout 2), where a deponent's blank particulars stop the download. */
  newDraft?: boolean;
  /** True when the paper prints the deponent's age, parentage and address in its affidavit opening line. */
  printsDeponentParticulars?: boolean;
  /** The one-person-or-several question for the one petitioner row, when it stands: shown under that party's name. */
  rowPersonsQuestion?: PartyRowPersonsQuestion | null;
  onRowPersons?(name: string, choice: RowPersons): void;
  /** A role chosen from the download checks: adds a party with that role chosen, or re-roles the named Other person. */
  addRoleRequest?: { role: PartyRole; name?: string; nonce: number };
  /** Names a reading found in the text that the register does not hold yet: each with its role buttons, one tap each. */
  suggestedNames?: readonly string[];
  /** The text the names were read from, for the role the facts suggest first. */
  foundText?: string;
  onAddNameRole?(name: string, role: PartyRole): void }) => {
  const t = useT();
  const ordered = byOrder(parties);
  const found = suggestedNames ?? [];
  const definition = paper === undefined ? null : definitionFor(paper);
  // The open draft's side-word setting rides on its parties; a register rendered on its own shows the current words.
  const newNames = applicationSides ?? applicationSidesOfParty(ordered[0]) ?? true;
  const [editingId, setEditingId] = useState<string | null>(null);
  // The party Add just made, while its sheet is open: only that sheet puts the focus in the name.
  const [addingId, setAddingId] = useState<string | null>(null);
  const editRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const returnFocusId = useRef<string | null>(null);
  const focusAdd = useRef(false);
  // The party the check's role button added with its role already chosen: it is new, so closing it blank drops it.
  const checkAddId = useRef<string | null>(null);

  // Closing the sheet returns the focus to the Edit button that opened it.
  useEffect(() => {
    if (editingId !== null) return;
    if (focusAdd.current) {
      // A party removed from its sheet has no Edit button left: the focus goes to Add party.
      focusAdd.current = false;
      document.getElementById('party-register-add')?.focus();
      return;
    }
    if (returnFocusId.current === null) return;
    const button = editRefs.current[returnFocusId.current];
    returnFocusId.current = null;
    button?.focus();
  }, [editingId]);

  // Told when the sheet closes, and when the register leaves the page with it open.
  const sheetOpen = editingId !== null;
  const sheetClosed = useRef(onSheetClose);
  sheetClosed.current = onSheetClose;
  useEffect(() => (sheetOpen ? () => sheetClosed.current?.() : undefined), [sheetOpen]);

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
    if (addingId === id) setAddingId(null);
  };

  // A party that Add just made and that holds nothing typed yet. One made with its role already chosen by the
  // check is new too: nothing typed in it drops it on close like the ordinary Add party row.
  const blankNew = (party: Party): boolean => party.id === addingId
    && (party.roleChosen === false || party.id === checkAddId.current)
    && [party.name, party.description, party.age ?? '', party.parentage ?? '', party.address ?? '', party.signingFor ?? '', ...party.aliases]
      .every((text) => text.trim() === '');

  const openEdit = (id: string) => {
    // On a laptop another row can be opened while the new one is still blank: the blank one goes, as on Close.
    if (ordered.some((party) => party.id !== id && blankNew(party))) {
      emit(ordered.filter((party) => party.id === id || !blankNew(party)));
      if (checkAddId.current !== null && checkAddId.current !== id && ordered.some((p) => p.id === checkAddId.current && blankNew(p))) {
      checkAddId.current = null;
      }
    }
    returnFocusId.current = null;
    if (id !== addingId) setAddingId(null);
    setEditingId(id);
  };

  const closeEdit = () => {
    // Cancel on a new party leaves no row only while every field is still blank: closing the sheet of the party Add
    // just made drops that row when nothing was typed in it, so no empty row is stored. A row that holds a name, an
    // alias, an address or any other typed word stays for the advocate to finish. A party already in the register of
    // an earlier draft stays even when its name was cleared, and can be edited or removed from the register.
    const edited = editingId === null ? null : ordered.find((party) => party.id === editingId) ?? null;
    if (editingId !== null && editingId === addingId && (edited === null || blankNew(edited))) {
      if (edited !== null) emit(ordered.filter((party) => party.id !== editingId));
      checkAddId.current = null;
      returnFocusId.current = null;
      focusAdd.current = true;
      setAddingId(null);
      setEditingId(null);
      return;
    }
    returnFocusId.current = editingId;
    setAddingId(null);
    setEditingId(null);
  };

  const add = () => {
    // Add pressed again on a laptop, where the sheet leaves the page free: the blank row it made before is replaced.
    const kept = ordered.filter((party) => !blankNew(party));
    const id = newPartyId();
    checkAddId.current = null;
    // A core Party needs a role value, so the stored role starts on the old default (Other person) as a placeholder;
    // roleChosen: false is stored with it, so the sheet asks for a role, the row does not count as one of that role
    // and the mark survives a reload until the advocate chooses.
    const added: Party = { id, role: 'other_person', order: kept.length + 1, name: '', aliases: [], description: '',
      roleChosen: false };
    emit([...kept, added]);
    returnFocusId.current = null;
    setAddingId(id);
    setEditingId(id);
  };

  // A repair or note that names a party's empty detail opens that party's sheet with its details unfolded and the
  // keyboard in the box named. The nonce remembers the request already carried out.
  const handledDetail = useRef<number | null>(null);
  useEffect(() => {
    if (openDetail === null || handledDetail.current === openDetail.nonce) return;
    if (!ordered.some((party) => party.id === openDetail.partyId)) return;
    handledDetail.current = openDetail.nonce;
    openEdit(openDetail.partyId);
    // openEdit is rebuilt every render; the nonce above is the request's own identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openDetail, ordered]);

  // A role chosen on the download checks opens here: the named Other person takes that role, or a new party opens
  // with the role already chosen (never silently: the advocate pressed the role button on the check).
  useEffect(() => {
    if (addRoleRequest === undefined || addRoleRequest.nonce === 0) return;
    if (addRoleRequest.name !== undefined) {
      const other = ordered.find((party) => party.role === 'other_person' && party.name.trim() === addRoleRequest.name);
      if (other !== undefined) {
        patch(other.id, { role: addRoleRequest.role });
        returnFocusId.current = other.id;
        setAddingId(null);
        setEditingId(other.id);
      }
      return;
    }
    const kept = ordered.filter((party) => !blankNew(party));
    const id = newPartyId();
    checkAddId.current = id;
    const added: Party = { id, role: addRoleRequest.role, order: kept.length + 1, name: '', aliases: [], description: '' };
    emit([...kept, added]);
    returnFocusId.current = null;
    setAddingId(id);
    setEditingId(id);
    // The request's nonce is its only trigger; the register's own state is read fresh inside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addRoleRequest?.nonce]);

  // A row still waiting for its role is not counted as a party of the placeholder role.
  const roleCounts = new Map<PartyRole, number>();
  const rows = ordered.map((party, index) => {
    if (party.roleChosen === false) {
      return { party, position: index, roleText: null as string | null };
    }
    const ordinal = (roleCounts.get(party.role) ?? 0) + 1;
    roleCounts.set(party.role, ordinal);
    return { party, position: index, roleText: `${t(roleLabelKeyFor(party.role, paper, newNames))} ${ordinal}` };
  });

  const editingIndex = ordered.findIndex((party) => party.id === editingId);
  const editing = editingIndex < 0 ? null : ordered[editingIndex] ?? null;
  const editingRoleChosen = editing === null ? true : editing.roleChosen !== false;

  return (
    <div id="party-register" className="card party-register" style={{ boxSizing: 'border-box', maxWidth: '100%', padding: 16 }}>
      <h3 className="section-title" style={{ margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="users" size={18} />
        {t('design_m.party_register')}
      </h3>
      <p className="muted" style={{ margin: '0 0 8px', fontSize: 'var(--small-text, 13px)' }}>
        {t('parties.register.mask_note')}
      </p>
      {found.length === 0 ? null : (
        <fieldset style={foundNamesStyle}>
          <legend style={foundLegendStyle}>{t('facts.names_found')}</legend>
          {found.map((name, nameIndex) => {
            const { choices } = roleChoicesFor(name, foundText ?? '', definition,
              (role) => roleLabelKeyFor(role, definition ?? paper, newNames));
            return (
              <div key={name} style={foundRowStyle}>
                <span style={foundNameStyle}>{name}</span>
                <div role="group" aria-label={t('parties.ask.name_role', { name })}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {choices.map((choice) => (
                    <button key={choice.role} type="button" className="btn-quiet" style={buttonStyle}
                      id={`party-role-${nameIndex}-${choice.role}`} data-party-role={choice.role}
                      onClick={() => onAddNameRole?.(name, choice.role)}>
                      {t(choice.labelKey)}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </fieldset>
      )}
      {ordered.length === 0 ? (
        <p className="muted" style={{ margin: '0 0 8px' }}>{t('parties.register.empty')}</p>
      ) : (
        <ul style={listStyle}>
          {rows.map(({ party, roleText }) => (
            <PartyRow
              key={party.id}
              party={party}
              roleText={roleText}
              editRef={(button) => { editRefs.current[party.id] = button; }}
              onEdit={() => openEdit(party.id)}
            />
          ))}
        </ul>
      )}
      <button id="party-register-add" type="button" style={buttonStyle} onClick={add}>
        <Icon name="plus" size={16} />
        {found.length === 0 ? t('parties.register.add') : t('parties.register.add_another')}
      </button>
      <PartySheet
        paper={paper}
        newNames={newNames}
        newDraft={newDraft}
        printsDeponentParticulars={printsDeponentParticulars}
        rowPersons={editing !== null && rowPersonsQuestion !== null && rowPersonsQuestion.partyId === editing.id
          ? { today: rowPersonsQuestion.today, chosen: rowPersonsQuestion.chosen } : null}
        onRowPersons={(choice) => {
          if (rowPersonsQuestion !== null) onRowPersons?.(rowPersonsQuestion.name, choice);
        }}
        open={editing !== null}
        party={editing}
        focusField={openDetail !== null && editing !== null && openDetail.partyId === editing.id
          ? { field: openDetail.field, nonce: openDetail.nonce } : null}
        roleChosen={editingRoleChosen}
        adding={editing !== null && editing.id === addingId}
        onPatch={(change) => {
          if (editing !== null) patch(editing.id, change);
        }}
        onClose={closeEdit}
        maskCode={editing === null ? undefined : maskLabel(editingIndex)}
        canMoveUp={editingIndex > 0}
        canMoveDown={editingIndex >= 0 && editingIndex < ordered.length - 1}
        onMove={(by) => move(editingIndex, by)}
        onRemove={() => {
          if (editing === null) return;
          // The sheet closes with the party; the focus goes to Add party, since the row's Edit is gone.
          returnFocusId.current = null;
          focusAdd.current = true;
          remove(editing.id);
        }}
      />
    </div>
  );
};
