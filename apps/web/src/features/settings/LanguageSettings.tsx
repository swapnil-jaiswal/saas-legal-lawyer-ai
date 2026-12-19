// Piece N-11-web-settings: the interface language switch, the draft language settings, the
// Devanagari numerals option and the legacy font notice. Presentational and controlled: every
// choice leaves through a prop and every word comes from `t`, so the same screen renders in
// English or Hindi. The interface language and the draft language are separate choices: an
// advocate may read the screens in Hindi and still draft in English, or the other way round.
import { useId } from 'react';
import type { CSSProperties, FC } from 'react';
import { HINDI_SOUND_SCHEME } from '@arzi/core/hindiSound';
import type { LanguageSettingsProps } from '../../contractNext';
import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/icons';
import { HindiSoundToggle } from '../hindi/HindiSoundToggle';
import { DictationWordsBox } from './DictationWordsBox';

type DraftLang = 'en' | 'hi';

/** The two languages offered for the interface and for the draft, in the order they are shown. */
const LANGS: readonly { lang: DraftLang; labelKey: string }[] = [
  { lang: 'en', labelKey: 'settings.lang.en' },
  { lang: 'hi', labelKey: 'settings.lang.hi' },
];

const styles = {
  panel: { boxSizing: 'border-box', maxWidth: '100%', padding: 16 },
  group: { margin: '0 0 16px', maxWidth: '100%', border: 'none', padding: 0 },
  legend: { display: 'inline-flex', alignItems: 'center', gap: 6, margin: '0 0 6px', fontSize: 15, fontWeight: 600 },
  option: { display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 6px', minWidth: 0 },
  input: { margin: 0, flex: '0 0 auto' },
  label: { minWidth: 0, overflowWrap: 'anywhere' },
  note: { margin: '0 0 16px', maxWidth: '100%', overflowWrap: 'anywhere' },
  more: { margin: '0 0 16px', maxWidth: '100%' },
  moreSummary: { minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: 15 },
  legacyNote: { margin: '4px 0 0', maxWidth: '100%', fontSize: 14, color: 'var(--ink-soft)', overflowWrap: 'anywhere' },
  sound: { margin: '0 0 16px', maxWidth: '100%', minWidth: 0 },
} as const satisfies Record<string, CSSProperties>;

/**
 * The Hindi by sound switch (stream S4B), handed in by the app that also mounts its listener. Both absent: the screen
 * has no switch, and every screen and test written before the stream stays exactly as it was.
 */
export interface LanguageSoundProps {
  hindiSoundOn?: boolean;
  onHindiSound?(next: boolean): void;
}

interface LanguageGroupProps {
  t: LanguageSettingsProps['t'];
  /** The name of the choice: the interface language, or the draft language. */
  legend: string;
  value: DraftLang;
  onChange(lang: DraftLang): void;
  /** The icon beside the legend of the first choice, decoration only. */
  icon?: IconName;
}

/**
 * One choice between the two languages. The radios carry a per-instance name from useId, so two
 * screens, or two groups of the same screen, never share a radio group by accident, and the
 * group is announced with its legend instead of two loose radios.
 */
const LanguageGroup = ({ t, legend, value, onChange, icon }: LanguageGroupProps) => {
  const groupId = useId();
  const name = useId();
  return (
    <div role="radiogroup" aria-labelledby={groupId} style={styles.group}>
      <p id={groupId} style={styles.legend}>
        {icon === undefined ? null : <Icon name={icon} size={18} />}
        {legend}
      </p>
      {LANGS.map(({ lang, labelKey }) => {
        const id = `${name}-${lang}`;
        return (
          <div key={lang} style={styles.option}>
            <input
              id={id}
              type="radio"
              name={name}
              value={lang}
              checked={value === lang}
              onChange={() => {
                onChange(lang);
              }}
              style={styles.input}
            />
            <label htmlFor={id} style={styles.label}>
              {t(labelKey)}
            </label>
          </div>
        );
      })}
    </div>
  );
};

export const LanguageSettings: FC<LanguageSettingsProps & LanguageSoundProps> = ({
  t,
  uiLang,
  onUiLang,
  draftLanguage,
  onDraftLanguage,
  devanagariNumerals,
  onDevanagariNumerals,
  hindiSoundOn,
  onHindiSound,
}) => {
  const numeralsId = useId();
  const legacyId = useId();
  const legacyWarningId = useId();
  // Numerals are a property of the Hindi draft, so the option means nothing while the draft is in English.
  const numeralsApply = draftLanguage === 'hi';

  return (
    <section className="card" style={styles.panel} aria-label={t('settings.draft_language')}>
      <LanguageGroup t={t} legend={t('settings.ui_language')} value={uiLang} onChange={onUiLang} icon="languages" />
      <LanguageGroup t={t} legend={t('settings.draft_language')} value={draftLanguage} onChange={onDraftLanguage} />
      {/* Both choices below are defaults for the next new draft: the note says so, beside the controls it is about. */}
      <p className="muted" style={styles.note}>{t('settings.new_drafts_note')}</p>

      <div style={styles.option}>
        <input
          id={numeralsId}
          type="checkbox"
          checked={devanagariNumerals}
          disabled={!numeralsApply}
          onChange={(event) => {
            onDevanagariNumerals(event.currentTarget.checked);
          }}
          style={styles.input}
        />
        <label htmlFor={numeralsId} style={styles.label}>
          {t('settings.devanagari_numerals')}
        </label>
      </div>

      {/* The legacy font is kept as a working option, made quiet: it sits collapsed under one heading and the warning
          reads as plain grey text instead of a coloured callout. */}
      <details style={styles.more}>
        <summary style={styles.moreSummary}>{t('polish_q.more_typing_options')}</summary>
        <div style={styles.option}>
          {/* Shusha is not offered at all: the box is always off and cannot be changed, and the warning says why. */}
          <input
            id={legacyId}
            type="checkbox"
            checked={false}
            disabled
            aria-describedby={legacyWarningId}
            onChange={() => {
              // Kept controlled: the setting is fixed, so the handler has nothing to do.
            }}
            style={styles.input}
          />
          <label htmlFor={legacyId} style={styles.label}>
            {t('settings.legacy_font')}
          </label>
        </div>
        <p id={legacyWarningId} className="muted" style={styles.legacyNote}>
          {t('settings.legacy_font_warning')}
        </p>
      </details>

      {/* The last block of the language settings: the switch of stream S4B, with its state and its help panel. It is
          drawn only where the app hands it a state, so a screen that has no listener shows no switch. */}
      {onHindiSound === undefined ? null : (
        <div style={styles.sound}>
          <HindiSoundToggle
            t={t}
            on={hindiSoundOn === true}
            onToggle={onHindiSound}
            scheme={HINDI_SOUND_SCHEME}
          />
        </div>
      )}

      {/* Personal words for dictation, kept on this device only. */}
      <DictationWordsBox t={t} />
    </section>
  );
};
