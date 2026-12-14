// One citation at a time, in plain words: the draft's proposition beside the passage it points to,
// the four checks the app makes on its own, the advocate's confirmation and the download gate.
// Controlled: every action leaves through a prop, the workspace owns state and the store.
// Every word comes from the catalogue (packages/core/src/i18n-areas/citations.ts) in the interface
// language; the proposition, the passage, the reason from the caller and the sent body are data and
// are shown exactly as they arrive.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { CitationCheckPanelProps } from '../../contract';
import type { SupportControls, SupportPreview } from './supportControls';
import { SelfCheckBadge } from './SelfCheckBadge';
import type { SelfCheckControls } from './SelfCheckBadge';
import { CheckedTick } from '../matter/CheckedTick';
import { heldTicket } from '../../app/useAuthorities';
import { warningKeys } from '../matter/MaskPreview';
import { showInLang, useT, useUiLang } from '../../i18n/language';
import { IkCreditMark } from './IkNotice';
import { definiteFinding, checkCitationOf, differingDetailsOf, quotationDoubtOf } from '@arzi/core/checks';
import type { DifferingDetail } from '@arzi/core/checks';
import type { T } from '../../contractNext';
import type {
  CitationStatus,
  IdentityCheck,
  QuotationCheck,
  SupportCheck,
} from '@arzi/core/citations';

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

// The words for a quotation that belongs to no single source of its sentence. They are here in both languages because
// this screen carries this doubt of its own; the catalogue keeps the words of the four fixed checks.
const QUOTATION_DOUBT: Readonly<Record<'en' | 'hi', string>> = {
  en: 'The app cannot check a quotation in this paragraph for certain. Compare it with the judgment and confirm this citation yourself.',
  hi: 'ऐप इस अनुच्छेद के किसी उद्धरण की पक्की जाँच नहीं कर सकता। उसे निर्णय से मिलाएँ और इस हवाले की पुष्टि स्वयं करें।',
};

const QUOTATION_OVERALL: Readonly<Record<'en' | 'hi', string>> = {
  en: 'The quotation does not match the judgment',
  hi: 'उद्धरण निर्णय से मेल नहीं खाता',
};

const QUOTATION_MISMATCH: Readonly<Record<'en' | 'hi', (citation: string) => string>> = {
  en: (citation) => (citation === ''
    ? 'The quotation does not match the judgment. Correct the quotation or remove it.'
    : `The quotation does not match the judgment ${citation}. Correct the quotation or remove it.`),
  hi: (citation) => (citation === ''
    ? 'उद्धरण निर्णय से मेल नहीं खाता। उद्धरण ठीक करें या उसे हटाएँ।'
    : `उद्धरण ${citation} वाले निर्णय से मेल नहीं खाता। उद्धरण ठीक करें या उसे हटाएँ।`),
};

const DETAIL_FIELD: Readonly<Record<'en' | 'hi', Record<DifferingDetail['field'], string>>> = {
  en: { title: 'Title', citation: 'Citation', court: 'Court', date: 'Date' },
  hi: { title: 'शीर्षक', citation: 'हवाला', court: 'न्यायालय', date: 'तारीख' },
};

const NOTHING_TYPED: Readonly<Record<'en' | 'hi', string>> = { en: 'nothing', hi: 'कुछ नहीं' };
const NOTHING_FOUND: Readonly<Record<'en' | 'hi', string>> = { en: 'nothing', hi: 'कुछ नहीं' };

const detailLine = (lang: 'en' | 'hi', detail: DifferingDetail): string => {
  const label = DETAIL_FIELD[lang][detail.field];
  const typed = detail.typed === '' ? NOTHING_TYPED[lang] : detail.typed;
  const found = detail.found === '' ? NOTHING_FOUND[lang] : detail.found;
  return lang === 'hi'
    ? `${label} अलग है। आपने ${typed} लिखा। निर्णय में ${found} है।`
    : `${label} differs. You typed ${typed}. The judgment has ${found}.`;
};

