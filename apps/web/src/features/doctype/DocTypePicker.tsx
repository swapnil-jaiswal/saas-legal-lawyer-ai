// Piece N-11-web-settings: the document type picker. A labelled select over the definitions it is
// given, in the order given, and a badge beside it while the chosen type is unconfirmed. The
// component holds no list of its own: the definitions arrive as props, so a type the owner has
// confirmed and one that is still a placeholder look different without any code change here.
import { useId } from 'react';
import type { CSSProperties, FC } from 'react';
import type { DocTypePickerProps } from '../../contractNext';
import { docTypeName } from './docTypeName';

// The headings of the paper list, in the order they are read, and the definition families under each. A heading
// with no paper of its family in the given choices is left out.
const GROUPS: readonly { labelKey: string; families: readonly string[] }[] = [
  { labelKey: 'doctype.group.writ_and_applications', families: ['petition', 'application'] },
  { labelKey: 'doctype.group.affidavits_and_replies', families: ['affidavit', 'pleading'] },
  { labelKey: 'doctype.group.appeals', families: ['appeal'] },
  { labelKey: 'doctype.group.suits', families: ['suit'] },
  { labelKey: 'doctype.group.notices', families: ['notice'] },
];
const GROUPED_FAMILIES: ReadonlySet<string> = new Set(GROUPS.flatMap((group) => group.families));

const styles = {
  box: { boxSizing: 'border-box', maxWidth: '100%' },
  label: { display: 'block', fontSize: 14, marginBottom: 4 },
  select: { boxSizing: 'border-box', maxWidth: '100%', minHeight: 44, padding: '6px 8px', fontSize: 16 },
  badge: { margin: '6px 0 0', maxWidth: '100%', overflowWrap: 'anywhere' },
} as const satisfies Record<string, CSSProperties>;

export const DocTypePicker: FC<DocTypePickerProps> = ({ t, choices, value, onChange }) => {
  const selectId = useId();
  const badgeId = useId();
  const chosen = choices.find((choice) => choice.id === value);
  // A value that is not one of the choices (a type removed from the registry) shows as nothing chosen: the browser
  // would otherwise display the first option while the badge, which follows the value, said nothing.
  const matched = chosen !== undefined;
  const unconfirmed = chosen !== undefined && !chosen.confirmed;
  const groups = GROUPS.map((group) => ({
    ...group,
    choices: choices.filter((choice) => group.families.includes(choice.family)),
  })).filter((group) => group.choices.length > 0);
  const ungrouped = choices.filter((choice) => !GROUPED_FAMILIES.has(choice.family));

  return (
    <div style={styles.box}>
      <label htmlFor={selectId} style={styles.label}>
        {t('doctype.label')}
      </label>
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
      {/* One line for the chosen type only: the options carry plain names and the groups carry the headings. */}
      {unconfirmed ? (
        <p id={badgeId} role="status" className="badge badge--warn" style={styles.badge}>
          {t('doctype.unconfirmed')}
        </p>
      ) : null}
    </div>
  );
};
