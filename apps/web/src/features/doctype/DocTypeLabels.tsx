// The words a document type asks in its own questions, its typed particulars and its suggested annexure, read in the
// interface language. The definition keeps its English labels for the draft, the register and answer matching.
import { useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { appealFieldsOf, suggestedAnnexuresFor } from '@arzi/core/doctypes/appeals';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { PARTY_LABELS_CHOICES } from '@arzi/core/paperChoices';
import type { PartyLabelsChoice } from '@arzi/core/paperChoices';
import { followsMainCase } from '@arzi/core/partyLabels';
import { useT } from '../../i18n/language';
import { annexureName, docFieldName, docQuestionName } from './docTypeName';
import { choosePartyLabels, usePartyLabelsChoice } from './partyLabelsChoice';

const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, margin: '0 0 12px' };
const listStyle: CSSProperties = { margin: '0 0 8px', paddingLeft: 20, overflowWrap: 'anywhere' };
const choiceStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 12px' };
const choiceLabelStyle: CSSProperties = {
  display: 'block', fontSize: 'var(--small-text, 13px)', fontWeight: 600, marginBottom: 4, overflowWrap: 'anywhere',
};
const choiceSelectStyle: CSSProperties = {
  boxSizing: 'border-box', display: 'block', width: '100%', maxWidth: 320, minWidth: 0, minHeight: 44,
  padding: '8px 10px', fontSize: 16,
};

export const DocTypeLabels = ({ definition }: { definition: DocTypeDefinition }) => {
  const t = useT();
  const id = useId();
  const choice = usePartyLabelsChoice();
  const [refused, setRefused] = useState(false);
  const labels = [
    ...definition.questions.map((question) => docQuestionName(definition.id, question, t)),
    ...appealFieldsOf(definition.id).map((field) => docFieldName(field.key, field.label, t)),
    ...suggestedAnnexuresFor(definition.id).map((annexure) => annexureName(annexure.description, t)),
  ];
  const showsChoice = followsMainCase(definition);
  if (labels.length === 0 && !showsChoice) return null;
  return (
    <section style={sectionStyle} aria-label={t('doctype.label')}>
      {showsChoice ? (
        <div style={choiceStyle}>
          <label htmlFor={`${id}-party-labels`} style={choiceLabelStyle}>{t('doctype.party_labels.label')}</label>
          <select
            id={`${id}-party-labels`}
            style={choiceSelectStyle}
            value={choice}
            aria-describedby={refused ? `${id}-party-labels-refused` : undefined}
            onChange={(event) => {
              const accepted = choosePartyLabels(event.currentTarget.value as PartyLabelsChoice);
              setRefused(!accepted);
            }}
          >
            {PARTY_LABELS_CHOICES.map((option) => (
              <option key={option} value={option}>{t(`doctype.party_labels.${option}`)}</option>
            ))}
          </select>
          {refused ? (
            <p id={`${id}-party-labels-refused`} role="alert" style={{ margin: '4px 0 0', overflowWrap: 'anywhere' }}>
              {t('workspace.msg.autosave_failed')}
            </p>
          ) : null}
        </div>
      ) : null}
      {labels.length === 0 ? null : (
        <ul style={listStyle}>
          {labels.map((label, index) => (
            <li key={`${index}-${label}`}>{label}</li>
          ))}
        </ul>
      )}
    </section>
  );
};
