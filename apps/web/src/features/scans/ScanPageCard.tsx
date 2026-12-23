// One page in the list: its name, its picture, the buttons that move it and the straighten and cut panel.
import { useId } from 'react';
import type { FC } from 'react';
import type { PageEdits, ScanPage } from '@arzi/core/scans/contract';
import type { T } from '../../contractNext';
import type { PictureView } from './usePagePictures';

export interface ScanPageCardProps {
  t: T;
  page: ScanPage;
  edits: PageEdits;
  /** The place of the page in the list, from 1. */
  n: number;
  first: boolean;
  last: boolean;
  view: PictureView;
  trimOpen: boolean;
  disabled: boolean;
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
  const { t, page, edits, n, first, last, view, trimOpen, disabled } = props;
  const trimId = useId();
  const word = (action: string): string => t(`scans.${action}`);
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
      <div className="scans__picture">
        {view.status === 'ready'
          ? <img className="scans__img" src={view.address} alt={t('scans.picture_alt', { n })} />
          : <p className="scans__wait">{view.status === 'failed' ? t('scans.picture_failed') : t('scans.picture_wait')}</p>}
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
