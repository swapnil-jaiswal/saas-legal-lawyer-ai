// Sections read as the petition on paper (decision 6.3, cut 1). The paragraphs are text the advocate can select and
// copy; a visible "Edit paragraph" button beside each one opens the paragraph editor in place of that paragraph, on
// the paper (cut 2, the owner's decision): the same editor the cards use, with its Save, Cancel and Escape, its
// unsaved-edit report and its drafting lock. The workspace holds which editors are open, so a paragraph is never
// open on the paper and on its card at once. The readings are the
// document's sections in catalogue order, with every paragraph text passed through `render` and its label from
// `labels`, as the section cards draw them. Only a model-built section offers "Draft this section": the sections
// put together by code say where they come from instead.
//
// Phone round (item 4 and 5): "Review <section>" at the top takes the reader to the first section that waits for
// approval, with the keyboard closed; each Outline row is a 48 px button that jumps to its section; below 640 px the
// sheet runs edge to edge (paperSheet.css). While an editor of a section is open, its Approve is a quiet button that
// asks to save or cancel first.
//
// Final design check (items 4 and 11): on a phone the stack above the draft is one 48 px row, the two-part
// "Reading | Edit" switch beside an Outline button that opens the outline in a SideSheet, with "View citations" in
// that sheet and the note on the reading view at its foot; on a laptop "Review <section>" and "Draft the next
// section" stand in one row with an 8 px gap and the outline is a rail on the white card ground (paperSheet.css).
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit';
import type { AuthorityEntry } from '@arzi/core/citations';
import { staleWords } from './staleReason';
import type { Basis, MatterBodyV1, SectionDraft, SectionSpec } from '@arzi/core/matter';
import { hindiHeading } from '@arzi/core/hindiPrint';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { CourtTemplateV1, IndexColumnKey } from '@arzi/core/courtFormat';
import { printsListOfDates, sectionAsksBasisIn } from '@arzi/core/buildDocument';
import { CHRONOLOGY_COLUMN_FIELD, chronologyDateText, printedChronology, unconfirmedChronology } from '@arzi/core/printedTexts';
import { paperChoicesOf } from '@arzi/core/paperChoices';
import { draftNumerals } from '@arzi/core/draftLanguage';
import { revisionInForce } from '@arzi/core/sections';
import { basisOf, oneBasisOfSections } from '@arzi/core/oneBasis';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { CITE_MARKER_SOURCE } from '@arzi/core/citations';
import type { SectionsScreenProps } from '../../contract';
import type { DraftView, EntryStep } from '../../app/stages';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { subscribeCardsView, takeCardsViewRequest } from '../authorities/petitionJudgmentsStore';
import { SheetFootContext, SideSheet } from '../../ui/SideSheet';
import { sheetStepPending, whenSheetClosed } from '../../app/navHistory';
import { paperCitationStyle, paperCitationText } from '../authorities/paperCitation';
import type { PaperCitationLinkProps } from '../authorities/paperCitation';
import { SectionParagraphEditor } from './ParagraphEditor';
import type { OpenParagraphEditor } from './SectionsScreen';
import './paperSheet.css';

/**
 * A section title is a word of the screen and reads in the interface language; the title the definition carries and
 * the title the file prints never change with the language, as on the section card.
 */
