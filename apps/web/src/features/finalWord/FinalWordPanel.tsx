// The panel of the full final Word file check: choose the edited .docx, read both files, then show every
// difference in order. All of it runs in this browser: nothing is sent, logged or kept.
import { useEffect, useId, useRef, useState } from 'react';
import type { FC } from 'react';
import type { WordCompare } from '@arzi/core/wordFull/types';
import { useT } from '../../i18n/language';
import type { FileRefusal, FullCheckPanelProps, SinceDownload } from './fullCheckTypes';
import type { DraftPackage, EditedPackage } from './fullCheckTypes';
import { FullCheckResult } from './FullCheckResult';
import './finalWord.css';

/** The words of a file that was refused for its own reason; the old refusals keep their old words. */
const refusalKey = (refusal: FileRefusal): string => {
  switch (refusal) {
    case 'too_large': return 'final_word.too_large';
    // A file locked with a password keeps the old words for a locked file.
    case 'password': return 'final_word.locked';
    case 'old_doc': return 'final_word.old_doc';
    case 'pdf': return 'final_word.full.pdf';
    case 'damaged': return 'final_word.full.damaged';
    case 'no_document': return 'final_word.full.no_document';
    case 'empty': return 'final_word.full.empty';
    case 'not_read': return 'final_word.not_read';
  }
};

/** The words of a draft its own Word file could not be made from. */
const draftRefusalKey = (refusal: 'no_template' | 'not_read' | 'hidden_name'): string =>
  refusal === 'no_template' ? 'final_word.no_template'
    : refusal === 'hidden_name' ? 'final_word.full.hidden_name' : 'final_word.no_draft';

type Screen =
  | { kind: 'choose' }
  | { kind: 'reading' }
  | { kind: 'words'; key: string }
  | { kind: 'stopped' }
  | { kind: 'result'; result: WordCompare; since: SinceDownload };

