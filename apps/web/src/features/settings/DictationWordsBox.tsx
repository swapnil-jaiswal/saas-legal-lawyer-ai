// The personal words box of the settings screen: words the speech service should expect, typed one per line
// and kept in this browser for the signed-in account only. At most 40 words and 400 characters. Never sent
// anywhere by this screen.
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, FC } from 'react';
import { DICTATION_WORDS_MAX_CHARS, DICTATION_WORDS_MAX_COUNT } from '@arzi/core/apiDictation';
import type { LanguageSettingsProps } from '../../contractNext';
import {
  clearStoredWords,
  countWords,
  dictationWordsStorageKey,
  loadStoredWords,
  personalWordsAccount,
  sanitizeWordsText,
  saveStoredWords,
  subscribePersonalWordsAccount,
} from '../dictation/personalWords';

const styles = {
  group: { margin: '16px 0 0', maxWidth: '100%', minWidth: 0 },
  legend: { margin: '0 0 6px', fontSize: '0.9375rem', fontWeight: 600 },
  label: { display: 'block', margin: '0 0 4px' },
  textarea: { boxSizing: 'border-box', width: '100%', maxWidth: '100%', minHeight: 88, resize: 'vertical' },
  help: { margin: '6px 0 8px', maxWidth: '100%', overflowWrap: 'anywhere' },
  clear: { margin: 0 },
} as const satisfies Record<string, CSSProperties>;

export interface DictationWordsBoxProps {
  t: LanguageSettingsProps['t'];
}

export const DictationWordsBox: FC<DictationWordsBoxProps> = ({ t }) => {
  const helpId = useId();
  const fieldId = useId();
  const accountKey = useSyncExternalStore(subscribePersonalWordsAccount, personalWordsAccount, personalWordsAccount);
  const [text, setText] = useState<string>(() => loadStoredWords(accountKey));

  // Another account, or a sign-out, never leaves the box showing the words of the one before it.
  useEffect(() => {
    setText(loadStoredWords(accountKey));
  }, [accountKey]);

  // Words saved in another tab show here too, so the next keystroke never writes an old list over them.
  useEffect(() => {
    if (accountKey === null) return;
    const follow = (event: StorageEvent): void => {
      if (event.key === null || event.key === dictationWordsStorageKey(accountKey)) {
        setText(loadStoredWords(accountKey));
      }
    };
    window.addEventListener('storage', follow);
    return () => window.removeEventListener('storage', follow);
  }, [accountKey]);

  const onChange = (raw: string): void => {
    // Only the allowed characters are kept; the box never takes more than 40 words or 400 characters.
    // A Hindi joiner inside a word is dropped, not turned into the space that would cut the word in two.
    const next = sanitizeWordsText(raw.replace(/[\u200C\u200D]/g, ''));
    if (next.length > DICTATION_WORDS_MAX_CHARS || countWords(next) > DICTATION_WORDS_MAX_COUNT) return;
    setText(next);
    saveStoredWords(next, accountKey);
  };

  const onClear = (): void => {
    setText('');
    clearStoredWords(accountKey);
  };

  return (
    <fieldset style={styles.group}>
      <legend style={styles.legend}>{t('dictation_words_box.title')}</legend>
      <label htmlFor={fieldId} style={styles.label}>
        {t('dictation_words_box.label')}
      </label>
      <textarea
        id={fieldId}
        value={text}
        rows={4}
        maxLength={DICTATION_WORDS_MAX_CHARS}
        spellCheck={false}
        autoComplete="off"
        aria-describedby={helpId}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
        style={styles.textarea}
      />
      <p id={helpId} className="muted" style={styles.help}>
        {t('dictation_words_box.help')}
      </p>
      <button type="button" onClick={onClear} style={styles.clear}>
        {t('dictation_words_box.clear')}
      </button>
    </fieldset>
  );
};
