// Suggested follow-up documents and the impugned annexure of a draft, read from its definition and its answers:
// an appeal answered as late suggests the condonation of delay, and an appeal with no impugned order or decree in
// its annexure list suggests adding it. Pure wiring: the words come from the catalogue and nothing here blocks.
import type { CSSProperties } from 'react';
import type { DocTypeId } from '@arzi/core/doctype';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { isImpugnedAnnexure, suggestedAnnexuresFor, suggestedApplicationsFor } from '@arzi/core/doctypes/appeals';
import { useT } from '../../i18n/language';
import { docTypeName } from './docTypeName';

export interface DocSuggestionsProps {
  docTypeId: string;
  matter: Pick<MatterBodyV1, 'interview' | 'questions' | 'docAnswers' | 'annexures' | 'impugnedOrder'>;
  /** Starts a new paper of the suggested type; without it the suggestions stay plain text. */
  onStartPaper?(id: DocTypeId): void;
  /** Adds the suggested annexure to the list; without it the annexure suggestion stays plain text. */
  onAddAnnexure?(description: string): void;
}

const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, margin: '0 0 12px' };
const headingStyle: CSSProperties = { fontSize: 16, margin: '0 0 6px', overflowWrap: 'anywhere' };
const listStyle: CSSProperties = { margin: '0 0 8px', paddingLeft: 20, overflowWrap: 'anywhere' };
const buttonStyle: CSSProperties = { marginLeft: 8, fontSize: 'inherit', cursor: 'pointer' };
// The suggested names the catalogue translates; any other description stays as the data gives it. The row added to the
// list always carries the description the data gave, never the translated words.
const suggestedNameKeys: Readonly<Record<string, string>> = {
  'impugned decree': 'annexures.suggestion.impugned_decree',
  'impugned order': 'annexures.suggestion.impugned_order',
};

export const DocSuggestions = ({ docTypeId, matter, onStartPaper, onAddAnnexure }: DocSuggestionsProps) => {
  const t = useT();
  const applications = suggestedApplicationsFor(docTypeId, matter);
  const annexures = suggestedAnnexuresFor(docTypeId).filter((one) =>
    !matter.annexures.some((annexure) => annexure.impugned === true
      || isImpugnedAnnexure(docTypeId, annexure, matter.impugnedOrder)
      || annexure.description.trim().toLowerCase() === one.description.toLowerCase()));
  if (applications.length === 0 && annexures.length === 0) return null;
  return (
    <section style={sectionStyle} aria-label={t('doctype.suggestions.heading')}>
      <h2 style={headingStyle}>{t('doctype.suggestions.heading')}</h2>
      <ul style={listStyle}>
        {applications.map((id) => (
          <li key={id}>
            {t('doctype.suggestions.follow_up', { title: docTypeName(id, t) })}
            {onStartPaper === undefined ? null : (
              <button type="button" style={buttonStyle} onClick={() => onStartPaper(id)}>
                {t('new_paper.open_for', { title: docTypeName(id, t) })}
              </button>
            )}
          </li>
        ))}
        {annexures.map((one) => {
          const key = suggestedNameKeys[one.description.trim().toLowerCase()];
          const name = key === undefined ? one.description : t(key);
          return (
            <li key={one.description}>
              {t('doctype.suggestions.annexure', { description: name })}
              {onAddAnnexure === undefined ? null : (
                <button type="button" style={buttonStyle} onClick={() => onAddAnnexure(one.description)}>
                  {t('annexures.list.add_suggested', { description: name })}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
