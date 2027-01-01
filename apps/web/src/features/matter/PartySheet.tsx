// One party in the side sheet (decision 6.5): name as it should appear in court and the role first, everything else
// behind the fold "Address and other details". Controlled: every change leaves through onPatch and nothing here keeps
// a copy of a name. The aliases are rows of spellings; text is trimmed only when stored, never while it is typed.
import { signsForOffered } from './signsForSetting';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Party, PartyRole } from '@arzi/core/matter';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { Fold } from '../../ui/Fold';
import { SideSheet } from '../../ui/SideSheet';
import { BoxDictation } from '../dictation/BoxDictation';
import { readDraftTools } from '../../app/DraftTools';
import { hasVisibleText } from '@arzi/core/visibleText';
import { definitionFor, printsDeponentSignature } from '@arzi/core/buildDocument';
import { causeSideLabelsFor, hasApplicantSideLabels } from '@arzi/core/causeLabels';
import { sameEnglishLabel } from '@arzi/core/hindiPrint';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { RowPersons } from '@arzi/core/partyRowPersons';
import './parties.css';

// The role's value is what a matter stores and never changes with the language; labelKey is what the option shows.
export const PARTY_ROLES: readonly { value: PartyRole; labelKey: string }[] = [
  { value: 'petitioner', labelKey: 'parties.role.petitioner' },
  { value: 'respondent', labelKey: 'parties.role.respondent' },
  { value: 'proforma_respondent', labelKey: 'parties.role.proforma_respondent' },
  { value: 'deponent', labelKey: 'parties.role.deponent' },
  { value: 'other_person', labelKey: 'parties.role.other_person' },
];

// The particulars a party may carry. All three are optional and print in one place only: the affidavit's opening line
// names the deponent. A party who is not the deponent prints none of them.
const APPLICANT_APPLICATIONS: ReadonlySet<string> = new Set(['misc_application', 'condonation_application',
  'early_hearing_application', 'amendment_application', 'substitution_application']);

// A notice and an appeal title their two sides in their own words, not a writ petition's. The five general
// applications name their two sides Applicant and Opposite party. Only the word shown changes:
// the stored role is the same. The screen follows the word the built paper prints, mapped to a catalogue key so no
// English word reaches a Hindi screen.
const SIDE_KEYS: readonly (readonly [string, string])[] = [
  ['Appellant', 'parties.side.appellant'],
  ['Petitioner', 'parties.role.petitioner'],
  ['Respondent', 'parties.role.respondent'],
  ['Plaintiff', 'parties.side.plaintiff'],
  ['Defendant', 'parties.side.defendant'],
  ['Applicant', 'doctype.side.criminal_application.applicant'],
  ['Opposite party', 'doctype.side.criminal_application.opposite_party'],
  ['Revisionist', 'parties.shown.revisionist'],
  ['Person to be added', 'doctype.side.other_person'],
];
const sideKeyFor = (word: string): string | undefined =>
  SIDE_KEYS.find(([english]) => sameEnglishLabel(word, english))?.[1];

// The side word the paper itself prints for this role, before it is turned into a catalogue key.
const printedSideWord = (definition: DocTypeDefinition,
  role: 'petitioner' | 'respondent' | 'other_person'): string | undefined => {
  // An impleadment application's third side is the proposed party, printed under the definition's own label.
  if (role === 'other_person') return definition.parties.find((side) => side.role === 'other_person')?.label;
  const cause = causeSideLabelsFor(definition);
  if (cause !== undefined) return role === 'petitioner' ? cause.petitioner : cause.respondent;
  // A type with its own cause-title questions (a suit's injunction), a pleading or a notice names its own sides.
  if (definition.causeTitleQuestions !== undefined || definition.family === 'notice'
    || definition.family === 'pleading') {
    return definition.parties.find((side) => side.role === role)?.label;
  }
  return undefined;
};

