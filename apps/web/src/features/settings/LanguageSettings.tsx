// Piece N-11-web-settings: the interface language switch, the draft language settings and the
// Devanagari numerals option. Presentational and controlled: every
// choice leaves through a prop and every word comes from `t`, so the same screen renders in
// English or Hindi. The interface language and the draft language are separate choices: an
// advocate may read the screens in Hindi and still draft in English, or the other way round.
import { useId, useLayoutEffect } from 'react';
import type { CSSProperties, FC } from 'react';
import './settingsScreen.css';
import { HINDI_SOUND_SCHEME } from '@arzi/core/hindiSound';
import type { LanguageSettingsProps } from '../../contractNext';
import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/icons';
import { HindiSoundToggle } from '../hindi/HindiSoundToggle';
import { HindiShushaToggle } from '../hindi/HindiShushaToggle';
import { HindiTypingGroup } from '../hindi/HindiTypingGroup';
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
  legend: { display: 'inline-flex', alignItems: 'center', gap: 6, margin: '0 0 6px', fontSize: '0.9375rem', fontWeight: 600 },
  // One radio row: 48 px high on a phone (--tap-row, set for phones only), so the whole labelled row is the target.
  option: { display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 6px', minWidth: 0, minHeight: 'var(--tap-row, 0px)' },
  input: { margin: 0, flex: '0 0 auto' },
  // One 24 px checkbox size with the two Hindi switches below it (mine G): the option box matches theirs.
  check: { margin: 0, flex: '0 0 auto', width: 24, height: 24 },
  label: { display: 'inline-flex', alignItems: 'center', minWidth: 0, minHeight: 'var(--tap-row, 0px)', overflowWrap: 'anywhere' },
  note: { margin: '0 0 16px', maxWidth: '100%', overflowWrap: 'anywhere' },
  sound: { margin: '0 0 16px', maxWidth: '100%', minWidth: 0 },
} as const satisfies Record<string, CSSProperties>;

/**
 * The Hindi by sound switch (stream S4B), handed in by the app that also mounts its listener. Both absent: the screen
 * has no switch, and every screen and test written before the stream stays exactly as it was.
 */
export interface LanguageSoundProps {
  hindiSoundOn?: boolean;
  onHindiSound?(next: boolean): void;
  /** The Shusha keys switch (piece p8-shusha). Both absent: no switch is drawn. */
  hindiShushaOn?: boolean;
  onHindiShusha?(next: boolean): void;
  /** The signed-in account: the Typing in Hindi line remembers its open or closed choice per account. */
  accountKey?: string | null;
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
  hindiShushaOn,
  onHindiShusha,
  accountKey,
}) => {
  const numeralsId = useId();
  // Numerals are a property of the Hindi draft, so the option means nothing while the draft is in English.
  const numeralsApply = draftLanguage === 'hi';

  // Final design check, item 9: this component is mounted only while Settings is the screen in front. The mark on
  // the body lets the settings stylesheet hide the phone top bar's Sign out there, where Account already carries
  // its own Sign out, without touching the layout component. Set before the first paint (review 28, n5): the top
  // bar's Sign out never shows for a frame on a phone.
  useLayoutEffect(() => {
    const body = document.body;
    const before = body.getAttribute('data-screen');
    body.setAttribute('data-screen', 'settings');
    return () => {
      if (before === null) body.removeAttribute('data-screen');
      else body.setAttribute('data-screen', before);
    };
  }, []);

  return (
    <section className="card" style={styles.panel}>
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
          style={styles.check}
        />
        <label htmlFor={numeralsId} style={styles.label}>
          {t('settings.devanagari_numerals')}
        </label>
      </div>

      {/* The two Hindi typing switches sit in one quiet line, "Typing in Hindi", at first open only for a Hindi
          draft; the language groups above keep their own names. */}
      {onHindiSound === undefined && onHindiShusha === undefined ? null : (
        <HindiTypingGroup t={t} draftLanguage={draftLanguage} accountKey={accountKey}>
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

          {/* The Shusha keys switch (piece p8-shusha), next to the by-sound switch; off until ticked. */}
          {onHindiShusha === undefined ? null : (
            <div style={styles.sound}>
              <HindiShushaToggle
                t={t}
                on={hindiShushaOn === true}
                onToggle={onHindiShusha}
              />
            </div>
          )}
        </HindiTypingGroup>
      )}

      {/* Personal words for dictation, kept on this device only. */}
      <DictationWordsBox t={t} />
    </section>
  );
};
