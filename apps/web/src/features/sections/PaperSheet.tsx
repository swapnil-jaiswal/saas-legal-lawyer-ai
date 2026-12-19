// Sections read as the petition on paper (decision 6.3, cut 1). The paragraphs are text the advocate can select and
// copy; a visible "Edit paragraph" button beside each one opens today's editor for it. The readings are the
// document's sections in catalogue order, with every paragraph text passed through `render` and its label from
// `labels`, as the section cards draw them. Only a model-built section offers "Draft this section": the sections
// put together by code say where they come from instead.
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { Basis, MatterBodyV1, SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { CourtTemplateV1, IndexColumnKey } from '@arzi/core/courtFormat';
import { printsListOfDates, sectionAsksBasis } from '@arzi/core/buildDocument';
import { CHRONOLOGY_COLUMN_FIELD, printedChronology, unconfirmedChronology } from '@arzi/core/printedTexts';
import { revisionInForce } from '@arzi/core/sections';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { CITE_MARKER_SOURCE } from '@arzi/core/citations';
import type { SectionsScreenProps } from '../../contract';
import type { DraftView } from '../../app/stages';
import { useT } from '../../i18n/language';
import { Fold } from '../../ui/Fold';
import { paperCitationStyle, paperCitationText } from '../authorities/paperCitation';
import type { PaperCitationLinkProps } from '../authorities/paperCitation';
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
  if (template === null) {
    // No template resolved: no file can be written, so the paper keeps the plain Date and Event it always showed.
    return { prints: true, title: null, columns: [], waiting,
      rows: printedChronology(matter).map((entry) => ({ id: entry.id, cells: [
        { text: entry.dateText, rendered: true }, { text: entry.event, rendered: true }] })) };
  }
  if (!printsListOfDates(definition, template)) return { prints: false, title: null, columns: [], rows: [], waiting };
  const columns = template.listOfDates.columns.map((column) => ({ key: column.key, label: column.label }));
  const rows = printedChronology(matter).map((entry, at) => ({
    id: entry.id,
    cells: columns.map((column) => {
      switch (CHRONOLOGY_COLUMN_FIELD[column.key]) {
        case 'serial': return { text: String(at + 1), rendered: false };
        case 'dateText': return { text: entry.dateText, rendered: true };
        case 'event': return { text: entry.event, rendered: true };
        case 'annexure': return { text: matter.annexures.find((a) => a.id === entry.annexureId)?.label ?? '', rendered: false };
        case 'page': return { text: '', rendered: false };
      }
    }),
  }));
  return { prints: true, title: template.sectionTitles.list_of_dates ?? template.listOfDates.title, columns, rows, waiting };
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
  /** The rows the Word file prints in the List of dates (printedChronology): the paper shows the same rows. */
  chronology?: readonly { id: string; dateText: string; event: string }[];
  /** The List of dates as the file prints it (paperListOfDates); when given it wins over `chronology`. */
  listOfDates?: PaperListOfDates;
  /** The section being drafted now: its Approve waits, as on the card. */
  busy?: string | null;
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
}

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

const statusKey = (draft: SectionDraft | undefined, hasText: boolean): string => {
  if (!hasText) return 'stagesix_paper.status_not_drafted';
  if (draft?.status === 'approved') return 'sections.approved';
  return 'stagesix_paper.status_drafted';
};

