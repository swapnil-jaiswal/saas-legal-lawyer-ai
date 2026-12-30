// The client question list panel: the open questions of the draft, ticked by the suggestion unless the advocate
// changed a tick, and one message the advocate copies and sends himself. Nothing is stored in the browser or sent.
import { useId, useMemo, useState } from 'react';
import type { FC } from 'react';
import type { Question } from '@arzi/core/matter';
import { clientQuestionText, clientQuestions, holdsStandIn } from '@arzi/core/clientQuestions';
import type { ClientQuestion } from '@arzi/core/clientQuestions';
import { useT } from '../../i18n/language';
import './clientQuestions.css';

export interface ClientQuestionsPanelProps {
  questions: readonly Question[];
  /** What the advocate typed and ticked earlier for this draft while its paper stayed open. */
  saved?: { ticks: Record<string, boolean>; opening: string | null };
  onSaved?: (next: { ticks: Record<string, boolean>; opening: string | null }) => void;
  onClose(): void;
}

/** The result of the last copy, with the message it copied, so a change of the message hides it. */
interface CopyResult {
  text: string;
  ok: boolean;
}

export const ClientQuestionsPanel: FC<ClientQuestionsPanelProps> = ({ questions, saved, onSaved, onClose }) => {
  const t = useT();
  const baseId = useId();
  const list: ClientQuestion[] = useMemo(() => clientQuestions(questions), [questions]);
  // Only the ticks the advocate changed by hand, so a question that arrives later starts with its own suggestion.
  const [ticks, setTicks] = useState<Record<string, boolean>>(() => saved?.ticks ?? {});
  // Null until the advocate types, so the first line follows the interface language.
  const [opening, setOpening] = useState<string | null>(() => saved?.opening ?? null);
  const [copy, setCopy] = useState<CopyResult | null>(null);
  const remember = (next: { ticks: Record<string, boolean>; opening: string | null }) => { onSaved?.(next); };

  const openingText = opening ?? t('client_questions.opening_text');
  const isTicked = (one: ClientQuestion): boolean => (Object.hasOwn(ticks, one.id) ? ticks[one.id] === true : one.suggested);
  const message = clientQuestionText(list, list.filter(isTicked).map((one) => one.id), openingText);
  const shown = copy !== null && copy.text === message ? copy : null;

  const copyMessage = async (): Promise<void> => {
    try {
      const clipboard: Clipboard | undefined = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
      if (clipboard === undefined || typeof clipboard.writeText !== 'function') throw new Error('no clipboard');
      await clipboard.writeText(message);
      setCopy({ text: message, ok: true });
    } catch {
      setCopy({ text: message, ok: false });
    }
  };

  return (
    <section className="card client-questions" aria-labelledby={`${baseId}-heading`}>
      <h2 id={`${baseId}-heading`} tabIndex={-1} className="section-title">{t('client_questions.open')}</h2>
      <p className="muted">{t('client_questions.intro')}</p>

      {list.length === 0 ? (
        <p className="muted">{t('client_questions.none')}</p>
      ) : (
        <>
          <fieldset className="client-questions__choices">
            <legend>{t('client_questions.choose')}</legend>
            {list.map((one, index) => {
              const noteId = `${baseId}-note-${index}`;
              // A question that still holds a stand-in for a name cannot go into the message; the note says so.
              const named = holdsStandIn(one.text);
              const note = named ? t('client_questions.stand_in') : one.suggested ? null : t('client_questions.for_you');
              return (
                <div className="client-questions__choice" key={one.id}>
                  <label className="client-questions__label">
                    <input
                      type="checkbox"
                      checked={isTicked(one)}
                      disabled={named}
                      onChange={(event) => {
                        const nextTicks = { ...ticks, [one.id]: event.target.checked };
                        setTicks(nextTicks);
                        remember({ ticks: nextTicks, opening });
                      }}
                      aria-describedby={note === null ? undefined : noteId}
                    />
                    <span>{one.text}</span>
                  </label>
                  {note === null ? null : (
                    <span id={noteId} className="muted client-questions__note">{note}</span>
                  )}
                </div>
              );
            })}
          </fieldset>

          <div className="client-questions__field">
            <label htmlFor={`${baseId}-opening`} className="client-questions__block-label">{t('client_questions.opening')}</label>
            {/* A text box, not a line box, so a long first line wraps instead of being cut off on a phone. */}
            <textarea
              id={`${baseId}-opening`}
              rows={2}
              className="client-questions__opening"
              value={openingText}
              onChange={(event) => {
                const nextOpening = event.target.value.replace(/\n/gu, ' ');
                setOpening(nextOpening);
                remember({ ticks, opening: nextOpening });
              }}
            />
          </div>

          {message === '' ? null : (
            <>
              <p className="client-questions__block-label">{t('client_questions.preview')}</p>
              <div role="region" aria-label={t('client_questions.preview')} className="client-questions__message">
                {message}
              </div>
            </>
          )}

          {list.length > 0 && message === '' && list.some((one) => !holdsStandIn(one.text)) ? (
            <p className="muted">{t('client_questions.tick_one')}</p>
          ) : null}

          <button
            type="button"
            className="btn-primary client-questions__button"
            disabled={message === ''}
            onClick={() => void copyMessage()}
          >
            {t('client_questions.copy')}
          </button>
          <p role="status" className={shown?.ok === true ? 'callout callout--info' : undefined}>{shown?.ok === true ? t('client_questions.copied') : '\u00A0'}</p>
          {shown?.ok === false ? (
            <p role="alert" className="callout callout--danger">{t('client_questions.copy_failed')}</p>
          ) : null}
        </>
      )}

      <button type="button" className="client-questions__button" onClick={onClose}>
        {t('client_questions.close')}
      </button>
    </section>
  );
};
