// Sections read as the petition on paper (decision 6.3, cut 1). The paragraphs are text the advocate can select and
// copy; a visible "Edit paragraph" button beside each one opens today's editor for it. The readings are the
// document's sections in catalogue order, with every paragraph text passed through `render` and its label from
// `labels`, as the section cards draw them. Only a model-built section offers "Draft this section": the sections
// put together by code say where they come from instead.
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { revisionInForce } from '@arzi/core/sections';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import type { SectionsScreenProps } from '../../contract';
import type { DraftView } from '../../app/stages';
import { useT } from '../../i18n/language';
import { Fold } from '../../ui/Fold';
import './paperSheet.css';

/**
 * A section title is a word of the screen and reads in the interface language; the title the definition carries and
 * the title the file prints never change with the language, as on the section card.
 */
const titleInLang = (t: ReturnType<typeof useT>, title: string): string => {
  const key = `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
  return Object.hasOwn(UI_CATALOGUE, key) ? t(key) : title;
};

export interface PaperSheetProps {
  catalogue: SectionsScreenProps['catalogue'];
  document: SectionsScreenProps['document'];
  sections: SectionsScreenProps['sections'];
  labels: SectionsScreenProps['labels'];
  render: SectionsScreenProps['render'];
  /** True from 1024 px: 760 px sheet plus 220 px outline rail. False: full-width sheet, outline above it. */
  wide: boolean;
  onOpenParagraph(sectionId: string, paragraphId: string): void;
  onOpenSection(sectionId: string): void;
}

const statusKey = (draft: SectionDraft | undefined, hasText: boolean): string => {
  if (!hasText) return 'stagesix_paper.status_not_drafted';
  if (draft?.status === 'approved') return 'sections.approved';
  return 'stagesix_paper.status_drafted';
};

export function PaperSheet({
  catalogue, document, sections, labels, render, wide, onOpenParagraph, onOpenSection,
}: PaperSheetProps) {
  const t = useT();
  // Catalogue order is the order on the page: filter, never sort.
  const shown: readonly SectionSpec[] = catalogue.filter((spec) => spec.document === document);

  const outline = (
    <nav className="paper-sheet__outline" aria-label={t('stagesix_paper.outline')}>
      <ul className="paper-sheet__outline-list">
        {shown.map((spec) => {
          const current = revisionInForce(sections[spec.id]);
          const hasText = current !== null && current.paragraphs.some((p) => p.text.trim() !== '');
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
      <article className="paper-sheet" aria-label={t('stagesix_paper.view_reading')}>
        <p className="paper-sheet__label">{t('stagesix_paper.reading_label')}</p>
        {shown.map((spec) => {
          const draft = sections[spec.id];
          const current = revisionInForce(draft);
          const paragraphs = current === null ? [] : current.paragraphs.filter((p) => p.text.trim() !== '');
          return (
            <section key={spec.id} className="paper-sheet__section" aria-label={titleInLang(t, spec.title)}>
              <h2 className="paper-sheet__heading">{titleInLang(t, spec.title)}</h2>
              {paragraphs.length === 0 ? (
                spec.source === 'model' ? (
                  <>
                    <span className="paper-sheet__blank" aria-hidden="true" />
                    <p className="paper-sheet__empty">{t('stagesix_paper.not_drafted_yet')}</p>
                    <button type="button" className="paper-sheet__draft" onClick={() => onOpenSection(spec.id)}>
                      {t('stagesix_paper.draft_section')}
                    </button>
                  </>
                ) : (
                  <>
                    <span className="paper-sheet__blank" aria-hidden="true" />
                    <p className="paper-sheet__empty">{t('stagesix_paper.code_section_note')}</p>
                  </>
                )
              ) : paragraphs.map((paragraph) => {
                const label = labels.get(paragraph.id);
                return (
                  <div key={paragraph.id} className="paper-sheet__para-row">
                    <p className={label === undefined ? 'paper-sheet__para paper-sheet__para--nolabel' : 'paper-sheet__para'}>
                      {label === undefined ? null : (
                        <>
                          <span className="paper-sheet__para-label">{label}</span>{' '}
                        </>
                      )}
                      <span className="paper-sheet__para-text">{render(paragraph.text)}</span>
                    </p>
                    <button
                      type="button"
                      className="paper-sheet__edit"
                      aria-label={label === undefined
                        ? t('stagesix_paper.edit_paragraph')
                        : t('stagesix_paper.edit_paragraph_named', { label })}
                      onClick={() => onOpenParagraph(spec.id, paragraph.id)}
                    >
                      {t('stagesix_paper.edit_paragraph')}
                    </button>
                  </div>
                );
              })}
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
