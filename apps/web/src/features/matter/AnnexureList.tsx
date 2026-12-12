// The annexure list editor. Controlled: every change leaves through onChange. A label is never typed here; new and
// moved annexures take theirs from the template's own pattern and style, so no court format is written in this file.
import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { Annexure } from '@arzi/core/matter';
import type { CourtTemplate } from '@arzi/core/template';
import { formatNumber } from '@arzi/core/numbering';
import type { AnnexureListProps } from '../../contract';

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 12,
  padding: 12,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
};

const fieldStyle: CSSProperties = { marginBottom: 8, minWidth: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4, overflowWrap: 'anywhere' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
};

const annexureLabelStyle: CSSProperties = { display: 'block', fontWeight: 600, overflowWrap: 'anywhere' };

const checkRowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 };

const buttonStyle: CSSProperties = { minHeight: 44, padding: '6px 10px', fontSize: 14 };

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8 };

let sequence = 0;

// Ids for annexures the advocate adds here. The workspace keeps whatever id arrives, so it only has to be unique.
const newAnnexureId = (): string => {
  sequence += 1;
  return `annexure-${Date.now().toString(36)}-${sequence.toString(36)}`;
};

const labelFor = (template: CourtTemplate, order: number): string =>
  template.annexure.pattern.split('{n}').join(formatNumber(order, template.annexure.style));

// Labels follow the list order, so a move renumbers and never renames or reorders anything else.
const relabelled = (annexures: readonly Annexure[], template: CourtTemplate): Annexure[] =>
  annexures.map((annexure, index) => ({ ...annexure, label: labelFor(template, index + 1) }));

interface AnnexureRowProps {
  annexure: Annexure;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onPatch(patch: Partial<Annexure>): void;
  onMove(by: -1 | 1): void;
  onRemove(): void;
}

const AnnexureRow = ({ annexure, canMoveUp, canMoveDown, onPatch, onMove, onRemove }: AnnexureRowProps) => {
  const fieldId = useId();

  return (
    <li style={cardStyle}>
      <span style={annexureLabelStyle}>{annexure.label}</span>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-description`}>
          Description
        </label>
        <input
          id={`${fieldId}-description`}
          style={controlStyle}
          type="text"
          value={annexure.description}
          onChange={(event) => onPatch({ description: event.target.value })}
        />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-date`}>
          Date
        </label>
        <input
          id={`${fieldId}-date`}
          style={controlStyle}
          type="date"
          value={annexure.date ?? ''}
          onChange={(event) => onPatch({ date: event.target.value || null })}
        />
      </div>

      <div style={checkRowStyle}>
        <input
          id={`${fieldId}-attached`}
          type="checkbox"
          checked={annexure.attached}
          onChange={(event) => onPatch({ attached: event.target.checked })}
        />
        <label style={{ ...labelStyle, marginBottom: 0, display: 'inline-flex', alignItems: 'center', minHeight: 44 }} htmlFor={`${fieldId}-attached`}>
          Attached
        </label>
      </div>

      <div style={checkRowStyle}>
        <input
          id={`${fieldId}-scanned`}
          type="checkbox"
          checked={annexure.scanned}
          onChange={(event) => onPatch({ scanned: event.target.checked })}
        />
        <label style={{ ...labelStyle, marginBottom: 0, display: 'inline-flex', alignItems: 'center', minHeight: 44 }} htmlFor={`${fieldId}-scanned`}>
          Scanned
        </label>
      </div>

      <div style={buttonRowStyle}>
        <button type="button" style={buttonStyle} disabled={!canMoveUp} onClick={() => onMove(-1)}>
          Move up
        </button>
        <button type="button" style={buttonStyle} disabled={!canMoveDown} onClick={() => onMove(1)}>
          Move down
        </button>
        <button type="button" style={buttonStyle} onClick={onRemove}>
          Remove
        </button>
      </div>
    </li>
  );
};

export const AnnexureList = ({ annexures, onChange, template }: AnnexureListProps) => {
  const emitStructure = (next: readonly Annexure[]) => onChange(relabelled(next, template));

  const patch = (id: string, change: Partial<Annexure>) =>
    onChange(annexures.map((annexure) => (annexure.id === id ? { ...annexure, ...change } : annexure)));

  const move = (index: number, by: -1 | 1) => {
    const next = [...annexures];
    const from = next[index];
    const to = next[index + by];
    if (!from || !to) return;
    next[index] = to;
    next[index + by] = from;
    emitStructure(next);
  };

  const remove = (id: string) => emitStructure(annexures.filter((annexure) => annexure.id !== id));

  const add = () =>
    emitStructure([
      ...annexures,
      {
        id: newAnnexureId(),
        label: labelFor(template, annexures.length + 1),
        description: '',
        date: null,
        attached: false,
        scanned: false,
      },
    ]);

  return (
    <div style={{ boxSizing: 'border-box', maxWidth: '100%' }}>
      {annexures.length === 0 ? (
        <p style={{ margin: '0 0 8px', color: '#666' }}>No annexures yet</p>
      ) : (
        <ul style={listStyle}>
          {annexures.map((annexure, index) => (
            <AnnexureRow
              key={annexure.id}
              annexure={annexure}
              canMoveUp={index > 0}
              canMoveDown={index < annexures.length - 1}
              onPatch={(change) => patch(annexure.id, change)}
              onMove={(by) => move(index, by)}
              onRemove={() => remove(annexure.id)}
            />
          ))}
        </ul>
      )}
      <button type="button" style={buttonStyle} onClick={add}>
        Add annexure
      </button>
    </div>
  );
};
