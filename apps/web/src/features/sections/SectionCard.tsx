import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { staleWords } from './staleReason';
import type { Basis, SectionDraft, SectionRevision, SectionSpec } from '@arzi/core/matter';
import { revisionInForce } from '@arzi/core/sections';
import { paragraphsEditedByAdvocate } from '@arzi/core/paragraphEdit';
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit';
import type { AuthorityEntry } from '@arzi/core/citations';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { sectionAsksBasis, sectionRequiresFacts, swornTextsReading } from '@arzi/core/buildDocument';
import { SectionParagraphEditor, paragraphOfBoxKey } from './ParagraphEditor';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { BoxDictation } from '../dictation/BoxDictation';
import { useDictationRevealer } from '../dictation/dictationBar';
import './paperSheet.css';

/**
 * The heading of a section card, read in the interface language. A section title is a word of the screen and is
 * translated here only: the title the definition carries and the title the file prints never change with the
 * interface language, so a Hindi draft still prints its own heading.
 */
const titleInLang = (t: ReturnType<typeof useT>, title: string): string => {
  const key = `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
  return Object.hasOwn(UI_CATALOGUE, key) ? t(key) : title;
};

// A paragraph on oath needs a basis (personal knowledge, records or legal advice). The verification is sworn on the
// sections it reads, paragraph by paragraph, and buildSectionRequest refuses it while one of them has no basis, so
// those sections ask for one too. Which they are is read from the document type (sectionAsksBasis).

// The value is what the record holds and never changes with the language; the words are the catalogue's.
const basisOptions: readonly { value: Basis; labelKey: string }[] = [
  { value: 'personal_knowledge', labelKey: 'sections.basis.personal_knowledge' },
  { value: 'records', labelKey: 'sections.basis.records' },
  { value: 'legal_advice', labelKey: 'sections.basis.legal_advice' },
];

// The section card holds a sheet of paper with the drafted text; its outline, colour and shadow come from .card.
const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 16,
  padding: 16,
};

const headerStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 8, marginBottom: 8 };

const titleStyle: CSSProperties = {
  margin: 0,
  fontSize: 17,
  wordBreak: 'break-word',
};

// On the paper the heading stands in the middle of its own line, as on a filed petition.
const paperTitleStyle: CSSProperties = { ...titleStyle, textAlign: 'center', flex: '1 1 100%' };

// Card notes read 14 px on a laptop too (final design check, item 11).
const staleStyle: CSSProperties = { margin: 0, fontSize: 14, minWidth: 0 };

const paragraphListStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const paragraphStyle: CSSProperties = { marginBottom: 12, minWidth: 0, maxWidth: '100%' };

// The paragraph number sits in a narrow left margin beside its text, as on a filed petition.
const paragraphTextStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(3ch, max-content) minmax(0, 1fr)',
  columnGap: 12,
  alignItems: 'baseline',
  minWidth: 0,
};

const paragraphTextNoLabelStyle: CSSProperties = { ...paragraphTextStyle, gridTemplateColumns: 'minmax(0, 1fr)' };

const paragraphLabelStyle: CSSProperties = { fontWeight: 600, fontSize: 'var(--small-text, 13px)', color: 'var(--ink-soft)', textAlign: 'right' };

const paragraphBodyStyle: CSSProperties = {
  minWidth: 0,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
};

const iconButtonStyle: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6 };

const fieldStyle: CSSProperties = { marginBottom: 8, minWidth: 0, maxWidth: '100%' };

const labelStyle: CSSProperties = { display: 'block', fontSize: 14, marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
};

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' };

const emptyStyle: CSSProperties = { margin: 0, fontSize: 14 };

/**
 * One line the card shows above its draft: words the checks left out (with a way to draft again), a counter
 * paragraph no paragraph answers, or a section with nothing to answer. Whole sentences, already in the reader's
 * language.
 */
export interface SectionNotice { text: string; draftAgain?: boolean }

export interface SectionCardProps {
  spec: SectionSpec;
  draft: SectionDraft | undefined;
  notices?: readonly SectionNotice[];
  // Paragraph id to the label the advocate reads (A, 1, 2 ...), never a number from the model.
  labels: ReadonlyMap<string, string>;
  // Turns stored paragraph text into text for the screen: cross-references and citation markers.
  render(text: string): string;
  busy: boolean;
  /** Given once the section has been waited for too long: the button beside the waiting words. */
  onStopWaiting?: () => void;
  // What the advocate has typed towards a revision of this section. It is the workspace's, so it outlives a
  // card that is unmounted by a change of tab or document.
  instruction: string;
  onGenerate(): void;
  onRevise(instruction: string): void;
  onInstruction(text: string): void;
  onSelectRevision(rev: number): void;
  onApprove(): void;
  // null: every paragraph of the section that has no basis yet. A null basis clears it back to not set.
  onSetBasis(paragraphId: string | null, basis: Basis | null): void;
  // False: the matter holds no confirmed fact, so a section that needs one cannot be drafted yet. Absent: the
  // screen is used without that knowledge and every card reads as before.
  hasConfirmedFact?: boolean;
  // Opens the Entry tab, where a fact is confirmed. Absent: no button is offered.
  onOpenEntry?(): void;
  // The advocate's own words in one paragraph. Absent: the paragraphs are read only, as they were.
  onEditParagraph?(paragraphId: string, text: string): ParagraphSnapshot | null | void;
  onUndoParagraphEdit?(paragraphId: string, before: ParagraphSnapshot): void;
  /**
   * The paragraphs whose editor is open on this card, when the workspace holds that (one editor per paragraph,
   * app-wide: a paragraph open on the paper is closed here). Absent: each editor keeps its own open state.
   */
  openParagraphs?: readonly string[];
  /** Told when an editor of this card is opened or closed, and when the Dictate bar's "Show" asks for one. */
  onParagraphOpen?(paragraphId: string, open: boolean): void;
  /**
   * The one step of Undo of a paragraph, when the workspace holds it (a save on the paper or on this card offers it
   * in both views). Absent: each editor keeps the snapshot of its own last save, as before.
   */
  undoOf?(paragraphId: string): ParagraphSnapshot | null;
  /** The draft's authorities, for the citation check on a paragraph's Save (review 16). Absent: not checked. */
  authorities?: readonly AuthorityEntry[];
}

// One section of the document. Controlled from the workspace: every action is a prop and nothing
// here reads a store or the network. The template, the numbering and the labels arrive already
// decided, so the card holds no court-format default of its own.
export const SectionCard = ({
  spec,
  draft,
  notices,
  labels,
  render,
  busy,
  onStopWaiting,
  instruction,
  onGenerate,
  onRevise,
  onInstruction,
  onSelectRevision,
  onApprove,
  onSetBasis,
  hasConfirmedFact,
  onOpenEntry,
  onEditParagraph,
  onUndoParagraphEdit,
  openParagraphs,
  onParagraphOpen,
  undoOf,
  authorities,
}: SectionCardProps) => {
  const fieldId = useId();
  const instructionRef = useRef<HTMLTextAreaElement | null>(null);
  const generateRef = useRef<HTMLButtonElement | null>(null);
  const reviseRef = useRef<HTMLButtonElement | null>(null);
  const approveRef = useRef<HTMLButtonElement | null>(null);
  // The button that asked for a draft, when the keyboard was on it: when the call ends, the focus goes to the
  // drafted section's Approve (or back to that button after a failed call) instead of falling to the page.
  const pendingFocus = useRef<'generate' | 'revise' | null>(null);
  const pressDraftRef = useRef<SectionDraft | undefined>(draft);
  const stopRef = useRef<HTMLButtonElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const waitingRef = useRef<HTMLSpanElement | null>(null);
  const startDraftRef = useRef<SectionDraft | undefined>(draft);
  const gotDraftRef = useRef(false);
  const wasBusyRef = useRef(false);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const busyFocusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepWordsRef = useRef<HTMLButtonElement | null>(null);
  const askedFrom = useRef<'generate' | 'revise' | null>(null);
  // The press stays pending until its call ends (the preview may stand between the press and the wait). A draft
  // that lands while no wait ever started is another path's: the press is forgotten, so it moves no focus.
  const askForDraft = (who: 'generate' | 'revise'): void => {
    pendingFocus.current = who;
    pressDraftRef.current = draft;
  };
  const t = useT();
  // A question the card asks before a new draft by the model replaces the advocate's own words. Nothing is sent
  // and nothing is replaced until it is answered.
  const [askReplace, setAskReplace] = useState<'generate' | 'revise' | null>(null);
  // The question takes the keyboard to its safe answer, loses nothing, and on Escape or Keep gives the focus back
  // to the button that asked.
  useEffect(() => {
    if (askReplace === null) return;
    askedFrom.current = askReplace;
    keepWordsRef.current?.focus();
  }, [askReplace]);
  useEffect(() => () => {
    if (busyFocusTimer.current !== null) clearTimeout(busyFocusTimer.current);
  }, []);
  useEffect(() => {
    if (busyFocusTimer.current !== null) clearTimeout(busyFocusTimer.current);
    if (busy) {
      // The asking buttons are off while the call runs: keep the focus on a drawn control of this card, the Stop
      // waiting button when it is offered, and remember whether a draft arrived during the call.
      if (!wasBusyRef.current) {
        wasBusyRef.current = true;
        startDraftRef.current = draft;
        gotDraftRef.current = false;
      } else if (draft !== startDraftRef.current) {
        gotDraftRef.current = true;
      }
      if (pendingFocus.current !== null) {
        const active = document.activeElement;
        const onOurs = active === generateRef.current || active === reviseRef.current
          || active === waitingRef.current || active === stopRef.current || active === sectionRef.current
          || active === null || active === document.body;
        if (onOurs) {
          const take = (): void => {
            if (!busyRef.current || pendingFocus.current === null) return;
            if (onStopWaiting !== undefined && stopRef.current !== null) stopRef.current.focus();
            else waitingRef.current?.focus();
          };
          take();
          // A sheet that closed on Confirm and send restores its own focus after this effect; take it back then.
          if (busyFocusTimer.current !== null) clearTimeout(busyFocusTimer.current);
          busyFocusTimer.current = setTimeout(take, 0);
        }
      }
      return;
    }
    if (!wasBusyRef.current) {
      if (pendingFocus.current !== null && draft !== pressDraftRef.current) pendingFocus.current = null;
      return;
    }
    wasBusyRef.current = false;
    if (draft !== startDraftRef.current) gotDraftRef.current = true;
    if (pendingFocus.current === null) return;
    const gotNew = gotDraftRef.current;
    gotDraftRef.current = false;
    const asked = pendingFocus.current;
    pendingFocus.current = null;
    const active = document.activeElement;
    const ours = active === generateRef.current || active === reviseRef.current
      || active === approveRef.current || active === stopRef.current || active === waitingRef.current
      || active === sectionRef.current;
    if (active !== null && active !== document.body && active.isConnected && !ours) return;
    if (gotNew && draft !== undefined && draft.status !== 'approved' && approveRef.current !== null) approveRef.current.focus();
    else if (asked === 'revise' && reviseRef.current !== null && !reviseRef.current.disabled) reviseRef.current.focus();
    else if (generateRef.current !== null && !generateRef.current.disabled) generateRef.current.focus();
  }, [busy, draft, onStopWaiting]);
  const stayInCard = (): void => {
    const asked = askedFrom.current;
    askedFrom.current = null;
    pendingFocus.current = null;
    setAskReplace(null);
    (asked === 'revise' ? reviseRef.current : generateRef.current)?.focus();
  };
  // Final polish: the revision picker waits behind an "Earlier versions" link.
  const [showVersions, setShowVersions] = useState(false);
  // Piece Q2: raised when the Dictate bar's revealer opens a paragraph's editor; a new number opens it again.
  const [openSignals, setOpenSignals] = useState<Readonly<Record<string, number>>>({});
  // Phone round, item 5: the paragraphs whose editor is open on this card when each editor keeps its own open state
  // (the workspace's list is used when it holds them). While one is open, Approve is quiet and asks first.
  const [ownOpen, setOwnOpen] = useState<readonly string[]>([]);
  const [approveAsk, setApproveAsk] = useState(false);
  const paragraphsRef = useRef<HTMLUListElement | null>(null);

  const approved = draft !== undefined && draft.status === 'approved';
  const stale = draft !== undefined && draft.status === 'stale';
  // A section built by code (cause title, list of dates) is never drafted by the model.
  const canGenerate = spec.source === 'model';
  const asksBasis = sectionAsksBasis(spec.document, spec.id);
  const instructionIsBlank = instruction.trim().length === 0;
  // A section the definition marks as needing a fact cannot be drafted while the matter holds no confirmed fact.
  const needsFact = canGenerate && sectionRequiresFacts(spec.document, spec.id) && hasConfirmedFact === false;

  const revisions: SectionRevision[] = draft ? draft.revisions : [];
  // One rule for every reader of a draft: the revision in force is the one revisionInForce names, never a search
  // of this card's own. An old record with two revisions numbered 1 is read here as the checks and the export read it.
  const current: SectionRevision | null = revisionInForce(draft);
  // The words in force are the advocate's own: a model draft would replace them, so it asks first.
  const mine: boolean = current !== null && paragraphsEditedByAdvocate(current.paragraphs);
  // The hint names the sworn text(s) that read this section on oath, in the interface language. A sworn section reads
  // itself; the facts are read by the affidavit and the verification, an application by its affidavit.
  const readers = asksBasis ? swornTextsReading(spec.document, spec.id).map((title) => titleInLang(t, title)) : [];
  const basisHint = readers.length === 0 ? null
    : t(readers.length === 1 ? 'polish_paper.basis_hint_one' : 'polish_paper.basis_hint_many',
      { sworn: readers.join(t('sections.list_and')) });
  const withoutBasis = asksBasis && current !== null
    ? current.paragraphs.filter((p) => p.basis === null && p.text.trim() !== '').length : 0;

  // Version 1.5: one clear next step in the card. Generate while the section has no draft; Approve while it has one that
  // is not approved (a stale draft counts as unapproved, as this card always counted it); none once it is approved.
  const primary: 'generate' | 'approve' | null = draft === undefined ? 'generate' : approved ? null : 'approve';

  const sectionTitle = titleInLang(t, spec.title);
  const controlled = openParagraphs !== undefined && onParagraphOpen !== undefined;
  const openHere = controlled ? openParagraphs : ownOpen;
  const editorOpen = onEditParagraph !== undefined && current !== null
    && current.paragraphs.some((paragraph) => openHere.includes(paragraph.id));
  // The question goes once no editor of the card is open, so a later editor never brings an old one back.
  useEffect(() => {
    if (approveAsk && !editorOpen) setApproveAsk(false);
  }, [approveAsk, editorOpen]);

  // Piece Q2: the last paragraph that prints text, as the numbering rule reads a closing prayer, and whether this
  // section has any numbered paragraph to tell it apart from an unnumbered section such as Synopsis.
  const lastPrintedIndex = current === null ? -1 : (() => {
    for (let index = current.paragraphs.length - 1; index >= 0; index -= 1) {
      if ((current.paragraphs[index]?.text ?? '').trim() !== '') return index;
    }
    return -1;
  })();
  const sectionHasLabels = current !== null && current.paragraphs.some((paragraph) => labels.has(paragraph.id));

  // Piece Q2: containers that fold their boxes away register a revealer for the Dictate bar's "Show <label>".
  // Paragraph boxes reopen their paragraph's editor (only when the card can edit paragraphs); the revision
  // instruction box can be revealed while the card shows it.
  useDictationRevealer('paragraph:', (boxKey) => {
    // While this section is being drafted its paragraphs are locked, so "Show" does not open an editor either.
    if (busy || current === null || onEditParagraph === undefined) return false;
    // The box key names the section as well as the paragraph (paragraph ids repeat across sections): only a box of
    // this card's own section is opened here.
    const paragraphId = paragraphOfBoxKey(boxKey, spec.id);
    if (paragraphId === null) return false;
    if (!current.paragraphs.some((paragraph) => paragraph.id === paragraphId)) return false;
    // Held by the workspace: it opens the editor where the advocate is, on the paper or on this card.
    if (openParagraphs !== undefined && onParagraphOpen !== undefined) {
      onParagraphOpen(paragraphId, true);
      return true;
    }
    setOpenSignals((previous) => ({ ...previous, [paragraphId]: (previous[paragraphId] ?? 0) + 1 }));
    return true;
  });
  const instructionBoxKey = `section:${spec.id}:instruction`;
  useDictationRevealer(instructionBoxKey, (boxKey) => {
    if (boxKey !== instructionBoxKey) return false;
    return canGenerate && draft !== undefined && revisions.length > 0;
  });

  // The hint on why a basis is asked, and the set-all control, on every card that asks for a basis: every paragraph
  // the gate will check has a place here to state its basis. Read above the paragraphs, as on the facts card.
  const basisAll = withoutBasis > 0 ? (
    <div style={fieldStyle}>
      {basisHint === null ? null : <p style={emptyStyle}>{basisHint}</p>}
      {withoutBasis > 1 ? (
        <>
          <label style={labelStyle} htmlFor={`${fieldId}-basis-all`}>
            {t('sections.basis_set_all')}
          </label>
          <select
            id={`${fieldId}-basis-all`}
            style={controlStyle}
            value=""
            disabled={busy}
            onChange={(event) => {
              if (event.target.value !== '') onSetBasis(null, event.target.value as Basis);
            }}
          >
            <option value="">{t('sections.basis_choose')}</option>
            {basisOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey)}
              </option>
            ))}
          </select>
        </>
      ) : null}
    </div>
  ) : null;

  return (
    <section ref={sectionRef} id={`section-${spec.id}`} aria-label={titleInLang(t, spec.title)} className="card" style={cardStyle}>
      {/* Paper only where there is drafted text to read on it: an empty section stays one short row. */}
      <div className={draft === undefined ? undefined : 'sheet'} style={{ marginBottom: canGenerate ? 12 : 0 }}>
        <div style={headerStyle}>
          <h2 id={`${fieldId}-title`} className="section-title" style={draft === undefined ? titleStyle : paperTitleStyle}>
            {titleInLang(t, spec.title)}
          </h2>
          {stale ? (
            <p className="muted" style={staleStyle}>
              <span className="badge badge--warn">
                <Icon name="triangle-alert" size={18} />
                {t('sections.stale')}
              </span>{' '}
              {/* The reason an answer leaves behind names the question by its internal id: the badge alone says it. */}
              <span>{staleWords(draft.staleBecause, t)}</span>
            </p>
          ) : null}
        </div>

        {notices !== undefined && notices.length > 0 ? (
          <div style={{ ...fieldStyle, marginBottom: 8 }}>
            {notices.map((notice, index) => (
              <p key={index} role="note" className="callout callout--warn" style={{ margin: '0 0 6px', fontSize: 14 }}>
                {notice.text}
                {notice.draftAgain === true ? (
                  <>
                    {' '}
                    <button type="button" disabled={busy || needsFact}
                      onClick={(event) => {
                        if (document.activeElement === event.currentTarget) pendingFocus.current = 'generate';
                        if (mine) setAskReplace('generate'); else onGenerate();
                      }}>
                      {t('sections.draft_again')}
                    </button>
                  </>
                ) : null}
              </p>
            ))}
          </div>
        ) : null}

        {draft === undefined ? (
          // A section the model never writes (the cause title, the list of dates) says where it does come from instead.
          canGenerate
            ? <p className="badge" style={emptyStyle}>{t('sections.no_draft')}</p>
            : <p className="muted" style={emptyStyle}>{t('sections.app_fills_in')}</p>
        ) : (
          <>
            {basisAll}
            <ul ref={paragraphsRef} style={paragraphListStyle}>
              {current === null
                ? null
                : current.paragraphs.map((paragraph, index) => (
                    <li
                      key={paragraph.id}
                      id={`paragraph-${paragraph.id}`}
                      tabIndex={-1}
                      style={paragraphStyle}
                    >
                      {onEditParagraph === undefined ? (
                        <div style={labels.has(paragraph.id) ? paragraphTextStyle : paragraphTextNoLabelStyle}>
                          {labels.has(paragraph.id) ? (
                            <span style={paragraphLabelStyle}>{labels.get(paragraph.id)}</span>
                          ) : null}
                          <span className="sheet-text" style={paragraphBodyStyle}>{render(paragraph.text)}</span>
                        </div>
                      ) : (
                        <SectionParagraphEditor
                          paragraph={paragraph}
                          label={labels.get(paragraph.id)}
                          sectionId={spec.id}
                          sectionTitle={sectionTitle}
                          position={index + 1}
                          closing={!labels.has(paragraph.id) && index === lastPrintedIndex && sectionHasLabels}
                          openSignal={openSignals[paragraph.id] ?? 0}
                          render={render}
                          disabled={busy}
                          onSave={onEditParagraph}
                          onUndo={onUndoParagraphEdit}
                          {...(undoOf === undefined ? {} : { undoSnapshot: undoOf(paragraph.id) })}
                          {...(authorities === undefined ? {} : { authorities })}
                          {...(openParagraphs === undefined || onParagraphOpen === undefined ? {
                            // Each editor keeps its own open state; the card only follows it for its Approve.
                            onOpenChange: (next: boolean) => setOwnOpen((was) => (next
                              ? (was.includes(paragraph.id) ? was : [...was, paragraph.id])
                              : was.filter((id) => id !== paragraph.id))),
                          } : {
                            open: openParagraphs.includes(paragraph.id),
                            onOpenChange: (next: boolean) => onParagraphOpen(paragraph.id, next),
                          })}
                        />
                      )}
                      {asksBasis ? (
                        <div style={{ ...fieldStyle, marginTop: 6 }}>
                          <label style={labelStyle} htmlFor={`${fieldId}-basis-${paragraph.id}`}>
                            {t('polish_paper.basis_of_verification')}
                          </label>
                          <select
                            id={`${fieldId}-basis-${paragraph.id}`}
                            style={controlStyle}
                            value={paragraph.basis ?? ''}
                            disabled={busy}
                            onChange={(event) => onSetBasis(paragraph.id,
                              event.target.value === '' ? null : event.target.value as Basis)}
                          >
                            <option value="">{t('polish_paper.choose_basis')}</option>
                            {basisOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {t(option.labelKey)}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}
                    </li>
                  ))}
            </ul>
          </>
        )}
      </div>

      {canGenerate ? (
        <div style={buttonRowStyle}>
          <button type="button" ref={generateRef} className={primary === 'generate' ? 'btn-primary' : undefined}
            style={iconButtonStyle} aria-labelledby={`${fieldId}-draft ${fieldId}-title`}
            onClick={(event) => {
              if (document.activeElement === event.currentTarget) askForDraft('generate');
              if (mine) setAskReplace('generate'); else onGenerate();
            }} disabled={busy || needsFact}>
            <Icon name="file-text" size={18} />
            <span id={`${fieldId}-draft`}>{t('stagesix_paper.draft_section')}</span>
          </button>
          {busy ? <span ref={waitingRef} tabIndex={-1} className="muted" style={emptyStyle}>{t('sections.drafting_now')}</span> : null}
          {busy && onStopWaiting !== undefined
            ? <button type="button" ref={stopRef} style={{ minHeight: 44 }} onClick={onStopWaiting}>{t('sections.stop_waiting')}</button>
            : null}
          {needsFact ? (
            <>
              <span className="muted" style={emptyStyle}>{t('workspace.msg.confirm_fact_first')}</span>
              {onOpenEntry === undefined ? null : (
                <button type="button" onClick={onOpenEntry}
                  aria-labelledby={`${fieldId}-check-facts ${fieldId}-title`}>
                  <span id={`${fieldId}-check-facts`}>{t('stagesix_paper.check_facts')}</span>
                </button>
              )}
            </>
          ) : null}
        </div>
      ) : null}

      {canGenerate && draft !== undefined && revisions.length > 0 ? (
        <div style={{ marginTop: 12 }}>
          {/* A picker of one version offers nothing: "Earlier versions" only once there is an earlier one. */}
          {revisions.length > 1 ? (
            <button type="button" className="paper-sheet__link" style={{ minHeight: 44 }}
              aria-expanded={showVersions} aria-controls={`${fieldId}-versions`}
              onClick={() => setShowVersions((open) => !open)}>
              {showVersions ? t('polish_paper.hide_earlier_versions') : t('polish_paper.earlier_versions')}
            </button>
          ) : null}
          {revisions.length > 1 && showVersions ? (
            <div style={fieldStyle} id={`${fieldId}-versions`}>
              <label style={labelStyle} htmlFor={`${fieldId}-revision`}>
                {t('sections.revision')}
              </label>
              <select
                id={`${fieldId}-revision`}
                style={controlStyle}
                value={String(current === null ? draft.currentRev : current.rev)}
                onChange={(event) => onSelectRevision(Number(event.target.value))}
              >
                {revisions.map((revision, index) => (
                  <option key={`${revision.rev}-${index}`} value={String(revision.rev)}>
                    {t('sections.revision_number', { rev: revision.rev })}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div style={fieldStyle}>
            <label style={labelStyle} htmlFor={`${fieldId}-instruction`}>
              {t('polish_paper.tell_change')}
            </label>
            <textarea
              id={`${fieldId}-instruction`}
              ref={instructionRef}
              data-instruction-box={spec.id}
              style={controlStyle}
              rows={2}
              value={instruction}
              onChange={(event) => onInstruction(event.target.value)}
            />
          </div>

          <div style={buttonRowStyle}>
            <BoxDictation
              boxRef={instructionRef}
              value={instruction}
              onChange={onInstruction}
              boxKey={`section:${spec.id}:instruction`}
              disabled={busy}
              // Piece PB1: the label names the section's box, and the box gives the Draft stage as its tab.
              label={t('sections.dictation_instruction', { section: titleInLang(t, spec.title) })}
              tab="draft"
            />
            <button
              type="button"
              ref={reviseRef}
              onClick={(event) => {
                if (document.activeElement === event.currentTarget) askForDraft('revise');
                if (mine) setAskReplace('revise'); else onRevise(instruction.trim());
              }}
              disabled={instructionIsBlank || busy || needsFact}
            >
              {t('polish_paper.redraft')}
            </button>
            {/* While a paragraph of this section is open in its editor, Approve is a quiet button that asks first. */}
            <button type="button" ref={approveRef} disabled={busy}
              onClick={() => {
                if (editorOpen && !approved) { setApproveAsk(true); return; }
                setApproveAsk(false);
                onApprove();
              }}
              className={primary === 'approve' && !editorOpen ? 'btn-primary' : undefined}
              style={approved ? iconButtonStyle : undefined}>
              {approved ? (
                <>
                  <Icon name="check" size={18} />
                  {t('sections.approved')}
                </>
              ) : t('sections.approve')}
            </button>
          </div>
          {approveAsk && editorOpen && !approved ? (
            <div style={{ ...buttonRowStyle, marginTop: 8 }}>
              <p role="alert" style={{ margin: 0, fontSize: 15 }}>
                {t('design_m.approve_wait_editor', { section: sectionTitle })}
              </p>
              <button type="button" onClick={() => {
                const box = paragraphsRef.current?.querySelector<HTMLTextAreaElement>('textarea') ?? null;
                if (box === null) return;
                if (typeof box.scrollIntoView === 'function') box.scrollIntoView({ block: 'center' });
                box.focus();
              }}>
                {t('design_m.go_to_open_paragraph')}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* The ask before the model replaces the advocate's own words. It appears in the card under the buttons that
          raised it, and it takes no action of its own until one of its two buttons is pressed. */}
      {canGenerate && mine && askReplace !== null ? (
        <div role="group" aria-label={t('paragraph_edit.ask_heading')} className="callout callout--warn"
          style={{ ...fieldStyle, marginTop: 12 }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              stayInCard();
            }
          }}>
          <p style={{ ...labelStyle, fontWeight: 600 }}>{t('paragraph_edit.ask_heading')}</p>
          <p className="muted" style={emptyStyle}>{t('paragraph_edit.ask_body')}</p>
          <div style={buttonRowStyle}>
            {/* A redraft needs its instruction still: one cleared while the question stood is not sent blank. */}
            <button type="button" disabled={busy || (askReplace === 'revise' && instructionIsBlank)} onClick={() => {
              const asked = askReplace;
              askedFrom.current = null;
              setAskReplace(null);
              // This button goes with the question: the one that asked takes the focus first, so the send preview
              // has a place to give it back to.
              (asked === 'revise' ? reviseRef.current : generateRef.current)?.focus();
              if (asked !== null) askForDraft(asked);
              if (asked === 'generate') onGenerate();
              else onRevise(instruction.trim());
            }}>
              {t('paragraph_edit.ask_go')}
            </button>
            <button type="button" ref={keepWordsRef} onClick={stayInCard}>{t('paragraph_edit.ask_stay')}</button>
          </div>
        </div>
      ) : null}
    </section>
  );
};
