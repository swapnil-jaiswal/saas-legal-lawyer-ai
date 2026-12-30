// The annexure list editor. Controlled: every change leaves through onChange. A label is never typed here; every
// label comes from the template through the one rule in @arzi/core/annexures, so no court format is written in this
// file and the workspace and this list never number an annexure differently.
import { isIsoDate } from '@arzi/core/drafts';
import { LAST_DATE } from '../shared/lastDate';
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Annexure, MatterBodyV1 } from '@arzi/core/matter';
import { formatNumber } from '@arzi/core/numbering';
import { annexureLabelMaker, labelIdentity, numberAnnexures, renumberInOrder } from '@arzi/core/annexures';
import type { AnnexureReference } from '@arzi/core/annexures';
import type { AnnexureListProps } from '../../contract';
import type { T } from '../../contractNext';
import { MAIN_PART_KEY } from '@arzi/core/pdfJoinFormat';
import { requiresImpugnedAnnexure } from '@arzi/core/indexPlan';
import {
  applicationIdsFor, defaultApplicationFor, mainPartIsPetition, withAnnexureApplication,
} from '@arzi/core/filingApplications';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';
import { BoxDictation } from '../dictation/BoxDictation';
import { DocSuggestions } from '../doctype/DocSuggestions';

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 0,
  padding: '12px 0',
  borderTop: '1px solid var(--line)',
};

const fieldStyle: CSSProperties = { marginBottom: 8, minWidth: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', fontWeight: 600, marginBottom: 4, overflowWrap: 'anywhere' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
};

const annexureLabelStyle: CSSProperties = { display: 'block', fontWeight: 600, overflowWrap: 'anywhere' };

const checkRowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 };

const buttonStyle: CSSProperties = { minHeight: 44, padding: '6px 10px', fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6 };

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8 };

