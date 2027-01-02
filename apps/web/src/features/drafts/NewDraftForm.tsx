import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import type { PaperSize } from '@arzi/core/types';
import type { DocTypeId } from '@arzi/core/doctype';
import { COURT_TEMPLATES, DEFAULT_TEMPLATE, PAPER_OPTIONS } from '@arzi/core/template';
import { DEFAULT_COURT_TEMPLATE_ID, DELHI_HC_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import type { CourtTemplateId } from '@arzi/core/templateData';
import { definitionFor } from '@arzi/core/buildDocument';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import type { NewDraftFormProps } from '../../contract';
import type { CarryChoice, NewDraftCarry, PaperForm } from '../../contractNewPaper';
import { CarryList } from '../newPaper/CarryList';
import { carryChoiceReady, firstCarryChoice } from '../newPaper/carryChoice';
import { DocTypePicker } from '../doctype/DocTypePicker';
import { Icon } from '../../ui/Icon';
import { Fold } from '../../ui/Fold';
import { setDraftPanelOpen } from './draftPanel';
import './home.css';

// The panel: one white column of 600 px (inside the 560 to 640 px band the design names), from the right edge on a
// laptop and the whole width on a phone. No shadow: a quiet border and a 25% navy dim behind it.
const sheetStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  // Below the app's navigation bar (5), so the bar at the foot of a phone stays reachable while the panel is open.
  zIndex: 4,
  display: 'flex',
  justifyContent: 'flex-end',
  // The dim never takes a press: only the panel itself does.
  pointerEvents: 'none',
  background: 'rgba(31, 58, 95, 0.25)',
};
const panelStyle: CSSProperties = {
  boxSizing: 'border-box',
  width: 'min(600px, 100%)',
  maxWidth: '100%',
  height: '100%',
  overflowY: 'auto',
  padding: 24,
  background: 'var(--card)',
  borderLeft: '1px solid var(--line)',
  pointerEvents: 'auto',
  paddingBottom: 96,
};
// The new-paper sheet pins its Create row, so it stands above the navigation bar (5), which is inert while it is open,
// and leaves no room under the row. A field that takes the focus stops above the row.
const pinnedSheetStyle: CSSProperties = { ...sheetStyle, zIndex: 6 };
const pinnedPanelStyle: CSSProperties = { ...panelStyle, paddingBottom: 0, scrollPaddingBottom: 88 };
const actionsStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 };
// The new-paper sheet keeps its Create row at the foot of the visible sheet, under the scrolling fields.
const stickyActionsStyle: CSSProperties = {
  position: 'sticky',
  bottom: 0,
  zIndex: 1,
  background: 'var(--card)',
  borderTop: '1px solid var(--line)',
  padding: '12px 0 calc(12px + env(safe-area-inset-bottom, 0px))',
  marginTop: 4,
};
const cancelStyle: CSSProperties = {
  boxSizing: 'border-box',
  minHeight: 44,
  padding: '10px 16px',
  fontSize: '1rem',
  background: 'none',
  border: 'none',
  color: 'var(--accent)',
  textDecoration: 'underline',
  cursor: 'pointer',
};

const fieldStyle: CSSProperties = { marginBottom: 12, minWidth: 0 };

// A whole-pixel line box, so every control this form holds is a whole number of pixels tall: a fraction left here
// moves everything below it, and a browser then scrolls a field below it a fraction past the top edge.
const labelStyle: CSSProperties = { display: 'block', fontSize: '0.875rem', lineHeight: '20px', marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: '1rem',
};

// The radio of a 56 px row (item 11): the whole row is the label, so a thumb anywhere on it chooses the row.
const choiceRowStyle: CSSProperties = { lineHeight: '20px', minHeight: 56 };

// One option of a short radio group (a paper, a draft language): a 44 px target on a laptop and 48 px on a phone
// (--tap-min is set for phones only, in global.css), with its word beside the radio.
const optionRowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 'var(--tap-min, 44px)' };
const optionLabelStyle: CSSProperties = { ...labelStyle, marginBottom: 0, display: 'inline-flex', alignItems: 'center', minHeight: 'var(--tap-min, 44px)' };

