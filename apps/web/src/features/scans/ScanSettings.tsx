// The settings of the finished PDF: colour, paper and the size limit. A limit with a comma or a point both work.
import { useId } from 'react';
import type { FC, RefObject } from 'react';
import { FILING_LIMITS } from '@arzi/core/pdfJoinFormat';
import type { ScanColour, ScanPaper } from '@arzi/core/scans/contract';
import type { T } from '../../contractNext';

/** The limit in decimal MB: null when the box is empty, undefined when what is typed is not a number in range. */
export const readLimit = (text: string): number | null | undefined => {
  // Hindi digits (०-९) count as the same numbers as 0-9.
  const value = text.trim().replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966)).replace(',', '.');
  if (value === '') return null;
  if (!/^\d+(\.\d+)?$/.test(value)) return undefined;
  const n = Number(value);
  return n >= FILING_LIMITS.sizeLimitMb.min && n <= FILING_LIMITS.sizeLimitMb.max ? n : undefined;
};

export interface ScanSettingsProps {
  t: T;
  colour: ScanColour;
  paper: ScanPaper;
  limit: string;
  limitBad: boolean;
  disabled: boolean;
  limitRef: RefObject<HTMLInputElement | null>;
  onColour(colour: ScanColour): void;
  onPaper(paper: ScanPaper): void;
  onLimit(text: string): void;
}

export const ScanSettings: FC<ScanSettingsProps> = (props) => {
  const { t, colour, paper, limit, limitBad, disabled } = props;
  const group = useId();
  const limitId = useId();
  const helpId = useId();
  const bad = FILING_LIMITS.sizeLimitMb;
  return (
    <fieldset className="scans__settings" disabled={disabled}>
      <legend className="scans__legend">{t('scans.settings')}</legend>
      <div className="scans__group" role="group" aria-labelledby={`${group}-colour`} aria-describedby={`${group}-colour-help`}>
        <span id={`${group}-colour`} className="scans__label">{t('scans.colour')}</span>
        <label className="scans__choice">
          <input type="radio" name={`${group}-colour`} value="black_white" checked={colour === 'black_white'} onChange={() => { props.onColour('black_white'); }} />
          <span>{t('scans.colour_bw')}</span>
        </label>
        <label className="scans__choice">
          <input type="radio" name={`${group}-colour`} value="grey" checked={colour === 'grey'} onChange={() => { props.onColour('grey'); }} />
          <span>{t('scans.colour_grey')}</span>
        </label>
        <p id={`${group}-colour-help`} className="scans__help">{t('scans.colour_help')}</p>
      </div>
      <div className="scans__group" role="group" aria-labelledby={`${group}-paper`}>
        <span id={`${group}-paper`} className="scans__label">{t('scans.paper')}</span>
        <label className="scans__choice">
          <input type="radio" name={`${group}-paper`} value="legal" checked={paper === 'legal'} onChange={() => { props.onPaper('legal'); }} />
          <span>{t('scans.paper_legal')}</span>
        </label>
        <label className="scans__choice">
          <input type="radio" name={`${group}-paper`} value="a4" checked={paper === 'a4'} onChange={() => { props.onPaper('a4'); }} />
          <span>{t('scans.paper_a4')}</span>
        </label>
      </div>
      <div className="scans__group">
        <label htmlFor={limitId} className="scans__label">{t('scans.limit')}</label>
        <input
          id={limitId}
          ref={props.limitRef}
          type="text"
          inputMode="decimal"
          className="scans__limit"
          value={limit}
          aria-describedby={helpId}
          aria-invalid={limitBad}
          onChange={(e) => { props.onLimit(e.currentTarget.value); }}
        />
        <p id={helpId} className="scans__help">{t('scans.limit_help')}</p>
        {limitBad && <p role="alert" className="scans__alert">{t('scans.limit_bad', { min: bad.min, max: bad.max })}</p>}
      </div>
    </fieldset>
  );
};
