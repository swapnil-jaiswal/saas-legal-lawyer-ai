// The list of every difference between the app's text and the finished Word file.
// Group 'check' items are listed one by one; group 'other' and group 'page' items are folded under one line each.
import type { FC } from 'react';
import type { FinalWordDifference, FinalWordDiffResult } from '@arzi/core/finalWordDiff';
import { useT } from '../../i18n/language';

export interface FinalWordDiffListProps {
  report: FinalWordDiffResult;
}

const sentenceKey = (difference: FinalWordDifference): string => {
  if (difference.change === 'removed') return 'final_word.diff_removed';
  if (difference.change === 'added') return 'final_word.diff_added';
  return 'final_word.diff_changed';
};

const paramsOf = (difference: FinalWordDifference): Readonly<Record<string, string>> => ({
  gone: difference.gone,
  added: difference.added,
});

export const FinalWordDiffList: FC<FinalWordDiffListProps> = ({ report }) => {
  const t = useT();
  if (!('differences' in report)) {
    return <p role="note">{t('final_word.diff_no_draft')}</p>;
  }
  const checks = report.differences.filter((one) => one.group === 'check');
  const others = report.differences.filter((one) => one.group === 'other');
  const pages = report.differences.filter((one) => one.group === 'page');
  if (report.differences.length === 0) {
    return <p className="muted">{t('final_word.diff_none')}</p>;
  }
  return (
    <div className="final-word-diff">
      {checks.length > 0 && (
        <ul className="final-word__list">
          {checks.map((difference, index) => (
            <li key={index} className="final-word__item">
              <p>
                <strong>{t(sentenceKey(difference), paramsOf(difference))}</strong>
                {difference.notInFacts && (
                  <>
                    {' '}
                    <span className="muted">{t('final_word.diff_not_in_facts')}</span>
                  </>
                )}
              </p>
              <blockquote>{difference.line}</blockquote>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <details className="final-word-diff__other">
          <summary>{t('final_word.diff_other_folded', { count: others.length })}</summary>
          <ul className="final-word__list">
            {others.map((difference, index) => (
              <li key={index} className="final-word__item">
                <p>
                  <strong>{t(sentenceKey(difference), paramsOf(difference))}</strong>
                </p>
                <blockquote>{difference.line}</blockquote>
              </li>
            ))}
          </ul>
        </details>
      )}
      {pages.length > 0 && (
        <details className="final-word-diff__page">
          <summary>{t('final_word.diff_page_folded', { count: pages.length })}</summary>
          <ul className="final-word__list">
            {pages.map((difference, index) => (
              <li key={index} className="final-word__item">
                <p>
                  <strong>{t(sentenceKey(difference), paramsOf(difference))}</strong>
                </p>
                <blockquote>{difference.line}</blockquote>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};