// Every word comes from the catalogue; an English form without a `t` reads exactly as version 1 did. The parameters
// travel too, so a sentence with the set's name and its size is filled in on the default reader as well.
const englishT: T = (key, params) => translate('en', key, params);

type TypeChoice = 'petition' | 'stay' | 'other';

// The court templates a writ petition may be filed in. Lucknow Bench is first and the default, so a draft that keeps
// it writes no template id at all. The labels come from the catalogue in English and Hindi.
const COURT_CHOICES: readonly { id: CourtTemplateId; labelKey: string }[] = [
  { id: DEFAULT_COURT_TEMPLATE_ID, labelKey: 'stagesix_home.court.lucknow' },
  { id: DELHI_HC_COURT_TEMPLATE_ID, labelKey: 'stagesix_home.court.delhi_hc' },
];

// The id the draft gets for a first choice: the two named types keep their own ids ('petition' is the writ petition,
// 'stay' the stay application); any other type is offered under "Other document types" and travels as its own id.
const choiceFor = (docType: DocTypeId | undefined, offered: readonly string[]): TypeChoice => {
  if (docType === 'petition' && offered.includes('petition')) return 'petition';
  if (docType === 'stay' && offered.includes('stay')) return 'stay';
  return 'other';
};

// A paper shows the court choice when the High Court template changes its printed text: its cause title or stay
// title comes from the template. A notice has no court line and a paper with its own cause-title questions prints
// the answers it was given, so the choice is hidden there.
const courtChangesPaper = (definition: DocTypeDefinition): boolean => {
  if (definition.causeTitleQuestions !== undefined) return false;
  return definition.layout.some((slot) => slot.kind === 'part'
    && (slot.part === 'cause_title' || slot.part === 'stay_title'));
};

// The controls a modal panel keeps Tab inside.
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';
const focusableIn = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) =>
    element.tabIndex >= 0 && !element.hasAttribute('disabled') && element.closest('[hidden]') === null);

// defaultDraftLanguage is the advocate's stored drafting language (Settings > Language). The form starts on it and
// keeps following it until the advocate picks a language for this draft; that pick overrides the stored one.
// onClose comes from the shell, which owns the open flag. With it the form is a modal panel over the list (a dim, the
// background inert, Tab kept inside, Cancel and Escape close it); without it (an account with no drafts) the form is
// the screen's own content: no dialog, no dim and no Cancel, since there is nothing behind it to go back to.
// open says whether the shell shows the panel now (it stays mounted while closed, so a half-typed title is kept).
export type NewDraftFormOwnProps = NewDraftFormProps & {
  defaultDraftLanguage?: 'en' | 'hi';
  /** The court a new paper of a case starts on: the source's, when the form offers it. */
  defaultCourt?: CourtTemplateId;
  onClose?: () => void;
  open?: boolean;
  // F1 "New paper from this case": absent, the form is exactly the version it was before.
  carry?: NewDraftCarry;
  /** The case register under the tick list of a new paper (useStartTakes). Absent: the form is as it was. */
  registerSlot?: ReactNode;
  /** True while the register's own list stands in the form: then "nothing to carry" would contradict it. */
  registerOffers?: boolean;
  /** Told whether the form holds typed words that would be lost: the app asks before Reload. */
  onTypedChange?: (typed: boolean) => void;
};

