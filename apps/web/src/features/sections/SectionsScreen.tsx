import { Fragment, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import type { Basis, DocumentId, ModelSectionId, SectionSpec } from '@arzi/core/matter';
import { ONE_BASIS_SECTION, oneBasisOfSections } from '@arzi/core/oneBasis';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { revisionInForce } from '@arzi/core/sections';
import { sectionAsksBasisIn } from '@arzi/core/buildDocument';
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit';
import type { AuthorityEntry } from '@arzi/core/citations';
import type { StayTitleOverride, StayTitlePlaceholder } from '@arzi/core/stayTitle';
import type { SectionsScreenProps } from '../../contract';
import { tabIndexOf, tabStop } from '../../app/tabKeys';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { SectionCard } from './SectionCard';
import type { SectionNotice } from './SectionCard';
import { StayTitleEditor } from './StayTitleEditor';
import { DraftAllPanel } from './DraftAllPanel';
import { readDraftAllSetting } from './draftAllSetting';
import { draftAllActions } from '../../app/draftAllStore';

/** How much of a draft the check for contradictions reads. */
export type ContradictionCoverage = 'full' | 'partial' | 'none';

/** One document tab: the document and the words the tab shows. */
export interface DocumentChoice { id: DocumentId; label: string }

// A document the screen names itself: its words live in the catalogue and are looked up while rendering.
interface NamedDocumentChoice { id: DocumentId; labelKey: string }

// The two documents version 1 had, kept exactly as they were. The workspace passes the documents of the draft's own
// definition instead; a screen without them still draws the version 1 pair.
const V1_DOCUMENTS: readonly NamedDocumentChoice[] = [
  { id: 'petition', labelKey: 'sections.doc.petition' },
  { id: 'stay', labelKey: 'sections.doc.stay' },
];

// Only a model-built section can be drafted or revised; the others are put together by code.
const isModelSection = (spec: SectionSpec): spec is SectionSpec & { id: ModelSectionId } => spec.source === 'model';

const titleInLang = (t: ReturnType<typeof useT>, title: string): string => {
  const key = `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
  return Object.hasOwn(UI_CATALOGUE, key) ? t(key) : title;
};

const screenStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };

const tabListStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 };

const toolbarStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 };

const errorStyle: CSSProperties = { margin: '0 0 12px', color: 'var(--danger)', overflowWrap: 'anywhere' };

const emptyStyle: CSSProperties = { margin: 0, fontSize: 'var(--small-text, 13px)' };

const actionStyle: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6 };

/**
 * The revision instruction, held by the workspace: one box per section, and what is typed in it outlives a change
 * of document or of tab. The contract type beside SectionsScreenProps does not name these yet, so they are optional
 * here: without them the screen keeps a copy of its own rather than losing what was typed.
 */
export interface SectionsScreenInstructionProps {
  instructions?: Readonly<Partial<Record<ModelSectionId, string>>>;
  onInstruction?(sectionId: ModelSectionId, text: string): void;
  /** Given once a section has been waited for too long. */
  onStopWaiting?: () => void;
}

/**
 * The advocate's own words in a paragraph (piece N1). Optional here for the same reason as the instruction props:
 * a screen without them draws every paragraph read only, exactly as it did before.
 */
export interface SectionsScreenEditProps {
  onEditParagraph?(sectionId: SectionSpec['id'], paragraphId: string, text: string): ParagraphSnapshot | null | void;
  onUndoParagraphEdit?(sectionId: SectionSpec['id'], paragraphId: string, before: ParagraphSnapshot): void;
  /** The one step of Undo of a paragraph, when the workspace holds it for the paper and the cards alike. */
  undoOf?(sectionId: string, paragraphId: string): ParagraphSnapshot | null;
  /** The draft's authorities, for the citation check on a paragraph's Save (review 16). Absent: not checked. */
  authorities?: readonly AuthorityEntry[];
}

/**
 * Whether the matter holds a confirmed fact, and the way to the Entry tab where one is confirmed. Both optional so a
 * screen without them draws every card as it did before.
 */
export interface SectionsScreenFactProps {
  hasConfirmedFact?: boolean;
  onOpenEntry?(): void;
  /** How many contradictions stand in the draft now, once the advocate has pressed the check; null before that. */
  contradictionsFound?: number | null;
  /** How much of this document the check reads. */
  contradictionCoverage?: ContradictionCoverage;
  onOpenQuestions?(): void;
  /** Lines for one section's card: words left out by the checks, a counter paragraph left unanswered, nothing to answer. */
  sectionNotices?(sectionId: string): readonly SectionNotice[] | undefined;
  /** One choice made under a section notice (the notice opening question). */
  onNoticeChoice?(part: string, choice: 'keep' | 'print'): void;
  /** A refused draft of a section: its line stands once, at that section's card. */
  sectionError?: { sectionId: string; text: string } | null;
}

/**
 * A paragraph to open and focus (decision 5): the workspace bumps `nonce` for each request, so the same paragraph
 * asked for twice still moves the focus again. Optional so a screen without it reads exactly as before.
 */
export interface SectionsScreenFocusProps {
  focusParagraph?: { sectionId: string; paragraphId: string; nonce: number; basis?: boolean } | null;
  /** Called once the screen has carried out a `focusParagraph` request, so the workspace can clear it. */
  onFocusUsed?(): void;
  /**
   * A section's "Tell Arzi what to change" box to focus (the notice above the cards asks for it): the workspace bumps
   * `nonce` for each request, so the same box asked for twice still moves the focus again.
   */
  focusInstruction?: { sectionId: string; nonce: number } | null;
  /** Called once the screen has carried out a `focusInstruction` request, so the workspace can clear it. */
  onInstructionFocusUsed?(): void;
}

/** One paragraph's editor, open on the paper or on the cards (the workspace holds which and where). */
export interface OpenParagraphEditor { sectionId: string; paragraphId: string }

/**
 * The paragraph editors open on the cards, when the workspace holds them: one editor per paragraph app-wide, so a
 * paragraph open on the paper is not in this list and its card editor stays closed. Both optional: without them
 * each card editor keeps its own open state, as before.
 */
export interface SectionsScreenEditorProps {
  openEditors?: readonly OpenParagraphEditor[];
  onEditorOpen?(sectionId: string, paragraphId: string, open: boolean): void;
}

/**
 * The stay application's title lines, edited beside the stay application section (piece p6-stay-title). Both
 * optional: a screen without them draws no editor, exactly as before.
 */
export interface SectionsScreenStayTitleProps {
  stayTitleDefault?: readonly string[];
  stayTitlePlaceholders?: readonly StayTitlePlaceholder[];
  stayTitleOverride?: StayTitleOverride | null;
  /** The title as the paper prints it (placeholders filled) and the placeholders that could not be filled. */
  stayTitlePreview?: { readonly lines: readonly string[]; readonly missing: readonly string[] };
  onStayTitleOverride?(lines: readonly string[] | null): void;
}

// The sections of one document. State and persistence belong to the workspace: this screen only
// shows what it is given and reports every action through a prop.
// baseParagraphs (the paragraphs a citation sits in) is served by the workspace, which holds the
// CiteOccurrence for each citation; this screen passes the text it is given straight through.
// A name in a narrow row that may wrap only between its words, never letter by letter.
const wholeWordsStyle = { flex: '0 1 auto', overflowWrap: 'normal', wordBreak: 'normal' } as const;

export const SectionsScreen = ({
  catalogue,
  document,
  onDocument,
  sections,
  labels,
  render,
  busy,
  onStopWaiting,
  error,
  instructions,
  onGenerate,
  onRevise,
  onInstruction,
  onSelectRevision,
  onApprove,
  onAnalyzeContradictions,
  onSetBasis,
  onEditParagraph,
  onUndoParagraphEdit,
  undoOf,
  authorities,
  hasConfirmedFact,
  onOpenEntry,
  sectionNotices,
  onNoticeChoice,
  contradictionsFound = null,
  contradictionCoverage = 'full',
  onOpenQuestions,
  sectionError = null,
  documents = V1_DOCUMENTS,
  focusParagraph = null,
  onFocusUsed,
  focusInstruction = null,
  onInstructionFocusUsed,
  openEditors,
  onEditorOpen,
  stayTitleDefault,
  stayTitlePlaceholders,
  stayTitleOverride = null,
  stayTitlePreview,
  onStayTitleOverride,
  lineIsMain = false,
}: SectionsScreenProps & SectionsScreenInstructionProps & SectionsScreenEditProps & SectionsScreenFactProps
  & SectionsScreenFocusProps & SectionsScreenEditorProps & SectionsScreenStayTitleProps
  & { documents?: readonly (DocumentChoice | NamedDocumentChoice)[]; lineIsMain?: boolean }) => {
  const t = useT();
  const draftAllOn = readDraftAllSetting().enabled;
  const draftBasisId = useId();
  const selectedBasisId = useId();
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [bulkBasis, setBulkBasis] = useState<Basis | ''>('');
  // The same section id (and paragraph id) appears in several papers, so a tick or a chosen basis for selected
  // paragraphs belongs to the open document only and is cleared when the advocate switches paper.
  useEffect(() => {
    setPicked(new Set());
    setBulkBasis('');
  }, [document]);
  const oneBasis = oneBasisOfSections(sections);
  // Catalogue order is the order on the page: filter, never sort. The same section key appears in many definitions,
  // so the open paper's own specs are the ones the screen reads below.
  const shown = catalogue.filter((spec) => spec.document === document);
  // Every paragraph the draft-wide choice covers: those in a section of the open paper that asks for a basis and
  // that state none of their own. The catalogue names the same section in several definitions, so the sections are
  // gathered once by id before their paragraphs are read. Its full text is shown beside the choice so the advocate
  // can confirm the basis with the deponent.
  const covered = oneBasis === null ? [] : (() => {
    const asking = new Map<string, SectionSpec>();
    for (const spec of shown) {
      if (asking.has(spec.id) || !sectionAsksBasisIn(sections, spec.document, spec.id)) continue;
      asking.set(spec.id, spec);
    }
    return [...asking.values()].flatMap((spec) => {
      const current = revisionInForce(sections[spec.id]);
      if (current === null) return [];
      return current.paragraphs
        .filter((paragraph) => paragraph.basis === null && paragraph.basisNotSet !== true && paragraph.text.trim() !== '')
        .map((paragraph) => ({
          key: `${spec.id}-${paragraph.id}`,
          label: labels.get(paragraph.id),
          text: render(paragraph.text),
        }));
    });
  })();
  // Every sworn paragraph the open paper asks a basis for, with its whole text: the advocate ticks the ones to
  // change together in the same panel. No control ticks them all.
  const selectable = (() => {
    const asking = new Map<string, SectionSpec>();
    for (const spec of shown) {
      if (asking.has(spec.id) || !sectionAsksBasisIn(sections, spec.document, spec.id)) continue;
      asking.set(spec.id, spec);
    }
    return [...asking.values()].flatMap((spec) => {
      const current = revisionInForce(sections[spec.id]);
      if (current === null) return [];
      const sectionTitle = titleInLang(t, spec.title);
      return current.paragraphs
        .filter((paragraph) => paragraph.text.trim() !== '')
        .map((paragraph) => ({
          key: `${spec.id}\u0000${paragraph.id}`,
          sectionId: spec.id,
          paragraphId: paragraph.id,
          label: labels.get(paragraph.id),
          sectionTitle,
          text: render(paragraph.text),
          basisNotSet: paragraph.basisNotSet === true,
        }));
    });
  })();
  const selected = selectable.filter((entry) => picked.has(entry.key));
  const applies = selected.filter((entry) => !entry.basisNotSet);
  const basisOptions: readonly { value: Basis; labelKey: string }[] = [
    { value: 'personal_knowledge', labelKey: 'sections.basis.personal_knowledge' },
    { value: 'records', labelKey: 'sections.basis.records' },
    { value: 'legal_advice', labelKey: 'sections.basis.legal_advice' },
  ];
  // A document choice the workspace sends carries its own label, which is data and is never translated.
  const labelOf = (entry: DocumentChoice | NamedDocumentChoice): string =>
    ('labelKey' in entry ? t(entry.labelKey) : entry.label);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  // The words of the last answer, set once after each press of the check.
  const pressed = useRef(false);
  const [presses, setPresses] = useState(0);
  const [said, setSaid] = useState('');
  const answer = contradictionsFound === null ? ''
    : contradictionCoverage === 'none' ? t('sections.contradictions_none_read')
      : [contradictionsFound === 0 ? (contradictionCoverage === 'full' ? t('interview.no_contradictions') : '')
        : contradictionsFound === 1 ? t('sections.contradictions_one')
          : t('sections.contradictions_many', { count: contradictionsFound }),
      contradictionCoverage === 'full' ? '' : t('sections.contradictions_not_covered')].filter((part) => part !== '').join(' ');
  // A switch to another document drops an answer still waiting to be said.
  useEffect(() => { pressed.current = false; setSaid(''); }, [document]);
  useEffect(() => {
    // A count that changes while the advocate edits retires the old words; only a press puts new ones in.
    if (!pressed.current) { setSaid(''); return; }
    if (contradictionsFound === null) return;
    // A moment after the clearing, so a reader hears the same answer again on a second press.
    const timer = window.setTimeout(() => { pressed.current = false; setSaid(answer); }, 100);
    return () => window.clearTimeout(timer);
  }, [presses, answer, contradictionsFound]);
  // Stands in only when the workspace holds no instruction of its own for this render.
  const [held, setHeld] = useState<Readonly<Record<string, string>>>({});
  const instructionOf = (sectionId: string): string => instructions?.[sectionId as ModelSectionId] ?? held[sectionId] ?? '';
  const writeInstruction = (sectionId: ModelSectionId, text: string): void => {
    if (onInstruction !== undefined) onInstruction(sectionId, text);
    else setHeld((copy) => ({ ...copy, [sectionId]: text }));
  };

  // Decision 5: when the workspace asks for a paragraph, it is shown in its own document, scrolled into view and
  // given the focus. The callbacks live in refs so a caller making them anew on every render cannot restart the
  // effect, and the nonce remembers the request already carried out.
  const catalogueRef = useRef(catalogue);
  catalogueRef.current = catalogue;
  const onDocumentRef = useRef(onDocument);
  onDocumentRef.current = onDocument;
  const focusedNonce = useRef<number | null>(null);
  const onFocusUsedRef = useRef(onFocusUsed);
  onFocusUsedRef.current = onFocusUsed;
  useEffect(() => {
    if (focusParagraph === null) {
      focusedNonce.current = null;
      return;
    }
    if (focusedNonce.current === focusParagraph.nonce) return;
    const sectionEl = globalThis.document.getElementById(`section-${focusParagraph.sectionId}`);
    if (focusParagraph.paragraphId === '') {
      // An empty paragraph id asks for the section card itself: scroll it into view and focus its heading.
      if (sectionEl === null) {
        const spec = catalogueRef.current.find((entry) => entry.id === focusParagraph.sectionId);
        if (spec !== undefined && spec.document !== document) onDocumentRef.current(spec.document);
        return;
      }
      const heading = sectionEl.querySelector<HTMLElement>('h2');
      const target = heading ?? sectionEl;
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      focusedNonce.current = focusParagraph.nonce;
      if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'center' });
      target.focus();
      onFocusUsedRef.current?.();
      return;
    }
    const wanted = `paragraph-${focusParagraph.paragraphId}`;
    // Paragraph ids repeat across sections, so the paragraph is looked for inside its own section card.
    const inSection = sectionEl === null ? null
      : Array.from(sectionEl.querySelectorAll<HTMLElement>('li[id]')).find((item) => item.id === wanted) ?? null;
    const target = inSection ?? (sectionEl === null ? globalThis.document.getElementById(wanted) : null);
    if (target === null) {
      const spec = catalogueRef.current.find((entry) => entry.id === focusParagraph.sectionId);
      if (spec !== undefined && spec.document !== document) onDocumentRef.current(spec.document);
      return;
    }
    focusedNonce.current = focusParagraph.nonce;
    // A repair to a sworn paragraph without a basis puts the keyboard on that paragraph's basis choice.
    const basis = focusParagraph.basis === true ? target.querySelector<HTMLElement>('select') : null;
    const focusTarget = basis ?? target;
    if (typeof focusTarget.scrollIntoView === 'function') focusTarget.scrollIntoView({ block: 'center' });
    focusTarget.focus();
    onFocusUsedRef.current?.();
  }, [focusParagraph, document]);

  // The notice above the cards asks for a section's instruction box (its "Keep it"): once its card is on screen it is
  // scrolled into view and given the focus, the same way a paragraph is, and the workspace is told the request is done.
  const focusedInstructionNonce = useRef<number | null>(null);
  const onInstructionFocusUsedRef = useRef(onInstructionFocusUsed);
  onInstructionFocusUsedRef.current = onInstructionFocusUsed;
  useEffect(() => {
    if (focusInstruction === null) {
      focusedInstructionNonce.current = null;
      return;
    }
    if (focusedInstructionNonce.current === focusInstruction.nonce) return;
    const sectionEl = globalThis.document.getElementById(`section-${focusInstruction.sectionId}`);
    if (sectionEl === null) {
      const spec = catalogueRef.current.find((entry) => entry.id === focusInstruction.sectionId);
      if (spec !== undefined && spec.document !== document) onDocumentRef.current(spec.document);
      return;
    }
    const box = sectionEl.querySelector<HTMLTextAreaElement>('textarea[data-instruction-box]');
    if (box === null) return;
    focusedInstructionNonce.current = focusInstruction.nonce;
    if (typeof box.scrollIntoView === 'function') box.scrollIntoView({ block: 'center' });
    box.focus();
    onInstructionFocusUsedRef.current?.();
  }, [focusInstruction, document]);

  // Arrow keys, Home and End move inside the document list; only the current one is a tab stop.
  const moveTab = (event: KeyboardEvent<HTMLDivElement>): void => {
    const index = documents.findIndex((entry) => entry.id === document);
    const next = tabIndexOf(event.key, index, documents.length);
    if (next === null) return;
    const target = documents[next];
    if (target === undefined) return;
    event.preventDefault();
    onDocument(target.id);
    tabRefs.current[target.id]?.focus();
  };

  return (
    <div style={screenStyle}>
      <div role="tablist" aria-label={t('sections.documents_label')} style={tabListStyle} onKeyDown={moveTab}>
        {documents.map((entry) => (
          <button
            key={entry.id}
            ref={(el) => {
              tabRefs.current[entry.id] = el;
            }}
            id={`document-tab-${entry.id}`}
            type="button"
            role="tab"
            aria-selected={document === entry.id}
            aria-controls={`document-panel-${entry.id}`}
            tabIndex={tabStop(document === entry.id)}
            onClick={() => onDocument(entry.id)}
          >
            {labelOf(entry)}
          </button>
        ))}
      </div>

      {/* One choice for the whole draft: empty until the advocate picks, used for every sworn paragraph with no basis
          of its own, and the verification words that choice produces stand beside it. */}
      <div style={{ marginBottom: 12, maxWidth: 420 }}>
        <label style={{ display: 'block', fontSize: '0.875rem', marginBottom: 4 }} htmlFor={draftBasisId}>
          {t('sections.basis_draft')}
        </label>
        <p className="muted" style={{ margin: '0 0 4px', fontSize: 'var(--small-text, 13px)' }}>{t('sections.basis_draft_hint')}</p>
        <select
          id={draftBasisId}
          style={{ boxSizing: 'border-box', display: 'block', width: '100%', padding: '6px 8px', fontSize: '1rem' }}
          value={oneBasis ?? ''}
          disabled={busy !== null}
          onChange={(event) => {
            const value = event.target.value;
            onSetBasis(ONE_BASIS_SECTION, null, value === '' ? null : value as Basis);
          }}
        >
          <option value="">{t('sections.basis_not_set')}</option>
          {basisOptions.map((option) => (
            <option key={option.value} value={option.value}>{t(option.labelKey)}</option>
          ))}
        </select>
        {oneBasis === null ? null : (
          <>
            <p style={{ margin: '4px 0 0', fontSize: 'var(--small-text, 13px)' }}>
              {t('sections.basis_verification_words', { words: t(`sections.basis_verification.${oneBasis}`) })}
            </p>
            {covered.length === 0 ? null : (
              <ul aria-label={t('sections.basis_draft_paragraphs')}
                style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 'var(--small-text, 13px)' }}>
                {covered.map((entry) => (
                  <li key={entry.key}>
                    {entry.label === undefined ? null : <span style={{ marginRight: 4 }}>{entry.label}</span>}
                    <span>{entry.text}</span>
                  </li>
                ))}
              </ul>
            )}
            <p style={{ margin: '4px 0 0', fontSize: 'var(--small-text, 13px)' }}>{t('sections.basis_draft_confirm')}</p>
          </>
        )}
        {selectable.length === 0 ? null : (
        <div role="group" aria-label={t('sections.basis_selected_title')}
          style={{ marginTop: 12, borderTop: '1px solid var(--border, #ddd)', paddingTop: 8 }}>
          <p style={{ margin: '0 0 4px', fontSize: '0.875rem', fontWeight: 600 }}>{t('sections.basis_selected_title')}</p>
          <ul aria-label={t('sections.basis_selected_list')}
            style={{ listStyle: 'none', margin: '0 0 8px', padding: 0, fontSize: 'var(--small-text, 13px)' }}>
            {selectable.map((entry) => (
              <li key={entry.key}>
                <label style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={picked.has(entry.key)}
                    disabled={busy !== null || entry.basisNotSet}
                    onChange={() => setPicked((old) => {
                      const next = new Set(old);
                      if (next.has(entry.key)) next.delete(entry.key);
                      else next.add(entry.key);
                      return next;
                    })} />
                  {/* The section's name and the label break only between words; the paragraph takes the rest. */}
                  <span className="muted" style={wholeWordsStyle}>{entry.sectionTitle}</span>
                  {entry.label === undefined ? null : <span style={wholeWordsStyle}>{entry.label}</span>}
                  <span title={entry.sectionTitle} style={{ flex: '1 1 0', minWidth: 0 }}>{entry.text}</span>
                  {entry.basisNotSet ? <span className="muted">{t('sections.basis_selected_not_set')}</span> : null}
                </label>
              </li>
            ))}
          </ul>
          <label style={{ display: 'block', fontSize: '0.875rem', marginBottom: 4 }} htmlFor={selectedBasisId}>
            {t('sections.basis_selected_choose')}
          </label>
          <select
            id={selectedBasisId}
            style={{ boxSizing: 'border-box', display: 'block', width: '100%', padding: '6px 8px', fontSize: '1rem' }}
            value={bulkBasis}
            disabled={busy !== null}
            onChange={(event) => {
              const value = event.target.value;
              setBulkBasis(value === '' ? '' : value as Basis);
            }}
          >
            <option value="">{t('sections.basis_choose')}</option>
            {basisOptions.map((option) => (
              <option key={option.value} value={option.value}>{t(option.labelKey)}</option>
            ))}
          </select>
          {bulkBasis === '' || applies.length === 0 ? null : (
            <p style={{ margin: '4px 0 0', fontSize: 'var(--small-text, 13px)' }}>
              {t('sections.basis_verification_words', { words: t(`sections.basis_verification.${bulkBasis}`) })}
            </p>
          )}
          <button
            type="button"
            style={{ ...actionStyle, marginTop: 6 }}
            disabled={busy !== null || bulkBasis === '' || applies.length === 0}
            onClick={() => {
              if (bulkBasis === '') return;
              for (const entry of applies) onSetBasis(entry.sectionId, entry.paragraphId, bulkBasis);
              setPicked(new Set());
              setBulkBasis('');
            }}
          >
            {t('sections.basis_selected_apply')}
          </button>
        </div>
        )}
      </div>

      <div style={toolbarStyle}>
        <button type="button" style={actionStyle} onClick={() => { pressed.current = true; setSaid(''); setPresses((n) => n + 1); onAnalyzeContradictions(); }}
          disabled={busy !== null}>
          <Icon name="scale" size={18} />
          {t('sections.check_contradictions')}
        </button>
        {/* The answer stands beside the button that asked for it, with the way to the findings. */}
        <p aria-hidden={said === answer && said !== '' ? true : undefined}
          style={{ margin: 0, alignSelf: 'center', minWidth: 0, overflowWrap: 'anywhere' }}>
          {answer === '' ? null : answer}
        </p>
        {/* Said once per press, so a count that changes while the advocate edits is not read out again. */}
        <p role="status" className="visually-hidden">{said}</p>
        {contradictionsFound !== null && contradictionsFound > 0 && onOpenQuestions !== undefined ? (
          <button type="button" onClick={onOpenQuestions}>{t('sections.contradictions_open')}</button>
        ) : null}
        {draftAllOn ? (
          <button type="button" onClick={() => draftAllActions.start(document)} disabled={busy !== null}>
            {t('sections.draft_all.button')}
          </button>
        ) : null}
      </div>

      {draftAllOn ? <DraftAllPanel /> : null}

      {error !== null ? (
        <p role="alert" className="callout callout--danger" style={errorStyle}>
          {error}
        </p>
      ) : null}

      {shown.length === 0 ? <p className="muted" style={emptyStyle}>{t('sections.no_sections')}</p> : null}

      {/* One panel per document, so every document tab points at a panel and back. Only the shown document's cards
          are mounted, as before: a press on a tab changes which list is drawn, never what is held in it. */}
      {documents.map((entry) => (
        <div
          key={entry.id}
          role="tabpanel"
          id={`document-panel-${entry.id}`}
          aria-labelledby={`document-tab-${entry.id}`}
          hidden={document !== entry.id}
        >
          {document !== entry.id ? null : shown.map((spec) => (
            <Fragment key={spec.id}>
              {spec.id === 'stay_application' && stayTitleDefault !== undefined && onStayTitleOverride !== undefined ? (
                <StayTitleEditor
                  defaultLines={stayTitleDefault}
                  placeholders={stayTitlePlaceholders}
                  override={stayTitleOverride}
                  preview={stayTitlePreview ?? null}
                  onChange={onStayTitleOverride}
                />
              ) : null}
              <SectionCard
              lineIsMain={lineIsMain}
              spec={spec}
              draft={sections[spec.id]}
              notices={sectionNotices?.(spec.id)}
              {...(onNoticeChoice === undefined ? {} : { onNoticeChoice })}
              labels={labels}
              render={render}
              busy={busy === spec.id}
              error={sectionError !== null && sectionError.sectionId === spec.id ? sectionError.text : null}
              onStopWaiting={onStopWaiting}
              instruction={instructionOf(spec.id)}
              onGenerate={() => {
                if (isModelSection(spec)) onGenerate(spec.id);
              }}
              onRevise={(instruction) => {
                if (isModelSection(spec)) onRevise(spec.id, instruction);
              }}
              onInstruction={(text) => {
                if (isModelSection(spec)) writeInstruction(spec.id, text);
              }}
              onSelectRevision={(rev) => onSelectRevision(spec.id, rev)}
              onApprove={() => onApprove(spec.id)}
              onSetBasis={(paragraphId, basis) => onSetBasis(spec.id, paragraphId, basis)}
              oneBasis={oneBasis}
              hasConfirmedFact={hasConfirmedFact}
              onOpenEntry={onOpenEntry}
              onEditParagraph={onEditParagraph === undefined ? undefined
                : (paragraphId, text) => onEditParagraph(spec.id, paragraphId, text)}
              onUndoParagraphEdit={onUndoParagraphEdit === undefined ? undefined
                : (paragraphId, before) => onUndoParagraphEdit(spec.id, paragraphId, before)}
              {...(undoOf === undefined ? {} : { undoOf: (paragraphId: string) => undoOf(spec.id, paragraphId) })}
              {...(authorities === undefined ? {} : { authorities })}
              {...(openEditors === undefined || onEditorOpen === undefined ? {} : {
                openParagraphs: openEditors.filter((open) => open.sectionId === spec.id).map((open) => open.paragraphId),
                onParagraphOpen: (paragraphId: string, open: boolean) => onEditorOpen(spec.id, paragraphId, open),
              })}
              />
            </Fragment>
          ))}
        </div>
      ))}
    </div>
  );
};
