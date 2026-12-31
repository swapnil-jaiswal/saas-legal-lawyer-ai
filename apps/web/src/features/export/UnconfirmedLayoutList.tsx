// The layout values the court format came with and no advocate has confirmed yet: the list stays in Settings,
// never on the Check and download page, which names only the layout and its revision.
import { useId } from 'react';
import type { CSSProperties, FC } from 'react';
import { useT } from '../../i18n/language';

const styles = {
  box: { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 12px', overflowWrap: 'anywhere' },
  heading: { margin: '0 0 6px', maxWidth: '100%', fontSize: '0.9375rem', overflowWrap: 'anywhere' },
  list: { margin: 0, paddingLeft: 20, maxWidth: '100%', overflowWrap: 'anywhere' },
} as const satisfies Record<string, CSSProperties>;

export const UnconfirmedLayoutList: FC<{ paths: readonly string[] }> = ({ paths }) => {
  const t = useT();
  const headingId = useId();
  if (paths.length === 0) return null;
  return (
    <section style={styles.box} aria-labelledby={headingId}>
      <h3 style={styles.heading} id={headingId}>{t('export_panel.unconfirmed_label')}</h3>
      <ul style={styles.list} aria-label={t('export_panel.unconfirmed_label')}>
        {paths.map((path) => (
          <li key={path}>{path}</li>
        ))}
      </ul>
    </section>
  );
};
