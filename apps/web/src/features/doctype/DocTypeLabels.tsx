// The words a document type asks in its own questions, its typed particulars and its suggested annexure, read in the
// interface language. The definition keeps its English labels for the draft, the register and answer matching.
import type { CSSProperties } from 'react';
import { appealFieldsOf, suggestedAnnexuresFor } from '@arzi/core/doctypes/appeals';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { docAnswerOf, docQuestionAnswerOf, questionAskedOf } from '@arzi/core/docAnswers';
import { hasVisibleText } from '@arzi/core/visibleText';
import { useT } from '../../i18n/language';
import { annexureName, docFieldName, docQuestionName } from './docTypeName';

const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, margin: '0 0 12px' };
const listStyle: CSSProperties = { margin: '0 0 8px', paddingLeft: 20, overflowWrap: 'anywhere' };

export const DocTypeLabels = ({ definition, answers, newDraft = true }: { definition: DocTypeDefinition;
  answers?: Readonly<Record<string, string | boolean>>; newDraft?: boolean }) => {
  const t = useT();
  const entries = [
    ...definition.questions.filter((question) => question.hidden !== true
      && questionAskedOf(question, answers, newDraft)).map((question) => {
      // Wording offered on the screen only is no answer until it is saved.
      const held = question.screenDefault !== undefined && docAnswerOf(answers, question.key) === undefined ? undefined
        : docQuestionAnswerOf(question, answers);
      const answer = typeof held === 'boolean' ? t(held ? 'doctype.answer.yes' : 'doctype.answer.no')
        : typeof held === 'string' && hasVisibleText(held) ? held.trim() : null;
      return { label: docQuestionName(definition.id, question, t), answer };
    }),
    ...appealFieldsOf(definition.id).map((field) => ({ label: docFieldName(field.key, field.label, t), answer: null })),
    ...suggestedAnnexuresFor(definition.id).map((annexure) => ({ label: annexureName(annexure.description, t), answer: null })),
  ];
  if (entries.length === 0) return null;
  return (
    <section style={sectionStyle} aria-label={t('doctype.label')}>
      <ul style={listStyle}>
        {entries.map(({ label, answer }, index) => (
          <li key={`${index}-${label}`}>
            <span>{label}</span>
            {answer === null ? null : <><span aria-hidden="true"> — </span><span>{answer}</span></>}
          </li>
        ))}
      </ul>
    </section>
  );
};