export const roleLabelKeyFor = (role: PartyRole, paper?: string | DocTypeDefinition,
  newNames?: boolean | { applicationSides?: 'applicant' }): string => {
  const found = paper === undefined ? undefined
    : typeof paper === 'string' ? definitionFor(paper) : paper;
  const definition = found === null ? undefined : found;
  if (definition !== undefined && APPLICANT_APPLICATIONS.has(definition.id)) {
    // A draft saved before this version keeps Petitioner and Respondent in the sheet; a marked draft shows
    // Applicant and Opposite party. When the draft's answer is not known, the old words stay, as its paper prints them.
    const shown = typeof newNames === 'boolean' ? newNames
      : newNames !== undefined ? hasApplicantSideLabels(newNames)
        : false;
    if (role === 'petitioner') return shown ? 'parties.side.applicant' : 'parties.role.petitioner';
    if (role === 'respondent') return shown ? 'parties.side.opposite_party' : 'parties.role.respondent';
  }
  if (definition?.family === 'notice' && role === 'petitioner') return 'parties.shown.sender';
  if (definition?.family === 'notice' && role === 'respondent') return 'parties.shown.addressee';
  if (definition !== undefined && (role === 'petitioner' || role === 'respondent' || role === 'other_person')) {
    const word = printedSideWord(definition, role);
    const key = word === undefined ? undefined : sideKeyFor(word);
    if (key !== undefined) return key;
  }
  if (definition !== undefined && role === 'proforma_respondent') {
    const sides = causeSideLabelsFor(definition);
    if (sides !== undefined && sameEnglishLabel(sides.respondent, 'Defendant')) {
      return 'parties.role.proforma_defendant';
    }
  }
  return PARTY_ROLES.find((entry) => entry.value === role)?.labelKey ?? 'parties.role.other_person';
};

// The five general applications name the two sides an application in a pending case has — the one who files it
// (stored as petitioner, shown as Applicant) and the other side (stored as respondent, shown as Opposite party) —
// and the deponent beside them. The deponent is not a side: the two sides stay the only side choices. The other
// papers keep every role choice.
const APPLICANT_ROLES = PARTY_ROLES.filter((role) =>
  role.value === 'petitioner' || role.value === 'respondent' || role.value === 'deponent');

const PARTICULARS: readonly { field: 'age' | 'parentage' | 'address'; labelKey: string }[] = [
  { field: 'age', labelKey: 'parties.register.age' },
  { field: 'parentage', labelKey: 'parties.register.parentage' },
  { field: 'address', labelKey: 'parties.register.address' },
];

const fieldStyle: CSSProperties = { marginBottom: 8, minWidth: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', fontWeight: 600, marginBottom: 4, overflowWrap: 'anywhere' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: '1rem',
};

const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  minHeight: 44,
  minWidth: 44,
  padding: '6px 10px',
  fontSize: '0.875rem',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
};

const spellingsListStyle: CSSProperties = { listStyle: 'none', margin: '0 0 8px', padding: 0, maxWidth: '100%' };

const spellingRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8, minWidth: 0 };

const spellingFieldStyle: CSSProperties = { flex: '1 1 12rem', minWidth: 0 };

// Blank rows are not spellings; the stored list drops them and trims each spelling.
const cleanSpellings = (rows: readonly string[]): string[] => rows.map((row) => row.trim()).filter((row) => row !== '');

interface SpellingRow { id: string; text: string }

interface SpellingsProps {
  aliases: readonly string[];
  onChange(aliases: string[]): void;
}

