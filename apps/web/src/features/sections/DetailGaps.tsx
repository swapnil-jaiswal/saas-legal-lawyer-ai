import type { CSSProperties } from 'react';
import type { DetailGap } from '@arzi/core/factDetails';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';

/**
 * The details the advocate's approved facts hold and the drafted Facts section does not say again. A short, calm list
 * above the section: nothing here changes the draft, nothing here blocks the download, and the only two things the
 * advocate can do are "Leave it out" (remembered in this draft until the fact changes) and ask for a revision in the
 * card below. The check itself is pure and on the device (core factDetails.ts); this panel only draws its answer, so
 * every word here is a screen word of the catalogue, in English and Hindi.
 */
export interface DetailGapsProps {
  gaps: readonly DetailGap[];
  /** How many details are left out of this draft already, so the panel can offer them back. */
  leftOutCount: number;
  onLeaveOut(gap: DetailGap): void;
  onBringBack(): void;
  /**
   * Writes one sentence naming the detail, as the fact typed it, into the Facts card's "Tell Arzi what to change" box
   * after what stands there, and focuses the box. Nothing is sent by it.
   */
  onKeep?(gap: DetailGap): void;
  /** The facts as they stand now, so a detail whose fact was never confirmed never offers "Keep it". */
  facts?: readonly { id: string; status: 'proposed' | 'confirmed' }[];
  /** Takes the advocate to that fact to confirm it. */
  onConfirmFact?(factId: string): void;
}

const panelStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minWidth: 0,
  marginBottom: 16,
  padding: 16,
};

const headingStyle: CSSProperties = { margin: '0 0 6px', fontSize: '1.125rem', wordBreak: 'break-word',
  display: 'flex', alignItems: 'center', gap: 6 };

const noteStyle: CSSProperties = { margin: '0 0 8px', fontSize: 'var(--small-text, 13px)', maxWidth: '100%' };

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const itemStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  alignItems: 'baseline',
  minWidth: 0,
  marginBottom: 10,
};

const detailStyle: CSSProperties = { flex: '1 1 12rem', minWidth: 0, overflowWrap: 'anywhere' };

const fromStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' };

// A target a thumb can hit on a phone: the brief asks for 44 px, and the panel is read on one.
const buttonStyle: CSSProperties = { minHeight: 44, minWidth: 44, padding: '8px 12px', fontSize: '0.9375rem' };
// "Confirm this fact first" is the way to the fact, not a change here, so it reads as a link and keeps the 44 px.
const linkStyle: CSSProperties = {
  minHeight: 44, minWidth: 44, padding: '8px 6px', fontSize: '0.9375rem', textDecoration: 'underline', overflowWrap: 'anywhere',
};

const kindKey = (gap: DetailGap): string => `fact_details.kind.${gap.kind}`;

/** The sentence "Keep it" writes into the Facts card: one sentence, the detail exactly as the fact typed it. */
export const keepInstruction = (t: (key: string, params?: Readonly<Record<string, string | number>>) => string,
  gap: DetailGap): string => t('fact_details.keep_instruction', { kind: t(kindKey(gap)), detail: gap.detail });

/**
 * The sentence added after what stands in the instruction box: the existing words trimmed, then the sentence, and
 * never the same sentence twice.
 */
export const withKeepInstruction = (standing: string, sentence: string): string => {
  const kept = standing.trim();
  if (kept.includes(sentence)) return kept;
  return kept === '' ? sentence : `${kept} ${sentence}`;
};

export const DetailGaps = ({ gaps, leftOutCount, onLeaveOut, onBringBack, onKeep, facts, onConfirmFact }: DetailGapsProps) => {
  const t = useT();
  if (gaps.length === 0 && leftOutCount === 0) return null;

  return (
    <section aria-labelledby="fact-details-heading" className="card" style={panelStyle}>
      <h2 id="fact-details-heading" className="section-title" style={headingStyle}>
        <Icon name="list" size={18} />
        {t('fact_details.heading')}
      </h2>
      <p className="muted" style={noteStyle}>{t('fact_details.intro')}</p>

      {gaps.length === 0 ? null : (
        <>
          <ul style={listStyle}>
            {gaps.map((gap) => {
              const unconfirmed = gap.factId !== null
                && (facts ?? []).some((fact) => fact.id === gap.factId && fact.status !== 'confirmed');
              return (
              <li key={gap.key} style={itemStyle}>
                <span style={detailStyle}>
                  {t(kindKey(gap))}: {gap.detail}
                  <span className="muted" style={fromStyle}>
                    {gap.factId === null
                      ? t('fact_details.from_notes')
                      : t('fact_details.from_fact', { text: gap.from })}
                  </span>
                </span>
                {unconfirmed ? (
                  onConfirmFact === undefined || gap.factId === null ? null : (
                    <button type="button" className="link-button" style={linkStyle}
                      onClick={() => onConfirmFact(gap.factId as string)}>
                      {t('fact_details.confirm_first')}
                    </button>
                  )
                ) : gap.factId === null ? null : (
                  <button type="button" style={buttonStyle} onClick={() => onKeep?.(gap)}>
                    {t('fact_details.keep')}
                  </button>
                )}
                <button type="button" style={buttonStyle} onClick={() => onLeaveOut(gap)}>
                  {t('fact_details.leave_out')}
                </button>
              </li>
              );
            })}
          </ul>
          <p className="muted" style={noteStyle}>{t('fact_details.revise_hint')}</p>
        </>
      )}

      {leftOutCount === 0 ? null : (
        <div style={itemStyle}>
          <span style={{ flex: '1 1 12rem', minWidth: 0 }}>
            {leftOutCount === 1
              ? t('fact_details.left_out_one')
              : t('fact_details.left_out_many', { count: leftOutCount })}
          </span>
          <button type="button" style={buttonStyle} onClick={onBringBack}>
            {t('fact_details.bring_back')}
          </button>
        </div>
      )}
    </section>
  );
};
