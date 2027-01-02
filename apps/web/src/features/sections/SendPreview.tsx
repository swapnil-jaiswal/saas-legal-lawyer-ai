import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { HiddenWord, Omission, OmissionKind } from '../../contract';
import { useT } from '../../i18n/language';
import type { MaskMap } from '@arzi/core/masking';
import type { HideProblem } from '@arzi/core/hiddenWords';
import { MAX_POSSIBLE_NAME_MARKS } from '@arzi/core/possibleNames';
import { previewMask } from '@arzi/core/masking';
import type { PrintedLabelSource } from '@arzi/core/contextRefs';
import { screenDateBy } from '@arzi/core/screenDate';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { V1_DEFINITIONS } from '@arzi/core/doctypes/v1';
import { CheckedTick, useChecked } from '../matter/CheckedTick';
import { HiddenWordsNotice, VisibleNameNotice, problemKeys, warningKeys, type HideNamePartProps } from '../matter/MaskPreview';
import { textOfBody } from '../../drafting/bodyText';
import { IkCreditMark } from '../authorities/IkNotice';
import { Icon } from '../../ui/Icon';
import { SentContent } from './SentContent';
import { FactsLeftOutNote } from './FactsLeftOutNote';

// The preview of one outgoing request: the exact masked body that "Confirm and send" sends, byte for byte.
// Nothing leaves the browser before the advocate has seen this. When the matter changes the panel says the
// preview is out of date and offers to make it again instead of sending a body that no longer describes the form.
// A body that leaves a marked passage out says so in words, and a button that cannot be pressed says why.
const boxStyle: CSSProperties = {
  boxSizing: 'border-box', maxWidth: '100%', marginBottom: 16, padding: 16,
};

const barStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 };

const warnStyle: CSSProperties = { margin: '0 0 8px', color: 'var(--warn)' };
const noteStyle: CSSProperties = { margin: '0 0 8px', color: 'var(--warn)' };

const actionStyle: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6 };
// The map a preview uses when none is handed in: no hidden words, so only the shapes already visible are reported.
const EMPTY_MASK_MAP: MaskMap = { entries: [] };

// The catalogue line that says why one reason left passages out. The words are the area's own, in both languages,
// so a preview read in Hindi says the same thing in Hindi.
const REASON_KEY: Readonly<Record<OmissionKind, string>> = {
  changed: 'sections.preview.omitted_reason.changed',
  unreadable: 'sections.preview.omitted_reason.unreadable',
  unread: 'sections.preview.omitted_reason.unread',
  not_permitted: 'sections.preview.omitted_reason.not_permitted',
};

/** True when the body carries a passage fetched from Indian Kanoon, under any of the keys a body holds one in. */
const showsKanoonPassage = (json: string): boolean => {
  const carries = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(carries);
    if (typeof value !== 'object' || value === null) return false;
    const record = value as Record<string, unknown>;
    const passages = record.passages;
    if (Array.isArray(passages) && passages.some((one) => typeof one === 'object' && one !== null
      && typeof (one as Record<string, unknown>).text === 'string'
      && ((one as Record<string, unknown>).text as string).trim() !== '')) return true;
    const passage = record.passage;
    if (typeof passage === 'string' && passage.trim() !== '') return true;
    return Object.values(record).some(carries);
  };
  try {
    return carries(JSON.parse(json));
  } catch {
    return false;
  }
};

/** The day in India the body carries in its own field, read from the body itself; null when it carries none. */
const todayInBody = (json: string): string | null => {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const today = (parsed as Record<string, unknown>).today;
    return typeof today === 'string' && today.trim() !== '' ? today.trim() : null;
  } catch {
    return null;
  }
};

/** The definition a request body belongs to: its docType when it carries one, else the version 1 definition
 *  that holds its section. Null when the body names no section this build has a definition for. */
const definitionOfBody = (parsed: Record<string, unknown>): DocTypeDefinition | null => {
  const sectionId = parsed.sectionId;
  if (typeof sectionId !== 'string' || sectionId.trim() === '') return null;
  const docType = parsed.docType;
  const pool = typeof docType === 'string' && docType.trim() !== ''
    ? ALL_DEFINITIONS.filter((one) => one.id === docType)
    : V1_DEFINITIONS;
  return pool.find((one) => one.sections.some((section) => section.key === sectionId)) ?? null;
};

/** The model sections of one definition in the order a draft takes them: each after the model sections it
 *  reads as context, earlier definition row first among those ready together (the order Draft all follows). */
