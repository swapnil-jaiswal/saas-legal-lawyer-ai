// One citation at a time, in plain words: the draft's proposition beside the passage it points to,
// the four checks the app makes on its own, the advocate's confirmation and the download gate.
// Controlled: every action leaves through a prop, the workspace owns state and the store.
import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { CitationCheckPanelProps } from '../../contract';
import type {
  CitationStatus,
  IdentityCheck,
  QuotationCheck,
  SupportCheck,
} from '@arzi/core/citations';

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const itemStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 16,
  padding: 12,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
  overflowWrap: 'anywhere',
};

const labelStyle: CSSProperties = { margin: '0 0 2px', fontSize: '0.85em', color: '#444' };

const textStyle: CSSProperties = { margin: '0 0 8px', maxWidth: '100%', overflowWrap: 'anywhere' };

const passageStyle: CSSProperties = {
  margin: '0 0 8px',
  padding: '0 0 0 8px',
  borderLeft: '3px solid #d0d0d0',
  fontStyle: 'italic',
  maxWidth: '100%',
  overflowWrap: 'anywhere',
};

const passageTextStyle: CSSProperties = { margin: 0, maxWidth: '100%', overflowWrap: 'anywhere' };

// Fixed layout with a 45% label column keeps a two-word label from pushing the result off a
// 375 px screen; the result cell wraps instead.
const tableStyle: CSSProperties = {
  width: '100%',
  maxWidth: '100%',
  tableLayout: 'fixed',
  borderCollapse: 'collapse',
  marginBottom: 8,
};

const captionStyle: CSSProperties = { textAlign: 'left', fontSize: '0.85em', color: '#444', paddingBottom: 4 };

const headCellStyle: CSSProperties = {
  width: '45%',
  textAlign: 'left',
  verticalAlign: 'top',
  padding: '4px 8px 4px 0',
  borderBottom: '1px solid #e4e4e4',
  fontWeight: 600,
  overflowWrap: 'anywhere',
};

const cellStyle: CSSProperties = {
  verticalAlign: 'top',
  textAlign: 'left',
  padding: '4px 0',
  borderBottom: '1px solid #e4e4e4',
  overflowWrap: 'anywhere',
};

const badgeStyle: CSSProperties = {
  display: 'inline-block',
  marginRight: 6,
  padding: '1px 8px',
  borderRadius: 10,
  border: '1px solid #9a9a9a',
  fontSize: '0.85em',
  fontWeight: 600,
};

const noteStyle: CSSProperties = { margin: '0 0 8px', maxWidth: '100%', overflowWrap: 'anywhere' };

const hintStyle: CSSProperties = {
  margin: '0 0 8px',
  maxWidth: '100%',
  overflowWrap: 'anywhere',
  fontSize: '0.9em',
  color: '#444',
};

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, margin: 0 };

const gateStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  padding: 12,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
  overflowWrap: 'anywhere',
};

const gateHeadingStyle: CSSProperties = { margin: '0 0 8px', fontSize: '1em' };

/** The words of BUILD_PLAN section 4 rule 4, one row per check, never folded together. */
const identityText: Record<IdentityCheck, string> = {
  found: 'Found',
  details_differ: 'Found but details differ',
  not_found: 'Not found',
  lookup_failed: 'Lookup failed',
  not_checked: 'Not checked yet',
};

const quotationText: Record<QuotationCheck, string> = {
  exact: 'Matches',
  differs: 'Does not match',
  not_checked: 'Not checked (source text unavailable)',
  not_applicable: 'Not applicable (no quotation)',
};

const supportText: Record<SupportCheck, string> = {
  supported: 'Supports',
  unsupported: 'Does not support',
  not_checked: 'Not checked (no passage available)',
};

const statusText: Record<CitationStatus, string> = {
  found: 'Found',
  found_details_differ: 'Found but details differ',
  found_passage_unsupported: 'Found, passage does not support',
  not_found: 'Not found',
  lookup_failed: 'Lookup failed',
  not_checked: 'Not checked yet',
};

const attentionText = (count: number): string => {
  if (count === 0) return 'No citation needs attention';
  return count === 1 ? '1 citation needs attention' : `${count} citations need attention`;
};

const unlistedText = (count: number): string => {
  if (count === 0) return 'No unlisted citations';
  return count === 1 ? '1 unlisted citation' : `${count} unlisted citations`;
};