export const FinalWordPanel: FC<FullCheckPanelProps> = ({
  readFile, readDraft, sinceDownload, run, comparedWith, draftKey, onClose,
}) => {
  const t = useT();
  const id = useId();
  const [screen, setScreen] = useState<Screen>({ kind: 'choose' });
  // True when the draft changed after an answer was shown: the answer no longer belongs to the open draft.
  const [stale, setStale] = useState(false);
  /** False once the panel is gone, so no answer sets state after unmount. */
  const alive = useRef(false);
  /** Counts the checks started, so only the answer of the check started last may show. */
  const turn = useRef(0);
  /** The controller handed to the running check; Stop and a new choice abort it. */
  const abort = useRef<AbortController | null>(null);
  /** The last file chosen, so Check again after Stop checks the same file and not a new pick. */
  const chosen = useRef<File | null>(null);
  /** True while a check runs or its answer is on the screen. */
  const active = useRef(false);
  /** The draft and the document the screen now belongs to; a change while active clears the answer. */
  const shownDraftKey = useRef(draftKey);
  const shownComparedWith = useRef(comparedWith);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort();
    };
  }, []);

  // Esc closes the check at any time, as the brief of the screen says.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, [onClose]);

  // A different document, or a draft whose text changed, makes an answer made for the old one belong to nothing
  // that is open. Redraws that change neither keep the answer without asking the reader anything again.
  useEffect(() => {
    if (draftKey === shownDraftKey.current && comparedWith === shownComparedWith.current) return;
    const draftMoved = draftKey !== shownDraftKey.current;
    shownDraftKey.current = draftKey;
    shownComparedWith.current = comparedWith;
    if (!active.current) return;
    active.current = false;
    turn.current += 1;
    abort.current?.abort();
    abort.current = null;
    setScreen({ kind: 'choose' });
    setStale(draftMoved);
  }, [comparedWith, draftKey]);

  const check = async (file: File): Promise<void> => {
    turn.current += 1;
    const mine = turn.current;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    active.current = true;
    setStale(false);
    setScreen({ kind: 'reading' });
    const fresh = (): boolean => alive.current && turn.current === mine;
    const answer = (key: string): void => {
      if (fresh()) setScreen({ kind: 'words', key });
    };

    let edited: EditedPackage;
    try {
      edited = await readFile(file);
    } catch {
      edited = { refusal: 'not_read' };
    }
    if (!fresh()) return;
    if ('refusal' in edited) return answer(refusalKey(edited.refusal));

    let draft: DraftPackage;
    try {
      draft = await readDraft();
    } catch {
      draft = { refusal: 'not_read' };
    }
    if (!fresh()) return;
    if ('refusal' in draft) return answer(draftRefusalKey(draft.refusal));

    // The download record only adds a line: when it cannot be asked, the screen says nothing was recorded.
    let since: SinceDownload;
    try {
      since = await sinceDownload(draft.parts);
    } catch {
      since = { kind: 'no_record' };
    }
    if (!fresh()) return;

    let outcome: Awaited<ReturnType<typeof run>>;
    try {
      outcome = await run(draft.parts, edited.parts, { signal: controller.signal });
    } catch {
      outcome = controller.signal.aborted ? { kind: 'stopped' } : { kind: 'could_not' };
    }
    if (!fresh()) return;
    // A check that answers after Stop is still the stopped check: Stop already said so on the screen.
    if (controller.signal.aborted) outcome = { kind: 'stopped' };
    switch (outcome.kind) {
      case 'result': setScreen({ kind: 'result', result: outcome.result, since }); break;
      case 'too_long': answer('final_word.full.too_long'); break;
      case 'stopped': setScreen({ kind: 'stopped' }); break;
      case 'could_not': answer('final_word.full.internal'); break;
    }
  };

  const onPick = (input: HTMLInputElement): void => {
    const file = input.files?.[0];
    // Cleared, so the same file can be chosen again.
    input.value = '';
    if (file === undefined || file === null) return;
    chosen.current = file;
    void check(file);
  };

  const onStop = (): void => {
    turn.current += 1;
    abort.current?.abort();
    abort.current = null;
    active.current = true;
    setScreen({ kind: 'stopped' });
  };

  const onAgain = (): void => {
    const file = chosen.current;
    if (file !== null) void check(file);
  };

  return (
    <section className="card final-word" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} tabIndex={-1} className="section-title">{t('final_word.open')}</h2>
      <p className="muted">{t('final_word.intro')}</p>
      {comparedWith !== undefined && comparedWith !== '' && (
        <p className="muted" data-testid="final-word-compared-with">{t('final_word.compares_with', { name: comparedWith })}</p>
      )}
      <p className="muted">{t('final_word.full.compared')}</p>
      <label htmlFor={`${id}-file`} className="final-word__label">{t('final_word.file')}</label>
      <input
        id={`${id}-file`}
        type="file"
        accept=".docx,.doc"
        className="final-word__file"
        onChange={(event) => onPick(event.currentTarget)}
      />
      {/* One live region at a time: this one speaks the reading, and the result has its own for the place of a
          difference. */}
      {screen.kind === 'reading' && (
        <div role="status" aria-live="polite">
          <p className="muted">{t('final_word.full.reading')}</p>
        </div>
      )}
      {screen.kind === 'reading' && (
        <button type="button" className="final-word__btn" onClick={onStop}>{t('final_word.full.stop')}</button>
      )}
      {screen.kind === 'choose' && stale && <p className="muted">{t('final_word.check_again')}</p>}
      {screen.kind === 'words' && <p role="alert" className="callout callout--danger">{t(screen.key)}</p>}
      {screen.kind === 'stopped' && (
        <>
          <p role="alert" className="callout callout--danger">{t('final_word.full.stopped')}</p>
          <button type="button" className="final-word__btn" onClick={onAgain}>{t('final_word.full.again')}</button>
        </>
      )}
      {screen.kind === 'result' && <FullCheckResult result={screen.result} since={screen.since} t={t} />}
      <button type="button" className="final-word__close" onClick={() => onClose()}>
        {t('final_word.close')}
      </button>
    </section>
  );
};
