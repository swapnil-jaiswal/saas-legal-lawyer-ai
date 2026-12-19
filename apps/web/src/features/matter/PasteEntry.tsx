import { useId, useRef, useState } from 'react';
import type { CSSProperties, ChangeEvent, KeyboardEvent, ReactNode } from 'react';
import type { PasteEntryProps } from '../../contract';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { BoxDictation } from '../dictation/BoxDictation';
import { ImportEmbeddedContext } from './ImportPanel';

const fieldStyle: CSSProperties = { marginBottom: 12, minWidth: 0 };

// Design stage 6, decision 6.4: labels 15px at weight 600, body 17px, helper 14px, fields 44 px high.
const labelStyle: CSSProperties = { display: 'block', fontSize: 15, fontWeight: 600, marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  minHeight: 44,
  padding: '10px 12px',
  fontSize: 17,
  lineHeight: 1.4,
  resize: 'vertical',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 };

const infoStyle: CSSProperties = { margin: '0 0 12px', fontSize: 17, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 };

const staleStyle: CSSProperties = { margin: '0 0 12px', fontSize: 14, color: 'var(--danger)' };

const linkButtonStyle: CSSProperties = { minHeight: 44, padding: '6px 8px', fontSize: 15, display: 'inline-flex', alignItems: 'center' };

const noteStyle: CSSProperties = { margin: '8px 0 0', fontSize: 14 };

const namesStyle: CSSProperties = { margin: '0 0 12px', padding: 0, border: 'none' };

const nameButtonStyle: CSSProperties = { display: 'block', width: '100%', marginBottom: 6, textAlign: 'left' };

// The two choices above the order box are radio-style buttons: a radiogroup of two 44 px targets, the checked one
// marked by a ring and a dot as well as aria-checked, so colour never carries the state alone.
const choicesStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 12px' };

const choiceBaseStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 44,
  padding: '8px 14px',
  fontSize: 15,
  fontWeight: 600,
  borderRadius: 8,
  border: '1px solid var(--line)',
  background: 'var(--card)',
  color: 'inherit',
  cursor: 'pointer',
  textAlign: 'left',
};

const choiceCheckedStyle: CSSProperties = { ...choiceBaseStyle, border: '1px solid var(--accent)', background: 'var(--tint)' };

const markStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 16,
  height: 16,
  flex: '0 0 auto',
  borderRadius: 8,
  border: '1px solid var(--accent)',
};

const markDotStyle: CSSProperties = { display: 'block', width: 8, height: 8, borderRadius: 4, background: 'var(--accent)' };

const orderFileStyle: CSSProperties = { margin: '0 0 12px' };

type OrderChoice = 'type' | 'file';

const CHOICES: readonly { id: OrderChoice; labelKey: string }[] = [
  { id: 'type', labelKey: 'stagesix_entry.choice_type' },
  { id: 'file', labelKey: 'stagesix_entry.choice_file' },
];

