// Facts the advocate has not confirmed are left out of the request: one sentence with a link to them, said on What
// will be sent and on the Draft stage alike, only when there are any.
import type { CSSProperties } from 'react';
import { useT } from '../../i18n/language';

const noteStyle: CSSProperties = { margin: '0 0 12px', overflowWrap: 'anywhere' };

const linkStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-block',
  minHeight: 44,
  padding: '8px 0',
  fontSize: 'inherit',
  color: 'var(--accent)',
  background: 'transparent',
  border: 0,
  textDecoration: 'underline',
  textUnderlineOffset: '0.15em',
  cursor: 'pointer',
};

export const FactsLeftOutNote = ({ count, onOpenFacts }: { count: number; onOpenFacts?(): void }) => {
  const t = useT();
  if (count <= 0) return null;
  return (
    <p role="status" style={noteStyle}>
      {t(count === 1 ? 'sections.facts_left_one' : 'sections.facts_left_many', { count: String(count) })}
      {onOpenFacts === undefined ? null : (
        <>
          {' '}
          <button
            type="button"
            style={linkStyle}
            onClick={onOpenFacts}
          >
            {t(count === 1 ? 'sections.facts_left_link_one' : 'sections.facts_left_link_many', { count: String(count) })}
          </button>
        </>
      )}
    </p>
  );
};