const modelSectionOrder = (definition: DocTypeDefinition): string[] => {
  const model = definition.sections.filter((section) => section.source === 'model');
  const keys = new Set(model.map((section) => section.key));
  const remaining = model.map((section, index) => ({
    key: section.key, index, weight: section.contextFrom.length,
    deps: section.contextFrom.filter((dep) => keys.has(dep) && dep !== section.key),
  }));
  const out: string[] = [];
  while (remaining.length > 0) {
    const ready = remaining.filter((one) => one.deps.every((dep) => out.includes(dep)));
    if (ready.length === 0) break;
    ready.sort((a, b) => a.weight - b.weight || a.index - b.index);
    const next = ready[0]!;
    out.push(next.key);
    remaining.splice(remaining.indexOf(next), 1);
  }
  for (const section of remaining) out.push(section.key);
  return out;
};

/** True when the request body asks for a section after the first section of its draft: the second section or
 *  a later one. The section's place in its document decides it, read from the body's own docType and sectionId,
 *  never whether its context happens to hold text. Read from the body itself, so the sheet needs no section list
 *  of its own. */
const carriesEarlierSection = (json: string): boolean => {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return false;
    const record = parsed as Record<string, unknown>;
    const definition = definitionOfBody(record);
    if (definition === null) return false;
    const order = modelSectionOrder(definition);
    return order.indexOf(record.sectionId as string) > 0;
  } catch {
    return false;
  }
};

/** True when the body being previewed asks for its text in Hindi, read from the body itself. */
const asksForHindi = (json: string): boolean => {
  try {
    const parsed: unknown = JSON.parse(json);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      && (parsed as Record<string, unknown>).language === 'hi';
  } catch {
    return false;
  }
};

const possibleStyles = {
  section: { margin: '12px 0 0', maxWidth: '100%' } as const,
  list: { margin: 0, paddingLeft: 0, listStyle: 'none', maxWidth: '100%' } as const,
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 6 } as const,
  tag: {
    display: 'inline-block', boxSizing: 'border-box', border: '1px solid var(--brass)', borderRadius: 4,
    padding: '2px 6px', fontSize: '0.875rem', fontWeight: 600, color: 'var(--ink)', background: 'var(--card)',
  } as const,
  button: {
    boxSizing: 'border-box', minHeight: 44, minWidth: 44, padding: '8px 12px', fontSize: '0.9375rem',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  } as const,
  alert: { boxSizing: 'border-box', maxWidth: '100%', margin: '8px 0 0', overflowWrap: 'anywhere' } as const,
} as const;

export interface SendPreviewProps extends HideNamePartProps {
  /** The masked body, as it will be sent. */
  json: string;
  /** The workspace's document type, shown in the body's summary as a label only; never sent. */
  docType?: string;
  /** The stored paper's printed paragraph labels, so a context mark reads as the label the paper prints. */
  contextLabels?: PrintedLabelSource;
  /** The register's map, hidden words included, for the number warnings; absent reads as an empty map. */
  maskMap?: MaskMap;
  /** The matter changed after the body was built: it must be made again. */
  outOfDate: boolean;
  busy: boolean;
  /** Why it cannot be sent yet, in plain words, else null. */
  busyReason: string | null;
  /** Marked passages this body leaves out, as a reason and a count for each, else null. */
  omitted: Omission[] | null;
  /** Names in the document-type answers that the register does not hold; the advocate may add each one. */
  suggestedNotInRegister?: readonly string[];
  onAddName?(name: string): void;
  /** Facts the advocate has not confirmed: the request leaves them out. */
  factsLeftOut?: number;
  /** The way to the facts, for the link beside the count of those left out. */
  onOpenFacts?(): void;
  /** Single words in document answers and confirmed facts that may be names; each can be hidden for this request. */
  possibleNames?: readonly string[];
  /** Every possible name found, so the preview can say how many are not shown. Defaults to the names given. */
  possibleNamesTotal?: number;
  /** The words hidden so far and the way to hide one or show it again, on the same mask map. */
  hiddenWords?: readonly HiddenWord[];
  onHideWord?(text: string): HideProblem | null;
  onShowWord?(id: string): void;
  onConfirm(): void;
  onCancel(): void;
  onRefresh(): void;
  /** Kept for callers that still pass it; the sheet now reads from the request body itself whether it is for the
   *  second section of a draft or a later one. */
  topConfirm?: boolean;
}

