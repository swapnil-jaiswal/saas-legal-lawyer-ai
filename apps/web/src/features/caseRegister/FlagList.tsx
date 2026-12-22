// C6b: every flag of a paper on one screen.
import { useEffect, useRef, useState } from 'react';
import type { FC, MouseEvent } from 'react';
import type { FlagReason } from '@arzi/core/caseFlags';
import type { FlagChoice } from '@arzi/core/caseTypes';
import type { FlagListProps } from '../../contractCaseRegister';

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
};

const row = { display: 'flex', flexWrap: 'wrap', gap: 8 } as const;
const column = { flex: '1 1 240px' } as const;

export const FlagList: FC<FlagListProps> = ({ t, flags, filed, onChoose, onOpenRegister, onOwnWords }) => {
  // The flag whose "Take this fact out" is waiting for a second press.
  const [asking, setAsking] = useState<string | null>(null);
  // A press is taken once until the flags change, so a double press does not do the thing twice.
  const taken = useRef(new Set<string>());
  useEffect(() => { taken.current = new Set(); }, [flags]);

  const fire = (key: string, e: MouseEvent<HTMLButtonElement>, act: () => void) => {
    // A detail above 1 is the second click of a double press.
    if (e.detail > 1 || taken.current.has(key)) return;
    taken.current.add(key);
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
                </div>
              )}
              {flag.registerWords && (
                <div style={column}>
                  <p>{t('case_register.flag.register_words')}</p>
                  <p>{flag.registerWords.text}</p>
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
              <div style={row}>
                <button type="button" onClick={() => setAsking(null)}>{t('case_register.cancel')}</button>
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