const noteStyle: CSSProperties = { margin: '8px 0', fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' };

const placeListStyle: CSSProperties = { margin: '4px 0 8px', paddingLeft: 20, overflowWrap: 'anywhere' };

// Whether the keyboard pressed the button. An older browser that does not know the selector reads as no.
const byKeyboard = (button: HTMLButtonElement): boolean => {
  try {
    return button.matches(':focus-visible');
  } catch {
    return false;
  }
};

// The annexure removed last, and the ids of the rows that stood above it.
interface RemovedRow { row: Annexure; above: string[] }
// Where it belongs now: under the nearest row that stood above it and is still there, else at the top. Rows that came,
// went or moved in the meantime therefore do not lose it its place.
const placeAmong = (rows: readonly Annexure[], above: readonly string[]): number => {
  for (let i = above.length - 1; i >= 0; i -= 1) {
    const at = rows.findIndex((row) => row.id === above[i]);
    if (at >= 0) return at + 1;
  }
  return 0;
};

let sequence = 0;

// Ids for annexures the advocate adds here. The workspace keeps whatever id arrives, so it only has to be unique.
const newAnnexureId = (): string => {
  sequence += 1;
  return `annexure-${Date.now().toString(36)}-${sequence.toString(36)}`;
};

// An empty label: the text speaks of an annexure, and its number could not be read. The label and the place are data:
// they go into the sentence as written and are never looked up as words of the interface.
const place = (t: T, reference: AnnexureReference): string =>
  reference.label === ''
    ? t('annexures.list.place_unnamed', { place: reference.place })
    : t('annexures.list.place_named', { label: reference.label, place: reference.place });

// The application label from the annexures catalogue, with the shared doctype name for a type this area has no key for.
// The main part is named for its paper: Main petition for a petition, the draft's own paper for a notice or an appeal.
const applicationLabel = (t: T, id: string, mainPart: string): string => {
  if (id === MAIN_PART_KEY) return mainPart;
  const own = `annexures.list.application.${id}`;
  const text = t(own);
  return text === own ? t(`doctype.title.${id}`) : text;
};

interface AnnexureRowProps {
  annexure: Annexure;
  canMoveUp: boolean;
  canMoveDown: boolean;
  applicationIds: readonly string[];
  defaultApplication: string;
  mainPart: string;
  askImpugned: boolean;
  onPatch(patch: Partial<Annexure>): void;
  onApplication(application: string): void;
  onImpugned(ticked: boolean): void;
  onMove(by: -1 | 1): void;
  onRemove(button: HTMLButtonElement): void;
}

const AnnexureRow = ({ annexure, canMoveUp, canMoveDown, applicationIds, defaultApplication, mainPart, askImpugned,
  onPatch, onApplication, onImpugned, onMove, onRemove }: AnnexureRowProps) => {
  const fieldId = useId();
  const dateId = `${fieldId}-date`;
  const descriptionRef = useRef<HTMLInputElement | null>(null);
  const t = useT();
  const descriptionLabel = t('annexures.list.description');

  return (
    <li data-annexure-row tabIndex={-1} style={cardStyle}>
      <span id={`${fieldId}-label`} style={annexureLabelStyle}>{annexure.label}</span>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-description`}>
          {descriptionLabel}
        </label>
        <input
          id={`${fieldId}-description`}
          ref={descriptionRef}
          style={controlStyle}
          type="text"
          value={annexure.description}
          onChange={(event) => onPatch({ description: event.target.value })}
        />
        <BoxDictation
          boxRef={descriptionRef}
          value={annexure.description}
          onChange={(next) => onPatch({ description: next })}
          boxKey={`annexure:${annexure.id}:description`}
          label={annexure.label.trim() === '' ? descriptionLabel : `${annexure.label}: ${descriptionLabel}`}
          tab="brief"
        />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-application`}>
          {t('annexures.list.filed_with')}
        </label>
        <select
          id={`${fieldId}-application`}
          style={controlStyle}
          aria-describedby={`${fieldId}-label`}
          value={(() => {
            const named = typeof annexure.application === 'string' ? annexure.application.trim() : '';
            return named !== '' && applicationIds.includes(named) ? named : defaultApplication;
          })()}
          onChange={(event) => onApplication(event.target.value)}
        >
          {applicationIds.map((id) => (
            <option key={id} value={id}>{applicationLabel(t, id, mainPart)}</option>
          ))}
        </select>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={dateId}>
          {t('annexures.list.date')}
        </label>
        <input
          id={dateId}
          style={controlStyle}
          type="date"
          max={LAST_DATE}
          value={annexure.date ?? ''}
          aria-describedby={dateBoxDescribedBy(dateId, annexure.date ?? '')}
          onChange={(event) => {
            const { value } = event.target;
            // A box that ignores its last day may still hand over a longer year; the stored date stays as it is.
            if (value === '' || isIsoDate(value)) onPatch({ date: value || null });
          }}
        />
        <DateWords id={dateId} value={annexure.date ?? ''} />
      </div>

      {askImpugned ? (
        <div style={checkRowStyle}>
          <input
            id={`${fieldId}-impugned`}
            type="checkbox"
            checked={annexure.impugned === true}
            onChange={(event) => onImpugned(event.target.checked)}
          />
          <label style={{ ...labelStyle, marginBottom: 0, display: 'inline-flex', alignItems: 'center', minHeight: 44 }} htmlFor={`${fieldId}-impugned`}>
            {t('annexures.list.impugned')}
          </label>
        </div>
      ) : null}

      <div style={checkRowStyle}>
        <input
          id={`${fieldId}-attached`}
          type="checkbox"
          checked={annexure.attached}
          onChange={(event) => onPatch({ attached: event.target.checked })}
        />
        <label style={{ ...labelStyle, marginBottom: 0, display: 'inline-flex', alignItems: 'center', minHeight: 44 }} htmlFor={`${fieldId}-attached`}>
          {t('annexures.list.attached')}
        </label>
      </div>

      <div style={checkRowStyle}>
        <input
          id={`${fieldId}-scanned`}
          type="checkbox"
          checked={annexure.scanned}
          onChange={(event) => onPatch({ scanned: event.target.checked })}
        />
        <label style={{ ...labelStyle, marginBottom: 0, display: 'inline-flex', alignItems: 'center', minHeight: 44 }} htmlFor={`${fieldId}-scanned`}>
          {t('annexures.list.scanned')}
        </label>
      </div>

      <div style={buttonRowStyle}>
        <button type="button" style={buttonStyle} disabled={!canMoveUp} onClick={() => onMove(-1)}>
          <Icon name="arrow-up" size={16} />
          {t('annexures.list.move_up')}
        </button>
        <button type="button" style={buttonStyle} disabled={!canMoveDown} onClick={() => onMove(1)}>
          <Icon name="arrow-down" size={16} />
          {t('annexures.list.move_down')}
        </button>
        <button type="button" style={buttonStyle} onClick={(event) => onRemove(event.currentTarget)}>
          <Icon name="trash-2" size={16} />
          {t('annexures.list.remove')}
        </button>
      </div>
    </li>
  );
};

