// The panel of the final Word file check. It reads the file the advocate edited and sets it beside the open draft.
// All of it runs in this browser: nothing is sent, logged or kept.
import { useEffect, useId, useRef, useState } from 'react';
import type { FC } from 'react';
import { compareFinalWord } from '@arzi/core/finalWordDiff';
import type { FinalWordDiffResult } from '@arzi/core/finalWordDiff';
import { useT } from '../../i18n/language';
import { HiddenNameInDraft } from './finalWordReaders';
import type { EditedRead } from './finalWordReaders';
import { FinalWordDiffList } from './FinalWordDiffList';
import './finalWord.css';

/** What the draft side answered: its words, or why they could not be had. */
export type DraftRead =
  | { text: string; facts?: readonly string[]; names?: readonly string[] }
  | { refusal: 'no_template' | 'not_read' }
  | null;

export interface FinalWordPanelProps {
  /** The text of the edited file, one paragraph a line, or why it was not read. */
  readFile(file: File): Promise<EditedRead>;
  /** The text of the open draft as its Word file would hold it, or why it could not be prepared. */
  readDraft(): Promise<DraftRead>;
  /** The document of the draft the file is set beside, when the draft has more than one. */
  comparedWith?: string;
  /** A stable key for the draft text: the draft is read again only when it changes, not on every redraw. */
  draftKey?: string;
  onClose(): void;
}

