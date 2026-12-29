// The words a document type asks in its own questions, its typed particulars and its suggested annexure, read in the
// interface language. The definition keeps its English labels for the draft, the register and answer matching.
import type { CSSProperties } from 'react';
import { appealFieldsOf, suggestedAnnexuresFor } from '@arzi/core/doctypes/appeals';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { useT } from '../../i18n/language';
import { annexureName, docFieldName, docQuestionName } from './docTypeName';

const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, margin: '0 0 12px' };
const listStyle: CSSProperties = { margin: '0 0 8px', paddingLeft: 20, overflowWrap: 'anywhere' };

export const DocTypeLabels = ({ definition }: { definition: DocTypeDefinition }) => {
  const t = useT();
  const labels = [
    ...definition.questions.filter((question) => question.hidden !== true)
      .map((question) => docQuestionName(definition.id, question, t)),
    ...appealFieldsOf(definition.id).map((field) => docFieldName(field.key, field.label, t)),
    ...suggestedAnnexuresFor(definition.id).map((annexure) => annexureName(annexure.description, t)),
  ];
  if (labels.length === 0) return null;
  return (
    <section style={sectionStyle} aria-label={t('doctype.label')}>
      <ul style={listStyle}>
        {labels.map((label, index) => (
          <li key={`${index}-${label}`}>{label}</li>
        ))}
      </ul>
    </section>
  );
};