// The places a text in force refers to an annexure, so the advocate can correct them by hand before a renumber.
// The places are shown, never rewritten: only the advocate may change a sentence in the draft.
const Places = ({ references, heading, note }: { references: readonly AnnexureReference[];
  heading: string; note: string }) => {
  const t = useT();
  return (
    <div style={{ boxSizing: 'border-box', maxWidth: '100%' }} aria-label={heading}>
      <p style={noteStyle}>
        <strong>{heading}</strong>
      </p>
      {references.length === 0 ? null : (
        <ul style={placeListStyle}>
          {references.map((reference) => (
            <li key={`${reference.sectionId}-${reference.paragraphId}-${reference.label}`}>{place(t, reference)}</li>
          ))}
        </ul>
      )}
      <p style={noteStyle}>{note}</p>
    </div>
  );
};

// Props the workspace passes on top of the contract: the places a text refers to an annexure. Optional, so the list
// still works where no text is at hand.
// `used` is the highest number ever used in this matter, so a removed number is never given to another paper. The
// second argument of onChange is true only for the advocate's own "Number again in this order".
export interface AnnexureListReferencesProps { references?: readonly AnnexureReference[]; used?: number;
  /** The draft's document type, for the applications the select offers. Absent reads as the main petition. */ docType?: string;
  /** True when the draft holds a saved PDF filing order: the index and the PDF follow it, not the list shown here. */
  filingOrder?: boolean;
  /** Matter fields for the suggested annexure. Absent, the suggestion is placed from the list and the document type. */
  suggestionMatter?: Pick<MatterBodyV1, 'interview' | 'questions' | 'docAnswers' | 'annexures' | 'impugnedOrder'>;
  onChange(annexures: Annexure[], numberedAgain?: boolean): void }