const detailNames = (lang: 'en' | 'hi', fields: readonly DifferingDetail['field'][]): string => {
  const labels = fields.map((field) => DETAIL_FIELD[lang][field]);
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1] ?? ''}`;
};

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

type CheckPanelProps = Omit<CitationCheckPanelProps, 'onRecheck'> & {
  onRecheck(key: string, confirmed?: string): void;
} & SupportControls & { selfCheck?: SelfCheckControls };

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
  supportHold,
  supportSkipped,
  supportBusy,
  selfCheck,
}: CheckPanelProps) => {
  const t: T = useT();
  const lang = useUiLang();
  const tableCaptionId = useId();
  // A tick belongs to the exact proposition it was given on: changing the text leaves the old string behind and the
  // tick is no longer current.
  const [tickedSupport, setTickedSupport] = useState<Record<string, string>>({});
  const tickets = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const check of checks) {
      const key = check.occurrence.key;
      const held = supportHold?.(key) ?? null;
      const passage = passageText(key);
      map.set(key, held === null ? null : heldTicket(held, [check.proposition, passage ?? '']));
    }
    return map;
  }, [checks, supportHold, passageText]);
  // A saved tick that a changed text or warning took away never comes back when the old text returns.
  const lastTickets = useRef<Map<string, string | null>>(new Map());
  useEffect(() => {
    const changed: string[] = [];
    for (const key of lastTickets.current.keys()) {
      if (!tickets.has(key)) changed.push(key);
    }
    for (const [key, ticket] of tickets) {
      if (lastTickets.current.has(key) && lastTickets.current.get(key) !== ticket) changed.push(key);
    }
    lastTickets.current = tickets;
    if (changed.length === 0) return;
    setTickedSupport((previous) => {
      if (!changed.some((key) => (previous[key] ?? '') !== '')) return previous;
      const next = { ...previous };
      for (const key of changed) next[key] = '';
      return next;
    });
  }, [tickets]);
  const citationName = (key: string): string => {
    const row = checks.find((candidate) => candidate.occurrence.key === key);
    if (row === undefined) return key;
    const citation = checkCitationOf(row).trim();
    return citation !== '' ? citation : row.proposition;
  };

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
      {supportSkipped !== undefined && supportSkipped.length > 0 ? (
        <p role="status" style={hintStyle}>
          {t(supportSkipped.length === 1 ? 'citations.support.skipped_one' : 'citations.support.skipped_many', {
            count: supportSkipped.length,
            citations: supportSkipped.map(citationName).join(', '),
          })}
        </p>
      ) : null}

      {checks.length === 0 ? (
        <p style={textStyle}>{t('citations.none')}</p>
      ) : (
        <>
        {/* Their terms: the credit shows wherever Indian Kanoon data is shown, once on top of the rows,
            and never above a list that holds only citations the advocate typed by hand. */}
        {checks.some((check) => check.occurrence.authorityId !== '') ? <IkCreditMark /> : null}
        <ul aria-label={t('citations.list_label')} style={listStyle}>
          {checks.map((check) => {
            const key = check.occurrence.key;
            const state = states.get(key) ?? 'missing';
            const passage = passageText(key);
            const locatable = hasLocatableText(key);
            const finding = definiteFinding(check);
            const doubt = quotationDoubtOf(check);
            const lookupFailed =
              check.identity === 'lookup_failed' || check.passageStatus === 'lookup_failed';
            const held = supportHold?.(key) ?? null;
            const ticket = tickets.get(key) ?? null;
            const ticked = ticket !== null && tickedSupport[key] === ticket;
            const checkedState = {
              needed: held !== null,
              checked: ticked,
              waits: held !== null && !ticked,
              set: (next: boolean) => setTickedSupport((previous) =>
                ({ ...previous, [key]: next && ticket !== null ? ticket : '' })),
            };
            const details = differingDetailsOf(check);
            const citation = checkCitationOf(check);
            const overall = check.quotation === 'differs' && check.identity === 'found'
              && check.passageStatus === 'available' && status(check) === 'found_details_differ'
              ? t('citations.overall', { status: QUOTATION_OVERALL[lang] })
              : t('citations.overall', { status: t(statusKey[status(check)]) });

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
                      <td style={cellStyle}>{doubt ? QUOTATION_DOUBT[lang] : t(quotationKey[check.quotation])}</td>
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

                <p style={textStyle}>{overall}</p>

                {check.quotation === 'differs' ? (
                  <p style={hintStyle}>{QUOTATION_MISMATCH[lang](citation)}</p>
                ) : null}

                {details.map((detail) => (
                  <p style={hintStyle} key={`detail-${detail.field}`}>{detailLine(lang, detail)}</p>
                ))}

                {details.length === 0 && check.identity === 'details_differ' && check.differingFields.length > 0 ? (
                  <p style={hintStyle}>
                    {lang === 'hi'
                      ? `ये ब्यौरा अलग हैं: ${detailNames(lang, check.differingFields)}।`
                      : `These details differ: ${detailNames(lang, check.differingFields)}.`}
                  </p>
                ) : null}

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

                {state === 'current' && !finding ? (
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

                {held !== null ? (
                  <div>
                    {held.names.length > 0 ? (
                      <p style={hintStyle}>
                        {t(held.names.length === 1 ? 'citations.support.held_name_one' : 'citations.support.held_name_many',
                          { word: held.names[0] ?? '', words: held.names.join(', ') })}
                      </p>
                    ) : null}
                    {held.numbers.map((kind) => (
                      <p key={kind} style={hintStyle}>{t(warningKeys[kind])}</p>
                    ))}
                    <CheckedTick state={checkedState} t={t} disabled={supportBusy === true} />
                  </div>
                ) : null}

                <div style={buttonRowStyle}>
                  {state === 'current' && !finding ? null : (
                    <button
                      type="button"
                      onClick={() => onConfirm(key)}
                      disabled={busy || !locatable || finding}
                    >
                      {t('citations.confirm')}
                    </button>
                  )}
                  {finding ? <span style={hintStyle}>{t('citations.hint.confirm_blocked')}</span> : null}
                  {lookupFailed ? (
                    <button type="button" onClick={() => {
                      if (held !== null) {
                        if (!ticked || ticket === null) return;
                        onRecheck(key, ticket);
                        return;
                      }
                      onRecheck(key);
                    }} disabled={busy || supportBusy === true || checkedState.waits}>
                      {t('citations.recheck')}
                    </button>
                  ) : null}
                  {onCheckSupport !== undefined ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (held !== null) {
                          if (!ticked || ticket === null) return;
                          onCheckSupport(key, ticket);
                          return;
                        }
                        onCheckSupport(key);
                      }}
                      disabled={busy || !locatable || supportBusy === true || checkedState.waits}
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
