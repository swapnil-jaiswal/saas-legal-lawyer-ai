// Admin page: reset one counter of an advocate back to zero. Presentational: everything comes in as props and the
// parent sends the reset (busy, error and done come back from it). A radio group lists the counters with what is
// used; "Reset counter" asks the question in a confirm box, Yes, reset sends the chosen id once however fast it is
// clicked, and the keyboard follows each answer. A counter the parent changes or removes while the question is open
// closes the question and sends nothing. A failure keeps the choice; a success line is polite and clears it.
import { useEffect, useId, useRef, useState, type FC } from 'react';
import './resetCounter.css';

export interface ResetCounterItem {
  id: string;
  name: string;
  /** What is used so far, as the parent has worded it (for example `3 drafts`). Absent when the parent has no
   *  figure: no used text is shown for that counter. */
  used?: string;
}

export interface ResetCounterProps {
  /** The advocate whose counters these are, shown in the question. */
  email: string;
  counters: ResetCounterItem[];
  /** True while the parent's reset call is in flight: every control is off. */
  busy: boolean;
  /** The failure message from the parent's call, or null. It keeps the choice. */
  error: string | null;
  /** The success line from the parent (for example `Drafts is back to zero.`), or null. It clears the choice. */
  done: string | null;
  /** Offers Try again with the same idempotency id after a lost answer; absent when no id is kept. */
  onRetry?: () => void;
  /** Returns false when the parent answered at once without sending anything (it did not go busy). */
  onReset(id: string): boolean | void;
}

const DASH = '—';
const ASK_LABEL = 'Choose the counter to reset';

/** What is used as plain text, or null when the parent has no figure to show: a missing value, a blank cell, NaN,
 *  an infinity, a minus sign or a dash leaves the used text out entirely. */
const usedText = (used: string | undefined): string | null => {
  if (used === undefined) return null;
  const trimmed = used.trim();
  if (trimmed === '' || trimmed === DASH || trimmed.startsWith('-') || /nan|infinity|∞/i.test(trimmed)) return null;
  return trimmed;
};