export const CitationCheckPanel = ({
  checks,
  status,
  states,
  passageText,
  gate,
  hasLocatableText,
  onConfirm,
  onRecheck,
  busy,
}: CitationCheckPanelProps) => {
  const tableCaptionId = useId();

  return (
    <div style={{ maxWidth: '100%' }}>
      <h2 style={{ fontSize: '1.1em' }}>Citations</h2>

      {checks.length === 0 ? (
        <p style={textStyle}>This draft cites no judgment on the authorities list.</p>
      ) : (
        <ul aria-label="Citation checks" style={listStyle}>
          {checks.map((check) => {
            const key = check.occurrence.key;
            const state = states.get(key) ?? 'missing';
            const passage = passageText(key);
            const locatable = hasLocatableText(key);
            const lookupFailed =
              check.identity === 'lookup_failed' || check.passageStatus === 'lookup_failed';

            return (
              <li key={key} style={itemStyle}>
                <p style={labelStyle}>Proposition</p>
                <p style={textStyle}>{check.proposition}</p>

                <p style={labelStyle}>Passage</p>
                <blockquote style={passageStyle}>
                  <p style={passageTextStyle}>{passage ?? 'Passage not available'}</p>
                </blockquote>

                <table style={tableStyle}>
                  <caption id={tableCaptionId} style={captionStyle}>
                    Checks for this citation
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" style={headCellStyle}>
                        Check
                      </th>
                      <th scope="col" style={cellStyle}>
                        Result
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row" style={headCellStyle}>
                        Identity
                      </th>
                      <td style={cellStyle}>{identityText[check.identity]}</td>
                    </tr>
                    <tr>
                      <th scope="row" style={headCellStyle}>
                        Exact quotation
                      </th>
                      <td style={cellStyle}>{quotationText[check.quotation]}</td>
                    </tr>
                    <tr>
                      <th scope="row" style={headCellStyle}>
                        Support for the point
                      </th>
                      <td style={cellStyle}>{supportText[check.support]}</td>
                    </tr>
                    <tr>
                      <th scope="row" style={headCellStyle}>
                        Later judicial treatment
                      </th>
                      <td style={cellStyle}>Not checked by the app</td>
                    </tr>
                  </tbody>
                </table>

                <p style={textStyle}>{`Overall: ${statusText[status(check)]}`}</p>

                {state === 'current' ? (
                  <p style={noteStyle}>
                    <span style={badgeStyle}>Confirmed</span>
                    You confirmed this proposition against the passage above.
                  </p>
                ) : null}

                {state === 'lapsed' ? (
                  <p style={noteStyle}>
                    <span style={badgeStyle}>Lapsed</span>
                    The text changed since you confirmed. Read the passage again and confirm once more.
                  </p>
                ) : null}

                {lookupFailed ? (
                  <p style={hintStyle}>
                    The lookup failed, so the app cannot check identity or quotation yet. Recheck the
                    citation.
                  </p>
                ) : null}

                {check.passageStatus === 'changed' ? (
                  <p style={hintStyle}>
                    The passage in the fetched text has changed since it was marked, so the app cannot
                    use it for this citation.
                  </p>
                ) : null}

                {!locatable ? (
                  <p style={hintStyle}>
                    The app cannot locate this passage in the fetched text, so it cannot confirm this
                    citation. Recheck the citation, or replace it.
                  </p>
                ) : null}

                <div style={buttonRowStyle}>
                  {state === 'current' ? null : (
                    <button
                      type="button"
                      onClick={() => onConfirm(key)}
                      disabled={busy || !locatable}
                    >
                      Confirm
                    </button>
                  )}
                  {lookupFailed ? (
                    <button type="button" onClick={() => onRecheck(key)} disabled={busy}>
                      Recheck
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <section role="region" aria-label="Download check" style={gateStyle}>
        <h3 style={gateHeadingStyle}>Download check</h3>
        <p style={textStyle}>{gate.allowed ? 'Download allowed' : 'Download blocked'}</p>
        <p style={textStyle}>{attentionText(gate.blocking.length)}</p>
        <p style={textStyle}>{unlistedText(gate.unlisted)}</p>
        {gate.allowed ? (
          <p style={textStyle}>Every citation is on the authorities list and confirmed.</p>
        ) : (
          <p style={textStyle}>
            Download stays blocked until each citation is confirmed against a passage from the
            identified judgment.
          </p>
        )}
      </section>
    </div>
  );
};
