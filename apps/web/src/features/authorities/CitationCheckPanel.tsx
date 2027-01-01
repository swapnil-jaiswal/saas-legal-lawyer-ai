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
import { Icon } from '../../ui/Icon';
import { definiteFinding, checkCitationOf, differingDetailsOf, quotationDoubtOf } from '@arzi/core/checks';
import type { DifferingDetail } from '@arzi/core/checks';
import { citationGapKinds } from '@arzi/core/selfCheck';
import { supportGapKey } from './supportGapWords';
import type { T } from '../../contractNext';
import type {
  CitationStatus,
  IdentityCheck,
  QuotationCheck,
  SupportCheck,
} from '@arzi/core/citations';

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

// The rows sit in the card below: the card draws the edge, only the lines between rows remain.
const rowListStyle: CSSProperties = {
  ...listStyle,
  margin: '8px 0',
  background: 'transparent',
  border: 'none',
  borderRadius: 0,
  boxShadow: 'none',
};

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

const detailNames = (t: T, lang: 'en' | 'hi', fields: readonly DifferingDetail['field'][]): string => {
  const labels = fields.map((field) => DETAIL_FIELD[lang][field]);
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')}${t('citations.list_and')}${labels[labels.length - 1] ?? ''}`;
};

const itemStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  padding: 14,
  overflowWrap: 'anywhere',
};

const labelStyle: CSSProperties = { margin: '0 0 2px', fontSize: '0.875rem' };

const textStyle: CSSProperties = { margin: '0 0 8px', maxWidth: '100%', overflowWrap: 'anywhere' };

const passageStyle: CSSProperties = {
  margin: '0 0 8px',
  padding: '0 0 0 8px',
  borderLeft: '3px solid var(--line)',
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
  marginBottom: 8,
};

const captionStyle: CSSProperties = { textAlign: 'left', fontSize: '0.85em', paddingBottom: 4 };

const headCellStyle: CSSProperties = {
  width: '45%',
  verticalAlign: 'top',
  padding: '4px 8px 4px 0',
  overflowWrap: 'anywhere',
};

const cellStyle: CSSProperties = {
  verticalAlign: 'top',
  padding: '4px 0',
  overflowWrap: 'anywhere',
};

const badgeStyle: CSSProperties = { marginRight: 6 };

// A link-style button to one citation row: a 44 px target that shows its colour by its words.
const gapLinkStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minHeight: 44,
  padding: '4px 0',
  margin: 0,
  font: 'inherit',
  color: 'var(--accent)',
  background: 'transparent',
  border: 0,
  textAlign: 'start',
  textDecoration: 'underline',
  textUnderlineOffset: '0.15em',
  cursor: 'pointer',
  overflowWrap: 'anywhere',
};

const noteStyle: CSSProperties = { margin: '0 0 8px', maxWidth: '100%', overflowWrap: 'anywhere' };

const hintStyle: CSSProperties = {
  margin: '0 0 8px',
  maxWidth: '100%',
  overflowWrap: 'anywhere',
  fontSize: '0.9em',
};

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, margin: 0 };

const gateStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  margin: '12px 0 0',
  padding: 12,
  overflowWrap: 'anywhere',
};

const gateHeadingStyle: CSSProperties = { margin: '0 0 8px', fontSize: '1em', display: 'flex', alignItems: 'center', gap: 8 };

const sentStyle: CSSProperties = {
  margin: '4px 0 0',
  padding: 8,
  background: 'var(--neutral-bg)',
  borderRadius: 6,
  fontSize: '0.85em',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  maxWidth: '100%',
};

/** The exact masked body a support check would send, worked out only when the advocate asks to see it or presses
 *  the check: it may save a name the case register guard adds to the paper, never part of rendering a screen. */
