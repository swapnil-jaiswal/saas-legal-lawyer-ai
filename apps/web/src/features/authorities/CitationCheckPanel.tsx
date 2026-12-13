// One citation at a time, in plain words: the draft's proposition beside the passage it points to,
// the four checks the app makes on its own, the advocate's confirmation and the download gate.
// Controlled: every action leaves through a prop, the workspace owns state and the store.
// Every word comes from the catalogue (packages/core/src/i18n-areas/citations.ts) in the interface
// language; the proposition, the passage, the reason from the caller and the sent body are data and
// are shown exactly as they arrive.
import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { CitationCheckPanelProps } from '../../contract';
import type { SupportControls, SupportPreview } from './supportControls';
import { SelfCheckBadge } from './SelfCheckBadge';
import type { SelfCheckControls } from './SelfCheckBadge';
import { showInLang, useT } from '../../i18n/language';
import { IkCreditMark } from './IkNotice';
import type { T } from '../../contractNext';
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

const labelStyle: CSSProperties = { margin: '0 0 2px', fontSize: 14, color: '#444' };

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

const sentStyle: CSSProperties = {
  margin: '4px 0 0',
  padding: 8,
  background: '#f6f6f6',
  borderRadius: 6,
  fontSize: '0.85em',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  maxWidth: '100%',
};

/** The exact masked body a support check would send, shown only when the advocate asks. */
const SupportSent = ({ preview }: { preview: SupportPreview }) => {
  const t = useT();
  return preview.ok ? (
    <details style={noteStyle}>
      <summary style={{ cursor: 'pointer' }}>{t('citations.see_sent')}</summary>
      {/* The masked body itself is data sent to the model: never translated. */}
      <pre style={sentStyle}>{preview.text}</pre>
    </details>
  ) : (
    <p style={hintStyle}>{showInLang(t, preview.message)}</p>
  );
};

/** The words of BUILD_PLAN section 4 rule 4, one row per check, never folded together. */
const identityKey: Record<IdentityCheck, string> = {
  found: 'citations.identity.found',
  details_differ: 'citations.identity.details_differ',
  not_found: 'citations.identity.not_found',
  lookup_failed: 'citations.identity.lookup_failed',
  not_checked: 'citations.identity.not_checked',
};

const quotationKey: Record<QuotationCheck, string> = {
  exact: 'citations.quotation.exact',
  differs: 'citations.quotation.differs',
  not_checked: 'citations.quotation.not_checked',
  not_applicable: 'citations.quotation.not_applicable',
};

const supportKey: Record<SupportCheck, string> = {
  supported: 'citations.support.supported',
  unsupported: 'citations.support.unsupported',
  not_checked: 'citations.support.not_checked',
};

const statusKey: Record<CitationStatus, string> = {
  found: 'citations.status.found',
  found_details_differ: 'citations.status.found_details_differ',
  found_passage_unsupported: 'citations.status.found_passage_unsupported',
  not_found: 'citations.status.not_found',
  lookup_failed: 'citations.status.lookup_failed',
  not_checked: 'citations.status.not_checked',
};

// One key for none, one and many: Hindi needs a different word and a different number for each.
const attentionKey = (count: number): string => (count === 0
  ? 'citations.attention.none'
  : count === 1 ? 'citations.attention.one' : 'citations.attention.many');

