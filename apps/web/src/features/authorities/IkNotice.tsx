// S2-7: the Indian Kanoon notice and credit.
// IkNotConnected: shown in place of search when the relay answers not_configured (no token yet): says in plain words
// that search is not connected yet and what the advocate can do meanwhile. role="status", never an error.
// IkCredit: the "powered by" credit their terms ask for, wherever their data is shown. Text only; a logo file is the
// owner's to add later (logoUrl), never copied into the repository. The link text is the attribution text when the
// relay sent one, else the catalogue's own words.
// IkCreditMark: the same credit drawn from the two files the owner placed in public/credits/, at exactly their own
// sizes, with the words beneath. Their terms ask for the logo on top of results and passages, so this one stands above
// a panel and never inside it. Only the two files can be missing: an image that fails to load leaves the words.
import { useState } from 'react';
import type { CSSProperties } from 'react';
import type { IkAttribution } from '@arzi/core/api';
import { useS2T } from './s2Words';
import { Icon } from '../../ui/Icon';
import './ikCredit.css';

const noticeStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  margin: '8px 0',
  padding: '12px',
  overflowWrap: 'anywhere',
};

const noticeHeadingStyle: CSSProperties = { margin: '0 0 6px', fontWeight: 600 };

const noticeLineStyle: CSSProperties = { margin: 0 };

const creditStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  margin: '4px 0',
  fontSize: '0.75rem',
  color: '#555', // the credit words keep their colour
  maxWidth: '100%',
  overflowWrap: 'anywhere',
};

const creditImageStyle: CSSProperties = { height: 16, width: 'auto', maxWidth: '100%' };

/**
 * The two credit files the owner placed in public/credits/, with the exact width and height they are drawn at. Nothing
 * here resizes them: the sizes are the files' own, and the stylesheet only chooses which one is shown.
 */
export const IK_CREDIT_LOGOS = {
  desktop: { src: '/credits/ikanoon-desktop.png', width: 150, height: 61 },
  mobile: { src: '/credits/ikanoon-mobile.png', width: 28, height: 42 },
} as const;

const markStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  margin: '0 0 8px',
  maxWidth: '100%',
};

const markWordsStyle: CSSProperties = {
  display: 'inline-block',
  fontSize: '0.75rem',
  color: '#555', // the credit words keep their colour
  overflowWrap: 'anywhere',
  minWidth: 0,
};

const INDIAN_KANOON = 'https://indiankanoon.org/';

export interface IkCreditMarkProps {
  /** What the relay said about its own words. Absent: the catalogue's words, led to Indian Kanoon itself. */
  attribution?: IkAttribution | null;
  /**
   * True (the default) where the words may be printed under the logo. A panel that prints the relay's attribution
   * line itself passes false, so the same words never stand twice and the logo is not a second link to the same page.
   */
  showWords?: boolean;
}

/**
 * The credit their terms ask for, as a logo at its own size and, beneath it, the words. It stands directly ABOVE the
 * results, the passages and the checks it credits, once per panel. The only thing missing when the owner's files are
 * not there is the image: the words stay, and a file that fails to load falls back to them.
 */
export const IkCreditMark = ({ attribution = null, showWords = true }: IkCreditMarkProps) => {
  const t = useS2T();
  // The files are the owner's; a page that cannot load one still credits with its words.
  const [logoFailed, setLogoFailed] = useState(false);
  const alt = t('s2cite.ik.logo_alt');
  const sent = attribution !== null && attribution.text.trim() !== '' ? attribution.text : null;
  const text = sent ?? t('s2cite.ik.credit');
  const href = (attribution === null ? null : safeHref(attribution.url)) ?? INDIAN_KANOON;
  const words = logoFailed || showWords;
  return (
    <p style={markStyle}>
      {logoFailed ? null : (
        <span className="ik-credit-mark__ground">
          {/* One file at each width: the stylesheet shows exactly one of them, so neither is ever resized. */}
          <img
            className="ik-credit-mark__desktop"
            src={IK_CREDIT_LOGOS.desktop.src}
            width={IK_CREDIT_LOGOS.desktop.width}
            height={IK_CREDIT_LOGOS.desktop.height}
            alt={alt}
            onError={() => setLogoFailed(true)}
          />
          <img
            className="ik-credit-mark__mobile"
            src={IK_CREDIT_LOGOS.mobile.src}
            width={IK_CREDIT_LOGOS.mobile.width}
            height={IK_CREDIT_LOGOS.mobile.height}
            alt={alt}
            onError={() => setLogoFailed(true)}
          />
        </span>
      )}
      {words ? (
        <span style={markWordsStyle}>
          <a href={href} target="_blank" rel="noreferrer noopener" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 24 }}>
            {text}
          </a>
        </span>
      ) : null}
    </p>
  );
};

/** Search is not connected: a state of the screen, not a failure, so it is a status and never an alert. */
export const IkNotConnected = () => {
  const t = useS2T();
  return (
    <div role="status" className="callout" style={noticeStyle}>
      <p style={noticeHeadingStyle}>
        <Icon name="info" size={18} />
        {t('s2cite.ik.not_connected')}
      </p>
      <p style={noticeLineStyle}>{t('s2cite.ik.meanwhile')}</p>
    </div>
  );
};

export interface IkCreditProps { attribution: IkAttribution | null; logoUrl?: string | null }

const WEB_ADDRESS = /^https?:\/\/[^\s/?#]+[^\s]*$/i;

/** Only a web address is linked: anything else (a script address, a file path the relay did not vet) stays text. */
export const safeHref = (url: string): string | null => {
  if (typeof url !== 'string') return null;
  const asked = url.trim();
  return WEB_ADDRESS.test(asked) ? asked : null;
};

/** The owner's own logo file. It is never copied into the repository: a web address or a file on this site only. */
const safeLogoSrc = (url: string | null | undefined): string | null => {
  const asked = (url ?? '').trim();
  if (asked === '') return null;
  if (WEB_ADDRESS.test(asked)) return asked;
  return asked.startsWith('/') && !asked.startsWith('//') && !asked.startsWith('/\\') ? asked : null;
};

/**
 * The credit their terms ask for, wherever their data is shown. The words are the relay's attribution when it sent
 * one and the catalogue's own words otherwise; both are shown as text, never as markup.
 */
export const IkCredit = ({ attribution, logoUrl }: IkCreditProps) => {
  const t = useS2T();
  const own = t('s2cite.ik.credit');
  const sent = attribution !== null && attribution.text.trim() !== '' ? attribution.text : null;
  const text = sent ?? own;
  const href = attribution === null ? null : safeHref(attribution.url);
  const logo = safeLogoSrc(logoUrl);
  return (
    <p style={creditStyle}>
      {logo === null ? null : <img src={logo} alt={own} style={creditImageStyle} />}
      {href === null ? <span>{text}</span> : (
        <a href={href} target="_blank" rel="noreferrer noopener" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 24 }}>
          {text}
        </a>
      )}
    </p>
  );
};