const SpellingsEditor = ({ aliases, onChange }: SpellingsProps) => {
  const t = useT();
  const labelId = useId();
  const uid = useId();
  // The rows keep the text exactly as typed, spaces and all, until a row is left or the parent replaces the list
  // from outside. The stored aliases are trimmed from the same rows. Each row has an id of its own, so a button never
  // passes to the next spelling when a row goes away under the finger.
  const [draft, setDraft] = useState<readonly SpellingRow[] | null>(null);
  const nextId = useRef(0);
  const addRef = useRef<HTMLButtonElement>(null);
  const storedKey = aliases.join('\n');
  const base = useRef(storedKey);
  const stored = useMemo<readonly SpellingRow[]>(
    () => (storedKey === '' ? [] : storedKey.split('\n')).map((text, index) => ({ id: `stored-${index}`, text })), [storedKey]);

  useEffect(() => {
    if (storedKey === base.current) return;
    base.current = storedKey;
    if (draft !== null && cleanSpellings(draft.map((row) => row.text)).join('\n') === storedKey) return;
    setDraft(null);
  }, [storedKey, draft]);

  const rows = draft ?? stored;

  const put = (next: readonly SpellingRow[]): void => {
    setDraft(next);
    const cleaned = cleanSpellings(next.map((row) => row.text));
    if (cleaned.join('\n') !== storedKey) onChange(cleaned);
  };

  const changeRow = (id: string, text: string): void => put(rows.map((row) => (row.id === id ? { ...row, text } : row)));

  // A row left blank goes away, but not while the focus only moves to its own Remove button.
  const blurRow = (id: string, toOwnButton: boolean): void => put(rows
    .map((row) => (row.id === id ? { ...row, text: row.text.trim() } : row))
    .filter((row) => row.text !== '' || (toOwnButton && row.id === id)));

  const addRow = (): void => {
    nextId.current += 1;
    setDraft([...rows, { id: `new-${nextId.current}`, text: '' }]);
  };

  // The pressed button goes away with its row, so the focus moves to "Add another spelling" and stays in the sheet.
  const removeRow = (id: string): void => {
    put(rows.filter((row) => row.id !== id));
    addRef.current?.focus();
  };

  return (
    <div style={fieldStyle}>
      <span id={labelId} style={labelStyle}>{t('stagesix_parties.other_spellings')}</span>
      {rows.length === 0 ? null : (
        <ul style={spellingsListStyle}>
          {rows.map((row, index) => (
            <li key={row.id} style={spellingRowStyle}>
              <div style={spellingFieldStyle}>
                <input
                  id={`${uid}-spelling-${index}`}
                  style={controlStyle}
                  type="text"
                  value={row.text}
                  aria-labelledby={labelId}
                  onChange={(event) => changeRow(row.id, event.target.value)}
                  onBlur={(event) => blurRow(row.id, event.currentTarget.closest('li')?.contains(event.relatedTarget) === true)}
                />
              </div>
              <button
                type="button"
                style={buttonStyle}
                aria-label={t('stagesix_parties.remove_spelling')}
                onClick={() => removeRow(row.id)}
              >
                <Icon name="x" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button ref={addRef} type="button" style={buttonStyle} onClick={addRow}>
        <Icon name="plus" size={16} />
        {t('stagesix_parties.add_spelling')}
      </button>
    </div>
  );
};

export interface PartySheetProps {
  /** The paper's type, for the words of its two sides. */
  paper?: string;
  /** True when the open draft carries the side-words answer; false or absent: the old words, as an old draft prints them. */
  newNames?: boolean;
  /** True for a new draft (paperLayout 2). An old draft leaves the details fold closed as before. */
  newDraft?: boolean;
  /** True when the paper prints the deponent's age, parentage and address in its affidavit opening line. */
  printsDeponentParticulars?: boolean;
  open: boolean;
  party: Party | null;
  // False while the party's role is not chosen yet (Party.roleChosen false): the select starts unselected and asks for
  // one, while the typed name is kept (and stays masked) so the advocate is never held up from typing it. Absent, the
  // stored party decides.
  roleChosen?: boolean;
  onPatch(patch: Partial<Party>): void;
  onClose(): void;
  /** The code the masker sends in place of this name ([[PARTY_1]]); shown here only, never in the register row. */
  maskCode?: string;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  /** Moving and removing live in the sheet (final polish); absent, the sheet draws no such buttons. */
  onMove?(by: -1 | 1): void;
  onRemove?(): void;
  /** True only for the party Add just made: then, and only then, opening the sheet puts the focus in the name. An old
   *  party opened with Edit never gets the keyboard, even when its name is still empty. */
  adding?: boolean;
  /** A repair or note named an empty detail: unfold the details if needed and put the keyboard in that box. */
  focusField?: { field: string; nonce: number } | null;
  /** The one-person-or-several question under the name, when the caller says it stands for this party: today's count
   *  (preselected where nothing is stored) and the stored choice for this exact name. Absent, no question stands. */
  rowPersons?: { today: RowPersons; chosen: RowPersons | null } | null;
  onRowPersons?(choice: RowPersons): void;
}

const DETAIL_FIELDS: readonly string[] = ['description', 'aliases', 'spelling', 'age', 'parentage', 'address'];

const maskCodeStyle: CSSProperties = { margin: '0 0 12px', fontSize: '0.875rem', color: 'var(--ink-soft)', overflowWrap: 'anywhere' };

const sheetActionsStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 };

export const PartySheet = ({ paper, newNames, newDraft = false, printsDeponentParticulars = false, open, party, roleChosen,
  onPatch, onClose, maskCode, canMoveUp = false, canMoveDown = false, onMove, onRemove, adding = false,
  focusField = null, rowPersons = null, onRowPersons }: PartySheetProps) => {
  const t = useT();
  const nameVisibleId = useId();
  const nameLabelId = useId();
  const roleId = useId();
  const rowPersonsId = useId();
  const applicantHintId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const cancelRemoveRef = useRef<HTMLButtonElement>(null);
  const confirmRemoveId = useId();
  // Removing asks once: the sheet shows a confirm step with Cancel, and leaves it when another party opens.
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const partyId = party?.id ?? null;
  // Without the prop the stored party decides: an older draft has no flag, so its role reads as chosen.
  const chosen = roleChosen ?? party?.roleChosen !== false;

  // Opening the sheet puts the focus in the name only for a party being added, where the name is the first thing to
  // type. Opening a party to look at it or to change anything else leaves the focus on the sheet's heading, so the
  // keyboard does not rise over the sheet (Astra 13). Being added is said by the caller (adding), never guessed from
  // an empty name: an old party whose name was left empty, opened with Edit, is not being added.
  const addingRef = useRef(false);
  addingRef.current = adding;
  useEffect(() => {
    if (open && partyId !== null && addingRef.current) nameRef.current?.focus();
  }, [open, partyId]);

  useEffect(() => {
    setConfirmingRemove(false);
  }, [open, partyId]);

  // Cancel unmounts the button that holds the focus: the focus goes back to Remove, never to the page body. The question
  // and the actions are keyed apart, so the Cancel button is never quietly reused as Remove and this is said here.
  const removeRef = useRef<HTMLButtonElement>(null);
  const descriptionRef = useRef<HTMLInputElement>(null);
  const backToRemove = useRef(false);
  // The confirm step puts the focus on Cancel, so the safe choice is the one under the finger.
  useEffect(() => {
    if (confirmingRemove) {
      cancelRemoveRef.current?.focus();
    } else if (backToRemove.current) {
      backToRemove.current = false;
      removeRef.current?.focus();
    }
  }, [confirmingRemove]);

  // A named missing detail: the details fold opens for a box inside it, and the keyboard waits until the fold is
  // drawn open. A microtask lets the step's own reveal finish first, so the focus lands in the box, never its heading.
  // The counter affidavit's respondent starts with the details open (the deponent's particulars), unless the
  // advocate closes them; a focus request still opens them again.
  const defaultDetailsOpen = paper === 'counter_affidavit' && party?.role === 'respondent';
  const [detailsOpen, setDetailsOpen] = useState(defaultDetailsOpen);
  const [focusTick, setFocusTick] = useState(0);
  const handledFocus = useRef<number | null>(null);
  const pendingFocus = useRef<string | null>(null);
  // A deponent's three particulars, in a new draft whose paper prints them: while one is blank the details fold opens
  // by itself, with one short line saying the affidavit prints them. Other parties stay folded and an old draft never
  // opens by itself: an old draft's fold stays as the advocate left it, on opening, on changing party and on a role
  // change. The open state and the line are read only when the sheet, its party or its role changes, so typing in
  // the boxes never closes the fold, moves the keyboard or moves the scroll place.
  const deponentNeedsParticulars = party !== null && party.role === 'deponent'
    && PARTICULARS.some(({ field }) => !hasVisibleText(party[field]));
  const detailsStartOpen = newDraft && printsDeponentParticulars && deponentNeedsParticulars;
  const detailsStartOpenRef = useRef(detailsStartOpen);
  detailsStartOpenRef.current = detailsStartOpen;
  const [deponentLineShown, setDeponentLineShown] = useState(false);
  useEffect(() => {
    if (!open) {
      pendingFocus.current = null;
      setDetailsOpen(false);
      setDeponentLineShown(false);
    } else if (partyId !== null) {
      setDetailsOpen(defaultDetailsOpen || detailsStartOpenRef.current);
      setDeponentLineShown(detailsStartOpenRef.current);
    }
  }, [open, partyId, defaultDetailsOpen]);
  const partyRole = party?.role ?? null;
  const lastRole = useRef(partyRole);
  useEffect(() => {
    if (lastRole.current === partyRole) return;
    lastRole.current = partyRole;
    if (!open || partyId === null || !newDraft || !printsDeponentParticulars) return;
    setDetailsOpen(detailsStartOpenRef.current);
    setDeponentLineShown(detailsStartOpenRef.current);
  }, [partyRole, open, partyId, newDraft, printsDeponentParticulars]);
  useEffect(() => {
    if (!open || partyId === null || focusField === null) return;
    if (handledFocus.current === focusField.nonce) return;
    handledFocus.current = focusField.nonce;
    const raw = focusField.field;
    const field = raw === 'party_address' ? 'address' : raw === 'party_unnamed' ? 'name' : raw;
    pendingFocus.current = field;
    if (DETAIL_FIELDS.includes(field)) setDetailsOpen(true);
    setFocusTick((n) => n + 1);
  }, [open, partyId, focusField]);
  useEffect(() => {
    const field = pendingFocus.current;
    if (!open || partyId === null || field === null) return;
    if (DETAIL_FIELDS.includes(field) && !detailsOpen) return;
    queueMicrotask(() => {
      if (pendingFocus.current !== field) return;
      // The role select's id is roleId; the details boxes carry roleId-<field>.
      const targetId = field === 'role' ? roleId : `${roleId}-${field}`;
      const target = field === 'name' ? nameRef.current : globalThis.document.getElementById(targetId);
      if (!(target instanceof HTMLElement) || target.closest('[hidden]') !== null) return;
      pendingFocus.current = null;
      if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'center' });
      target.focus();
    });
  }, [open, partyId, detailsOpen, focusTick, roleId]);

  if (party === null) return null;
  const applicantPaper = paper !== undefined && APPLICANT_APPLICATIONS.has(paper);
  const paperDefinition = paper === undefined ? undefined : definitionFor(paper);
  const signaturePaper = paperDefinition !== undefined && paperDefinition !== null
    && printsDeponentSignature(paperDefinition);
  // A counter affidavit's cause title prints only its petitioner and respondent: the respondent who swears it is
  // recorded as Respondent and named as the deponent in the case details.
  // The particulars belong to the deponent. A paper that offers no deponent role of its own takes the sole applicant
  // side party as its deponent, so that party's particulars sit on the first screen, above the fold.
  const paperSwearsAffidavit = paperDefinition?.sections.some((section) => section.sworn) === true;
  const paperHasDeponentRole = paperDefinition?.parties.some((side) => side.role === 'deponent') === true;
  const particularsOutside = party.role === 'deponent'
    || (paperDefinition?.causeTitleQuestions !== undefined && paperSwearsAffidavit && !paperHasDeponentRole
      && party.role === 'petitioner')
    || (paperDefinition?.id === 'other_party_application' && paperSwearsAffidavit && !paperHasDeponentRole
      && party.role === 'other_person');
  const shownRoles = applicantPaper ? APPLICANT_ROLES
    : paper === 'counter_affidavit' ? PARTY_ROLES.filter((role) => role.value === 'petitioner' || role.value === 'respondent')
      : PARTY_ROLES;
  // An older draft can hold a role the paper does not offer (proforma respondent, other person on the five
  // applications). That role is never shown as the first side: the select asks for a role and the stored role stays
  // as it is until the advocate picks one. A stored deponent on an application is offered and stays chosen.
  const roleOffered = shownRoles.some((role) => role.value === party.role);
  const needsRoleChoice = !chosen || !roleOffered;
  const title = party.name.trim() !== '' ? party.name : t('stagesix_parties.new_party');
  // The vakalatnama is named only while the paper is offered, by the new papers switch or by the paper lists.
  const particularsHintKey = readDraftTools().includes('vakalatnama')
    ? 'parties.register.particulars_hint_new_papers' : 'parties.register.particulars_hint';
  const descriptionLabel = t('parties.register.description');
  const descriptionBoxLabel = party.name.trim() === '' ? descriptionLabel : `${party.name}: ${descriptionLabel}`;
  const particularsFields = (
    <>
      {PARTICULARS.map(({ field, labelKey }) => (
        <div style={fieldStyle} key={field}>
          <label style={labelStyle} htmlFor={`${roleId}-${field}`}>
            {t(labelKey)}
          </label>
          <input
            id={`${roleId}-${field}`}
            style={controlStyle}
            type="text"
            value={party[field] ?? ''}
            aria-describedby={`${roleId}-particulars-hint`}
            onChange={(event) => onPatch({ [field]: event.target.value } as Partial<Party>)}
          />
        </div>
      ))}
    </>
  );

  return (
    <SideSheet open={open} title={title} onClose={onClose} width={480} closeLabel={t('stagesix_parties.close')}>
      <div className="party-sheet">
        {maskCode === undefined ? null : (
          <p className="party-sheet__mask" style={maskCodeStyle}>
            {t('polish_entry.mask_code', { code: maskCode })}
          </p>
        )}
        <div style={fieldStyle}>
          {/* The visible words are the long ones; the accessible name stays "Name" for the fixture and old tests. */}
          <span id={nameVisibleId} style={labelStyle}>{t('stagesix_parties.name_in_court')}</span>
          <span id={nameLabelId} className="visually-hidden">{t('parties.register.name')}</span>
          <input
            id={`${nameLabelId}-input`}
            ref={nameRef}
            style={controlStyle}
            type="text"
            value={party.name}
            aria-labelledby={nameLabelId}
            aria-describedby={nameVisibleId}
            onChange={(event) => onPatch({ name: event.target.value })}
          />
        </div>

        {rowPersons === null || onRowPersons === undefined ? null : (
          <div style={fieldStyle} role="radiogroup" aria-labelledby={rowPersonsId}>
            <span id={rowPersonsId} style={labelStyle}>{t('parties.register.row_persons_question')}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              {(['one', 'several'] as const).map((value) => (
                <label key={value} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="radio"
                    name={`${roleId}-row-persons`}
                    value={value}
                    checked={(rowPersons.chosen ?? rowPersons.today) === value}
                    onChange={() => onRowPersons(value)}
                  />
                  {t(`parties.register.row_persons_${value}`)}
                </label>
              ))}
            </div>
          </div>
        )}

        <div style={fieldStyle}>
          <label style={labelStyle} htmlFor={roleId}>
            {t('stagesix_parties.choose_role')}
          </label>
          <select
            id={roleId}
            style={controlStyle}
            value={needsRoleChoice ? '' : party.role}
            aria-required={needsRoleChoice ? true : undefined}
            aria-describedby={applicantPaper ? applicantHintId : undefined}
            onChange={(event) => onPatch({ role: event.target.value as PartyRole })}
          >
            {needsRoleChoice ? (
              <option value="" disabled>{t('design_ff.choose_role_prompt')}</option>
            ) : null}
            {shownRoles.map((role) => (
              <option key={role.value} value={role.value}>
                {t(roleLabelKeyFor(role.value, paper, newNames))}
              </option>
            ))}
          </select>
          {applicantPaper ? (
            <span id={applicantHintId} className="muted" style={{ ...labelStyle, marginTop: 4 }}>
              {t('parties.application_side_hint')}
            </span>
          ) : null}
        </div>

        {particularsOutside ? (
          <div style={fieldStyle}>
            <span className="muted" style={labelStyle} id={`${roleId}-particulars-hint`}>
              {t(particularsHintKey)}
            </span>
            {particularsFields}
          </div>
        ) : (
          <span className="muted" style={{ ...labelStyle, display: 'block', marginBottom: 8 }} id={`${roleId}-particulars-hint`}>
            {t(particularsHintKey)}
          </span>
        )}

        <Fold title={t('stagesix_parties.address_details')} level={3} open={detailsOpen} onToggle={setDetailsOpen}
          summary={deponentLineShown && !detailsOpen ? t('stagesix_parties.deponent_prints_particulars') : undefined}>
          <div style={fieldStyle}>
            <label style={labelStyle} htmlFor={`${roleId}-description`}>
              {descriptionLabel}
            </label>
            <input
              id={`${roleId}-description`}
              ref={descriptionRef}
              style={controlStyle}
              type="text"
              value={party.description}
              onChange={(event) => onPatch({ description: event.target.value })}
            />
            <BoxDictation
              boxRef={descriptionRef}
              value={party.description}
              onChange={(next) => onPatch({ description: next })}
              boxKey={`party:${party.id}:description`}
              label={descriptionBoxLabel}
              tab="brief"
            />
          </div>

          <SpellingsEditor aliases={party.aliases} onChange={(aliases) => onPatch({ aliases })} />

          {particularsOutside ? null : particularsFields}
          {/* Signs as is offered only on a deponent of a paper whose layout prints a deponent signature (an affidavit
              or a sworn verification): the built paper reads the capacity only from the deponent's own fields, and an
              appeal or a notice has no such line. On any other role or paper the control is not shown and a stored
              value is left untouched. */}
          {party.role === 'deponent' && signaturePaper ? (
            <>
              <div style={fieldStyle}>
                <label style={labelStyle} htmlFor={`${roleId}-signing-as`}>
                  {t('parties.register.signing_as')}
                </label>
                <select
                  id={`${roleId}-signing-as`}
                  style={controlStyle}
                  value={party.signingAs ?? ''}
                  aria-describedby={`${roleId}-signing-hint`}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === '') onPatch({ signingAs: undefined, signingFor: undefined });
                    else onPatch({ signingAs: value as NonNullable<Party['signingAs']> });
                  }}
                >
                  <option value="">{t('parties.register.signing_as_none')}</option>
                  {signsForOffered() || party.signingAs === 'guardian'
                    ? <option value="guardian">{t('parties.register.signing_as_guardian')}</option> : null}
                  {signsForOffered() || party.signingAs === 'next_friend'
                    ? <option value="next_friend">{t('parties.register.signing_as_next_friend')}</option> : null}
                  <option value="attorney">{t('parties.register.signing_as_attorney')}</option>
                </select>
                <span className="muted" style={labelStyle} id={`${roleId}-signing-hint`}>
                  {t('parties.register.signing_hint')}
                </span>
              </div>
              {party.signingAs === 'guardian' || party.signingAs === 'next_friend' ? (
                <div style={fieldStyle}>
                  <label style={labelStyle} htmlFor={`${roleId}-signing-for`}>
                    {t('parties.register.signing_for')}
                  </label>
                  <input
                    id={`${roleId}-signing-for`}
                    style={controlStyle}
                    type="text"
                    value={party.signingFor ?? ''}
                    onChange={(event) => onPatch({ signingFor: event.target.value })}
                  />
                </div>
              ) : null}
            </>
          ) : null}
        </Fold>

        {confirmingRemove && onRemove !== undefined ? (
          <div key="confirm" className="party-sheet__confirm" role="group" aria-label={t('polish_entry.remove_party_confirm')}
            style={sheetActionsStyle}>
            <p id={confirmRemoveId} style={{ margin: 0, flexBasis: '100%' }}>
              {t('polish_entry.remove_party_confirm')}
            </p>
            <button type="button" style={buttonStyle} ref={cancelRemoveRef}
              onClick={() => { backToRemove.current = true; setConfirmingRemove(false); }}>
              {t('polish_due_drafts.form.cancel')}
            </button>
            <button type="button" style={buttonStyle} aria-describedby={confirmRemoveId}
              onClick={() => { setConfirmingRemove(false); onRemove(); }}>
              <Icon name="trash-2" size={16} />
              {t('parties.register.remove')}
            </button>
          </div>
        ) : onMove === undefined && onRemove === undefined ? null : (
          <div key="actions" className="party-sheet__actions" role="group" aria-label={t('polish_entry.order_in_list')}
            style={sheetActionsStyle}>
            {onMove === undefined ? null : (
              <>
                <button type="button" style={buttonStyle} disabled={!canMoveUp} onClick={() => onMove(-1)}>
                  <Icon name="arrow-up" size={16} />
                  {t('parties.register.move_up')}
                </button>
                <button type="button" style={buttonStyle} disabled={!canMoveDown} onClick={() => onMove(1)}>
                  <Icon name="arrow-down" size={16} />
                  {t('parties.register.move_down')}
                </button>
              </>
            )}
            {onRemove === undefined ? null : (
              // On a phone Remove drops to its own line under Move up and Move down (item 12); on a laptop it stands
              // in the same row as before. flexBasis is read from --party-remove-basis, set for phones only.
              <button type="button" style={{ ...buttonStyle, flexBasis: 'var(--party-remove-basis, auto)' }} ref={removeRef}
                onClick={() => { setConfirmingRemove(true); }}>
                <Icon name="trash-2" size={16} />
                {t('parties.register.remove')}
              </button>
            )}
          </div>
        )}
      </div>
    </SideSheet>
  );
};
