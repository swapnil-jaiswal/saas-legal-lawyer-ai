// The Credits view: the prominent place their terms ask for when their data is context for the AI model, not only
// shown on a panel of its own. It carries the logo, their name, the address of their site, the sentence that says where
// the judgments and the passages come from, and the sentence that says they do not endorse Arzi and wrote no draft.
// The small link that reaches it stands at the foot of every signed-in screen, and only while their data is in use.
import type { CSSProperties } from 'react';
import { useS2T } from './s2Words';
import { IkCreditMark } from './IkNotice';

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  padding: 12,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
  background: '#ffffff',
  overflowWrap: 'anywhere',
};

const headingStyle: CSSProperties = { margin: '0 0 8px', fontSize: '1.05em', overflowWrap: 'anywhere' };

const lineStyle: CSSProperties = { margin: '0 0 8px', maxWidth: '60ch', overflowWrap: 'anywhere' };

/** Their own site, as their terms name it. The one address this view links. */
export const INDIAN_KANOON_URL = 'https://indiankanoon.org/';

/** The address as it is read on the page: a web address, the same in either interface language. */
const INDIAN_KANOON_SITE = 'indiankanoon.org';

export const CreditsView = () => {
  const t = useS2T();
  return (
    <section style={cardStyle} aria-labelledby="credits-ik-heading">
      <h2 id="credits-ik-heading" style={headingStyle}>{t('s2cite.ik.credits_line')}</h2>
      <IkCreditMark />
      <p style={lineStyle}>{t('s2cite.ik.credits_source')}</p>
      <p style={lineStyle}>
        <a
          href={INDIAN_KANOON_URL}
          target="_blank"
          rel="noreferrer noopener"
          style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}
        >
          {INDIAN_KANOON_SITE}
        </a>
      </p>
      <p style={lineStyle}>{t('s2cite.ik.credits_no_endorsement')}</p>
    </section>
  );
};
