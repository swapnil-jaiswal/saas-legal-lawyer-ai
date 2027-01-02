import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { staleWords } from './staleReason';
import type { Basis, SectionDraft, SectionRevision, SectionSpec } from '@arzi/core/matter';
import { revisionInForce } from '@arzi/core/sections';
import { basisOf } from '@arzi/core/oneBasis';
import { paragraphsEditedByAdvocate } from '@arzi/core/paragraphEdit';
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit';
import type { AuthorityEntry } from '@arzi/core/citations';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { sectionAsksBasisIn, sectionRequiresFacts } from '@arzi/core/buildDocument';
import { SectionParagraphEditor, paragraphOfBoxKey } from './ParagraphEditor';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { BoxDictation } from '../dictation/BoxDictation';
import { useDictationRevealer } from '../dictation/dictationBar';
import { answerJudgmentsOffer, clearReplaceAsk, clearSectionRevise, goToAuthoritiesTab, usePetitionJudgments } from '../authorities/petitionJudgmentsStore';
import { offersJudgments } from '@arzi/core/petitionJudgments';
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
  fontSize: '1.0625rem',
  wordBreak: 'break-word',
};

// On the paper the heading stands in the middle of its own line, as on a filed petition.
const paperTitleStyle: CSSProperties = { ...titleStyle, textAlign: 'center', flex: '1 1 100%' };

// Card notes read 14 px on a laptop too (final design check, item 11).
const staleStyle: CSSProperties = { margin: 0, fontSize: '0.875rem', minWidth: 0 };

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

const labelStyle: CSSProperties = { display: 'block', fontSize: '0.875rem', marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: '1rem',
};

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' };

const emptyStyle: CSSProperties = { margin: 0, fontSize: '0.875rem' };

/**
 * One line the card shows above its draft: words the checks left out (with a way to draft again), a counter
 * paragraph no paragraph answers, or a section with nothing to answer. Whole sentences, already in the reader's
 * language.
 */
export interface SectionNoticeChoice {
  part: string
  label: string
  keepLabel: string
  printLabel: string
  choice: 'keep' | 'print'
}
/** tick: one confirmation under the line, given or taken back. */
export interface SectionNotice { text: string; draftAgain?: boolean; choices?: readonly SectionNoticeChoice[];
  tick?: { part: string; label: string; checked: boolean } }

export interface SectionCardProps {
  spec: SectionSpec;
  draft: SectionDraft | undefined;
  notices?: readonly SectionNotice[];
  // One small choice of a part found in the typed text (the notice opening 'Keep mine only' / 'Print Arzi's line too').
  onNoticeChoice?(part: string, choice: 'keep' | 'print'): void;
  // Paragraph id to the label the advocate reads (A, 1, 2 ...), never a number from the model.
  labels: ReadonlyMap<string, string>;
  // Turns stored paragraph text into text for the screen: cross-references and citation markers.
  render(text: string): string;
  busy: boolean;
  /** A refused draft of this section: one red line at its card, focused when it appears. */
  error?: string | null;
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
  // The one basis chosen for the whole draft. Absent: a paragraph shows only its own stored basis.
  oneBasis?: Basis | null;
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
  /** The header's next line is the one filled button: this card's own Draft and Approve buttons stay plain. */
  lineIsMain?: boolean;
}