export const NewDraftForm = ({
  onCreate,
  defaultPaperSize = DEFAULT_TEMPLATE.defaultPaperSize,
  docTypeChoices = [],
  defaultDocType,
  setPaperFor,
  defaultDraftLanguage = 'en',
  defaultCourt,
  t = englishT,
  onClose,
  open = true,
  carry,
  registerSlot,
  registerOffers = false,
  onTypedChange,
}: NewDraftFormOwnProps) => {
  const fieldId = useId();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  // The form of a new paper from a case opens over the draft: reading starts at its heading, so no phone keyboard
  // opens. The New draft panel of the list is given its focus by the shell.
  const carryHeadingRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => { carryHeadingRef.current?.focus(); }, []);
  // The new paper starts on the source case's title; without carry the title starts empty as before.
  const [title, setTitle] = useState(() => carry?.sourceTitle ?? '');
  const modal = onClose !== undefined;
  const modalOpen = modal && open;
  // Words typed into a form that is on the screen are reported to the app, so the Reload of a new version asks
  // before they are lost. Nothing is reported while the form is closed or its title is empty.
  const typed = open && title.trim() !== '';
  const onTypedRef = useRef(onTypedChange);
  onTypedRef.current = onTypedChange;
  useEffect(() => {
    onTypedRef.current?.(typed);
    return () => { onTypedRef.current?.(false); };
  }, [typed]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // While Create is writing a stored draft, Cancel and Escape are ignored so the draft it makes is always opened
  // and announced instead of being left behind by a close.
  const carryBusy = carry?.busy === true;
  const carryBusyRef = useRef(carryBusy);
  carryBusyRef.current = carryBusy;
  // The list tools stand aside while this panel is in front (the list itself stays, under the dim).
  useEffect(() => {
    setDraftPanelOpen(modalOpen);
    return () => { setDraftPanelOpen(false); };
  }, [modalOpen]);
  // While the modal panel is open everything behind it is inert, the app's navigation bar too, since the panel says
  // aria-modal: every sibling branch from the panel up to <body>. Only a live region (#app-announcer) stays as it is,
  // so what the app says while the panel is open is still read out.
  // A branch that was already inert is left alone. The cleanup runs before the shell puts the focus back on its toggle.
  useEffect(() => {
    if (!modalOpen) return undefined;
    const sheet = sheetRef.current;
    if (sheet === null) return undefined;
    const changed: HTMLElement[] = [];
    let node: HTMLElement | null = sheet;
    while (node !== null && node !== document.body && node.parentElement !== null) {
      const parent: HTMLElement = node.parentElement;
      for (const sibling of Array.from(parent.children)) {
        if (sibling === node || !(sibling instanceof HTMLElement)) continue;
        if (sibling.hasAttribute('aria-live')) continue;
        if (!sibling.hasAttribute('inert')) {
          sibling.setAttribute('inert', '');
          changed.push(sibling);
        }
      }
      node = parent;
    }
    return () => { for (const element of changed) element.removeAttribute('inert'); };
  }, [modalOpen]);
  // Escape closes the modal panel, never during IME composition (a Hindi word being composed); Tab stays inside.
  useEffect(() => {
    if (!modalOpen) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      const sheet = sheetRef.current;
      if (sheet === null) return;
      if (event.key === 'Escape') {
        if (event.isComposing || event.keyCode === 229 || carryBusyRef.current) return;
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusableIn(sheet);
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      const inside = active instanceof HTMLElement && sheet.contains(active);
      if (!inside) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, [modalOpen]);
  // The paper the advocate picked, if they picked one: it wins over the paper of the set, and over the standard one.
  const [ownPaper, setOwnPaper] = useState<PaperSize | null>(null);
  const [error, setError] = useState<string | null>(null);
  // petition first: the definitions arrive in picker order and the first is what a new draft is until the advocate
  // says otherwise, so the common case is one click.
  const startingDocType = defaultDocType ?? docTypeChoices[0]?.id;
  const [docType, setDocType] = useState<DocTypeId | undefined>(() => startingDocType);
  const chooseDocType = docTypeChoices.length > 0;
  // Item 11: "Writ petition" and "Stay application only" are the two common starts; every other type sits behind
  // "Other document types", which opens the picker of all the definitions.
  const offered = docTypeChoices.map((choice) => choice.id);
  const hasPetition = offered.includes('petition');
  const hasStay = offered.includes('stay');
  const otherChoices = docTypeChoices.filter((choice) => choice.id !== 'petition' && choice.id !== 'stay');
  const hasOther = otherChoices.length > 0;
  // A form whose definitions hold neither of the two named types has only the picker, as before (decision 17).
  const offerChoices = chooseDocType && (hasPetition || hasStay);
  const [typeChoice, setTypeChoice] = useState<TypeChoice>(() => choiceFor(startingDocType, offered));
  // Item 11: the language the new draft is written in is chosen here, in sight, before the draft exists. Until the
  // advocate picks one it is the saved drafting language, so a Hindi default is never silently overridden.
  const [ownLanguage, setOwnLanguage] = useState<'en' | 'hi' | null>(null);
  const draftLanguage = ownLanguage ?? defaultDraftLanguage;
  // The court template of a paper whose printed text depends on it, Lucknow Bench to begin with; a notice and a
  // paper with its own court answers keep no court choice.
  const [courtTemplate, setCourtTemplate] = useState<CourtTemplateId>(defaultCourt ?? DEFAULT_COURT_TEMPLATE_ID);
  const chosenDefinition = docType === undefined ? null : definitionFor(docType);
  const showCourt = docType === undefined || (chosenDefinition !== null && courtChangesPaper(chosenDefinition));
  // F1: the ticks and roles of the tick list. A change of paper type starts them again and keeps the typed title.
  // Each party starts on the role shown in its row: a stored role that was never chosen starts as "Role not chosen",
  // so carryChoiceReady can refuse to go on while a ticked party is left there.
  const startCarryChoice = (offers: NewDraftCarry['offers'], parties: NewDraftCarry['parties']): CarryChoice => {
    const base = firstCarryChoice(offers);
    const roles: Record<string, CarryChoice['roles'][string]> = { ...base.roles };
    for (const party of parties) {
      if (party.roleChosen === false) roles[party.id] = null;
    }
    return { ...base, roles };
  };
  const [carryChoice, setCarryChoice] = useState<CarryChoice | null>(() =>
    carry === undefined ? null : startCarryChoice(carry.offers, carry.parties));
  const [showRolesRequired, setShowRolesRequired] = useState(false);
  const applyDocType = (next: DocTypeId | undefined): void => {
    if (next === docType) return;
    setDocType(next);
    if (carry !== undefined) {
      setCarryChoice(startCarryChoice(carry.offers, carry.parties));
      setShowRolesRequired(false);
    }
  };

  const pickType = (choice: TypeChoice): void => {
    setTypeChoice(choice);
    if (choice === 'petition') {
      applyDocType('petition');
      return;
    }
    if (choice === 'stay') {
      applyDocType('stay');
      return;
    }
    // "Other document types": open the picker on the first of the other types, or keep the one already chosen.
    const current = docType === undefined ? undefined : docTypeChoices.find((option) => option.id === docType);
    if (current === undefined || current.id === 'petition' || current.id === 'stay') {
      applyDocType(otherChoices[0]?.id ?? docTypeChoices[0]?.id);
    }
  };

  // The paper the default set of the chosen type prints on, asked again on every change of the type. Until the
  // advocate picks a paper this is the paper the control shows; a set that prints on its own size has no radio here.
  const setPaper = setPaperFor === undefined
    ? null
    : setPaperFor(docType, showCourt ? courtTemplate : DEFAULT_COURT_TEMPLATE_ID);
  const setSize = setPaper?.paper?.size;
  const setNamed = setSize === undefined || setSize === 'custom' ? null : setSize;
  const setOwnSize = setPaper?.paper !== undefined && setSize === 'custom' ? setPaper.paper : null;
  // No radio can stand for a set's own size, so none is shown as chosen until the advocate picks one.
  // The court chosen sets the paper the draft starts on: Delhi High Court prints on A4, the Lucknow default on the
  // given default paper.
  const courtPaper = (showCourt && courtTemplate !== DEFAULT_COURT_TEMPLATE_ID
    ? COURT_TEMPLATES.find((tpl) => tpl.id === courtTemplate)?.defaultPaperSize
    : undefined) ?? defaultPaperSize;
  const shownPaper: PaperSize | null = ownPaper ?? setNamed ?? (setOwnSize === null ? courtPaper : null);
  // What the draft is made on: the pick, else the set's named paper, else the standard paper (a set's own size is
  // carried by the copy of the set itself, so the draft's meta keeps the paper it was handed).
  const paperSize: PaperSize = ownPaper ?? setNamed ?? courtPaper;

  // Create is with the store: a second press makes no second draft.
  const creating = useRef(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (carry?.busy === true || creating.current) return;
    const trimmed = title.trim();
    if (trimmed.length === 0) {
      setError(t('drafts.form.title_required'));
      return;
    }
    // No picker means the version 1 form: the type key is absent rather than a guessed 'petition'. ownPaper travels
    // only when the advocate chose a paper, so a draft on its set's paper is not given a paper it does not own.
    const picked = ownPaper === null ? {} : { ownPaper };
    // The default court writes no template id, so a Lucknow petition is stored exactly as before; another court
    // travels as the draft's own template choice.
    const court = showCourt && courtTemplate !== DEFAULT_COURT_TEMPLATE_ID ? { templateId: courtTemplate } : {};
    if (carry !== undefined) {
      // While the parties come along, Create waits for "the roles are right for this paper".
      if (carryChoice === null || !carryChoiceReady(carryChoice, carry.parties)) {
        setShowRolesRequired(true);
        return;
      }
      const form: PaperForm = docType === undefined
        ? { title: trimmed, paperSize, draftLanguage, ...picked, ...court }
        : { title: trimmed, paperSize, docType, draftLanguage, ...picked, ...court };
      // The typed title and the picks stay as they are: a failure leaves the page ready for the next press.
      carry.onCreate(form, carryChoice);
      setError(null);
      return;
    }
    const answer: unknown = onCreate(docType === undefined
      ? { title: trimmed, paperSize, draftLanguage, ...picked, ...court }
      : { title: trimmed, paperSize, docType, draftLanguage, ...picked, ...court });
    setError(null);
    const startAgain = (): void => {
      // Only what was stored is cleared: words typed or picks made while the store was writing are for the next draft.
      setTitle((now) => (now === title ? '' : now));
      // The next draft starts again on the saved default, not on this draft's override.
      setOwnLanguage((now) => (now === ownLanguage ? null : now));
      setOwnPaper((now) => (now === ownPaper ? null : now));
      setCourtTemplate((now) => (now === courtTemplate ? DEFAULT_COURT_TEMPLATE_ID : now));
      setDocType((now) => (now === docType ? startingDocType : now));
      setTypeChoice((now) => (now === typeChoice ? choiceFor(startingDocType, offered) : now));
    };
    // The title and the picks are spent only when the draft was stored. false: it was not, so they stay for another try.
    if (!(answer instanceof Promise)) { startAgain(); return; }
    creating.current = true;
    void answer.then((stored: unknown) => {
      if (stored !== false) startAgain();
      // Over the list the page's own notice lies behind this panel, so the panel says it.
      else if (modal) setError(t('drafts.form.not_stored'));
    }, () => undefined)
      .finally(() => { creating.current = false; });
  };

  // The one line a closed "More choices" fold keeps in sight (item 12): the paper and the draft language, e.g.
  // "A4 · English". A set that prints on its own size has no paper of the list to name, so only the language shows.
  const paperLabel = shownPaper === null ? null : PAPER_OPTIONS.find((option) => option.value === shownPaper)?.label ?? null;
  const languageLabel = t(draftLanguage === 'en' ? 'settings.lang.en' : 'settings.lang.hi');
  const moreSummary = paperLabel === null ? languageLabel
    : t('design_m.more_choices_summary', { paper: paperLabel, language: languageLabel });

  const typeRows: readonly { id: TypeChoice; labelKey: string }[] = [
    ...(hasPetition ? [{ id: 'petition' as const, labelKey: 'stagesix_home.type.petition' }] : []),
    ...(hasStay ? [{ id: 'stay' as const, labelKey: 'stagesix_home.type.stay' }] : []),
    ...(hasOther ? [{ id: 'other' as const, labelKey: 'stagesix_home.type.other' }] : []),
  ];

  // Twenty pixels below the form: the view switch that follows it sits against the Create and open draft button
  // otherwise. It carries no card of its own: inside a Fold the card would be a card within a card, so the form is
  // only the fields.
  return (
    <>
    {/* With drafts the panel floats over the list, which stays in its place under the dim. With none it is the screen. */}
    <div
      ref={sheetRef}
      className={modal ? 'new-draft-sheet' : 'new-draft-page'}
      style={modal ? (carry === undefined ? sheetStyle : pinnedSheetStyle) : undefined}
      // A closed panel stays mounted but is no dialog: the page holds one dialog only while one is open.
      {...(modalOpen ? { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('polish_due_drafts.form.panel') } : {})}
    >
    <div className="new-draft-sheet__panel" style={modal ? (carry === undefined ? panelStyle : pinnedPanelStyle) : undefined}>
    <form className="new-draft-sheet__form" onSubmit={handleSubmit} style={{ boxSizing: 'border-box', maxWidth: '100%', marginBottom: carry === undefined ? 20 : 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 0, minWidth: 0 }}>
      {carry === undefined ? null : (
        <div style={{ ...fieldStyle, marginBottom: 16 }}>
          <h2 ref={carryHeadingRef} tabIndex={-1} style={{ margin: '0 0 6px', fontSize: '1.25rem', lineHeight: '28px' }}>{t('new_paper.heading')}</h2>
          <p className="muted" style={{ margin: 0, fontSize: 'var(--small-text, 13px)', lineHeight: '20px' }}>
            {t('new_paper.intro')}
          </p>
        </div>
      )}
      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-title`}>
          {t('polish_due_drafts.form.case_title')}
        </label>
        <input
          id={`${fieldId}-title`}
          style={controlStyle}
          type="text"
          value={title}
          onFocus={(event) => {
            // The source title comes prefilled: select it whole so typing replaces it, without taking the first
            // focus off the heading (that would open a phone keyboard on its own).
            if (carry !== undefined && carry.sourceTitle !== '' && event.currentTarget.value === carry.sourceTitle) {
              event.currentTarget.select();
            }
          }}
          onChange={(event) => {
            setTitle(event.target.value);
            if (error !== null) setError(null);
          }}
        />
      </div>

      {offerChoices ? (
        <fieldset style={{ ...fieldStyle, border: 'none', padding: 0, margin: 0, minWidth: 0 }}>
          <legend style={{ ...labelStyle, padding: 0 }}>{t('doctype.label')}</legend>
          <div className="draft-choice-list">
            {typeRows.map((row) => (
              <label key={row.id} className="draft-choice-row" style={choiceRowStyle} htmlFor={`${fieldId}-type-${row.id}`}>
                <input
                  id={`${fieldId}-type-${row.id}`}
                  type="radio"
                  name={`${fieldId}-type`}
                  value={row.id}
                  checked={typeChoice === row.id}
                  onChange={() => pickType(row.id)}
                />
                <span>{t(row.labelKey)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {chooseDocType && (!offerChoices || typeChoice === 'other') ? (
        // "Other document types" opens the picker over the definitions that are not the two named rows above; a form
        // that offers neither of those two rows shows the picker alone, as it did before.
        // lineHeight again: the picker's own label inherits it, so the picker is a whole number of pixels tall too.
        <div style={{ ...fieldStyle, lineHeight: '20px' }}>
          <DocTypePicker t={t} choices={offerChoices ? otherChoices : docTypeChoices} value={docType ?? ''} onChange={applyDocType} />
        </div>
      ) : null}

      {carry !== undefined && carryChoice !== null ? (
        <>
          <h3 style={{ margin: '0 0 8px', fontSize: '1rem', lineHeight: '24px' }}>{t('new_paper.carry_heading')}</h3>
          {carry.offers.some((offer) => offer.available) ? (
            <CarryList
              t={t}
              offers={carry.offers}
              parties={carry.parties}
              roleOptions={carry.rolesFor(docType)}
              value={carryChoice}
              onChange={(next) => {
                setCarryChoice(next);
                if (carryChoiceReady(next, carry.parties)) setShowRolesRequired(false);
              }}
              showRolesRequired={showRolesRequired}
            />
          ) : registerOffers ? null : (
            <p className="muted" style={{ margin: '0 0 12px', fontSize: 'var(--small-text, 13px)', lineHeight: '20px' }}>
              {t('new_paper.nothing_to_carry')}
            </p>
          )}
          {registerSlot}
          <p className="muted" style={{ margin: '0 0 12px', fontSize: 'var(--small-text, 13px)', lineHeight: '20px' }}>
            {t('new_paper.allowance_note')}
          </p>
        </>
      ) : null}

      {hasOther ? (
        <p className="muted" style={{ margin: '0 0 12px', fontSize: 'var(--small-text, 13px)', lineHeight: '20px' }}>
          {t('stagesix_home.type.other_hint')}
        </p>
      ) : null}

      {showCourt ? (
        <fieldset style={{ ...fieldStyle, display: 'flex', flexWrap: 'wrap', columnGap: 20, border: 'none', padding: 0, margin: 0, minWidth: 0 }}>
          <legend style={{ ...labelStyle, padding: 0 }}>{t('stagesix_home.court.label')}</legend>
          <p className="muted" style={{ flexBasis: '100%', margin: '0 0 4px', fontSize: 'var(--small-text, 13px)' }}>
            {t('stagesix_home.court.format_hint')}
          </p>
          {COURT_CHOICES.map((choice) => (
            <div key={choice.id} style={optionRowStyle}>
              <input
                id={`${fieldId}-court-${choice.id}`}
                type="radio"
                name={`${fieldId}-court`}
                value={choice.id}
                checked={courtTemplate === choice.id}
                onChange={() => setCourtTemplate(choice.id)}
              />
              <label style={optionLabelStyle} htmlFor={`${fieldId}-court-${choice.id}`}>
                {t(choice.labelKey)}
              </label>
            </div>
          ))}
        </fieldset>
      ) : null}

      {/* Item 12: closed to begin with, so Create stands on the screen above the keyboard once a title is typed; the
          summary line keeps the paper and the draft language in sight while it is closed. */}
      <Fold title={t('polish_due_drafts.form.more_choices')} summary={moreSummary} level={3}>
      <fieldset style={{ ...fieldStyle, display: 'flex', flexWrap: 'wrap', columnGap: 20, border: 'none', padding: 0, margin: 0 }}>
        <legend style={{ ...labelStyle, padding: 0 }}>{t('drafts.form.paper_size')}</legend>
        {PAPER_OPTIONS.map((option) => (
          <div key={option.value} style={optionRowStyle}>
            <input
              id={`${fieldId}-${option.value}`}
              type="radio"
              name={`${fieldId}-paper`}
              value={option.value}
              checked={shownPaper === option.value}
              onChange={() => setOwnPaper(option.value)}
            />
            <label style={optionLabelStyle} htmlFor={`${fieldId}-${option.value}`}>
              {option.label}
            </label>
          </div>
        ))}
        {setOwnSize !== null && setPaper !== null ? (
          // A set that prints on its own size is said in plain words, with that size: no paper of the list is its paper.
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 'var(--small-text, 13px)', lineHeight: '20px' }}>
            {t('drafts.form.set_custom_paper', {
              set: setPaper.setName,
              width: setOwnSize.widthMm,
              height: setOwnSize.heightMm,
            })}
          </p>
        ) : null}
      </fieldset>

      {/* Item 11: the language the draft is written in, chosen in sight before the button. English to begin with. */}
      <fieldset style={{ ...fieldStyle, display: 'flex', flexWrap: 'wrap', columnGap: 20, border: 'none', padding: 0, margin: 0 }}>
        <legend style={{ ...labelStyle, padding: 0 }}>{t('settings.draft_language')}</legend>
        {(['en', 'hi'] as const).map((lang) => (
          <div key={lang} style={optionRowStyle}>
            <input
              id={`${fieldId}-draft-lang-${lang}`}
              type="radio"
              name={`${fieldId}-draft-lang`}
              value={lang}
              checked={draftLanguage === lang}
              onChange={() => setOwnLanguage(lang)}
            />
            <label style={optionLabelStyle} htmlFor={`${fieldId}-draft-lang-${lang}`}>
              {t(lang === 'en' ? 'settings.lang.en' : 'settings.lang.hi')}
            </label>
          </div>
        ))}
      </fieldset>
      </Fold>

      {error !== null || (carry?.error ?? null) !== null ? (
        <p role="alert" className="span-all" style={{ margin: '0 0 12px', fontSize: 'var(--small-text, 13px)', color: 'var(--danger)' }}>
          {error ?? carry?.error}
        </p>
      ) : null}

      <div style={carry === undefined ? actionsStyle : { ...actionsStyle, ...stickyActionsStyle }}>
        <button
          type="submit"
          className="btn-primary"
          disabled={carry?.busy === true}
          style={{
            boxSizing: 'border-box',
            minHeight: 44,
            padding: '10px 16px',
            fontSize: '1rem',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            cursor: 'pointer',
          }}
        >
          <Icon name="plus" size={18} />
          {t('stagesix_home.form.create')}
        </button>
        {modal ? (
          <button
            type="button"
            style={cancelStyle}
            disabled={carryBusy}
            onClick={() => { if (!carryBusyRef.current) onCloseRef.current?.(); }}
          >
            {t('polish_due_drafts.form.cancel')}
          </button>
        ) : null}
      </div>
    </form>
    </div>
    </div>
    </>
  );
};