export const SendPreview = ({ json, maskMap = EMPTY_MASK_MAP, outOfDate, busy, busyReason, omitted, onConfirm,
  onCancel, onRefresh, visibleParts, parties, docType, contextLabels, onHidePart, suggestedNotInRegister = [], onAddName,
  possibleNames = [], possibleNamesTotal, hiddenWords = [], onHideWord, onShowWord,
  factsLeftOut = 0, onOpenFacts }: SendPreviewProps) => {
  const headingId = useId();
  const suggestionsId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const t = useT();
  const hindi = useMemo(() => asksForHindi(json), [json]);
  const sentToday = useMemo(() => todayInBody(json), [json]);
  const kanoonPassage = useMemo(() => showsKanoonPassage(json), [json]);
  const possibleId = useId();
  const [possibleProblem, setPossibleProblem] = useState<HideProblem | null>(null);
  const shownPossible = possibleNames.slice(0, MAX_POSSIBLE_NAME_MARKS);
  const morePossible = Math.max(0, (possibleNamesTotal ?? possibleNames.length) - shownPossible.length);
  // From the second section of a draft on, "Confirm and send" sits at the top too, so the advocate need not scroll
  // to the end of a long sheet. Which section it is comes from the request body itself. The top button stays away
  // while a possible name is listed in either list (the words in the text and the names from the answers): a
  // possible name is a new mark the advocate must pass first, so while one is listed "Confirm and send" stands at
  // the foot alone. An out-of-date preview (where the foot offers to make it again) and a running call (whose
  // reason the foot shows) have no top button either.
  const fromSecondSection = useMemo(() => carriesEarlierSection(json), [json]);

  // A number that looks like a phone or an Aadhaar number is named here by its kind, never by its digits. The map
  // carries hidden words, so the end of a hidden landline is reported here too, and the tick covers that warning.
  const numbers = useMemo(() => previewMask(textOfBody(json), maskMap).warnings, [json, maskMap]);
  // A name the register does not hold, read from the document-type answers, is offered for the register the same way
  // the masking preview offers it, and the tick covers it too.
  const checked = useChecked((visibleParts?.length ?? 0) + numbers.length + suggestedNotInRegister.length === 0 ? null
    : JSON.stringify([json, visibleParts ?? [], numbers, suggestedNotInRegister]));
  // The top button stays away while the tick waits for a reason the foot names, as it does for a possible name,
  // an out-of-date preview and a running call.
  const topShown = fromSecondSection && shownPossible.length === 0 && suggestedNotInRegister.length === 0
    && !outOfDate && !busy && !checked.waits;

  // Focus goes into the panel when it opens and back to the button that opened it when it goes away. After "Confirm and
  // send" that button is disabled or gone, so the part of the screen it stood in takes the focus instead.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const home = opener?.closest<HTMLElement>('section, [role="region"], main') ?? null;
    boxRef.current?.focus();
    return () => {
      if (opener !== null && document.contains(opener)) {
        opener.focus();
        if (document.activeElement === opener) return;
      }
      if (home === null || !document.contains(home)) return;
      if (!home.hasAttribute('tabindex')) home.tabIndex = -1;
      home.focus({ preventScroll: true });
    };
  }, []);

  // One whole sentence per reason, from the catalogue: the count and the reason are named, never written here.
  const omittedWords = omitted === null ? null : omitted
    .map((o) => t(o.count === 1 ? 'sections.preview.omitted_one' : 'sections.preview.omitted_many',
      { count: o.count, reason: t(REASON_KEY[o.kind]) }))
    .join(' ');

  return (
    <div
      ref={boxRef}
      role="region"
      aria-labelledby={headingId}
      tabIndex={-1}
      className="card"
      style={boxStyle}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <h3 id={headingId} className="section-title" style={{ margin: '0 0 8px', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="shield-check" size={18} />
        {t('sections.preview.heading')}
      </h3>
      {topShown ? (
        <div style={barStyle}>
          <button type="button" className="btn-primary" style={actionStyle} onClick={onConfirm}
            disabled={outOfDate || busy || checked.waits}>
            <Icon name="check" size={18} />
            {t('sections.preview.confirm')}
          </button>
        </div>
      ) : null}
      <p className="muted" style={{ margin: '0 0 8px', fontSize: 'var(--small-text, 13px)' }}>
        {t('sections.preview.masked_note')}
      </p>
      {/* A Hindi draft asks the model for Hindi text. The advocate is told in plain words, before anything is sent. */}
      {hindi ? <p className="muted" style={{ margin: '0 0 8px', fontSize: 'var(--small-text, 13px)' }}>{t('sections.preview.language_hi')}</p> : null}
      <FactsLeftOutNote count={factsLeftOut} onOpenFacts={onOpenFacts} />
      {sentToday === null ? null : <p className="muted" style={{ margin: '0 0 8px', fontSize: 'var(--small-text, 13px)' }}>{t('sections.preview.today', { date: screenDateBy(sentToday, t) })}</p>}
      {omittedWords !== null ? <p role="status" style={noteStyle}>{omittedWords}</p> : null}
      <VisibleNameNotice visibleParts={visibleParts} parties={parties} onHidePart={onHidePart} />
      {shownPossible.length > 0 ? (
        <section style={possibleStyles.section} aria-labelledby={possibleId}>
          <h3 id={possibleId} className="section-title" style={{ fontSize: '0.9375rem', margin: '0 0 6px' }}>
            {t('masking.possible_names_heading')}
          </h3>
          <p role="status" className="visually-hidden">{t('masking.possible_names_heading')}</p>
          <p style={{ margin: '0 0 6px' }}>{t('masking.possible_names_help')}</p>
          <ul aria-label={t('masking.possible_names_heading')} style={possibleStyles.list}>
            {shownPossible.map((word) => (
              <li key={word} style={possibleStyles.row}>
                <span>{word}</span>
                <span style={possibleStyles.tag}>{t('masking.possible_name')}</span>
                <button
                  type="button"
                  className="btn-quiet"
                  style={possibleStyles.button}
                  disabled={onHideWord === undefined}
                  aria-label={t('masking.hide_word', { word })}
                  onClick={() => {
                    const answer = onHideWord?.(word) ?? null;
                    setPossibleProblem(answer);
                  }}
                >
                  {t('masking.hide')}
                </button>
              </li>
            ))}
          </ul>
          {morePossible > 0 ? (
            <p role="status" style={{ margin: '4px 0 0' }}>{t('masking.possible_names_more', { count: morePossible })}</p>
          ) : null}
          {possibleProblem === null ? null : (
            <p role="alert" className="callout callout--danger" style={possibleStyles.alert}>
              {t(problemKeys[possibleProblem])}
            </p>
          )}
        </section>
      ) : null}
      <HiddenWordsNotice hiddenWords={hiddenWords} onShowWord={onShowWord} />
      {numbers.length === 0 ? null : (
        <ul aria-label={t('masking.warnings_label')} style={{ ...warnStyle, paddingLeft: 20 }}>
          {numbers.map((kind) => <li key={kind}>{t(warningKeys[kind])}</li>)}
        </ul>
      )}
      {suggestedNotInRegister.length > 0 ? (
        <section style={{ margin: '12px 0 0', maxWidth: '100%' }} aria-labelledby={suggestionsId}>
          <h3 id={suggestionsId} className="section-title" style={{ fontSize: '0.9375rem', margin: '0 0 6px' }}>
            {t('stagesix_sheet.possible_names')}
          </h3>
          <p style={{ margin: '0 0 6px' }}>{t('masking.suggestions_help')}</p>
          <ul style={{ margin: 0, paddingLeft: 20, maxWidth: '100%', overflowWrap: 'anywhere' }}>
            {suggestedNotInRegister.map((name) => (
              <li key={name} style={{ marginBottom: 6 }}>
                <button type="button" className="btn-quiet" style={{ minHeight: 44, padding: '6px 12px', fontSize: '0.9375rem',
                  display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  disabled={onAddName === undefined} onClick={() => onAddName?.(name)}>
                  <Icon name="plus" size={16} />
                  {t('masking.add_to_register', { name })}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {busy && busyReason !== null ? <p role="alert" style={warnStyle}>{busyReason}</p> : null}
      {outOfDate ? (
        <p role="alert" style={warnStyle}>
          {t('sections.preview.out_of_date')}
        </p>
      ) : null}
      {kanoonPassage ? <IkCreditMark /> : null}
      {/* Decision 6.10: the same masked body in readable form; the exact text stays behind its own fold. */}
      <div style={{ marginBottom: 16, minWidth: 0, maxWidth: '100%' }}>
        <SentContent json={json} parties={parties} docType={docType} contextLabels={contextLabels} />
      </div>
      {outOfDate ? null : <CheckedTick state={checked} t={t} />}
      <div style={barStyle}>
        <button type="button" className="btn-primary" style={actionStyle} onClick={onConfirm}
          disabled={outOfDate || busy || checked.waits}>
          <Icon name="check" size={18} />
          {t('sections.preview.confirm')}
        </button>
        {/* Only "Confirm and send" waits for a running call. Cancel always works, so a preview can be dismissed at
            any moment, and making an out-of-date preview again only reads what is already on screen. */}
        <button type="button" onClick={outOfDate ? onRefresh : onCancel}>
          {outOfDate ? t('sections.preview.make_again') : t('sections.cancel')}
        </button>
      </div>
    </div>
  );
};