// One section of the document. Controlled from the workspace: every action is a prop and nothing
// here reads a store or the network. The template, the numbering and the labels arrive already
// decided, so the card holds no court-format default of its own.
export const SectionCard = ({
  spec,
  draft,
  notices,
  onNoticeChoice,
  labels,
  render,
  busy,
  error = null,
  onStopWaiting,
  instruction,
  onGenerate,
  onRevise,
  onInstruction,
  onSelectRevision,
  onApprove,
  onSetBasis,
  oneBasis,
  hasConfirmedFact,
  onOpenEntry,
  onEditParagraph,
  onUndoParagraphEdit,
  openParagraphs,
  onParagraphOpen,
  undoOf,
  authorities,
  lineIsMain = false,
}: SectionCardProps) => {
  const fieldId = useId();
  const instructionRef = useRef<HTMLTextAreaElement | null>(null);
  const generateRef = useRef<HTMLButtonElement | null>(null);
  const errorRef = useRef<HTMLParagraphElement | null>(null);
  // A refused draft of this section takes the focus to its line at the card.
  useEffect(() => {
    if (error !== null && error !== undefined) errorRef.current?.focus();
  }, [error]);
  const reviseRef = useRef<HTMLButtonElement | null>(null);
  const keepWordsRef = useRef<HTMLButtonElement | null>(null);
  const cancelDraftAgainRef = useRef<HTMLButtonElement | null>(null);
  const askedFrom = useRef<'generate' | 'revise' | null>(null);
  const t = useT();
  const judgments = usePetitionJudgments();
  // A question the card asks before a new draft by the model replaces the advocate's own words. Nothing is sent
  // and nothing is replaced until it is answered.
  const [askReplace, setAskReplace] = useState<'generate' | 'revise' | null>(null);
  // A question the card asks before drafting a section again when nothing has changed since its AI draft.
  const [draftAgainAsk, setDraftAgainAsk] = useState(false);
  // The question takes the keyboard to its safe answer, loses nothing, and on Escape or Keep gives the focus back
  // to the button that asked.
  useEffect(() => {
    if (askReplace === null) return;
    askedFrom.current = askReplace;
    keepWordsRef.current?.focus();
  }, [askReplace]);
  // The draft-again question takes the keyboard to its Cancel and leaves nothing sent until it is answered.
  useEffect(() => {
    if (draftAgainAsk) cancelDraftAgainRef.current?.focus();
  }, [draftAgainAsk]);
  const stayInCard = (): void => {
    const asked = askedFrom.current;
    askedFrom.current = null;
    setAskReplace(null);
    (asked === 'revise' ? reviseRef.current : generateRef.current)?.focus();
  };
  const closeDraftAgain = (): void => {
    setDraftAgainAsk(false);
    generateRef.current?.focus();
  };
  const acceptDraftAgain = (): void => {
    setDraftAgainAsk(false);
    generateRef.current?.focus();
    onGenerate();
  };
  // A passage revise that the workspace must guard (reference papers, unsaved paragraph words) is handed here, so it
  // goes through the same onRevise path as the card's own button.
  useEffect(() => {
    const asked = judgments.sectionRevise;
    if (asked === null || asked.sectionId !== (spec.id as string)) return;
    clearSectionRevise();
    onRevise(asked.instruction);
  }, [judgments.sectionRevise, onRevise, spec.id]);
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
  // The petition's verification written by rule asks no basis; changed by hand, it asks again, with its reason.
  const asksBasis = sectionAsksBasisIn({ [spec.id]: draft }, spec.document, spec.id);
  const ruleClauseEdited = asksBasis && spec.document === 'petition' && spec.id === 'verification'
    && (revisionInForce(draft)?.promptVersion ?? '').startsWith('rule-verification:');
  const instructionIsBlank = instruction.trim().length === 0;
  // A section the definition marks as needing a fact cannot be drafted while the matter holds no confirmed fact.
  const needsFact = canGenerate && sectionRequiresFacts(spec.document, spec.id) && hasConfirmedFact === false;

  const revisions: SectionRevision[] = draft ? draft.revisions : [];
  // One rule for every reader of a draft: the revision in force is the one revisionInForce names, never a search
  // of this card's own. An old record with two revisions numbered 1 is read here as the checks and the export read it.
  const current: SectionRevision | null = revisionInForce(draft);
  // The version before the one in force (the entry just before it in the draft's list). When the new version has
  // fewer paragraphs than that one, one line says how many fewer, beside the Earlier versions button.
  const atInList = current === null ? -1 : (() => {
    for (let index = revisions.length - 1; index >= 0; index -= 1) {
      if (revisions[index] === current) return index;
    }
    return -1;
  })();
  const beforeCurrent = atInList > 0 ? revisions[atInList - 1] : undefined;
  const fewerParagraphs = current === null || beforeCurrent === undefined ? 0
    : beforeCurrent.paragraphs.length - current.paragraphs.length;
  // The words in force are the advocate's own: a model draft would replace them, so it asks first.
  const mine: boolean = current !== null && paragraphsEditedByAdvocate(current.paragraphs);
  // The own-words ask belongs to the advocate's own words: when they are gone (an Undo of the last edit, a draft
  // that replaces them), the ask goes too, so no question stays behind without its group on the card.
  useEffect(() => {
    if (!mine && askReplace !== null) {
      askedFrom.current = null;
      setAskReplace(null);
    }
  }, [mine, askReplace]);
  // The draft-again question: an AI revision in force, not stale and no stale reason, the advocate's own words
  // absent, and the instruction box empty. The own-words question keeps priority over it.
  const canAskDraftAgain = canGenerate && !mine && instructionIsBlank
    && current !== null && current.model !== null
    && draft !== undefined && draft.status !== 'stale' && draft.staleBecause === null;
  useEffect(() => {
    if (draftAgainAsk && !canAskDraftAgain) {
      setDraftAgainAsk(false);
      // The button that asked is still on the card: the focus goes back to it, unless the advocate is typing in
      // the instruction box, which keeps the keyboard.
      if (document.activeElement !== instructionRef.current) generateRef.current?.focus();
    }
  }, [draftAgainAsk, canAskDraftAgain]);
  // One path for every draft again press on this card: the own-words ask first, then the nothing-changed ask,
  // then the draft itself. While the nothing-changed ask stands nothing else asks or sends.
  const draftNow = (): void => {
    if (mine) { setAskReplace('generate'); return; }
    if (draftAgainAsk) return;
    if (canAskDraftAgain) { setDraftAgainAsk(true); return; }
    onGenerate();
  };
  const withoutBasis = asksBasis && current !== null
    ? current.paragraphs.filter((p) => p.basis === null && p.text.trim() !== '').length : 0;

  // Version 1.5: one clear next step in the card. Generate while the section has no draft; Approve while it has one that
  // is not approved (a stale draft counts as unapproved, as this card always counted it); none once it is approved.
  const primary: 'generate' | 'approve' | null = draft === undefined ? 'generate' : approved ? null : 'approve';

  // Before the Grounds are drafted, judgments are offered once: go to Authorities or draft without them. The answer is
  // shared, so neither a second card nor a draft-all run asks the same question again. Only model sections that take
  // authorities ask; a card without the list (a screen without the workspace) keeps its old look.
  const listedAuthorities = authorities ?? [];
  const markedAuthorities = listedAuthorities.filter((entry) => entry.passages.length > 0).length;
  const groundsHaveWords = current !== null
    && current.paragraphs.map((paragraph) => paragraph.text).join('\n').trim() !== '';
  const offerJudgments = offersJudgments({
    sectionId: spec.id as string,
    canGenerate,
    hasAuthorityList: authorities !== undefined,
    groundsHaveWords,
    markedPassages: markedAuthorities > 0,
    offerAnswered: judgments.offerAnswered,
  });
  const offerWords = offerJudgments
    ? t(listedAuthorities.length === 0 ? 'authorities.offer.add'
      : listedAuthorities.length === 1 ? 'authorities.offer.mark_one' : 'authorities.offer.mark_many',
    { n: listedAuthorities.length })
    : '';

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

  // The hint on a sworn section's basis lives in the header's one next line now; the card keeps the set-all control
  // so every paragraph the gate checks still has one place to state its basis above the paragraphs.
  const basisAll = withoutBasis > 1 ? (
    <div style={fieldStyle}>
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
    </div>
  ) : null;

  return (
    <section id={`section-${spec.id}`} data-section-key={spec.id} aria-label={titleInLang(t, spec.title)}
      className="card" style={cardStyle}>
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
              <div key={index} style={{ margin: '0 0 6px' }}>
              <p role="note" className="callout callout--warn" style={{ margin: '0 0 6px', fontSize: '0.875rem' }}>
                {notice.text}
                {notice.draftAgain === true && !draftAgainAsk ? (
                  <>
                    {' '}
                    <button type="button" disabled={busy || needsFact} onClick={draftNow}>
                      {t('sections.draft_again')}
                    </button>
                  </>
                ) : null}
              </p>
              {notice.choices !== undefined && notice.choices.length > 0 && onNoticeChoice !== undefined ? (
                <div id="notice-opening-question">
                  {notice.choices.map((one) => (
                    <fieldset key={one.part} style={{ border: 'none', margin: '0 0 6px', padding: 0 }}>
                      <legend style={{ fontSize: '0.875rem', padding: 0 }}>{one.label}</legend>
                      {(['keep', 'print'] as const).map((value) => (
                        <label key={value} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, gap: 6, marginRight: 12 }}>
                          <input type="radio" name={`${one.part}-${String(index)}`} value={value}
                            checked={one.choice === value} onChange={() => onNoticeChoice(one.part, value)} />
                          <span>{value === 'keep' ? one.keepLabel : one.printLabel}</span>
                        </label>
                      ))}
                    </fieldset>
                  ))}
                </div>
              ) : null}
              {notice.tick !== undefined && onNoticeChoice !== undefined ? (
                <label id="cheque-sum-question" style={{ display: 'flex', alignItems: 'flex-start', minHeight: 44, gap: 8, fontSize: '0.875rem' }}>
                  <input type="checkbox" style={{ flexShrink: 0, marginTop: 3 }} checked={notice.tick.checked}
                    onChange={(event) => onNoticeChoice(notice.tick?.part ?? '', event.target.checked ? 'print' : 'keep')} />
                  <span>{notice.tick.label}</span>
                </label>
              ) : null}
              </div>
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
                          {ruleClauseEdited && paragraph.editedBy === 'advocate' ? (
                            <p style={labelStyle}>{t('polish_paper.basis_rule_edited')}</p>
                          ) : null}
                          <label style={labelStyle} htmlFor={`${fieldId}-basis-${paragraph.id}`}>
                            {t('polish_paper.basis_of_verification')}
                          </label>
                          <select
                            id={`${fieldId}-basis-${paragraph.id}`}
                            style={controlStyle}
                            value={basisOf({ oneBasis: oneBasis ?? undefined }, paragraph) ?? ''}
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
      {error === null || error === undefined ? null : (
        <p ref={errorRef} tabIndex={-1} role="alert" className="callout callout--danger" style={{ ...emptyStyle, marginBottom: 8 }}>
          {error}
        </p>
      )}

      {canGenerate && offerJudgments ? (
        <div role="group" aria-label={t('authorities.offer.heading')} className="callout callout--warn"
          style={{ ...fieldStyle, marginBottom: 10 }}>
          <p style={emptyStyle}>{offerWords}</p>
          <div style={buttonRowStyle}>
            <button type="button" onClick={() => { answerJudgmentsOffer(); goToAuthoritiesTab(); }}>
              {t('authorities.offer.go')}
            </button>
            <button type="button" disabled={busy || needsFact}
              onClick={() => { answerJudgmentsOffer(); onGenerate(); }}>
              {t('authorities.offer.without')}
            </button>
          </div>
        </div>
      ) : null}

      {canGenerate ? (
        <div style={buttonRowStyle}>
          <button type="button" ref={generateRef} className={primary === 'generate' && !lineIsMain ? 'btn-primary' : undefined}
            style={iconButtonStyle} aria-labelledby={`${fieldId}-draft ${fieldId}-title`}
            onClick={draftNow} disabled={busy || needsFact}>
            <Icon name="file-text" size={18} />
            <span id={`${fieldId}-draft`}>{t('stagesix_paper.draft_section')}</span>
          </button>
          {busy ? <span className="muted" style={emptyStyle}>{t('sections.drafting_now')}</span> : null}
          {busy && onStopWaiting !== undefined
            ? <button type="button" style={{ minHeight: 44 }} onClick={onStopWaiting}>{t('sections.stop_waiting')}</button>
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
          {/* A revision with fewer paragraphs than the one before: one line with the count, beside the card's own
              way back to the version before (Earlier versions). */}
          {fewerParagraphs > 0 ? (
            <p role="note" className="callout callout--warn" style={{ margin: '0 0 6px', fontSize: '0.875rem' }}>
              {fewerParagraphs === 1
                ? t('sections.fewer_paragraphs_one')
                : t('sections.fewer_paragraphs_many', { count: fewerParagraphs })}
            </p>
          ) : null}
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
              onClick={() => (mine ? setAskReplace('revise') : onRevise(instruction.trim()))}
              disabled={instructionIsBlank || busy || needsFact}
            >
              {t('polish_paper.redraft')}
            </button>
            {/* While a paragraph of this section is open in its editor, Approve is a quiet button that asks first. */}
            <button type="button" disabled={busy}
              onClick={() => {
                if (editorOpen && !approved) { setApproveAsk(true); return; }
                setApproveAsk(false);
                onApprove();
              }}
              className={primary === 'approve' && !editorOpen && !lineIsMain ? 'btn-primary' : undefined}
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
              <p role="alert" style={{ margin: 0, fontSize: '0.9375rem' }}>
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
              if (asked === 'generate') onGenerate();
              else onRevise(instruction.trim());
            }}>
              {t('paragraph_edit.ask_go')}
            </button>
            <button type="button" ref={keepWordsRef} onClick={stayInCard}>{t('paragraph_edit.ask_stay')}</button>
          </div>
        </div>
      ) : null}
      {canGenerate && draftAgainAsk ? (
        <div role="group" aria-label={t('stagesix_paper.draft_again_ask')} className="callout callout--warn"
          style={{ ...fieldStyle, marginTop: 12 }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              closeDraftAgain();
            }
          }}>
          <p style={{ ...labelStyle, fontWeight: 600 }}>{t('stagesix_paper.draft_again_ask')}</p>
          <div style={buttonRowStyle}>
            <button type="button" disabled={busy} onClick={acceptDraftAgain}>
              {t('stagesix_paper.draft_again_go')}
            </button>
            <button type="button" ref={cancelDraftAgainRef} onClick={closeDraftAgain}>
              {t('paragraph_edit.cancel')}
            </button>
          </div>
        </div>
      ) : null}
      {canGenerate && mine && judgments.replaceAsk?.sectionId === (spec.id as string) ? (
        <div role="group" aria-label={t('paragraph_edit.ask_heading')} className="callout callout--warn"
          style={{ ...fieldStyle, marginTop: 12 }}>
          <p style={{ ...labelStyle, fontWeight: 600 }}>{t('paragraph_edit.ask_heading')}</p>
          <p className="muted" style={emptyStyle}>{t('paragraph_edit.ask_body')}</p>
          <div style={buttonRowStyle}>
            <button type="button" disabled={busy} onClick={() => {
              const asked = judgments.replaceAsk;
              clearReplaceAsk();
              if (asked !== null) onRevise(asked.instruction);
            }}>
              {t('paragraph_edit.ask_go')}
            </button>
            <button type="button" onClick={() => { clearReplaceAsk(); stayInCard(); }}>
              {t('paragraph_edit.ask_stay')}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
};
