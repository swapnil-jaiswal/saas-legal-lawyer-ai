// Admin page: the AI models card. Presentational only and read-only: no button here changes anything. Every row
// comes in through the parsed answer. A table on wide screens; at 360 px each row becomes a card as in LimitHits,
// nothing scrolls sideways and long names wrap.
import type { FC } from 'react';
import type { AdminModelsResponse } from '@arzi/core/limits';
import { modelsRowsOf, otherModelsOf } from './modelsRows';
import './ModelsCard.css';

export interface ModelsCardProps {
  answer: AdminModelsResponse;
}

/** The warning line for one answered name that differs from the version set here. */
export const wrongVersionText = (name: string): string =>
  `The last answer came from ${name}, not from the version set here.`;

export const ModelsCard: FC<ModelsCardProps> = ({ answer }) => {
  const rows = modelsRowsOf(answer);
  const others = otherModelsOf(answer);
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
      <p className="admin-models__note">These settings come from the server&apos;s settings file.</p>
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
