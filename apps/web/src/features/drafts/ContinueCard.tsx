// The top of Due: the draft's title, then "Continue · <stage>" and "+ New draft", or "Start your first draft" when
// there are no drafts (decision 6.13, item 13; follow-up after the phone round: the button names the stage the draft
// opens on, and the card names the draft, review 20). One filled button is the next thing to do; the outline button
// beside it starts a new draft. Both wrap onto their own line on a phone.
import { useId, type CSSProperties } from 'react';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { sectionTitleKey } from '@arzi/core/hindiPrint';
import { useT, useUiLang } from '../../i18n/language';
import type { NextSummary } from '@arzi/core/nextStep';
import { savedWordsFor } from '../next/savedWords';
import { STAGES, type Stage } from '../../app/stages';
import './home.css';

// Older saved summaries name a section by its key (rx43); the card names it in the language on screen when it draws.
// A key two types head differently is read as its own words. A newer summary holds both titles and skips this map.
const SECTION_TITLE_OF_KEY: ReadonlyMap<string, string> = new Map(
  ALL_DEFINITIONS.flatMap((definition) => definition.sections).map(({ key }) => {
    const titles = new Set(ALL_DEFINITIONS.flatMap((definition) =>
      definition.sections.filter((section) => section.key === key).map((section) => section.title)));
    const words = key.replace(/_/g, ' ');
    return [key, titles.size === 1 ? [...titles][0] ?? words : words.charAt(0).toUpperCase() + words.slice(1)] as const;
  }),
);

// The section's words in the screen's language for a saved key; null when the summary holds a title, not a key (an
// older saved summary), which is shown as it is.
const sectionKeyWords = (t: ReturnType<typeof useT>, key: string): string | null => {
  if (!SECTION_TITLE_OF_KEY.has(key)) return null;
  for (const direct of [`export_panel.section_id.${key}`, `sections.title.${key}`]) {
    if (Object.hasOwn(UI_CATALOGUE, direct)) return t(direct);
  }
  const title = SECTION_TITLE_OF_KEY.get(key) ?? key;
  const titleKey = sectionTitleKey(title);
  return Object.hasOwn(UI_CATALOGUE, titleKey) ? t(titleKey) : title;
};

export interface ContinueCardProps {
  // The stage the draft opens on, when the shell hands it. Its dates and Urgent mark are not said on the card (phone
  // round, item 9; final design check, item 5(a)): the draft's row under Due says them once; the fields stay in the
  // type so a caller that hands them still builds. A draft with no stored stage opens on Brief.
  last: { id: string; title: string; stage?: Stage; dueDate?: string | null; nextDate?: string | null; urgent?: boolean;
    /** The draft's last saved stamp and the small next-step answer stored with it (gf57 point 6). */
    updatedAt?: string; nextSummary?: NextSummary } | null;
  /** The app's Indian day, for "Saved today". Absent: no saved-time line is drawn. */
  today?: string;
  onContinue(id: string): void;
  onNew(): void;
  /** While a limit stops drafting, "Start your first draft" stays plain, never the page's filled button. */
  plainStart?: boolean;
  /** Opens the sample case kept in this browser, beside "Start your first draft" on the empty Due screen. */
  onOpenSample?: () => void;
}

// Labels can be long (a stage name in either language), so a button never forces the row wider than the screen.
// 44 px on a laptop and 48 px on a phone (--tap-target). The Drafts screen's "+ New draft" shares this style and the
// continue-card__new class, so the two buttons never drift apart.
export const continueCardButtonStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minWidth: 0,
  minHeight: 'var(--tap-target, 44px)',
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
  textAlign: 'left',
};
const buttonStyle = continueCardButtonStyle;


// The draft's own title, on a line of its own above the buttons; a long title wraps rather than widening the row.
const titleLineStyle: CSSProperties = {
  flexBasis: '100%',
  boxSizing: 'border-box',
  maxWidth: '100%',
  minWidth: 0,
  margin: 0,
  overflowWrap: 'anywhere',
};

const stageLabelKey = (stage: Stage | undefined): string =>
  (STAGES.find((entry) => entry.id === stage) ?? STAGES[0])?.labelKey ?? 'stagesix_header.stage.brief';

export function ContinueCard({ last, onContinue, onNew, plainStart = false, today, onOpenSample }: ContinueCardProps) {
  const t = useT();
  const lang = useUiLang();
  const titleId = useId();
  if (last === null) {
    return (
      <div className="continue-card">
        <button
          type="button"
          className={plainStart ? 'continue-card__primary' : 'btn-primary continue-card__primary'}
          style={buttonStyle}
          onClick={onNew}
        >
          {t('stagesix_home.start_first')}
        </button>
        {onOpenSample === undefined ? null : (
          <button type="button" className="continue-card__new" style={buttonStyle} onClick={onOpenSample}>
            {t('sample_case.open')}
          </button>
        )}
      </div>
    );
  }
  const stageName = t(stageLabelKey(last.stage));
  const saved = last.updatedAt === undefined || today === undefined ? null : savedWordsFor(last.updatedAt, today, lang);
  // The saved summary holds the section's title in both languages: the card shows the one of the screen's language.
  // An older summary holds a key or one title and still shows as it did.
  const summaryParams = (params: NextSummary['params']): NextSummary['params'] => {
    if (typeof params.nameHi === 'string') {
      return lang === 'hi' ? { ...params, name: params.nameHi } : params;
    }
    const name = params.name;
    if (typeof name !== 'string') return params;
    const words = sectionKeyWords(t, name);
    return words === null ? params : { ...params, name: words };
  };
  return (
    <div className="continue-card">
      {/* The title is the advocate's own words: shown as they came. It also describes the Continue button, so a
          screen reader hears which draft opens, not only the stage. */}
      <p className="continue-card__title" id={titleId} style={titleLineStyle} data-continue-title={last.id}>
        {last.title}
      </p>
      {saved !== null && last.nextSummary !== undefined ? (
        <p className="continue-card__next" style={titleLineStyle}>
          {t(saved.key, saved.params)} {t(last.nextSummary.key, summaryParams(last.nextSummary.params))}
        </p>
      ) : null}
      <button
        type="button"
        className="btn-primary continue-card__primary"
        style={buttonStyle}
        aria-describedby={titleId}
        onClick={() => onContinue(last.id)}
      >
        {t('design_n.continue_stage', { stage: stageName })}
      </button>
      <button type="button" className="continue-card__new" style={buttonStyle} onClick={onNew}>
        {t('design_a.new_draft')}
      </button>
      {/* Phone round, item 9: no dates under the card. Final design check, item 5(a): no Urgent pill either; the
          draft's own row under Due says both, once. */}
    </div>
  );
}