const unlistedKey = (count: number): string => (count === 0
  ? 'citations.unlisted.none'
  : count === 1 ? 'citations.unlisted.one' : 'citations.unlisted.many');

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
  onCheckSupport,
  onCheckAll,
  supportPreview,
  supportBusy,
  selfCheck,
}: CitationCheckPanelProps & SupportControls & { selfCheck?: SelfCheckControls }) => {
  const t: T = useT();
  const tableCaptionId = useId();

  return (
    <div style={{ maxWidth: '100%' }}>
      <h2 style={{ fontSize: '1.1em' }}>{t('citations.title')}</h2>

      {onCheckAll !== undefined ? (
        <div style={buttonRowStyle}>
          <button type="button" onClick={onCheckAll} disabled={busy || supportBusy === true}>
            {t('citations.check_all')}
          </button>
        </div>
      ) : null}

      {checks.length === 0 ? (
        <p style={textStyle}>{t('citations.none')}</p>
      ) : (
        <>
        {/* Their terms: the passages these rows print are theirs, so the logo stands on top of the rows, once. */}
        <IkCreditMark />
        <ul aria-label={t('citations.list_label')} style={listStyle}>
          {checks.map((check) => {
            const key = check.occurrence.key;
            const state = states.get(key) ?? 'missing';
            const passage = passageText(key);
            const locatable = hasLocatableText(key);
            const lookupFailed =
              check.identity === 'lookup_failed' || check.passageStatus === 'lookup_failed';

            return (
              <li key={key} style={itemStyle}>
                <p style={labelStyle}>{t('citations.proposition')}</p>
                {/* The advocate's own sentence: data, never translated. */}
                <p style={textStyle}>{check.proposition}</p>

                <p style={labelStyle}>{t('citations.passage')}</p>
                <blockquote style={passageStyle}>
                  <p style={passageTextStyle}>
                    {passage ?? t(check.passageStatus === 'lookup_failed'
                      ? 'citations.passage_unread'
                      : 'citations.passage_missing')}
                  </p>
                </blockquote>

                <table style={tableStyle}>
                  <caption id={tableCaptionId} style={captionStyle}>
                    {t('citations.table_caption')}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" style={headCellStyle}>
                        {t('citations.col_check')}
                      </th>
                      <th scope="col" style={cellStyle}>
                        {t('citations.col_result')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row" style={headCellStyle}>
                        {t('citations.row_identity')}
                      </th>
                      <td style={cellStyle}>{t(identityKey[check.identity])}</td>
                    </tr>
                    <tr>
                      <th scope="row" style={headCellStyle}>
                        {t('citations.row_quotation')}
                      </th>
                      <td style={cellStyle}>{t(quotationKey[check.quotation])}</td>
                    </tr>
                    <tr>
                      <th scope="row" style={headCellStyle}>
                        {t('citations.row_support')}
                      </th>
                      <td style={cellStyle}>{t(supportKey[check.support])}</td>
                    </tr>
                    <tr>
                      <th scope="row" style={headCellStyle}>
                        {t('citations.row_later')}
                      </th>
                      <td style={cellStyle}>{t('citations.later_not_checked')}</td>
                    </tr>
                  </tbody>
                </table>

                <p style={textStyle}>{t('citations.overall', { status: t(statusKey[status(check)]) })}</p>

                {/* What the advocate recorded himself for this one citation, when the screen hands the controls over.
                    Without them the row reads exactly as it did before this piece. */}
                {selfCheck === undefined ? null : (
                  <SelfCheckBadge
                    outcome={selfCheck.outcomeOf(key)}
                    record={selfCheck.recordOf(key)}
                    onOpenForm={() => {
                      selfCheck.onOpenForm(key);
                    }}
                  />
                )}

                {state === 'current' ? (
                  <p style={noteStyle}>
                    <span style={badgeStyle}>{t('citations.badge.confirmed')}</span>
                    {t('citations.confirmed_note')}
                  </p>
                ) : null}

                {state === 'lapsed' ? (
                  <p style={noteStyle}>
                    <span style={badgeStyle}>{t('citations.badge.lapsed')}</span>
                    {t('citations.lapsed_note')}
                  </p>
                ) : null}

                {lookupFailed ? (
                  <p style={hintStyle}>{t('citations.hint.lookup_failed')}</p>
                ) : null}

                {check.passageStatus === 'changed' ? (
                  <p style={hintStyle}>{t('citations.hint.passage_changed')}</p>
                ) : null}

                {check.passageStatus === 'lookup_failed' ? (
                  <p style={hintStyle}>{t('citations.hint.passage_unread')}</p>
                ) : null}

                {/* The reason comes from the caller and is shown as it arrives: data, not a key. */}
                {check.support === 'not_checked' && check.supportReason !== null ? (
                  <p style={hintStyle}>{showInLang(t, check.supportReason)}</p>
                ) : null}

                {!locatable && check.passageStatus !== 'lookup_failed' ? (
                  <p style={hintStyle}>{t('citations.hint.unlocatable')}</p>
                ) : null}

                <div style={buttonRowStyle}>
                  {state === 'current' ? null : (
                    <button
                      type="button"
                      onClick={() => onConfirm(key)}
                      disabled={busy || !locatable}
                    >
                      {t('citations.confirm')}
                    </button>
                  )}
                  {lookupFailed ? (
                    <button type="button" onClick={() => onRecheck(key)} disabled={busy || supportBusy === true}>
                      {t('citations.recheck')}
                    </button>
                  ) : null}
                  {onCheckSupport !== undefined ? (
                    <button
                      type="button"
                      onClick={() => onCheckSupport(key)}
                      disabled={busy || !locatable || supportBusy === true}
                    >
                      {t('citations.check_support')}
                    </button>
                  ) : null}
                </div>

                {supportPreview === undefined ? null : (
                  <SupportSent preview={supportPreview(key)} />
                )}
              </li>
            );
          })}
        </ul>
        </>
      )}

      <section role="region" aria-label={t('citations.gate')} style={gateStyle}>
        <h3 style={gateHeadingStyle}>{t('citations.gate')}</h3>
        <p style={textStyle}>{t(gate.allowed ? 'citations.gate_allowed' : 'citations.gate_blocked')}</p>
        <p style={textStyle}>{t(attentionKey(gate.blocking.length), { count: gate.blocking.length })}</p>
        <p style={textStyle}>{t(unlistedKey(gate.unlisted), { count: gate.unlisted })}</p>
        {gate.allowed ? (
          <p style={textStyle}>{t('citations.gate_allowed_note')}</p>
        ) : (
          <p style={textStyle}>{t('citations.gate_blocked_note')}</p>
        )}
      </section>
    </div>
  );
};