export function PaperSheet({
  catalogue, document, sections, labels, render, wide, onOpenParagraph, onOpenSection, chronology, listOfDates, onAddDates,
  onApprove, onSetBasis, onOpenAuthority, isListedAuthority, busy = null, returnTo = null,
  onReturnUsed,
}: PaperSheetProps) {
  const t = useT();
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
    const key = `${back.sectionId}:${back.paragraphId}`;
    const button = Array.from(root.querySelectorAll<HTMLElement>('[data-return]')).find((el) => el.dataset.return === key);
    // The Edit button when it can take the focus. While its section is being drafted the button is disabled, and a
    // paragraph may be gone after a redraft: then the paragraph itself, else its section's heading, takes the focus
    // (tabIndex -1, out of the Tab order), so the focus never falls to the page.
    const usable = button !== undefined && !(button instanceof HTMLButtonElement && button.disabled);
    const target: HTMLElement | undefined = usable ? button
      : Array.from(root.querySelectorAll<HTMLElement>('[data-return-para]')).find((el) => el.dataset.returnPara === key)
        ?? Array.from(root.querySelectorAll<HTMLElement>('[data-return-section]'))
          .find((el) => el.dataset.returnSection === back.sectionId);
    if (target === undefined) return;
    if (!usable && !target.hasAttribute('tabindex')) target.tabIndex = -1;
    if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'center' });
    target.focus();
  }, []);

  const outline = (
    <nav className="paper-sheet__outline" aria-label={t('stagesix_paper.outline')}>
      <ul className="paper-sheet__outline-list">
        {shown.map((spec) => {
          const hasText = hasTextOf(spec);
          return (
            <li key={spec.id} className="paper-sheet__outline-item">
              <span className="paper-sheet__outline-title">{titleInLang(t, spec.title)}</span>
              <span className="paper-sheet__outline-status">{t(statusKey(sections[spec.id], hasText))}</span>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return (
    <div className="paper-sheet-layout" data-wide={wide ? 'true' : 'false'}>
      {wide ? outline : (
        <Fold title={t('stagesix_paper.outline')}>
          {outline}
        </Fold>
      )}
      <article ref={sheetRef} className="paper-sheet" aria-label={t('stagesix_paper.view_reading')}>
        <p className="paper-sheet__label">{t('stagesix_paper.reading_label')}</p>
        {next === undefined ? null : (
          <button type="button" className={firstAwaiting === undefined ? 'btn-primary paper-sheet__next' : 'paper-sheet__next'}
            style={{ minHeight: 44 }}
            onClick={() => onOpenSection(next.id)}>
            {t('polish_paper.draft_next', { section: titleInLang(t, next.title) })}
          </button>
        )}
        {shown.map((spec) => {
          const draft = sections[spec.id];
          const current = revisionInForce(draft);
          const paragraphs = current === null ? [] : current.paragraphs.filter((p) => p.text.trim() !== '');
          const title = titleInLang(t, spec.title);
          // An empty model-built section is one 56 px row: its name and state on the left, the way to draft it on
          // the right. No heading and no short rule, so drafted prose keeps the weight on the page.
          if (paragraphs.length === 0 && spec.source === 'model') {
            return (
              <section key={spec.id} className="paper-sheet__section paper-sheet__empty-row" aria-label={title}
                style={{ minHeight: 56 }}>
                <p className="paper-sheet__empty">{t('polish_paper.section_not_drafted', { section: title })}</p>
                <button type="button" className="paper-sheet__draft paper-sheet__link" style={{ minHeight: 44 }}
                  data-return={`${spec.id}:`} onClick={() => onOpenSection(spec.id)}>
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
                  <button type="button" className="paper-sheet__draft paper-sheet__link" style={{ minHeight: 44 }}
                    onClick={onAddDates}>
                    {t('polish_paper.check_dates')}
                  </button>
                )}
              </div>
            );
            return (
              <section key={spec.id} className="paper-sheet__section" aria-label={title}>
                <h2 className="paper-sheet__heading">{heading}</h2>
                {dates.rows.length === 0 ? (waiting ?? (
                  <div className="paper-sheet__empty-row" style={{ minHeight: 56 }}>
                    <p className="paper-sheet__empty">{t('polish_paper.no_dates')}</p>
                    {onAddDates === undefined ? null : (
                      <button type="button" className="paper-sheet__draft paper-sheet__link" style={{ minHeight: 44 }}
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
          const asksBasis = onSetBasis !== undefined && sectionAsksBasis(spec.document, spec.id);
          return (
            <section key={spec.id} className="paper-sheet__section" aria-label={title}>
              <h2 className="paper-sheet__heading" data-return-section={spec.id}>{title}</h2>
              {paragraphs.length === 0 ? (
                <p className="paper-sheet__empty">{t('stagesix_paper.code_section_note')}</p>
              ) : paragraphs.map((paragraph) => {
                const label = labels.get(paragraph.id);
                return (
                  <div key={paragraph.id} className="paper-sheet__para-row">
                    <p className={label === undefined ? 'paper-sheet__para paper-sheet__para--nolabel' : 'paper-sheet__para'}
                      data-return-para={`${spec.id}:${paragraph.id}`}>
                      {label === undefined ? null : (
                        <>
                          <span className="paper-sheet__para-label">{label}</span>{' '}
                        </>
                      )}
                      <span className="paper-sheet__para-text">
                        {paragraphWords(paragraph.text, paragraph.id, render, onOpenAuthority, isListedAuthority)}
                      </span>
                    </p>
                    <button
                      type="button"
                      className="paper-sheet__edit"
                      data-return={`${spec.id}:${paragraph.id}`}
                      disabled={busy === spec.id}
                      aria-label={label === undefined
                        ? t('stagesix_paper.edit_paragraph')
                        : t('stagesix_paper.edit_paragraph_named', { label })}
                      onClick={() => onOpenParagraph(spec.id, paragraph.id)}
                    >
                      {t('stagesix_paper.edit_paragraph')}
                    </button>
                    {asksBasis ? (
                      <div className="paper-sheet__basis">
                        <label htmlFor={`paper-basis-${spec.id}-${paragraph.id}`}>
                          {t('polish_paper.basis_of_verification')}
                        </label>
                        <select id={`paper-basis-${spec.id}-${paragraph.id}`} style={{ minHeight: 44 }}
                          value={paragraph.basis ?? ''} disabled={busy === spec.id}
                          onChange={(event) => onSetBasis?.(spec.id, paragraph.id,
                            event.target.value === '' ? null : event.target.value as Basis)}>
                          <option value="">{t('polish_paper.choose_basis')}</option>
                          {BASIS_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>{t(option.labelKey)}</option>
                          ))}
                        </select>
                      </div>
                    ) : null}
                  </div>
                );
              })}
              {/* At the end of a drafted section: approve it here, or open it to tell Arzi what to change. */}
              {paragraphs.length > 0 && spec.source === 'model' && onApprove !== undefined ? (
                <div className="paper-sheet__section-end">
                  {draft?.status === 'approved' ? (
                    <span className="paper-sheet__approved">{t('sections.approved')}</span>
                  ) : (
                    <button type="button" className={firstAwaiting?.id === spec.id ? 'btn-primary' : undefined}
                      style={{ minHeight: 44 }} disabled={busy === spec.id}
                      onClick={() => onApprove(spec.id)}>
                      {t('polish_paper.approve_named', { section: title })}
                    </button>
                  )}
                  <button type="button" style={{ minHeight: 44 }} data-return={`${spec.id}:`}
                    onClick={() => onOpenSection(spec.id)}>
                    {t('polish_paper.change_section')}
                  </button>
                </div>
              ) : null}
            </section>
          );
        })}
      </article>
    </div>
  );
}

export interface DraftViewSwitchProps { view: DraftView; onView(next: DraftView): void }

export function DraftViewSwitch({ view, onView }: DraftViewSwitchProps) {
  const t = useT();
  return (
    <div className="draft-view-switch">
      <button type="button" style={{ minHeight: 44 }} aria-pressed={view === 'sheet'} onClick={() => onView('sheet')}>
        {t('stagesix_paper.view_reading')}
      </button>
      <button type="button" style={{ minHeight: 44 }} aria-pressed={view === 'cards'} onClick={() => onView('cards')}>
        {t('stagesix_paper.view_edit')}
      </button>
    </div>
  );
}