export const titleInLang = (t: ReturnType<typeof useT>, title: string): string => {
  const key = `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
  return Object.hasOwn(UI_CATALOGUE, key) ? t(key) : title;
};

/**
 * The List of dates as the Word file prints it (buildDocument's listOfDatesSection): the template's heading and
 * columns, one row per printed chronology entry, and the count of rows still waiting for the advocate's check.
 * `prints` false: the filing order or the template leaves the list out, so the paper shows none.
 */
export interface PaperListOfDates {
  prints: boolean;
  /** The heading the file prints; null draws the section's own title. */
  title: string | null;
  columns: readonly { key: IndexColumnKey; label: string }[];
  /** Each cell's words; `rendered` cells are the advocate's text and pass through `render` like a paragraph. */
  rows: readonly { id: string; cells: readonly { text: string; rendered: boolean }[] }[];
  waiting: number;
}

/** The paper's List of dates, worked out from the template the same way buildDocument does. */
export const paperListOfDates = (
  matter: MatterBodyV1, template: CourtTemplateV1 | null, definition: DocTypeDefinition | null,
): PaperListOfDates => {
  const waiting = unconfirmedChronology(matter).length;
  // The date rule the file prints with: the words written when that box is filled, else the calendar date in the
  // document's own date style, so the paper on the screen shows the date the Word file prints.
  const style = paperChoicesOf(matter).dateStyle;
  const lang = matter.draftLanguage ?? 'en';
  const numerals = draftNumerals(matter);
  if (template === null) {
    // No template resolved: no file can be written, so the paper keeps the plain Date and Event it always showed.
    return { prints: true, title: null, columns: [], waiting,
      rows: printedChronology(matter).map((entry) => ({ id: entry.id, cells: [
        { text: chronologyDateText(entry, style, lang, numerals), rendered: true }, { text: entry.event, rendered: true }] })) };
  }
  if (!printsListOfDates(definition, template)) return { prints: false, title: null, columns: [], rows: [], waiting };
  const columns = template.listOfDates.columns.map((column) => ({ key: column.key, label: column.label }));
  const rows = printedChronology(matter).map((entry, at) => ({
    id: entry.id,
    cells: columns.map((column) => {
      switch (CHRONOLOGY_COLUMN_FIELD[column.key]) {
        case 'serial': return { text: String(at + 1), rendered: false };
        case 'dateText': return { text: chronologyDateText(entry, style, lang, numerals), rendered: true };
        case 'event': return { text: entry.event, rendered: true };
        case 'annexure': return { text: matter.annexures.find((a) => a.id === entry.annexureId)?.label ?? '', rendered: false };
        case 'page': return { text: '', rendered: false };
      }
    }),
  }));
  const heading = template.sectionTitles.list_of_dates ?? template.listOfDates.title;
  // A Hindi paper prints this heading in Hindi, as buildDocument does.
  const title = lang === 'hi' ? (hindiHeading(heading, 'list_of_dates') ?? heading) : heading;
  return { prints: true, title, columns, rows, waiting };
};

export interface PaperSheetProps extends PaperCitationLinkProps {
  catalogue: SectionsScreenProps['catalogue'];
  document: SectionsScreenProps['document'];
  sections: SectionsScreenProps['sections'];
  labels: SectionsScreenProps['labels'];
  render: SectionsScreenProps['render'];
  /** True from 1024 px: 760 px sheet plus 220 px outline rail. False: full-width sheet, outline above it. */
  wide: boolean;
  onOpenParagraph(sectionId: string, paragraphId: string): void;
  onOpenSection(sectionId: string): void;
  /** The same step as a card's own Draft: opens the "What will be sent" sheet for that section. */
  onDraftSection?(sectionId: string): void;
  /** The rows the Word file prints in the List of dates (printedChronology): the paper shows the same rows. */
  chronology?: readonly { id: string; dateText: string; event: string }[];
  /** The List of dates as the file prints it (paperListOfDates); when given it wins over `chronology`. */
  listOfDates?: PaperListOfDates;
  /** The section being drafted now: its Approve waits, as on the card. */
  busy?: string | null;
  /**
   * The paragraphs whose editor is open on the paper (the workspace holds them). Each draws the paragraph editor in
   * place of its paragraph; without `onEditParagraph` the paper edits nothing and draws none.
   */
  editing?: readonly OpenParagraphEditor[];
  /** Stores the advocate's words in a paragraph, as the cards do; absent: the paper offers no editor in place. */
  onEditParagraph?(sectionId: string, paragraphId: string, text: string): ParagraphSnapshot | null | void;
  onUndoParagraphEdit?(sectionId: string, paragraphId: string, before: ParagraphSnapshot): void;
  /**
   * The one step of Undo of a paragraph, held by the workspace so a save on the paper (which closes and unmounts the
   * editor) still offers it: an Undo button stands beside that paragraph's "Edit paragraph", here and on its card.
   */
  undoOf?(sectionId: string, paragraphId: string): ParagraphSnapshot | null;
  /** The editor on the paper closed (Save, Cancel, Escape, Discard): the workspace forgets it. */
  onCloseParagraph?(sectionId: string, paragraphId: string): void;
  /** The paragraph (or, with an empty paragraph id, the section) the paper was left from: focused when it opens. */
  returnTo?: { sectionId: string; paragraphId: string } | null;
  /** Called once the paper has read a `returnTo` on opening, so the workspace can clear it: a later visit to the
   *  paper then does not jump to an old paragraph. */
  onReturnUsed?(): void;
  /** The way to Brief > Facts and dates, offered when the List of dates has no row. */
  onAddDates?(): void;
  /** Approve a drafted section from the paper; without it the paper offers no approval. */
  onApprove?(sectionId: string): void;
  /** Set the basis of verification of a paragraph from the paper; without it the paper offers no basis. */
  onSetBasis?(sectionId: string, paragraphId: string, basis: Basis | null): void;
  /**
   * Whether a citation marker points at an authority on the list. Together with onOpenAuthority it turns the
   * citation into navy underlined words that open the authority; a marker of an authority not on the list stays text.
   */
  isListedAuthority?(authorityId: string): boolean;
  /** The draft's authorities, for the citation check on a paragraph's Save (review 16). Absent: not checked. */
  authorities?: readonly AuthorityEntry[];
  /**
   * The reading view on a phone (not wide): the view being shown and the way to change it. The two-part
   * "Reading | Edit" switch takes the one 48 px row above the paper; absent, the row holds only "Outline".
   */
  view?: DraftView;
  onView?(next: DraftView): void;
  /** On a phone, the way from the outline sheet to the cited authorities ("View citations"); absent, no link. */
  onViewCitations?(): void;
  /**
   * The Brief step a part the app builds itself (cause title, list of dates) is filled from: the link on an empty
   * code-built section opens that step in the Brief stage. Absent: the section names its source without a link.
   */
  onOpenBriefStep?(step: EntryStep): void;
}

/** The note "Reading view, not the final Word layout" at the foot of the outline sheet (piece L, item 4). */
const OutlineFootNote = ({ note }: { note: string }) => {
  const foot = useContext(SheetFootContext);
  if (foot === null) return null;
  return createPortal(<p className="paper-sheet__note">{note}</p>, foot);
};

/**
 * The words of a paragraph with each citation of a listed authority as a navy underlined link (Fable 14, Astra 10).
 * Every piece still passes through `render`, so the words are exactly the ones the paper shows without links.
 */
const paragraphWords = (
  text: string,
  paragraphId: string,
  render: (text: string) => string,
  onOpenAuthority: PaperCitationLinkProps['onOpenAuthority'],
  isListed: ((authorityId: string) => boolean) | undefined,
): ReactNode => {
  if (onOpenAuthority === undefined || isListed === undefined) return render(text);
  const marker = new RegExp(CITE_MARKER_SOURCE, 'g');
  const parts: ReactNode[] = [];
  let from = 0;
  let hit: RegExpExecArray | null;
  while ((hit = marker.exec(text)) !== null) {
    const authorityId = hit[1] ?? '';
    // A zero-length match never happens for a marker, but the loop still moves on so it can never stand still.
    if (hit[0].length === 0) { marker.lastIndex += 1; continue; }
    if (!isListed(authorityId)) continue;
    const start = hit.index;
    if (start > from) parts.push(render(text.slice(from, start)));
    parts.push(
      <button key={`${authorityId}-${start}`} type="button" className="paper-sheet__cite" style={paperCitationStyle}
        data-cite={`${paragraphId}:${String(start)}`}
        onClick={() => onOpenAuthority(authorityId, paragraphId, start)}>
        {paperCitationText(render(hit[0]))}
      </button>,
    );
    from = start + hit[0].length;
  }
  if (parts.length === 0) return render(text);
  if (from < text.length) parts.push(render(text.slice(from)));
  return parts;
};

/** The citation marker that starts at `start` in a paragraph's text: {{cite:<authority>#<passage>}}, or null. */
export const citedAt = (text: string, start: number): { authorityId: string; passageId: string } | null => {
  const marker = new RegExp(CITE_MARKER_SOURCE, 'y');
  marker.lastIndex = start;
  const hit = marker.exec(text);
  return hit === null ? null : { authorityId: hit[1] ?? '', passageId: hit[2] ?? '' };
};

const BASIS_OPTIONS: readonly { value: Basis; labelKey: string }[] = [
  { value: 'personal_knowledge', labelKey: 'sections.basis.personal_knowledge' },
  { value: 'records', labelKey: 'sections.basis.records' },
  { value: 'legal_advice', labelKey: 'sections.basis.legal_advice' },
];

/**
 * The focus back on the paper for `key` (section:paragraph): the text box of that paragraph's editor when it is open
 * on the paper (for a whole section, the first editor open in it), else its Edit button when it can take the focus,
 * else the paragraph itself, else its section's heading (tabIndex -1, out of the Tab order), so the focus never falls
 * to the page.
 */
const focusOnPaper = (root: HTMLElement, key: string, sectionId: string): void => {
  const editing = Array.from(root.querySelectorAll<HTMLElement>('[data-editing]')).find((el) =>
    (key === `${sectionId}:` ? el.dataset.editing?.startsWith(key) === true : el.dataset.editing === key));
  const box = editing?.querySelector<HTMLTextAreaElement>('textarea:not([disabled])') ?? null;
  if (box !== null) {
    if (typeof box.scrollIntoView === 'function') box.scrollIntoView({ block: 'center' });
    box.focus();
    return;
  }
  const button = Array.from(root.querySelectorAll<HTMLElement>('[data-return]')).find((el) => el.dataset.return === key);
  const usable = button !== undefined && !(button instanceof HTMLButtonElement && button.disabled);
  const target: HTMLElement | undefined = usable ? button
    : Array.from(root.querySelectorAll<HTMLElement>('[data-return-para]')).find((el) => el.dataset.returnPara === key)
      ?? Array.from(root.querySelectorAll<HTMLElement>('[data-return-section]'))
        .find((el) => el.dataset.returnSection === sectionId);
  if (target === undefined) return;
  if (!usable && !target.hasAttribute('tabindex')) target.tabIndex = -1;
  if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'center' });
  target.focus();
};

/**
 * Takes the reader to a section of the paper: any open keyboard closes (the focused box lets go), the section's top
 * comes into view and its heading (or, for a one-row empty section, the section) takes the focus without a scroll of
 * its own, so a screen reader lands there too.
 */
const jumpToSection = (root: HTMLElement | null, sectionId: string): void => {
  if (root === null) return;
  const section = Array.from(root.querySelectorAll<HTMLElement>('[data-paper-section]'))
    .find((el) => el.dataset.paperSection === sectionId);
  if (section === undefined) return;
  const active = globalThis.document.activeElement;
  if (active instanceof HTMLElement && active !== globalThis.document.body) active.blur();
  const target = section.querySelector<HTMLElement>('[data-return-section]') ?? section;
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  if (typeof section.scrollIntoView === 'function') section.scrollIntoView({ block: 'start' });
  target.focus({ preventScroll: true });
};

/** Where an automatic part is filled from in the Brief: the step and the label of the link to it. */
const BRIEF_PLACE: Readonly<Record<string, { step: EntryStep; labelKey: string }>> = {
  cause_title: { step: 'parties', labelKey: 'stagesix_brief.step.parties' },
  list_of_dates: { step: 'facts', labelKey: 'polish_entry.step.facts' },
};

const statusKey = (spec: SectionSpec, draft: SectionDraft | undefined, hasText: boolean): string => {
  // A part the app builds itself is filled from the Brief when the file is made, never drafted by the model.
  if (!hasText) return spec.source === 'code' ? 'stagesix_paper.filled_from_brief' : 'stagesix_paper.status_not_drafted';
  if (draft?.status === 'approved') return 'sections.approved';
  if (draft?.status === 'stale') return 'sections.stale';
  return 'stagesix_paper.status_drafted';
};

export function PaperSheet({
  catalogue, document, sections, labels, render, wide, onOpenParagraph, onOpenSection, onDraftSection, chronology, listOfDates, onAddDates,
  onApprove, onSetBasis, onOpenAuthority, isListedAuthority, busy = null, returnTo = null,
  onReturnUsed, editing = [], onEditParagraph, onUndoParagraphEdit, onCloseParagraph, undoOf, authorities,
  view, onView, onViewCitations, onOpenBriefStep,
}: PaperSheetProps) {
  const t = useT();
  // The draft-wide basis the workspace remembered for this sections map; a paragraph without its own shows it.
  const oneBasis = oneBasisOfSections(sections);
  // A phone shows the outline in a SideSheet, opened from the one row above the paper (final design check, item 4).
  const [outlineOpen, setOutlineOpen] = useState(false);
  const outlineSheetId = useId();
  // The section an outline row asked for: jumped to once the sheet is closed and the focus is back on the paper.
  const [jumpTo, setJumpTo] = useState<string | null>(null);
  // Catalogue order is the order on the page: filter, never sort.
  const shown: readonly SectionSpec[] = catalogue.filter((spec) => spec.document === document);
  const hasTextOf = (spec: SectionSpec): boolean => {
    const current = revisionInForce(sections[spec.id]);
    return current !== null && current.paragraphs.some((p) => p.text.trim() !== '');
  };
  // One primary at the top: the first model-built section, in page order, that holds no text yet.
  const next = shown.find((spec) => spec.source === 'model' && !hasTextOf(spec));
  // One navy primary on the sheet: the first drafted section that waits for approval, else the drafting button.
  const firstAwaiting = onApprove === undefined ? undefined
    : shown.find((spec) => spec.source === 'model' && hasTextOf(spec) && sections[spec.id]?.status !== 'approved');
  const dates: PaperListOfDates | undefined = listOfDates ?? (chronology === undefined ? undefined : {
    prints: true, title: null, columns: [], waiting: 0,
    rows: chronology.map((row) => ({ id: row.id, cells: [
      { text: row.dateText, rendered: true }, { text: row.event, rendered: true }] })),
  });
  // Back from the cards: the paragraph the advocate left from takes the focus again. Read once, when the paper opens.
  const sheetRef = useRef<HTMLElement | null>(null);
  const returnRef = useRef(returnTo);
  const returnUsedRef = useRef(onReturnUsed);
  useEffect(() => {
    const back = returnRef.current;
    const root = sheetRef.current;
    if (back === null || root === null) return;
    // Used once: the workspace clears it, whether or not the paragraph is still on the paper.
    returnUsedRef.current?.();
    // The Edit button when it can take the focus. While its section is being drafted the button is disabled, and a
    // paragraph may be gone after a redraft: then the paragraph itself, else its section's heading, takes the focus.
    focusOnPaper(root, `${back.sectionId}:${back.paragraphId}`, back.sectionId);
  }, []);
  // An outline row of the phone's sheet: the sheet closes (its opener gets the focus back), then the paper jumps once
  // to the section, whose heading takes the focus. The closed sheet steps back over its history entry, and the
  // browser puts the page back where it was before the sheet after that step's popstate has been handled: the jump
  // runs only once that step has landed, on the next frame. With no step due (a laptop, or an entry an address write
  // took over) the jump runs at once.
  useEffect(() => {
    if (jumpTo === null || outlineOpen) return;
    setJumpTo(null);
    const target = jumpTo;
    const jump = (): void => jumpToSection(sheetRef.current, target);
    if (!sheetStepPending()) { jump(); return; }
    whenSheetClosed(() => { globalThis.requestAnimationFrame(jump); });
  }, [jumpTo, outlineOpen]);
  // The screen became wide while the phone's sheet was open (review 22, m1): the sheet closes for good, so it never
  // comes back unasked on a phone again, any jump it held is dropped, and the focus, left on the sheet that went, is
  // put on the paper.
  useEffect(() => {
    if (!wide || (!outlineOpen && jumpTo === null)) return;
    setOutlineOpen(false);
    setJumpTo(null);
    const root = sheetRef.current;
    const active = globalThis.document.activeElement;
    if (root === null || (active !== null && active !== globalThis.document.body && active.isConnected)) return;
    if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
    root.focus({ preventScroll: true });
  }, [wide, outlineOpen, jumpTo]);
  // The screen narrowed while the focus was on something only the laptop draws (review 28, n2): an outline rail row
  // or the workspace's "View citations" link both go, and the focus would fall to the body. It goes to the phone row's
  // Outline button instead, the same outline one tap away, unless the focus is still on the page.
  const outlineOpenRef = useRef<HTMLButtonElement | null>(null);
  const wasWideRef = useRef(wide);
  useEffect(() => {
    const wasWide = wasWideRef.current;
    wasWideRef.current = wide;
    if (wasWide === wide || wide) return;
    const active = globalThis.document.activeElement;
    if (active !== null && active !== globalThis.document.body && active.isConnected) return;
    const opener = outlineOpenRef.current;
    if (opener !== null) { opener.focus({ preventScroll: true }); return; }
    const root = sheetRef.current;
    if (root === null) return;
    if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
    root.focus({ preventScroll: true });
  }, [wide]);
  /** An outline row: on a laptop it jumps at once; on a phone the sheet closes first, then the paper jumps. */
  const goToSection = (sectionId: string): void => {
    if (wide) { jumpToSection(sheetRef.current, sectionId); return; }
    setOutlineOpen(false);
    setJumpTo(sectionId);
  };

  const isEditing = (sectionId: string, paragraphId: string): boolean => onEditParagraph !== undefined
    && editing.some((open) => open.sectionId === sectionId && open.paragraphId === paragraphId);
  // An editor on the paper that closed (Save, Cancel, Escape, Discard) gives the focus back to its Edit button once
  // the paragraph is drawn again, unless the focus has already gone somewhere else on purpose (a change of stage).
  const [refocus, setRefocus] = useState<{ sectionId: string; paragraphId: string } | null>(null);
  // The editor the advocate opened here with "Edit paragraph" (section:paragraph): it takes the focus once it is on
  // the paper. An editor carried here from the cards by a switch of view is not in it and leaves the focus alone.
  const [focusEditor, setFocusEditor] = useState<string | null>(null);
  // An open request that never put its editor on the paper (the workspace kept it closed) leaves no armed focus
  // behind: a later arrival of that editor (carried from the cards) would otherwise take the focus unasked.
  const focusEditorShown = focusEditor !== null && editing.some((open) => `${open.sectionId}:${open.paragraphId}` === focusEditor)
    && onEditParagraph !== undefined;
  useEffect(() => {
    if (focusEditor !== null && !focusEditorShown) setFocusEditor(null);
  }, [focusEditor, focusEditorShown]);
  // The section whose Approve was pressed while one of its paragraphs was open in its editor: a line asks to save or
  // cancel that paragraph first. It goes once no editor of that section is open.
  const [approveAsk, setApproveAsk] = useState<string | null>(null);
  const sectionEditing = (sectionId: string): boolean => onEditParagraph !== undefined
    && editing.some((open) => open.sectionId === sectionId);
  // The question goes with the last open editor of its section, so a later editor never brings an old one back.
  const askStands = approveAsk !== null && sectionEditing(approveAsk);
  useEffect(() => {
    if (approveAsk !== null && !askStands) setApproveAsk(null);
  }, [approveAsk, askStands]);
  useEffect(() => {
    const root = sheetRef.current;
    if (refocus === null || root === null) return;
    setRefocus(null);
    const active = globalThis.document.activeElement;
    if (active !== null && active !== globalThis.document.body && !root.contains(active)) return;
    focusOnPaper(root, `${refocus.sectionId}:${refocus.paragraphId}`, refocus.sectionId);
  }, [refocus]);

  const outline = (
    <nav className="paper-sheet__outline" aria-label={t('stagesix_paper.outline')}>
      <ul className="paper-sheet__outline-list">
        {shown.map((spec) => {
          const hasText = hasTextOf(spec);
          return (
            <li key={spec.id} className="paper-sheet__outline-item">
              {/* A 48 px button that jumps to its section on the paper; its words are the row's, as before. */}
              <button type="button" className="paper-sheet__outline-jump" style={{ minHeight: 48 }}
                data-outline={spec.id} onClick={() => goToSection(spec.id)}>
                <span className="paper-sheet__outline-title">{titleInLang(t, spec.title)}</span>
                {/* Round 2, item 13: a drafted or approved row carries the tick and the done words, as on the Brief rail. */}
                <span className={hasText ? 'paper-sheet__outline-status paper-sheet__outline-status--done' : 'paper-sheet__outline-status'}>
                  {hasText ? <Icon name="circle-check" size={16} /> : null}
                  {t(statusKey(spec, sections[spec.id], hasText))}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return (
    <>
      {wide ? null : (
        // Phones: one 48 px row above the paper, a two-part "Reading | Edit" switch beside the Outline button that
        // opens the outline in a sheet (final design check, item 4). The note on the layout sits at that sheet's foot.
        <div className="paper-sheet__bar">
          {view === undefined || onView === undefined ? null
            : <DraftViewSwitch view={view} onView={onView} compact />}
          <button type="button" ref={outlineOpenRef} className="paper-sheet__outline-open" style={{ minHeight: 48 }}
            aria-haspopup="dialog" aria-expanded={outlineOpen} aria-controls={outlineSheetId}
            onClick={() => setOutlineOpen(true)}>
            {t('stagesix_paper.outline')}
          </button>
        </div>
      )}
      <div className="paper-sheet-layout" data-wide={wide ? 'true' : 'false'}>
        {wide ? outline : null}
        <article ref={sheetRef} className="paper-sheet" aria-label={t('stagesix_paper.view_reading')}>
          {/* On a laptop the note stands above the words; on a phone it moved to the foot of the outline sheet. */}
          {wide ? <p className="paper-sheet__label">{t('stagesix_paper.reading_label')}</p> : null}
          {next === undefined ? null : (
            // The one next step lives in the header's next line; the paper keeps its per-section controls and its
            // empty-row Draft links, and points at the next section to draft without a second "Review" button.
            <div className="paper-sheet__top">
              <button type="button" className="paper-sheet__next"
                style={{ minHeight: 'var(--tap-target, 44px)' }}
                onClick={() => (onDraftSection === undefined ? onOpenSection(next.id) : onDraftSection(next.id))}>
                {t('polish_paper.draft_next', { section: titleInLang(t, next.title) })}
              </button>
            </div>
          )}
        {shown.map((spec) => {
          const draft = sections[spec.id];
          const current = revisionInForce(draft);
          // A paragraph whose editor is open stays on the paper even while its words are empty.
          const paragraphs = current === null ? []
            : current.paragraphs.filter((p) => p.text.trim() !== '' || isEditing(spec.id, p.id));
          const title = titleInLang(t, spec.title);
          // The place a part the app builds itself is filled from, in the Brief (the link on its empty section).
          const briefPlace = BRIEF_PLACE[spec.id];
          // An empty model-built section is one 56 px row: its name and state on the left, the way to draft it on
          // the right. No heading and no short rule, so drafted prose keeps the weight on the page.
          if (paragraphs.length === 0 && spec.source === 'model') {
            return (
              <section key={spec.id} className="paper-sheet__section paper-sheet__empty-row" aria-label={title}
                data-paper-section={spec.id} style={{ minHeight: 56 }}>
                <p className="paper-sheet__empty">
                  {t(busy === spec.id ? 'sections.drafting_named' : 'polish_paper.section_not_drafted', { section: title })}
                </p>
                <button type="button" className="paper-sheet__draft paper-sheet__link" style={{ minHeight: 'var(--tap-target, 44px)' }}
                  data-return={`${spec.id}:`}
                  onClick={() => (onDraftSection === undefined ? onOpenSection(spec.id) : onDraftSection(spec.id))}>
                  {t('polish_paper.draft_named', { section: title })}
                </button>
              </section>
            );
          }
          // The List of dates shows what the Word file prints: its heading, its columns and its rows; a template that
          // leaves the list out shows none, and rows still waiting for a check are counted, never called "no dates".
          if (paragraphs.length === 0 && spec.id === 'list_of_dates' && dates !== undefined) {
            if (!dates.prints) return null;
            const heading = dates.title ?? title;
            const waiting = dates.waiting === 0 ? null : (
              <div className="paper-sheet__empty-row" style={{ minHeight: 56 }}>
                <p className="paper-sheet__empty">
                  {dates.waiting === 1 ? t('polish_paper.dates_waiting_one') : t('polish_paper.dates_waiting', { count: dates.waiting })}
                </p>
                {onAddDates === undefined ? null : (
                  <button type="button" className="paper-sheet__draft paper-sheet__link" style={{ minHeight: 'var(--tap-target, 44px)' }}
                    onClick={onAddDates}>
                    {t('polish_paper.check_dates')}
                  </button>
                )}
              </div>
            );
            return (
              <section key={spec.id} className="paper-sheet__section" aria-label={title} data-paper-section={spec.id}>
                <h2 className="paper-sheet__heading" data-return-section={spec.id}>{heading}</h2>
                {dates.rows.length === 0 ? (waiting ?? (
                  <div className="paper-sheet__empty-row" style={{ minHeight: 56 }}>
                    <p className="paper-sheet__empty">{t('polish_paper.no_dates')}</p>
                    {onAddDates === undefined ? null : (
                      <button type="button" className="paper-sheet__draft paper-sheet__link" style={{ minHeight: 'var(--tap-target, 44px)' }}
                        onClick={onAddDates}>
                        {t('polish_paper.add_dates')}
                      </button>
                    )}
                  </div>
                )) : (
                  <>
                    <table className="paper-sheet__dates">
                      <thead>
                        <tr>
                          {dates.columns.length === 0 ? (
                            <><th scope="col">{t('polish_paper.dates_date')}</th><th scope="col">{t('polish_paper.dates_event')}</th></>
                          ) : dates.columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {dates.rows.map((row) => (
                          <tr key={row.id}>
                            {row.cells.map((cell, at) => <td key={at}>{cell.rendered ? render(cell.text) : cell.text}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {waiting}
                  </>
                )}
              </section>
            );
          }
          const asksBasis = onSetBasis !== undefined && sectionAsksBasisIn(sections, spec.document, spec.id);
          // The editor's name for the Dictate bar is the card's, worked out the same way: the label, else the
          // paragraph's place in its section, or the closing paragraph of a numbered section.
          const all = current === null ? [] : current.paragraphs;
          let lastPrinted = -1;
          all.forEach((p, at) => { if (p.text.trim() !== '') lastPrinted = at; });
          const sectionHasLabels = all.some((p) => labels.has(p.id));
          return (
            <section key={spec.id} className="paper-sheet__section" aria-label={title} data-paper-section={spec.id}>
              <h2 className="paper-sheet__heading" data-return-section={spec.id}>{title}</h2>
              {paragraphs.length === 0 ? (
                <p className="paper-sheet__empty">
                  <span>{t('stagesix_paper.filled_from_brief')}</span>
                  {onOpenBriefStep === undefined || briefPlace === undefined ? null : (
                    <>
                      {' '}
                      <button type="button" className="paper-sheet__draft paper-sheet__link"
                        style={{ minHeight: 'var(--tap-target, 44px)' }}
                        onClick={() => onOpenBriefStep(briefPlace.step)}>
                        {t(briefPlace.labelKey)}
                      </button>
                    </>
                  )}
                </p>
              ) : paragraphs.map((paragraph) => {
                const label = labels.get(paragraph.id);
                const basis = asksBasis ? (
                  <div className="paper-sheet__basis">
                    {/* Final design check, item 2: the label has its own line above the list, as every field has. */}
                    <label htmlFor={`paper-basis-${spec.id}-${paragraph.id}`} style={{ flexBasis: '100%' }}>
                      {t('polish_paper.basis_of_verification')}
                    </label>
                    {/* Round 2, item 7: a 16 px field, 8 px 12 px inside, 44 px on a laptop and 48 px on a phone. */}
                    <select id={`paper-basis-${spec.id}-${paragraph.id}`} style={{ minHeight: 'var(--tap-target, 44px)' }}
                      value={basisOf({ oneBasis: oneBasis ?? undefined }, paragraph) ?? ''} disabled={busy === spec.id}
                      onChange={(event) => onSetBasis?.(spec.id, paragraph.id,
                        event.target.value === '' ? null : event.target.value as Basis)}>
                      <option value="">{t('polish_paper.choose_basis')}</option>
                      {BASIS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{t(option.labelKey)}</option>
                      ))}
                    </select>
                  </div>
                ) : null;
                const rowKey = `${spec.id}:${paragraph.id}`;
                const paraClass = label === undefined ? 'paper-sheet__para paper-sheet__para--nolabel' : 'paper-sheet__para';
                if (isEditing(spec.id, paragraph.id)) {
                  const at = all.findIndex((p) => p.id === paragraph.id);
                  return (
                    <div key={paragraph.id} className="paper-sheet__para-row paper-sheet__para-row--editing"
                      data-editing={rowKey}>
                      {/* Printed in place of the editor: the paragraph as stored, never the box, its notes or the
                          unsaved words. The screen hides it (paperSheet.css), and so do screen readers. */}
                      <p className={`${paraClass} paper-sheet__print-only`} data-print-only="" aria-hidden="true">
                        {label === undefined ? null : (
                          <>
                            <span className="paper-sheet__para-label">{label}</span>{' '}
                          </>
                        )}
                        {/* Plain text: the citation links are buttons, and the print hides this row's buttons. */}
                        <span className="paper-sheet__para-text">{render(paragraph.text)}</span>
                      </p>
                      <SectionParagraphEditor
                        paragraph={paragraph}
                        label={label}
                        sectionId={spec.id}
                        sectionTitle={title}
                        position={at + 1}
                        closing={label === undefined && at === lastPrinted && sectionHasLabels}
                        render={render}
                        disabled={busy === spec.id}
                        onSave={(paragraphId, text) => onEditParagraph?.(spec.id, paragraphId, text)}
                        onUndo={onUndoParagraphEdit === undefined ? undefined
                          : (paragraphId, before) => onUndoParagraphEdit(spec.id, paragraphId, before)}
                        {...(undoOf === undefined ? {} : { undoSnapshot: undoOf(spec.id, paragraph.id) })}
                        {...(authorities === undefined ? {} : { authorities })}
                        open
                        focusOnOpen={focusEditor === rowKey}
                        onFocused={() => setFocusEditor((current) => (current === rowKey ? null : current))}
                        onOpenChange={(open) => {
                          if (open) return;
                          setFocusEditor((current) => (current === rowKey ? null : current));
                          setRefocus({ sectionId: spec.id, paragraphId: paragraph.id });
                          onCloseParagraph?.(spec.id, paragraph.id);
                        }}
                      />
                      {basis}
                    </div>
                  );
                }
                const undo = onUndoParagraphEdit === undefined || undoOf === undefined ? null
                  : undoOf(spec.id, paragraph.id);
                const editButton = (
                  <button
                    type="button"
                    className="paper-sheet__edit"
                    data-return={rowKey}
                    disabled={busy === spec.id}
                    aria-label={label === undefined
                      ? t('stagesix_paper.edit_paragraph')
                      : t('stagesix_paper.edit_paragraph_named', { label })}
                    onClick={() => {
                      setFocusEditor(rowKey);
                      onOpenParagraph(spec.id, paragraph.id);
                    }}
                  >
                    {t('stagesix_paper.edit_paragraph')}
                  </button>
                );
                return (
                  <div key={paragraph.id} className="paper-sheet__para-row">
                    <p className={paraClass} data-return-para={rowKey}>
                      {label === undefined ? null : (
                        <>
                          <span className="paper-sheet__para-label">{label}</span>{' '}
                        </>
                      )}
                      <span className="paper-sheet__para-text">
                        {paragraphWords(paragraph.text, paragraph.id, render, onOpenAuthority, isListedAuthority)}
                      </span>
                    </p>
                    {undo === null ? editButton : (
                      // The one step of Undo after a save, on the paper as on the card, beside "Edit paragraph": the
                      // words the save replaced go back into the draft, and the focus goes to the Edit button.
                      <div className="paper-sheet__para-actions">
                        {editButton}
                        <button
                          type="button"
                          className="paper-sheet__edit"
                          disabled={busy === spec.id}
                          aria-label={label === undefined
                            ? t('paragraph_edit.undo')
                            : t('design_x.undo_paragraph_named', { label })}
                          onClick={() => {
                            onUndoParagraphEdit?.(spec.id, paragraph.id, undo);
                            setRefocus({ sectionId: spec.id, paragraphId: paragraph.id });
                          }}
                        >
                          {t('paragraph_edit.undo')}
                        </button>
                      </div>
                    )}
                    {basis}
                  </div>
                );
              })}
              {/* At the end of a drafted section: approve it here, or open it to tell Arzi what to change. */}
              {paragraphs.length > 0 && spec.source === 'model' && onApprove !== undefined ? (
                <div className="paper-sheet__section-end">
                  {/* An out-of-date section says so here too, before it is approved. Screen only, as this row is. */}
                  {draft?.status === 'stale' ? (
                    <p className="muted" style={{ flexBasis: '100%', margin: 0, fontSize: '0.875rem' }}>
                      <span className="badge badge--warn">
                        <Icon name="triangle-alert" size={18} />
                        {t('sections.stale')}
                      </span>{' '}
                      <span>{staleWords(draft.staleBecause, t)}</span>
                    </p>
                  ) : null}
                  {draft?.status === 'approved' ? (
                    <span className="paper-sheet__approved">{t('sections.approved')}</span>
                  ) : (
                    // While an editor of this section is open, Approve is a quiet outline button and asks first.
                    <button type="button"
                      className={firstAwaiting?.id === spec.id && !sectionEditing(spec.id) ? 'btn-primary' : undefined}
                      style={{ minHeight: 'var(--tap-target, 44px)' }} disabled={busy === spec.id} data-approve={spec.id}
                      onClick={() => {
                        if (sectionEditing(spec.id)) { setApproveAsk(spec.id); return; }
                        setApproveAsk(null);
                        onApprove(spec.id);
                      }}>
                      {t('polish_paper.approve_named', { section: title })}
                    </button>
                  )}
                  <button type="button" style={{ minHeight: 'var(--tap-target, 44px)' }} data-return={`${spec.id}:`}
                    onClick={() => onOpenSection(spec.id)}>
                    {t('polish_paper.change_section')}
                  </button>
                  {approveAsk === spec.id && sectionEditing(spec.id) && draft?.status !== 'approved' ? (
                    <div className="paper-sheet__approve-ask">
                      <p role="alert" className="paper-sheet__approve-ask-line">
                        {t('design_m.approve_wait_editor', { section: title })}
                      </p>
                      <button type="button" style={{ minHeight: 'var(--tap-target, 44px)' }} onClick={() => {
                        const root = sheetRef.current;
                        if (root !== null) focusOnPaper(root, `${spec.id}:`, spec.id);
                      }}>
                        {t('design_m.go_to_open_paragraph')}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          );
        })}
        </article>
      </div>
      {wide || !outlineOpen ? null : (
        // The phone's outline sheet: every section with its status, the way to the cited authorities, and the note on
        // the reading view at its foot (final design check, item 4).
        <SideSheet open id={outlineSheetId} title={t('stagesix_paper.outline')} onClose={() => setOutlineOpen(false)}
          closeLabel={t('stagesix_parties.close')}>
          {outline}
          {onViewCitations === undefined ? null : (
            <button type="button" className="paper-sheet__citations" style={{ minHeight: 'var(--tap-target, 44px)' }}
              onClick={() => { setOutlineOpen(false); onViewCitations(); }}>
              {t('polish_q.view_citations')}
            </button>
          )}
          <OutlineFootNote note={t('stagesix_paper.reading_label')} />
        </SideSheet>
      )}
    </>
  );
}

export interface DraftViewSwitchProps {
  view: DraftView;
  onView(next: DraftView): void;
  /**
   * On a phone: one two-part switch (final design check, item 4) of two 48 px halves with the short words "Reading"
   * and "Edit"; each half keeps its full name for a screen reader ("Reading view", "Edit sections"). Without it the
   * two buttons stay as they were on a laptop, with their full words and an 8 px gap.
   */
  compact?: boolean;
}

// The half whose button held the focus when its switch went (review 22, Sol 4; review 24, Sol 1). A switch that
// unmounts while one of its buttons has the focus — a press that moves the switch to the new view's place, or a
// change of the screen's width that moves it between the phone's row and the laptop's place above the paper — hands
// that half to the switch that mounts in the same commit, which puts the focus on the equivalent button. The handoff
// lives only until the end of that commit: when no other switch takes it, nothing is kept, so a later change of view
// or width never pulls the keyboard back on its own.
interface SwitchHandoff {
  half: DraftView;
  token: number;
}
let switchHandoff: SwitchHandoff | null = null;
let switchHandoffSeq = 0;

export function DraftViewSwitch({ view, onView, compact = false }: DraftViewSwitchProps) {
  const t = useT();
  const height = compact ? 48 : 44;
  const readingRef = useRef<HTMLButtonElement | null>(null);
  const editRef = useRef<HTMLButtonElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const onViewRef = useRef(onView);
  onViewRef.current = onView;
  // A passage revise asks for the draft cards: take the request now, or when it arrives while the switch is mounted.
  useEffect(() => {
    const take = (): void => {
      if (!takeCardsViewRequest()) return;
      if (viewRef.current !== 'cards') onViewRef.current('cards');
    };
    take();
    return subscribeCardsView(take);
  }, []);
  useLayoutEffect(() => {
    const reading = readingRef.current;
    const edit = editRef.current;
    const pending = switchHandoff;
    switchHandoff = null;
    if (pending !== null) {
      const active = globalThis.document.activeElement;
      if (active === null || active === globalThis.document.body) {
        (pending.half === 'sheet' ? reading : edit)?.focus();
      }
    }
    return () => {
      const active = globalThis.document.activeElement;
      const half: DraftView | null = active === reading ? 'sheet' : active === edit ? 'cards' : null;
      if (half === null) return;
      switchHandoffSeq += 1;
      const token = switchHandoffSeq;
      switchHandoff = { half, token };
      queueMicrotask(() => {
        if (switchHandoff !== null && switchHandoff.token === token) switchHandoff = null;
      });
    };
  }, []);
  const press = (next: DraftView): void => {
    if (next !== view) onView(next);
  };
  return (
    <div className="draft-view-switch" data-compact={compact ? 'true' : 'false'}
      role="group" aria-label={t('design_p.draft_view')}>
      <button type="button" style={{ minHeight: height }} aria-pressed={view === 'sheet'}
        ref={readingRef}
        aria-label={t('stagesix_paper.view_reading')} onClick={() => press('sheet')}>
        {compact ? t('design_p.reading') : t('stagesix_paper.view_reading')}
      </button>
      <button type="button" style={{ minHeight: height }} aria-pressed={view === 'cards'}
        ref={editRef}
        aria-label={t('stagesix_paper.view_edit')} onClick={() => press('cards')}>
        {compact ? t('design_p.edit') : t('stagesix_paper.view_edit')}
      </button>
    </div>
  );
}
