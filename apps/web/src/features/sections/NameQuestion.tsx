// The person-name question on the sheet that shows what will be sent: one short list of single capitalised words under the exact question.
// Each word has Hide and Not a name; one button says Not names for all the rest. At most twelve words are shown and
// the rest wait behind Show all. The component decides nothing about the words; the parent stores each answer.
import { useId, useState } from 'react';
import type { HideProblem } from '@arzi/core/hiddenWords';
import { MAX_NAMES_SHOWN } from '@arzi/core/possibleNames';
import { useT } from '../../i18n/language';
import { problemKeys } from '../matter/MaskPreview';

export { MAX_NAMES_SHOWN };

const styles = {
  section: { margin: '12px 0 0', maxWidth: '100%' } as const,
  list: { margin: 0, paddingLeft: 0, listStyle: 'none', maxWidth: '100%' } as const,
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 6 } as const,
  word: { fontWeight: 600, color: 'var(--ink)', overflowWrap: 'anywhere' } as const,
  button: {
    boxSizing: 'border-box', minHeight: 44, minWidth: 44, padding: '8px 12px', fontSize: '0.9375rem',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  } as const,
  alert: { boxSizing: 'border-box', maxWidth: '100%', margin: '8px 0 0', overflowWrap: 'anywhere' } as const,
} as const;

export interface NameQuestionProps {
  /** The unanswered words offered for this draft, in the order they first appear. */
  words: readonly string[];
  /** Hides one word everywhere in this request; answers why when it cannot. */
  onHide(word: string): HideProblem | null;
  /** Records that the word is not a person's name, so it is not asked again in this draft. */
  onNotAName(word: string): void;
  /** Records that none of these words, all of them on screen, is a person's name. Words still behind Show all stay open. */
  onNotNamesForRest(words: readonly string[]): void;
}

export const NameQuestion = ({ words, onHide, onNotAName, onNotNamesForRest }: NameQuestionProps) => {
  const t = useT();
  const headingId = useId();
  const [showAll, setShowAll] = useState(false);
  const [problem, setProblem] = useState<HideProblem | null>(null);
  if (words.length === 0) return null;
  const shown = showAll ? words : words.slice(0, MAX_NAMES_SHOWN);
  const hiddenCount = Math.max(0, words.length - shown.length);
  const question = t('masking.name_question');
  return (
    <section style={styles.section} aria-labelledby={headingId}>
      <h3 id={headingId} className="section-title" style={{ fontSize: '0.9375rem', margin: '0 0 6px' }}>
        {question}
      </h3>
      <ul aria-label={question} style={styles.list}>
        {shown.map((word) => (
          <li key={word} style={styles.row}>
            <span style={styles.word}>{word}</span>
            <button
              type="button"
              className="btn-quiet"
              style={styles.button}
              aria-label={t('masking.hide_word', { word })}
              onClick={() => { setProblem(onHide(word)); }}
            >
              {t('masking.hide')}
            </button>
            <button
              type="button"
              className="btn-quiet"
              style={styles.button}
              aria-label={t('masking.not_a_name_word', { word })}
              onClick={() => { onNotAName(word); }}
            >
              {t('masking.not_a_name')}
            </button>
          </li>
        ))}
      </ul>
      {hiddenCount > 0 ? (
        <button type="button" className="btn-quiet" style={styles.button} onClick={() => { setShowAll(true); }}>
          {t('masking.show_all_names')}
        </button>
      ) : null}
      <div style={{ marginTop: 6 }}>
        <button type="button" className="btn-quiet" style={styles.button} onClick={() => { onNotNamesForRest(shown); }}>
          {t('masking.not_names_rest')}
        </button>
      </div>
      {problem === null ? null : (
        <p role="alert" className="callout callout--danger" style={styles.alert}>
          {t(problemKeys[problem])}
        </p>
      )}
    </section>
  );
};