export const ResetCounter: FC<ResetCounterProps> = ({ email, counters, busy, error, done, onReset, onRetry }) => {
  const groupName = useId();
  const [chosen, setChosen] = useState<string | null>(null);
  const [question, setQuestion] = useState<ResetCounterItem | null>(null);
  const firstRadioRef = useRef<HTMLInputElement>(null);
  const askRef = useRef<HTMLButtonElement>(null);
  const yesRef = useRef<HTMLButtonElement>(null);
  // busyRef stops a second call however fast "Yes, reset" is clicked, before and beside the busy prop.
  const busyRef = useRef(false);
  // The question closed because Yes was pressed: the focus waits for the parent's answer.
  const waitingRef = useRef(false);
  const sawBusyRef = useRef(false);
  const sentFromRef = useRef<{ error: string | null; done: string | null }>({ error: null, done: null });
  const hadQuestionRef = useRef(false);
  // The parent removed the chosen counter: the choice is cleared in this same turn, so the button is off already.
  const choiceClearedRef = useRef(false);

  /** The keyboard goes back to "Reset counter" when it is enabled, else to the first counter. */
  const focusAsk = (): void => {
    if (choiceClearedRef.current) {
      choiceClearedRef.current = false;
      firstRadioRef.current?.focus();
      return;
    }
    const ask = askRef.current;
    if (ask !== null && !ask.disabled) {
      ask.focus();
      return;
    }
    firstRadioRef.current?.focus();
  };

  // A success line clears the choice and closes any open question.
  useEffect(() => {
    if (done === null) return;
    setChosen(null);
    setQuestion(null);
  }, [done]);

  // A failure answer closes an open question and keeps the choice.
  useEffect(() => {
    if (error !== null) setQuestion(null);
  }, [error]);

  // A counter the parent changes or removes while the question is open closes the question. A removed counter also
  // clears the choice; the parent's new value stays what is shown.
  useEffect(() => {
    if (question === null) return;
    const now = counters.find((counter) => counter.id === question.id);
    if (now === undefined) {
      choiceClearedRef.current = true;
      setQuestion(null);
      setChosen(null);
      return;
    }
    if (now.name !== question.name || now.used !== question.used) setQuestion(null);
  }, [counters, question]);

  // Focus follows the question and its answer: to "Yes, reset" when the question opens; after Cancel, a changed
  // counter or a failure back to "Reset counter" (or the first counter when that button is off); after a success
  // line to the first counter, because the choice is cleared.
  useEffect(() => {
    if (question !== null) {
      hadQuestionRef.current = true;
      yesRef.current?.focus();
      return;
    }
    if (!hadQuestionRef.current) return;
    if (waitingRef.current) {
      if (busy) {
        sawBusyRef.current = true;
        return;
      }
      const answered = sawBusyRef.current
        || error !== sentFromRef.current.error
        || done !== sentFromRef.current.done;
      if (!answered) return;
      waitingRef.current = false;
      hadQuestionRef.current = false;
      sawBusyRef.current = false;
      busyRef.current = false;
      if (done !== null && error === null) firstRadioRef.current?.focus();
      else focusAsk();
      return;
    }
    hadQuestionRef.current = false;
    focusAsk();
  }, [question, busy, error, done]);

  const ask = (): void => {
    if (busy || busyRef.current || chosen === null) return;
    const found = counters.find((counter) => counter.id === chosen);
    if (found === undefined) return;
    setQuestion(found);
  };

  const cancel = (): void => {
    setQuestion(null);
  };

  const confirm = (): void => {
    if (question === null || busy || busyRef.current) return;
    busyRef.current = true;
    waitingRef.current = true;
    sawBusyRef.current = false;
    sentFromRef.current = { error, done };
    setQuestion(null);
    // The parent returns false when it answered at once without sending anything and never went busy: free every
    // lock here, so Reset counter asks again (even when the error text did not change).
    if (onReset(question.id) === false) {
      busyRef.current = false;
      waitingRef.current = false;
      sawBusyRef.current = false;
    }
  };

  return (
    <div className="reset-counter" aria-busy={busy}>
      <h3>Reset a counter</h3>
      <fieldset className="reset-counter__group" disabled={busy}>
        <legend>{ASK_LABEL}</legend>
        {counters.length === 0 ? (
          <p className="reset-counter__empty">No counters to reset.</p>
        ) : (
          <div className="reset-counter__options">
            {counters.map((counter, index) => (
              <label key={counter.id} className="reset-counter__option">
                <input
                  ref={index === 0 ? firstRadioRef : undefined}
                  type="radio"
                  name={groupName}
                  value={counter.id}
                  checked={chosen === counter.id}
                  disabled={busy}
                  onChange={() => {
                    setChosen(counter.id);
                    setQuestion(null);
                  }}
                />
                <span className="reset-counter__name">{counter.name}</span>
                {usedText(counter.used) === null ? null : (
                  <span className="reset-counter__used">{`, used ${usedText(counter.used)}`}</span>
                )}
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <div className="reset-counter__actions">
        <button
          ref={askRef}
          type="button"
          className="admin-btn admin-btn--primary"
          disabled={busy || chosen === null || question !== null}
          onClick={ask}
        >
          Reset counter
        </button>
      </div>

      {question !== null ? (
        <div className="admin-confirm reset-counter__confirm" role="dialog" aria-modal="true" aria-label="Confirm reset counter">
          <p className="admin-confirm__text">
            {`Set ${question.name} of ${email} back to zero? Money already spent stays counted.`}
          </p>
          <div className="admin-confirm__actions">
            <button type="button" className="admin-btn" data-role="cancel" disabled={busy} onClick={cancel}>
              Cancel
            </button>
            <button
              ref={yesRef}
              type="button"
              className="admin-btn admin-btn--primary"
              disabled={busy}
              onClick={confirm}
            >
              Yes, reset
            </button>
          </div>
        </div>
      ) : null}

      {error !== null ? (
        <div className="admin-failure" role="alert">
          <p className="admin-failure__text">{error}</p>
          {onRetry !== undefined ? (
            <button type="button" className="admin-btn" disabled={busy} onClick={onRetry}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      {done !== null ? <p className="admin-drawer__result" role="status">{done}</p> : null}
    </div>
  );
};
