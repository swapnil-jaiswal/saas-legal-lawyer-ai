// One page in the list: its name, its pictures, the buttons that move it and the straighten and cut panel. A press on a
// picture opens it large; Esc closes it and the focus comes back to the picture that was pressed.
import { useEffect, useId, useRef, useState } from 'react';
import type { FC } from 'react';
import type { PageEdits, ScanColour, ScanPage, ScanPaper } from '@arzi/core/scans/contract';
import { fullPagePlane, releasePlane } from '../../scans/pagePlane';
import { drawPlane } from '../../scans/planeCanvas';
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
  /** True only once both pictures are drawn: until then the colour choices are off and say why. */
  colourReady: boolean;
  /** The paper the PDF will use: the large view is the same picture on the same paper. */
  paper: ScanPaper;
  trimOpen: boolean;
  disabled: boolean;
  onColour(colour: ScanColour): void;
  /** Draws one picture of this page again after it could not be made. */
  onRetry(colour: ScanColour): void;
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
  const { t, page, edits, n, first, last, pictures, colour, colourReady, paper, trimOpen, disabled } = props;
  const trimId = useId();
  const colourId = useId();
  const waitId = useId();
  const [large, setLarge] = useState<ScanColour | null>(null);
  const [largeState, setLargeState] = useState<'drawing' | 'ready' | 'failed'>('drawing');
  // The large view fits the page to the width of the screen; Actual size shows its own pixels and scrolls.
  const [actualSize, setActualSize] = useState(false);
  const largeClose = useRef<HTMLButtonElement>(null);
  const largeCanvas = useRef<HTMLCanvasElement>(null);
  const triggers = useRef<Partial<Record<ScanColour, HTMLButtonElement | null>>>({});
  const word = (action: string): string => t(`scans.${action}`);
  // The picture of the colour that is not chosen could not be made: said here, beside the choice, with its own button.
  // The chosen colour's picture is told beside Make.
  const other: ScanColour = colour === 'grey' ? 'black_white' : 'grey';
  const otherFailed = pictures[other].status === 'failed';
  const otherWord = other === 'grey' ? 'grey' : 'bw';

  useEffect(() => {
    if (large === null) return;
    largeClose.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        const back = large;
        setLarge(null);
        triggers.current[back]?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, [large]);

  // The large view is the full-size picture the PDF is made from, made by the same maker, one page at a time. The
  // canvas is let go when the view closes, and a picture that arrives after that is let go at once.
  useEffect(() => {
    if (large === null) return;
    const canvas = largeCanvas.current;
    let cancelled = false;
    setLargeState('drawing');
    void (async () => {
      try {
        const plane = await fullPagePlane(page, edits, paper, large);
        if (cancelled || canvas === null) {
          releasePlane(plane);
          return;
        }
        drawPlane(canvas, plane);
        releasePlane(plane);
        setLargeState('ready');
      } catch {
        if (!cancelled) setLargeState('failed');
      }
    })();
    return () => {
      cancelled = true;
      if (canvas !== null) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, [large, page, edits, paper]);

  const closeLarge = () => {
    const back = large;
    setLarge(null);
    if (back !== null) triggers.current[back]?.focus();
  };

  const shown = (view: PictureView, alt: string, one: ScanColour) => (view.status === 'ready'
    ? (
      <button
        type="button"
        className="scans__zoom"
        ref={(node) => { triggers.current[one] = node; }}
        aria-label={t('scans.enlarge', { n, colour: t(one === 'grey' ? 'scans.colour_grey' : 'scans.colour_bw') })}
        onClick={() => { setLargeState('drawing'); setActualSize(false); setLarge(one); }}
      >
        <img className="scans__img" src={view.address} alt={alt} />
      </button>
    )
    : <p className="scans__wait">{view.status === 'failed' ? t('scans.picture_failed') : t('scans.picture_wait')}</p>);
  const compare = (['grey', 'black_white'] as const).map((one) => (
    <figure key={one} className="scans__compare-item">
      <div className="scans__picture">{shown(pictures[one], t(one === 'grey' ? 'scans.picture_grey_alt' : 'scans.picture_bw_alt', { n }), one)}</div>
      <figcaption className="scans__compare-label">{t(one === 'grey' ? 'scans.colour_grey' : 'scans.colour_bw')}</figcaption>
    </figure>
  ));
  // Whenever the advocate chooses black and white for this page, the one warning line stands at once; the grey
  // picture joins it as soon as it is ready.
  const greyReady = pictures.grey.status === 'ready' ? pictures.grey.address : null;
  const chosenBw = colour === 'black_white';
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
      {chosenBw && (
        <div className="scans__kept-grey" data-testid="scan-kept-grey">
          <span>{t('scans.kept_grey_warning')}</span>
          {greyReady !== null && <img className="scans__img scans__kept-grey-pic" src={greyReady} alt={t('scans.picture_grey_alt', { n })} />}
        </div>
      )}
      <div
        className="scans__colour"
        role="group"
        aria-labelledby={`${colourId}-label`}
        aria-describedby={colourReady ? `${colourId}-help` : `${colourId}-help ${waitId}`}
      >
        <span id={`${colourId}-label`} className="scans__label">{t('scans.colour_page', { n })}</span>
        <div className="scans__colour-choices">
          <label className="scans__choice">
            <input type="radio" name={`${colourId}-colour`} value="grey" disabled={disabled} checked={colour === 'grey'} onChange={() => { props.onColour('grey'); }} />
            <span>{t('scans.colour_grey')}</span>
          </label>
          <label className="scans__choice">
            <input type="radio" name={`${colourId}-colour`} value="black_white" disabled={disabled || !colourReady} checked={colour === 'black_white'} onChange={() => { props.onColour('black_white'); }} />
            <span>{t('scans.colour_bw')}</span>
          </label>
        </div>
        <p id={`${colourId}-help`} className="scans__help">{t('scans.colour_compare')}</p>
        {!colourReady && <p id={waitId} className="scans__help">{t(otherFailed ? `scans.other_failed_${otherWord}` : 'scans.colour_wait')}</p>}
        {otherFailed && (
          <button type="button" className="scans__btn" disabled={disabled}
            aria-label={t(`scans.retry_other_${otherWord}`, { n })} onClick={() => { props.onRetry(other); }}>
            {t('scans.retry_picture')}
          </button>
        )}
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
      {large !== null && (
        <div className="scans__overlay" role="dialog" aria-modal="true" aria-label={t('scans.enlarge', { n, colour: t(large === 'grey' ? 'scans.colour_grey' : 'scans.colour_bw') })}>
          <div className="scans__large">
            <div className="scans__large-bar">
              <button type="button" className="scans__btn" aria-pressed={actualSize} onClick={() => { setActualSize((showing) => !showing); }}>
                {t(actualSize ? 'scans.fit_width' : 'scans.actual_size')}
              </button>
              <button type="button" ref={largeClose} className="scans__btn" onClick={closeLarge}>{t('scans.close')}</button>
            </div>
            <div className="scans__large-scroll">
              <canvas
                ref={largeCanvas}
                className={`scans__large-img ${actualSize ? 'scans__large-img--actual' : 'scans__large-img--fit'}${largeState === 'ready' ? '' : ' scans__large-img--wait'}`}
                role={largeState === 'ready' ? 'img' : undefined}
                aria-label={largeState === 'ready' ? t(large === 'grey' ? 'scans.picture_grey_alt' : 'scans.picture_bw_alt', { n }) : undefined}
              />
            </div>
            {largeState === 'drawing' && <p className="scans__wait">{t('scans.picture_wait')}</p>}
            {largeState === 'failed' && <p className="scans__wait">{t('scans.picture_failed')}</p>}
          </div>
        </div>
      )}
    </li>
  );
};