// Arrow keys move between the two choices, as in any radio group. Left/Up go back, Right/Down go forward; nothing
// else moves. The list has two entries, so the step is a plain arithmetic move with wraparound.
const choiceAfterKey = (key: string, at: number, count: number): number | null => {
  if (key === 'ArrowRight' || key === 'ArrowDown') return (at + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (at - 1 + count) % count;
  return null;
};

// The paste screen. Every value arrives as a prop and every action leaves as a prop, so the
// workspace alone decides what a review means. The review button is offered only when there is a
// party to name and the preview in hand still matches the text.
type PasteEntryOwnProps = PasteEntryProps & { onAddParty?(): void; orderFile?: ReactNode };

// A register has a party to mask only when at least one party has a name; a blank row the advocate added but has not
// named yet counts for nothing, so the review stays closed and the same reason shows as for an empty register.
export const hasNamedParty = (parties: readonly { name: string }[]): boolean =>
  parties.some((party) => party.name.trim() !== '');

export const PasteEntry = ({ orderText, bareFacts, suggestedNames, registerHasParty, changedSinceSnapshot,
  stalePreview, onChange, onAddName, onSubmit, busy, onAddParty, orderFile }: PasteEntryOwnProps) => {
  const fieldId = useId();
  const factsRef = useRef<HTMLTextAreaElement | null>(null);
  const choiceRefs = useRef<Partial<Record<OrderChoice, HTMLButtonElement | null>>>({});
  // The choice only says how the order arrives; the order box below stays mounted under both, so nothing typed is
  // lost by switching between them.
  const [choice, setChoice] = useState<OrderChoice>('type');
  const orderId = `${fieldId}-order`;
  const factsId = `${fieldId}-facts`;
  const hintId = `${fieldId}-hint`;
  const staleId = `${fieldId}-stale`;
  const t = useT();

  const canSend = registerHasParty && !busy && !stalePreview;
  const describedBy = [registerHasParty ? null : hintId, stalePreview ? staleId : null].filter(Boolean).join(' ');

  const onChoiceKey = (event: KeyboardEvent<HTMLButtonElement>, at: number): void => {
    const next = choiceAfterKey(event.key, at, CHOICES.length);
    const target = next === null ? undefined : CHOICES[next];
    if (target === undefined) return;
    event.preventDefault();
    setChoice(target.id);
    choiceRefs.current[target.id]?.focus();
  };

  return (
    <div className="card" style={{ boxSizing: 'border-box', maxWidth: '100%', padding: 16 }}>
      <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="copy" size={18} />
        {t('stagesix_entry.heading')}
      </h2>
      <p className="muted" style={{ margin: '0 0 12px', fontSize: 17 }}>{t('facts.paste_intro')}</p>

      {!registerHasParty ? (
        <div id={hintId} role="status" className="callout callout--info" style={infoStyle}>
          <span>{t('facts.need_party')}</span>
          <button type="button" className="btn-quiet" style={linkButtonStyle} onClick={() => onAddParty?.()}>
            {t('design_m.add_party')}
          </button>
        </div>
      ) : null}

      {stalePreview ? (
        <p id={staleId} role="status" style={staleStyle}>
          {t('facts.stale_preview')}
        </p>
      ) : null}

      <div role="radiogroup" aria-label={t('stagesix_entry.source_group')} style={choicesStyle}>
        {CHOICES.map((entry, index) => {
          const checked = choice === entry.id;
          return (
            <button
              key={entry.id}
              ref={(element) => {
                choiceRefs.current[entry.id] = element;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              style={checked ? choiceCheckedStyle : choiceBaseStyle}
              onClick={() => setChoice(entry.id)}
              onKeyDown={(event) => onChoiceKey(event, index)}
            >
              <span aria-hidden="true" style={markStyle}>{checked ? <span style={markDotStyle} /> : null}</span>
              {t(entry.labelKey)}
            </button>
          );
        })}
      </div>

      {choice === 'file' && orderFile !== undefined ? (
        <div style={orderFileStyle}>
          <ImportEmbeddedContext.Provider value={true}>{orderFile}</ImportEmbeddedContext.Provider>
        </div>
      ) : null}

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={orderId}>
          {t('facts.impugned_order')}
        </label>
        <textarea
          id={orderId}
          style={controlStyle}
          rows={8}
          value={orderText}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onChange({ orderText: event.target.value })}
        />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={factsId}>
          {t('facts.bare_facts')}
        </label>
        <textarea
          id={factsId}
          ref={factsRef}
          style={controlStyle}
          rows={6}
          value={bareFacts}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onChange({ bareFacts: event.target.value })}
        />
        <BoxDictation
          boxRef={factsRef}
          value={bareFacts}
          onChange={(next) => onChange({ bareFacts: next })}
          boxKey="paste:bare_facts"
          label={t('facts.bare_facts')}
          tab="brief"
        />
      </div>

      {suggestedNames.length > 0 ? (
        <fieldset style={namesStyle}>
          <legend style={labelStyle}>{t('facts.names_found')}</legend>
          {suggestedNames.map((name) => (
            <button key={name} type="button" style={nameButtonStyle} onClick={() => onAddName(name)}>
              {t('facts.add_name_to_register', { name })}
            </button>
          ))}
        </fieldset>
      ) : null}

      <div style={buttonRowStyle}>
        <button
          type="button"
          className="btn-primary"
          onClick={onSubmit}
          disabled={!canSend}
          aria-describedby={describedBy === '' ? undefined : describedBy}
        >
          {t('design_m.review_masked_text')}
        </button>
      </div>

      {changedSinceSnapshot && !stalePreview ? (
        <p className="muted" style={noteStyle}>{t('facts.changed_since_preview')}</p>
      ) : null}
    </div>
  );
};
