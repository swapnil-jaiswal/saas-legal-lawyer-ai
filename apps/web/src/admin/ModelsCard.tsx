// Admin page: the AI models card. Presentational only and read-only: no button here changes anything. Every row
// comes in through the parsed answer. A table on wide screens; at 360 px each row becomes a card as in LimitHits,
// nothing scrolls sideways and long names wrap.
import type { FC, ReactNode } from 'react';
import type { AdminModelsResponse } from '@arzi/core/limits';
import { modelsRowsOf, otherModelsOf, sourceLineOf, type ModelsRow } from './modelsRows';
import type { ModelSwitchGroup, ModelSwitchLevel } from '../contractAdminLater';
import './ModelsCard.css';

export interface ModelsCardProps {
  answer: AdminModelsResponse;
  /** M4c: the switch part for one row, or null when the build setting is off or the client lacks the calls. */
  renderSwitch?: (row: ModelsRow, group: ModelSwitchGroup, level: ModelSwitchLevel) => ReactNode;
}

/** The switch group of a row, by its plain-words label (modelsRows' words, never the raw function name). */
export const rowSwitchGroup = (label: string): ModelSwitchGroup => {
  if (label === 'Find facts in papers') return 'facts';
  if (label === 'Draft sections and other papers') return 'draft';
  if (label === 'Change a section') return 'change';
  if (label === 'Check a judgment supports the point') return 'support';
  return 'read';
};

/** The level word of a row as the switch wire type writes it. */
export const rowSwitchLevel = (level: string): ModelSwitchLevel => {
  if (level === 'low' || level === 'medium' || level === 'high') return level;
  return null;
};

/** The warning line for one answered name that differs from the version set here. */
export const wrongVersionText = (name: string): string =>
  `The last answer came from ${name}, not from the version set here.`;

export const ModelsCard: FC<ModelsCardProps> = ({ answer, renderSwitch }) => {
  const rows = modelsRowsOf(answer);
  const others = otherModelsOf(answer);
  const sourceLine = sourceLineOf(answer.source);
  return (
    <div className="admin-models">
      <table className="admin-models__table">
        <caption>Models set on the server</caption>
        <thead>
          <tr>
            <th scope="col">Function</th>
            <th scope="col">Family</th>
            <th scope="col">Version</th>
            <th scope="col">Thinking level</th>
            <th scope="col">This month&apos;s cost</th>
            <th scope="col">Calls</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="admin-models__row">
              <th scope="row">
                <span className="admin-models__name">{row.label}</span>
                {row.parts !== null ? <span className="admin-models__parts"> ({row.parts})</span> : null}
                {row.warnings.map((name) => (
                  <span key={name} className="admin-models__warning">{wrongVersionText(name)}</span>
                ))}
                {renderSwitch !== undefined
                  ? renderSwitch(row, rowSwitchGroup(row.label === '-' ? '' : row.label), rowSwitchLevel(row.level))
                  : null}
              </th>
              <td data-label="Family">{row.family}</td>
              <td data-label="Version">{row.version}</td>
              <td data-label="Thinking level">{row.level}</td>
              <td data-label="This month's cost">{row.cost}</td>
              <td data-label="Calls">{row.calls}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={sourceLine.damaged ? 'admin-models__note admin-models__note--damaged' : 'admin-models__note'}>
        {sourceLine.text}
      </p>
      <p className="admin-models__month">Month: {answer.month}</p>
      {others.length > 0 ? (
        <div className="admin-models__others">
          <table className="admin-models__table admin-models__table--others">
            <caption>Used this month with another model</caption>
            <thead>
              <tr>
                <th scope="col">Function</th>
                <th scope="col">Version</th>
                <th scope="col">This month&apos;s cost</th>
                <th scope="col">Calls</th>
              </tr>
            </thead>
            <tbody>
              {others.map((other) => (
                <tr key={other.key} className="admin-models__row">
                  <th scope="row">{other.label}</th>
                  <td data-label="Version">{other.version}</td>
                  <td data-label="This month's cost">{other.cost}</td>
                  <td data-label="Calls">{other.calls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
};
