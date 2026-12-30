// C6b: every flag of a paper on one screen.
import { useEffect, useRef, useState } from 'react';
import { screenDateBy } from '@arzi/core/screenDate';
import type { FC, MouseEvent } from 'react';
import type { FlagReason } from '@arzi/core/caseFlags';
import type { EntryContent, FlagChoice } from '@arzi/core/caseTypes';
import type { FlagListProps } from '../../contractCaseRegister';
import type { T } from '../../contractNext';

const choiceWords: Record<FlagChoice, string> = {
  use_new: 'case_register.flag.use_new',
  keep: 'case_register.flag.keep',
  add_new: 'case_register.flag.add_new',
  take_out: 'case_register.flag.take_out',
};

// Only the reasons with a line of their own; the rest show no reason line.
const reasonWords: Partial<Record<FlagReason, string>> = {
  corrected: 'case_register.reason.corrected',
  later: 'case_register.reason.later',
  varied_by_order: 'case_register.reason.varied_by_order',
  withdrawn: 'case_register.reason.withdrawn',
  standing: 'case_register.flag.standing',
};

// How long a press holds off a second press of the same button. The same gap as the other case register screens.
const PRESS_GAP_MS = 1000;

const row = { display: 'flex', flexWrap: 'wrap', gap: 8 } as const;
const column = { flex: '1 1 240px' } as const;

// The fields of a changed date or order, with the field labels of the catalogue. A fact has none beyond its words.
const fieldRows = (t: T, content: EntryContent): { label: string; value: string }[] => {
  if (content.kind === 'date') return [{ label: t('case_register.field.date'), value: content.dateText }];
  if (content.kind === 'order') {
    return [
      { label: t('case_register.field.court'), value: content.court },
      { label: t('case_register.field.date'), value: screenDateBy(content.date, t) },
      { label: t('case_register.field.reference'), value: content.reference },
      { label: t('case_register.field.finality'), value: t(`case_register.order_finality.${content.finality}`) },
      { label: t('case_register.field.order_state'), value: t(`case_register.order_state.${content.state}`) },
    ].filter((field) => field.value !== '');
  }
  return [];
};

export const FlagList: FC<FlagListProps> = ({ t, flags, filed, onChoose, onOpenRegister, onOwnWords }) => {
  // The flag whose "Take this fact out" is waiting for a second press.
  const [asking, setAsking] = useState<string | null>(null);
  // The question that replaces the button, so the focus is not lost when the button goes.
  const question = useRef<HTMLDivElement>(null);
  // The "Take out" buttons by flag, so cancelling the question puts the focus back on the one it came from.
  const takeButtons = useRef(new Map<string, HTMLButtonElement>());
  const backTo = useRef<string | null>(null);
  useEffect(() => {
    if (asking !== null) { question.current?.focus(); return; }
    const key = backTo.current;
    if (key === null) return;
    backTo.current = null;
    takeButtons.current.get(key)?.focus();
  }, [asking]);
  // A press is held off for a short gap, so a double press does the thing once and a refused answer does not leave the button dead.
  const taken = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = taken.current;
    return () => { for (const timer of timers.values()) clearTimeout(timer); timers.clear(); };
  }, []);

  const fire = (key: string, e: MouseEvent<HTMLButtonElement>, act: () => void) => {
    // A detail above 1 is the second click of a double press.
    if (e.detail > 1 || taken.current.has(key)) return;
    taken.current.set(key, setTimeout(() => taken.current.delete(key), PRESS_GAP_MS));
    act();
  };

  if (flags.length === 0) return null;
  return (
    <section>
      <h2>{t('case_register.flags_heading')}</h2>
      {flags.map((flag) => {
        const key = `${flag.link.itemKind}:${flag.link.itemId}`;
        const reason = reasonWords[flag.reason];
        return (
          <article key={key} style={{ borderTop: '1px solid #ccc', paddingTop: 12, marginTop: 12 }}>
            {reason && <p>{t(reason)}</p>}
            <div style={row}>
              {flag.paperWords && (
                <div style={column}>
                  <p>{t('case_register.flag.paper_words')}</p>
                  <p>{flag.paperWords.text}</p>
                  {fieldRows(t, flag.paperWords).length === 0 ? null : (
                    <dl style={{ margin: 0 }}>
                      {fieldRows(t, flag.paperWords).map((field) => (
                        <div key={field.label}>
                          <dt>{field.label}</dt>
                          <dd style={{ margin: 0 }}>{field.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              )}
              {flag.registerWords && (
                <div style={column}>
                  <p>{t('case_register.flag.register_words')}</p>
                  <p>{flag.registerWords.text}</p>
                  {fieldRows(t, flag.registerWords).length === 0 ? null : (
                    <dl style={{ margin: 0 }}>
                      {fieldRows(t, flag.registerWords).map((field) => (
                        <div key={field.label}>
                          <dt>{field.label}</dt>
                          <dd style={{ margin: 0 }}>{field.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              )}
            </div>
            {flag.considerCorrection && <p>{t('case_register.flag.filed')}</p>}
            {flag.reason === 'conflict' || flag.reason === 'unreadable' ? (
              <button type="button" onClick={(e) => fire(`${key}:settle`, e, () => onOpenRegister(flag.link.entryId))}>
                {t('case_register.flag.settle')}
              </button>
            ) : flag.reason === 'own_words' ? (
              <fieldset>
                <legend>{t('case_register.own_words')}</legend>
                <div style={row}>
                  <button type="button" onClick={(e) => fire(`${key}:own:corrected`, e, () => onOwnWords(flag, 'corrected'))}>
                    {t('case_register.reason.corrected')}
                  </button>
                  <button type="button" onClick={(e) => fire(`${key}:own:later`, e, () => onOwnWords(flag, 'later'))}>
                    {t('case_register.reason.later')}
                  </button>
                  <button type="button" onClick={(e) => fire(`${key}:own:none`, e, () => onOwnWords(flag, null))}>
                    {t('case_register.own_words_no')}
                  </button>
                </div>
              </fieldset>
            ) : !filed && asking === key ? (
              <div ref={question} tabIndex={-1} role="group" aria-label={t('case_register.flag.take_out')} style={row}>
                <button type="button" onClick={() => { backTo.current = key; setAsking(null); }}>{t('case_register.cancel')}</button>
                <button
                  type="button"
                  onClick={(e) => fire(`${key}:take_out`, e, () => { setAsking(null); onChoose(flag, 'take_out'); })}
                >
                  {t('case_register.flag.take_out')}
                </button>
              </div>
            ) : !filed ? (
              <div style={row}>
                {flag.choices.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    ref={choice === 'take_out' ? (el) => {
                      if (el) takeButtons.current.set(key, el); else takeButtons.current.delete(key);
                    } : undefined}
                    onClick={(e) => {
                      // Taking a fact out is asked for first, and only a single press opens the question.
                      if (choice === 'take_out') { if (e.detail <= 1) setAsking(key); return; }
                      fire(`${key}:${choice}`, e, () => onChoose(flag, choice));
                    }}
                  >
                    {t(choiceWords[choice])}
                  </button>
                ))}
              </div>
            ) : null}
          </article>
        );
      })}
    </section>
  );
};
