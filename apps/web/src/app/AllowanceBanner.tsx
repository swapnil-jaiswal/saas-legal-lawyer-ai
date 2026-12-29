// The advocate's drafting-allowance banner. Presentational: the state, the request answer and onRequestMore all come
// in as props; no fetch, no storage, no clock. Times and dates are shown on the clock in India (Asia/Kolkata), so a
// limit that ends just after midnight in India reads as the next Indian day. Nothing here shows money. Every word
// comes from the catalogue in the interface language (i18n-areas/allowance.ts).
// "Request more" is offered only for ended, document, day and dayDrafts (not near or hour). The note is optional and
// at most 200 characters (counted as whole code points, so an emoji is one character). A failed answer keeps the note
// so Send request can be used again. A change of state keeps the typed note too; the box is hidden while the state
// offers no request and comes back with the note if a later state offers one. The failure line is the only
// role="alert"; the banner and the sent answer are role="status", so a screen reader is not interrupted while typing.
import { useEffect, useId, useRef, useState, type FC } from 'react';
import { useT, useUiLang } from '../i18n/language';
import { indiaDateText } from '../i18n/indiaDate';
import { indiaTimeText } from '../i18n/indiaTimeText';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { T } from '../contractNext';
import './allowance-banner.css';

export type AllowanceState =
  | { kind: 'near'; percent: number }
  | { kind: 'ended' }
  | { kind: 'document' }
  | { kind: 'hour'; againMs: number }
  | { kind: 'day'; againMs: number }
  | { kind: 'dayDrafts'; againMs: number };

export type AllowanceRequest = 'none' | 'sending' | 'sent' | 'failed';

export interface AllowanceBannerProps {
  state: AllowanceState | null;
  request: AllowanceRequest;
  onRequestMore(note: string): void;
  /** True while a document is open: only then the banner speaks of finished parts being saved. */
  documentOpen?: boolean;
  /** Told when a typed note or a send on its way waits to be sent (for the Reload of the new-version line). */
  onUnfinished?: (unfinished: boolean) => void;
}

const NOTE_MAX = 200;
const DASH = '—';

/** The time on the clock in India, for example "11:59 pm" or "midnight"; a dash when the value cannot be read. */
const indiaTime = (ms: number, lang: UiLang): string => indiaTimeText(ms, lang) ?? DASH;

/** The date in India, for example "22 December 2026"; a dash when the value cannot be read. */
const indiaDate = (ms: number, lang: UiLang): string => indiaDateText(ms, lang) ?? DASH;

/** A whole percent as given; a dash for a value that is not a number or is below zero (never "NaN" or a minus). */
const percentText = (percent: number): string =>
  Number.isFinite(percent) && percent >= 0 ? String(percent) : DASH;

const messageFor = (t: T, state: AllowanceState, lang: UiLang, documentOpen: boolean): string => {
  const suffix = documentOpen ? '' : '_closed';
  switch (state.kind) {
    case 'near':
      return t('allowance.near', { percent: percentText(state.percent) });
    case 'ended':
      return t('allowance.ended');
    case 'document':
      return t(`allowance.document${suffix}` as Parameters<T>[0]);
    case 'hour':
      return t(`allowance.hour${suffix}` as Parameters<T>[0], { time: indiaTime(state.againMs, lang) });
    case 'day':
    case 'dayDrafts':
      return t(`allowance.day${suffix}` as Parameters<T>[0], {
        // The day starts again at midnight: the date alone, since "midnight on" a date is read as its end.
        date: indiaDate(state.againMs, lang),
      });
  }
};

const allowsRequest = (kind: AllowanceState['kind'] | null): boolean =>
  kind === 'ended' || kind === 'document' || kind === 'day' || kind === 'dayDrafts';

/** At most NOTE_MAX whole code points; typing or pasting beyond that is cut at the limit. */
const clampNote = (text: string): string => {
  const points = [...text];
  return points.length > NOTE_MAX ? points.slice(0, NOTE_MAX).join('') : text;
};

