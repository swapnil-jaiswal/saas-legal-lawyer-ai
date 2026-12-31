// Piece N-11-web-settings: the document type picker. A labelled select over the definitions it is
// given, in the order given, and one badge beside it while the list holds an unconfirmed type. The
// component holds no list of its own: the definitions arrive as props, so a type the owner has
// confirmed and one that is still a placeholder look different without any code change here.
import { useId } from 'react';
import type { CSSProperties, FC } from 'react';
import type { DocFamily } from '@arzi/core/doctype';
import type { DocTypePickerProps } from '../../contractNext';
import { docTypeName } from './docTypeName';

// The headings of the paper list, in the order they are read, and the definition families under each. A heading
// with no paper of its family in the given choices is left out.
const GROUPS: readonly { labelKey: string; families: readonly DocFamily[] }[] = [
  { labelKey: 'doctype.group.petitions_and_suits', families: ['petition'] },
  { labelKey: 'doctype.group.applications', families: ['application'] },
  { labelKey: 'doctype.group.appeals', families: ['appeal'] },
  { labelKey: 'doctype.group.affidavits_and_replies', families: ['affidavit', 'pleading'] },
  { labelKey: 'doctype.group.notices', families: ['notice'] },
];
const GROUPED_FAMILIES: ReadonlySet<string> = new Set<string>(GROUPS.flatMap((group) => group.families));

const styles = {
  box: { boxSizing: 'border-box', maxWidth: '100%' },
  label: { display: 'block', fontSize: '0.875rem', marginBottom: 4 },
  select: { boxSizing: 'border-box', maxWidth: '100%', minHeight: 44, padding: '6px 8px', fontSize: '1rem' },
  badge: { margin: '6px 0 0', maxWidth: '100%', overflowWrap: 'anywhere' },
} as const satisfies Record<string, CSSProperties>;

export const DocTypePicker: FC<DocTypePickerProps> = ({ t, choices, value, onChange }) => {
  const selectId = useId();
  const badgeId = useId();
  const chosen = choices.find((choice) => choice.id === value);
  // A value that is not one of the choices (a type removed from the registry) shows as nothing chosen: the browser
  // would otherwise display the first option while the badge, which follows the value, said nothing.
  const matched = chosen !== undefined;
  const unconfirmed = choices.some((choice) => !choice.confirmed);
  const groups = GROUPS.map((group) => ({
    ...group,
    choices: choices.filter((choice) => (group.families as readonly string[]).includes(choice.family)),
  })).filter((group) => group.choices.length > 0);
  const ungrouped = choices.filter((choice) => !GROUPED_FAMILIES.has(choice.family));

  return (
    <div style={styles.box}>
      <label htmlFor={selectId} style={styles.label}>
        {t('doctype.label')}
      </label>
      {/* One line above the list: the options carry plain names and the groups carry the headings. */}
      {unconfirmed ? (
        <>
          <p id={badgeId} role="status" className="badge badge--warn" style={styles.badge}>
            {t('doctype.unconfirmed')}
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 'var(--small-text, 13px)', maxWidth: '100%', overflowWrap: 'anywhere' }}>
            {t('doctype.unconfirmed_hint')}
          </p>
        </>
      ) : null}
      <select
        id={selectId}
        value={matched ? value : ''}
        aria-describedby={unconfirmed ? badgeId : undefined}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
        style={styles.select}
      >
        {matched ? null : <option value="" hidden />}
        {groups.map((group) => (
          <optgroup key={group.labelKey} label={t(group.labelKey)}>
            {group.choices.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {docTypeName(choice.id, t)}
              </option>
            ))}
          </optgroup>
        ))}
        {ungrouped.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {docTypeName(choice.id, t)}
          </option>
        ))}
      </select>
    </div>
  );
};