export const AnnexureList = ({ annexures, onChange, template, references = [], used = 0, docType, filingOrder = false, suggestionMatter }: Omit<AnnexureListProps, 'onChange'> & AnnexureListReferencesProps) => {
  const t = useT();
  const applicationIds = useMemo(() => applicationIdsFor(docType), [docType]);
  const defaultApplication = defaultApplicationFor(docType);
  const mainPart = docType === undefined || mainPartIsPetition(docType)
    ? t('annexures.list.main_petition')
    : t(`doctype.title.${docType}`);
  // Only an appeal asks which annexure is the impugned order or decree.
  const askImpugned = requiresImpugnedAnnexure(docType ?? 'petition');
  // The suggestion names the same list shown here, so the list and the document type are enough to place it. A matter
  // the caller passes adds its answers; without one the list is the only check the suggestion applies.
  const suggestionSource: Pick<MatterBodyV1, 'interview' | 'questions' | 'docAnswers' | 'annexures' | 'impugnedOrder'> | null =
    suggestionMatter ?? (docType === undefined ? null
      : { interview: [], questions: [], docAnswers: {}, annexures, impugnedOrder: null });
  // The first press of "Number again in this order" only shows the sentences to correct; the second press renumbers.
  const [askedOnce, setAskedOnce] = useState(false);
  // The places whose number now belongs to another annexure than before, kept here rather than in the matter.
  const [toCheck, setToCheck] = useState<readonly AnnexureReference[]>([]);

  const labelOf = useMemo(
    () => annexureLabelMaker(template.annexure.pattern, formatNumber, template.annexure.style),
    [template],
  );
  const numbering = useMemo(() => numberAnnexures(annexures, references, labelOf, used), [annexures, references, labelOf, used]);
  const labelsInForce = numbering.labelsInForce;

  // One rule for every change: add, move and remove all reach the workspace through it.
  const emitStructure = (next: readonly Annexure[]) => onChange(numberAnnexures(next, references, labelOf, used).annexures);

  const patch = (id: string, change: Partial<Annexure>) =>
    onChange(annexures.map((annexure) => (annexure.id === id ? { ...annexure, ...change } : annexure)));

  // Changing only the application never renumbers: the label and the order stay as they are.
  const setApplication = (id: string, application: string) =>
    onChange(annexures.map((annexure) =>
      (annexure.id === id ? withAnnexureApplication(annexure, application, defaultApplication) : annexure)));

  // The tick is stored only when set: an old annexure and an unticked one hold exactly what they held before.
  const setImpugned = (id: string, ticked: boolean) =>
    onChange(annexures.map((annexure) => {
      if (annexure.id !== id) return annexure;
      const next: Annexure = { ...annexure };
      if (ticked) next.impugned = true;
      else delete next.impugned;
      return next;
    }));

  const move = (index: number, by: -1 | 1) => {
    const next = [...annexures];
    const from = next[index];
    const to = next[index + by];
    if (!from || !to) return;
    next[index] = to;
    next[index + by] = from;
    emitStructure(next);
  };

  // The pressed button goes away with the second press of Number again. The keyboard then goes to the list as a whole,
  // never to the top of the page.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const focusList = useRef(false);
  useEffect(() => {
    if (!focusList.current) return;
    focusList.current = false;
    rootRef.current?.focus();
  }, [annexures]);

  // The annexure removed last is held until the next removal, until the list is numbered again (its number may then
  // belong to another paper) or until the draft is left; the draft itself holds nothing of it.
  const [lastRemoved, setRemoved] = useState<RemovedRow | null>(null);
  // Not offered while the text names the annexures and another row carries the removed number, for example because the
  // list was numbered again on another device: the row could come back only by taking that paper's number.
  const removed = lastRemoved !== null && labelsInForce && lastRemoved.row.label !== ''
    && annexures.some((annexure) => labelIdentity(annexure.label) === labelIdentity(lastRemoved.row.label)) ? null : lastRemoved;
  const removedNote = useRef<HTMLLIElement | null>(null);
  const focusNote = useRef(false);
  const focusRestored = useRef<{ list: Element; at: number } | null>(null);
  useEffect(() => {
    const restored = focusRestored.current;
    focusRestored.current = null;
    if (restored !== null) (restored.list.children[restored.at] as HTMLElement | undefined)?.focus();
    if (!focusNote.current) return;
    focusNote.current = false;
    removedNote.current?.focus();
  }, [lastRemoved]);

  const remove = (row: Annexure, index: number, button: HTMLButtonElement) => {
    // The pressed button goes with its row. The keyboard goes to the note in its place, whose next stop is Undo, and
    // never to another Remove: an Enter held too long would remove the next annexure too.
    focusNote.current = byKeyboard(button);
    setRemoved({ row, above: annexures.slice(0, index).map((annexure) => annexure.id) });
    emitStructure(annexures.filter((annexure) => annexure.id !== row.id));
  };

  const undoRemove = (button: HTMLButtonElement) => {
    if (removed === null) return;
    const at = placeAmong(annexures, removed.above);
    const list = removedNote.current?.parentElement ?? null;
    if (list !== null && byKeyboard(button)) focusRestored.current = { list, at };
    setRemoved(null);
    if (!annexures.some((annexure) => annexure.id === removed.row.id)) {
      emitStructure([...annexures.slice(0, at), removed.row, ...annexures.slice(at)]);
    }
  };
  const noteAt = (at: number) => (removed === null || placeAmong(annexures, removed.above) !== at ? null : (
    <li ref={removedNote} tabIndex={-1} style={{ ...cardStyle, ...buttonRowStyle, alignItems: 'center' }}>
      <span role="status">{t('annexures.list.removed')}</span>
      <button type="button" style={buttonStyle} onClick={(event) => undoRemove(event.currentTarget)}>
        {t('facts.undo_delete')}
      </button>
    </li>
  ));

  const add = () => emitStructure([
    ...annexures,
    { id: newAnnexureId(), label: '', description: '', date: null, attached: false, scanned: false },
  ]);

  // The suggested annexure on an empty list: one press adds a row with the suggested description as its title.
  const addSuggested = (description: string) => emitStructure([
    ...annexures,
    { id: newAnnexureId(), label: '', description, date: null, attached: false, scanned: false },
  ]);

  const numberAgain = () => {
    if (!askedOnce) {
      setAskedOnce(true);
      return;
    }
    const renumbered = renumberInOrder(annexures, labelOf);
    setToCheck(references.filter((reference) =>
      renumbered.changed.some((change) => reference.label === '' || change.label === reference.label)));
    setAskedOnce(false);
    focusList.current = true;
    setRemoved(null);
    onChange(renumbered.annexures, true);
  };

  return (
    <div ref={rootRef} tabIndex={-1} className="card" style={{ boxSizing: 'border-box', maxWidth: '100%', padding: 16 }}>
      {annexures.length === 0 ? (
        <p className="muted" style={{ margin: '0 0 8px' }}>{t('annexures.list.empty')}</p>
      ) : null}
      {annexures.length === 0 && removed === null ? null : (
        <ul style={listStyle}>
          {annexures.map((annexure, index) => (
            <Fragment key={annexure.id}>
            {noteAt(index)}
            <AnnexureRow
              annexure={annexure}
              canMoveUp={index > 0}
              canMoveDown={index < annexures.length - 1}
              applicationIds={applicationIds}
              defaultApplication={defaultApplication}
              mainPart={mainPart}
              askImpugned={askImpugned}
              onImpugned={(ticked) => setImpugned(annexure.id, ticked)}
              onPatch={(change) => patch(annexure.id, change)}
              onApplication={(application) => setApplication(annexure.id, application)}
              onMove={(by) => move(index, by)}
              onRemove={(button) => remove(annexure, index, button)}
            />
            </Fragment>
          ))}
          {noteAt(annexures.length)}
        </ul>
      )}
      {/* After the rows, so the list items a screen reader counts are the annexures first. */}
      {docType !== undefined && suggestionSource !== null ? (
        <DocSuggestions docTypeId={docType} matter={suggestionSource} onAddAnnexure={addSuggested} />
      ) : null}
      <button type="button" style={buttonStyle} onClick={add}>
        <Icon name="plus" size={16} />
        {t('annexures.list.add')}
      </button>

      {labelsInForce ? (
        <p style={noteStyle}>{t('annexures.list.labels_in_force')}</p>
      ) : null}

      {filingOrder ? (
        <p style={noteStyle}>{t('annexures.list.filing_order_note')}</p>
      ) : null}

      {numbering.differs ? (
        <button type="button" style={buttonStyle} onClick={numberAgain}>
          {t('annexures.list.number_again')}
        </button>
      ) : null}

      {askedOnce ? (
        <Places
          references={references}
          heading={references.length === 0
            ? t('annexures.list.places_none')
            : t('annexures.list.places_heading')}
          note={t('annexures.list.places_note')}
        />
      ) : null}

      {toCheck.length > 0 ? (
        <Places
          references={toCheck}
          heading={t('annexures.list.check_heading')}
          note={t('annexures.list.check_note')}
        />
      ) : null}
    </div>
  );
};