const SupportSent = ({ load, rowKey, contentKey, ask, tick = 0 }: {
  load: (key: string) => SupportPreview; rowKey: string; contentKey: string; ask: number;
  /** Moves when the names on the paper were answered: a preview on screen is worked out again. */
  tick?: number
}) => {
  const t = useT();
  const [shown, setShown] = useState<{ of: string; load: unknown; preview: SupportPreview } | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const open = useRef(false);
  const asked = useRef(ask);
  const ticked = useRef(tick);
  const loadNow = useRef(load);
  loadNow.current = load;
  useEffect(() => {
    const pressed = ask !== asked.current;
    if (pressed) asked.current = ask;
    const answered = tick !== ticked.current;
    if (answered) ticked.current = tick;
    const same = shown !== null && shown.of === contentKey && shown.load === load;
    if (!pressed && !(answered && shown !== null) && (!open.current || same)) return;
    setShown({ of: contentKey, load, preview: loadNow.current(rowKey) });
  }, [ask, contentKey, load, rowKey, shown, tick]);
  const preview = shown !== null && shown.of === contentKey && shown.load === load ? shown.preview : null;
  return (
    <details open={isOpen} style={noteStyle}>
      <summary style={{ cursor: 'pointer' }} onClick={(event) => {
        event.preventDefault();
        open.current = !open.current;
        setIsOpen(open.current);
        setShown(open.current ? { of: contentKey, load, preview: loadNow.current(rowKey) } : null);
      }}>{t('citations.see_sent')}</summary>
      {preview === null ? null : preview.ok ? (
        /* The masked body itself is data sent to the model: never translated. */
        <pre style={sentStyle}>{preview.text}</pre>
      ) : (
        <p style={hintStyle}>{showInLang(t, preview.message)}</p>
      )}
    </details>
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
  unclear: 'citations.support.unclear',
  not_checked: 'citations.support.not_checked',
};

const statusKey: Record<CitationStatus, string> = {
  found: 'citations.status.found',
  found_details_differ: 'citations.status.found_details_differ',
  found_passage_unsupported: 'citations.status.found_passage_unsupported',
  found_passage_unclear: 'citations.status.found_passage_unclear',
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

type CheckPanelProps = Omit<CitationCheckPanelProps, 'onRecheck' | 'gate'> & {
  onRecheck(key: string, confirmed?: string): void;
  /** `selfChecked`: the citations that pass only because the advocate checked them. */
  gate: CitationCheckPanelProps['gate'] & { selfChecked?: readonly string[] };
  /** The keys of citations that pass only because the advocate confirmed the judgment by hand. */
  manualCoveredKeys?: readonly string[];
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
  supportPreviewReload,
  supportHold,
  supportSkipped,
  supportBusy,
  selfCheck,
  manualCoveredKeys = [],
}: CheckPanelProps) => {
  const t: T = useT();
  const lang = useUiLang();
  const tableCaptionId = useId();
  // Bumped for each press of a check, so that row's sent preview is worked out only then.
  const [previewAsked, setPreviewAsked] = useState<Readonly<Record<string, number>>>({});
  const askPreview = (key: string): void =>
    setPreviewAsked((previous) => ({ ...previous, [key]: (previous[key] ?? 0) + 1 }));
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

  // Nothing is cited and nothing stands outside the list: the panel says so instead of showing a pass.
  const nothingToCheck = checks.length === 0 && gate.allowed && gate.unlisted === 0;

  // A citation the advocate confirmed (or checked himself) whose support check did not pass: the gate is open on the
  // advocate's word, so the panel never says "Citation checks passed", it warns and links to each such citation.
  const selfCheckedKeys = new Set(gate.selfChecked ?? []);
  // One core rule over every citation (marker, plain text, confirmed by hand): the list of {kind, count} this panel
  // speaks from, and the same list the download gate and the export row speak from.
  const manualKeys = new Set(manualCoveredKeys);
  const gapGroups = nothingToCheck ? [] : citationGapKinds(checks, (check) => {
    const key = check.occurrence.key;
    return states.get(key) === 'current' || selfCheckedKeys.has(key) || manualKeys.has(key);
  });
  const goToRow = (key: string): void => {
    const row = globalThis.document.getElementById(`citation-check-${key}`);
    if (row === null) return;
    if (!row.hasAttribute('tabindex')) row.setAttribute('tabindex', '-1');
    if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'start' });
    if (typeof row.focus === 'function') row.focus({ preventScroll: true });
  };

  return (
    <div className="card" style={{ maxWidth: '100%', padding: 16 }}>
      <h2 className="section-title" style={{ fontSize: '1.1em', display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="shield-check" size={18} />
        {t('citations.title')}
      </h2>

      {onCheckAll !== undefined ? (
        <div style={buttonRowStyle}>
          <button type="button" onClick={() => {
            for (const check of checks) askPreview(check.occurrence.key);
            onCheckAll();
          }} disabled={busy || supportBusy === true}>
            {t('polish_q.check_all_citations')}
          </button>
        </div>
      ) : null}
      {supportSkipped !== undefined && supportSkipped.length > 0 ? (
        <p role="status" className="muted" style={hintStyle}>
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
        <ul aria-label={t('citations.list_label')} className="row-list" style={rowListStyle}>
          {checks.map((check) => {
            const key = check.occurrence.key;
            const state = states.get(key) ?? 'missing';
            const passage = passageText(key);
            const locatable = hasLocatableText(key);
            const finding = definiteFinding(check);
            const doubt = quotationDoubtOf(check);
            // A verdict of unclear is named partial in the support row even on a row whose support still reads
            // not_checked, rather than as a check that never ran.
            const supportWord: SupportCheck = check.supportOutcome === 'unclear' ? 'unclear' : check.support;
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
              <li key={key} id={`citation-check-${key}`} style={itemStyle}>
                <p className="muted" style={labelStyle}>{t('citations.proposition')}</p>
                {/* The advocate's own sentence: data, never translated. */}
                <p style={textStyle}>{check.proposition}</p>

                <p className="muted" style={labelStyle}>{t('citations.passage')}</p>
                <blockquote style={passageStyle}>
                  <p style={passageTextStyle}>
                    {passage ?? t(check.passageStatus === 'lookup_failed'
                      ? 'citations.passage_unread'
                      : 'citations.passage_missing')}
                  </p>
                </blockquote>

                <table className="table" style={tableStyle}>
                  <caption id={tableCaptionId} className="muted" style={captionStyle}>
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
                      <td style={cellStyle}>{t(supportKey[supportWord])}</td>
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
                  <p className="muted" style={hintStyle}>{QUOTATION_MISMATCH[lang](citation)}</p>
                ) : null}

                {details.map((detail) => (
                  <p className="muted" style={hintStyle} key={`detail-${detail.field}`}>{detailLine(lang, detail)}</p>
                ))}

                {details.length === 0 && check.identity === 'details_differ' && check.differingFields.length > 0 ? (
                  <p className="muted" style={hintStyle}>
                    {lang === 'hi'
                      ? `ये ब्यौरा अलग हैं: ${detailNames(t, lang, check.differingFields)}।`
                      : `These details differ: ${detailNames(t, lang, check.differingFields)}.`}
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
                    <span className="badge badge--ok" style={badgeStyle}>{t('citations.badge.confirmed')}</span>
                    {t('citations.confirmed_note')}
                  </p>
                ) : null}

                {state === 'lapsed' ? (
                  <p style={noteStyle}>
                    <span className="badge badge--warn" style={badgeStyle}>{t('citations.badge.lapsed')}</span>
                    {t('citations.lapsed_note')}
                  </p>
                ) : null}

                {lookupFailed ? (
                  <p className="muted" style={hintStyle}>{t('citations.hint.lookup_failed')}</p>
                ) : null}

                {check.passageStatus === 'changed' ? (
                  <p className="muted" style={hintStyle}>{t('citations.hint.passage_changed')}</p>
                ) : null}

                {check.passageStatus === 'lookup_failed' ? (
                  <p className="muted" style={hintStyle}>{t('citations.hint.passage_unread')}</p>
                ) : null}

                {/* The reason comes from the caller and is shown as it arrives: data, not a key. */}
                {check.support === 'not_checked' && check.supportReason !== null ? (
                  <p className="muted" style={hintStyle}>{showInLang(t, check.supportReason)}</p>
                ) : null}

                {/* A citation typed as plain text has no marked passage to look for, so nothing failed to be found. */}
                {!locatable && check.passageStatus !== 'lookup_failed' && check.occurrence.authorityId !== '' ? (
                  <p className="muted" style={hintStyle}>{t('citations.hint.unlocatable')}</p>
                ) : null}

                {held !== null ? (
                  <div>
                    {held.names.length > 0 ? (
                      <p className="muted" style={hintStyle}>
                        {t(held.names.length === 1 ? 'citations.support.held_name_one' : 'citations.support.held_name_many',
                          { word: held.names[0] ?? '', words: held.names.join(', ') })}
                      </p>
                    ) : null}
                    {held.numbers.map((kind) => (
                      <p key={kind} className="muted" style={hintStyle}>{t(warningKeys[kind])}</p>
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
                  {finding ? <span className="muted" style={hintStyle}>{t('citations.hint.confirm_blocked')}</span> : null}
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
                        askPreview(key);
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
                  <SupportSent load={supportPreview} rowKey={key}
                    contentKey={`${check.occurrence.start}\u0000${check.proposition}\u0000${passage ?? ''}`} ask={previewAsked[key] ?? 0}
                    tick={supportPreviewReload} />
                )}
              </li>
            );
          })}
        </ul>
        </>
      )}

      <section role="region" aria-label={t('design_q.citation_checks')}
        className={nothingToCheck ? 'callout callout--info'
          : gate.allowed ? (gapGroups.length > 0 ? 'callout callout--warn' : 'callout callout--ok')
            : 'callout callout--danger'}
        style={gateStyle}>
        <h3 className="section-title" style={gateHeadingStyle}>
          <Icon name={nothingToCheck ? 'info' : gate.allowed ? (gapGroups.length > 0 ? 'triangle-alert' : 'circle-check') : 'lock'} size={18} />
          {t('design_q.citation_checks')}
        </h3>
        {nothingToCheck || !gate.allowed || gapGroups.length === 0 ? (
          <p style={textStyle}>{t(nothingToCheck ? 'citations.gate_nothing'
            : gate.allowed ? 'design_q.citation_checks_passed' : 'citations.gate_blocked')}</p>
        ) : null}
        {gapGroups.map((group) => (
          <div key={group.kind}>
            <span className="badge badge--warn" style={badgeStyle}>{t('export_panel.status.warn')}</span>
            <p style={textStyle}>{t(supportGapKey(group.kind, group.count), { count: group.count })}</p>
            <p style={buttonRowStyle}>
              {group.keys.map((key) => (
                <button key={key} type="button" style={gapLinkStyle} onClick={() => { goToRow(key); }}>
                  {citationName(key)}
                </button>
              ))}
            </p>
          </div>
        ))}
        {gapGroups.length === 0 || gate.blocking.length > 0 ? (
          <p style={textStyle}>{t(attentionKey(gate.blocking.length), { count: gate.blocking.length })}</p>
        ) : null}
        <p style={textStyle}>{t(unlistedKey(gate.unlisted), { count: gate.unlisted })}</p>
        {nothingToCheck ? null : gate.allowed ? (
          /* A citation the advocate checked himself is neither confirmed by the app nor always on the list. The notes
             that read as a clearance appear only when the list of gap kinds is empty. */
          gapGroups.length > 0 ? null : (
            <p style={textStyle}>{t((gate.selfChecked?.length ?? 0) > 0
              ? 'citations.gate_allowed_self_note' : 'citations.gate_allowed_note')}</p>
          )
        ) : (
          <p style={textStyle}>{t('citations.gate_blocked_note')}</p>
        )}
        <p style={textStyle}>{t('citations.gate_export_note')}</p>
      </section>
    </div>
  );
};