export const AllowanceBanner: FC<AllowanceBannerProps> = ({ state, request, onRequestMore, documentOpen = false, onUnfinished }) => {
  const t = useT();
  const lang = useUiLang();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [note, setNote] = useState('');
  const sendRef = useRef(false);
  const mainRef = useRef<HTMLParagraphElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const sendBtnRef = useRef<HTMLButtonElement>(null);
  const sentRef = useRef<HTMLParagraphElement>(null);
  const prevRequest = useRef<AllowanceRequest>(request);
  const kind = state?.kind ?? null;
  const prevKind = useRef<AllowanceState['kind'] | null>(kind);

  const wantsRequest = allowsRequest(kind);
  const sending = request === 'sending';
  const unfinished = note !== '' || sending;
  const onUnfinishedRef = useRef(onUnfinished);
  onUnfinishedRef.current = onUnfinished;

  // A typed note and a send on its way are reported for the Reload guard; leaving the banner drops the report.
  useEffect(() => {
    onUnfinishedRef.current?.(unfinished);
  }, [unfinished]);
  useEffect(() => () => { onUnfinishedRef.current?.(false); }, []);

  // Opening the note box puts the keyboard in it.
  useEffect(() => {
    if (open) noteRef.current?.focus();
  }, [open]);

  // A new request prop releases the click guard; while sending the button is disabled as well.
  useEffect(() => {
    sendRef.current = false;
  }, [request]);

  // A cancelled note box stays closed while the same answer stands; every new request opens the way back.
  useEffect(() => {
    if (request !== 'sent') setDismissed(false);
  }, [request]);

  // Once the request is sent the note box closes and the typed note is let go: there is nothing left to send.
  useEffect(() => {
    if (request === 'sent') {
      setOpen(false);
      setNote('');
    }
  }, [request]);

  // Focus follows the answer: to the sent words, or after a failure to Send request so it can be tried again.
  useEffect(() => {
    const before = prevRequest.current;
    prevRequest.current = request;
    if (request === before) return;
    if (request === 'sent' && wantsRequest) sentRef.current?.focus();
    else if (request === 'failed' && wantsRequest) sendBtnRef.current?.focus();
  }, [request, wantsRequest]);

  // A state change that takes the note box away while it was open moves the keyboard to the message.
  useEffect(() => {
    const before = prevKind.current;
    prevKind.current = kind;
    if (before === null || before === kind) return;
    if (allowsRequest(before) && !allowsRequest(kind) && open) mainRef.current?.focus();
  }, [kind, open]);

  const submit = (): void => {
    if (sending || sendRef.current) return;
    sendRef.current = true;
    onRequestMore(note);
  };

  if (state === null) return null;

  const text = messageFor(t, state, lang, documentOpen);
  const sent = wantsRequest && request === 'sent';
  const failed = wantsRequest && request === 'failed';
  const boxShown = wantsRequest && !sent && !dismissed && (open || failed || sending);
  const offerButton = wantsRequest && !sent && !boxShown;
  const count = [...note].length;

  return (
    <section className="allowance-banner" data-kind={state.kind} aria-label={t('allowance.title')}>
      <p key={state.kind} ref={mainRef} className="allowance-banner__text" role="status" tabIndex={-1}>
        {text}
      </p>
      {offerButton ? (
        <button
          type="button"
          className="allowance-banner__request btn-primary"
          onClick={() => { setDismissed(false); setOpen(true); }}
        >
          {t('allowance.request_more')}
        </button>
      ) : null}
      {boxShown ? (
        <div className="allowance-banner__form">
          <label htmlFor={inputId}>{t('allowance.note_label')}</label>
          <textarea
            id={inputId}
            ref={noteRef}
            rows={3}
            autoComplete="off"
            value={note}
            disabled={sending}
            aria-describedby={`${inputId}-count ${inputId}-hint`}
            onChange={(event) => { setNote(clampNote(event.target.value)); }}
          />
          <p id={`${inputId}-count`} className="allowance-banner__count">
            {t('allowance.note_count', { count, max: NOTE_MAX })}
          </p>
          <p id={`${inputId}-hint`} className="allowance-banner__hint">{t('allowance.note_hint')}</p>
          {failed ? (
            <div className="allowance-banner__failure" role="alert">
              <p>{t('allowance.failed')}</p>
            </div>
          ) : null}
          <div className="allowance-banner__actions">
            <button
              ref={sendBtnRef}
              type="button"
              className="allowance-banner__send btn-primary"
              onClick={submit}
              disabled={sending}
            >
              {t('allowance.send_request')}
            </button>
            <button
              type="button"
              className="allowance-banner__cancel"
              onClick={() => { setOpen(false); setDismissed(true); }}
              disabled={sending}
            >
              {t('allowance.cancel')}
            </button>
          </div>
        </div>
      ) : null}
      {sent ? (
        <p ref={sentRef} className="allowance-banner__sent" role="status" tabIndex={-1}>{t('allowance.sent')}</p>
      ) : null}
    </section>
  );
};
