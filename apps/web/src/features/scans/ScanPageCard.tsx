// One page in the list: its name, its picture, the buttons that move it and the straighten and cut panel.
import { useId } from 'react';
import type { FC } from 'react';
import type { PageEdits, ScanColour, ScanPage } from '@arzi/core/scans/contract';
import type { T } from '../../contractNext';
import type { ColourPictures, PictureView } from './usePagePictures';

export interface ScanPageCardProps {
  t: T;
  page: ScanPage;
  edits: PageEdits;
  /** The place of the page in the list, from 1. */
  n: number;
  first: boolean;
  last: boolean;
  /** The grey and black-and-white pictures of this page, shown together. */
  pictures: ColourPictures;
  /** The colour the advocate chose for this page; grey unless they chose black and white. */
  colour: ScanColour;
  trimOpen: boolean;
  disabled: boolean;
  onColour(colour: ScanColour): void;
  onTurn(by: 90 | 270): void;
  onMove(step: -1 | 1): void;
  onRemove(): void;
  onTrim(): void;
  onEdit(change: (edits: PageEdits) => PageEdits): void;
  onReset(): void;
}

interface SliderProps {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  disabled: boolean;
  onChange(value: number): void;
}

/** A range box with its label, and its value shown beside it. */
const Slider: FC<SliderProps> = ({ label, min, max, step, value, disabled, onChange }) => {
  const id = useId();
  return (
    <div className="scans__slider">
      <label htmlFor={id} className="scans__label">{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => { onChange(Number(e.currentTarget.value)); }}
      />
      <output htmlFor={id} className="scans__value">{value}</output>
    </div>
  );
};

export const ScanPageCard: FC<ScanPageCardProps> = (props) => {
  const { t, page, edits, n, first, last, pictures, colour, trimOpen, disabled } = props;
  const trimId = useId();
  const colourId = useId();
  const word = (action: string): string => t(`scans.${action}`);
  const shown = (view: PictureView, alt: string) => (view.status === 'ready'
    ? <img className="scans__img" src={view.address} alt={alt} />
    : <p className="scans__wait">{view.status === 'failed' ? t('scans.picture_failed') : t('scans.picture_wait')}</p>);
  const compare = (['grey', 'black_white'] as const).map((one) => (
    <figure key={one} className="scans__compare-item">
      <div className="scans__picture">{shown(pictures[one], t(one === 'grey' ? 'scans.picture_grey_alt' : 'scans.picture_bw_alt', { n }))}</div>
      <figcaption className="scans__compare-label">{t(one === 'grey' ? 'scans.colour_grey' : 'scans.colour_bw')}</figcaption>
    </figure>
  ));
  const button = (action: 'turn_left' | 'turn_right' | 'earlier' | 'later' | 'remove', off: boolean, onClick: () => void) => (
    <button
      type="button"
      className="scans__btn"
      aria-label={t('scans.on_page', { action: word(action), n })}
      data-focus={`${page.id}:${action}`}
      disabled={disabled || off}
      onClick={onClick}
    >
      {word(action)}
    </button>
  );
  const cut = (side: 'top' | 'right' | 'bottom' | 'left') => (
    <Slider
      key={side}
      label={t(`scans.cut_${side}`)}
      min={0}
      max={45}
      step={1}
      value={Math.round(edits.crop[side] * 100)}
      disabled={disabled}
      onChange={(v) => { props.onEdit((e) => ({ ...e, crop: { ...e.crop, [side]: v / 100 } })); }}
    />
  );

  return (
    <li className="scans__page" data-testid="scan-page">
      <h3 className="scans__page-title">{t('scans.page', { n })}</h3>
      <p className="scans__page-from" data-testid="scan-page-from">
        {t('scans.page_from', { name: page.fileName, n: page.pageNumber, total: page.pagesInFile })}
      </p>
      <div className="scans__compare">{compare}</div>
      <div className="scans__colour" role="group" aria-labelledby={`${colourId}-label`} aria-describedby={`${colourId}-help`}>
        <span id={`${colourId}-label`} className="scans__label">{t('scans.colour_page', { n })}</span>
        <div className="scans__colour-choices">
          <label className="scans__choice">
            <input type="radio" name={`${colourId}-colour`} value="grey" disabled={disabled} checked={colour === 'grey'} onChange={() => { props.onColour('grey'); }} />
            <span>{t('scans.colour_grey')}</span>
          </label>
          <label className="scans__choice">
            <input type="radio" name={`${colourId}-colour`} value="black_white" disabled={disabled} checked={colour === 'black_white'} onChange={() => { props.onColour('black_white'); }} />
            <span>{t('scans.colour_bw')}</span>
          </label>
        </div>
        <p id={`${colourId}-help`} className="scans__help">{t('scans.colour_compare')}</p>
      </div>
      <div className="scans__buttons">
        {button('turn_left', false, () => { props.onTurn(270); })}
        {button('turn_right', false, () => { props.onTurn(90); })}
        {button('earlier', first, () => { props.onMove(-1); })}
        {button('later', last, () => { props.onMove(1); })}
        {button('remove', false, props.onRemove)}
        <button
          type="button"
          className="scans__btn"
          aria-label={t('scans.on_page', { action: word('trim'), n })}
          aria-expanded={trimOpen}
          aria-controls={trimId}
          data-focus={`${page.id}:trim`}
          disabled={disabled}
          onClick={props.onTrim}
        >
          {word('trim')}
        </button>
      </div>
      {trimOpen && (
        <div className="scans__trim" id={trimId}>
          <Slider
            label={t('scans.tilt')}
            min={-10}
            max={10}
            step={0.5}
            value={edits.tilt}
            disabled={disabled}
            onChange={(v) => { props.onEdit((e) => ({ ...e, tilt: v })); }}
          />
          {(['top', 'right', 'bottom', 'left'] as const).map(cut)}
          <button type="button" className="scans__btn" disabled={disabled} onClick={props.onReset}>
            {t('scans.trim_reset')}
          </button>
        </div>
      )}
    </li>
  );
};