export const FinalWordPanel: FC<FinalWordPanelProps> = ({ readFile, readDraft, comparedWith, draftKey, onClose }) => {
  const t = useT();
  const id = useId();
  const [reading, setReading] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [report, setReport] = useState<FinalWordDiffResult | null>(null);
  const [stale, setStale] = useState(false);
  /** True once a check has shown something, so the draft changing can ask to check again. */
  const shown = useRef(false);
  /** Counts the files chosen, so only the answer of the file chosen last may show. */
  const chosen = useRef(0);
  /** False once the panel is gone, so no answer sets state after unmount. */
  const alive = useRef(false);
  /** The reader as it stands now, so a redraw that only makes a new function does not look like a new draft. */
  const readDraftNow = useRef(readDraft);
  readDraftNow.current = readDraft;
  /** The draft text the shown report or failure was made from. */
  const checkedDraft = useRef<string | null>(null);
  /** Without a key the reader itself is watched, so every new reader counts as a possible change. */
  const watchedDraft = draftKey === undefined ? readDraft : draftKey;
  /** The watched draft as it stands now, so a comparison still running can tell it changed. */
  const watchedDraftNow = useRef(watchedDraft);
  watchedDraftNow.current = watchedDraft;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // The document the file is set beside changed, so an old report (or one still being read) no longer belongs.
  useEffect(() => {
    chosen.current += 1;
    setReading(false);
    setReport(null);
    setFailure(null);
    checkedDraft.current = null;
    if (shown.current) setStale(true);
    shown.current = false;
  }, [comparedWith]);

  // The draft itself changed only when its key (or, without one, its reader) changed, not when the screen redrew.
  useEffect(() => {
    if (checkedDraft.current === null) return;
    let live = true;
    void (async () => {
      let draft: DraftRead;
      try {
        draft = await readDraftNow.current();
      } catch {
        draft = null;
      }
      if (!live) return;
      const nextText = draft !== null && !('refusal' in draft) ? draft.text : null;
      if (nextText === checkedDraft.current) return;
      checkedDraft.current = nextText;
      chosen.current += 1;
      setReading(false);
      setReport(null);
      setFailure(null);
      if (shown.current) setStale(true);
      shown.current = false;
    })();
    return () => {
      live = false;
    };
  }, [watchedDraft, comparedWith]);

  const compare = async (file: File, turn: number): Promise<void> => {
    const fresh = (): boolean => alive.current && chosen.current === turn;
    const watchedAtStart = watchedDraftNow.current;
    const fail = (key: string): void => {
      setReading(false);
      setFailure(key);
      shown.current = true;
    };
    let edited: EditedRead;
    try {
      edited = await readFile(file);
    } catch {
      edited = { refusal: 'not_read' };
    }
    if (!fresh()) return;
    if ('refusal' in edited) {
      const key = edited.refusal === 'too_large' ? 'final_word.too_large'
        : edited.refusal === 'password' ? 'final_word.locked'
          : edited.refusal === 'old_doc' ? 'final_word.old_doc' : 'final_word.not_read';
      return fail(key);
    }
    let draft: DraftRead;
    try {
      draft = await readDraftNow.current();
    } catch (error) {
      if (error instanceof HiddenNameInDraft) return fail('final_word.hidden_name');
      draft = null;
    }
    if (!fresh()) return;
    if (draft === null) return fail('final_word.no_draft');
    if ('refusal' in draft) return fail(draft.refusal === 'no_template' ? 'final_word.no_template' : 'final_word.no_draft');
    const { text } = draft;
    const facts = draft.facts ?? [];
    const names = draft.names;
    checkedDraft.current = text;
    let next: FinalWordDiffResult;
    try {
      next = compareFinalWord(text, edited.text, { facts, ...(names === undefined ? {} : { names }) });
    } catch {
      return fail('final_word.not_read');
    }
    if (!fresh()) return;
    // The screen redrew while the file was being read. The report stands when the words of the draft are the same.
    const sameWords = async (): Promise<boolean> => {
      try {
        const now = await readDraftNow.current();
        return now !== null && !('refusal' in now) && now.text === text;
      } catch {
        return false;
      }
    };
    const kept = watchedDraftNow.current === watchedAtStart || await sameWords();
    if (!fresh()) return;
    if (!kept) {
      checkedDraft.current = null;
      setReading(false);
      setReport(null);
      setFailure(null);
      setStale(true);
      shown.current = false;
      return;
    }
    setReading(false);
    setReport(next);
    shown.current = true;
  };

  const onChoose = (input: HTMLInputElement): void => {
    const file = input.files?.[0];
    // Cleared, so the same file can be chosen again.
    input.value = '';
    if (!file) return;
    const turn = ++chosen.current;
    setReading(false);
    setReport(null);
    setFailure(null);
    setStale(false);
    checkedDraft.current = null;
    // A .doc name is read too, so a real old .doc gets its own message rather than the .docx-name message.
    if (!/\.(docx|doc)$/i.test(file.name)) {
      setFailure('final_word.not_docx');
      return;
    }
    setReading(true);
    void compare(file, turn);
  };

  return (
    <section className="card final-word" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} tabIndex={-1} className="section-title">{t('final_word.open')}</h2>
      <p className="muted">{t('final_word.intro')}</p>
      {comparedWith !== undefined && comparedWith !== '' && (
        <p className="muted" data-testid="final-word-compared-with">{t('final_word.compares_with', { name: comparedWith })}</p>
      )}
      <p className="muted">{t('final_word.limits')}</p>
      <label htmlFor={`${id}-file`} className="final-word__label">{t('final_word.file')}</label>
      <input
        id={`${id}-file`}
        type="file"
        accept=".docx"
        className="final-word__file"
        onChange={(event) => onChoose(event.currentTarget)}
      />
      {/* Always on the screen, so the reading and the result count are spoken when they change. */}
      <div role="status" aria-live="polite">
        {reading && <p className="muted">{t('final_word.reading')}</p>}
        {!reading && report !== null && 'differences' in report && report.check > 0 && (
          <h3 className="section-title">{t('final_word.found', { count: report.check })}</h3>
        )}
      </div>
      {stale && !reading && report === null && failure === null && <p className="muted">{t('final_word.check_again')}</p>}
      {failure !== null && <p role="alert" className="callout callout--danger">{t(failure)}</p>}
      {report !== null && <FinalWordDiffList report={report} />}
      <button type="button" className="final-word__close" onClick={() => onClose()}>
        {t('final_word.close')}
      </button>
    </section>
  );
};
