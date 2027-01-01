// Import panel: paste text, or pick a .txt, .docx or .pdf file, and see what the last
// import produced. Everything here is told to the panel by props: the accepted types, the
// words shown for a result and the decision about text that is waiting. The panel never
// shows a file name, and never keeps the imported text itself.
import { createContext, useContext, useId, useState } from 'react';
import type { ChangeEvent, CSSProperties, FC } from 'react';
import type { ImportPanelProps } from '../../contract45';
import { useMessage, useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { FileButton } from '../../ui/FileButton';

const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, padding: 16 };

const labelStyle: CSSProperties = { display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  // 16px keeps mobile browsers from zooming into the field.
  fontSize: '1rem',
  padding: '10px 12px',
  minHeight: 44,
};

const actionRowStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 12,
  marginTop: 12,
};

const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minHeight: 44,
  padding: '10px 16px',
  fontSize: '1rem',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  // Long button words wrap instead of pushing the page sideways on a narrow screen.
  whiteSpace: 'normal',
};

const questionStyle: CSSProperties = { ...sectionStyle, padding: 0, marginTop: 16 };

// Inside the "Choose a file" choice of the order step (PasteEntry), the panel sits flush in the card above it and
// drops its own heading and intro heading line: the choice already names the area, so no heading repeats it. On its
// own (the annexures step) the panel renders exactly as before.
export const ImportEmbeddedContext = createContext(false);

// The pasted words stay in the browser, keyed by the draft's own random id from the address, so a tab switch or
// another draft replacing this one does not lose a long paste. Keep or Discard clears them, and a deleted draft's entry
// is forgotten with it. Nothing here is ever sent anywhere.
const pastedByDraft = new Map<string, string>();

// The open draft's random id from the address, never a title or any word of the draft. Empty when there is none.
const draftScope = (): string => {
  const hash = typeof window === 'undefined' ? '' : window.location.hash;
  const match = /^#\/draft\/([A-Za-z0-9_-]{1,64})\//.exec(hash);
  return match?.[1] ?? '';
};

// The pasted words that the text now waiting for Keep or Discard was read from, by draft id; null when it was read
// from a chosen file.
const askedByDraft = new Map<string, string | null>();

// Results the advocate discarded: their words ("The text was imported", the pages to type) are no longer true and are not
// shown again, even when the panel is closed and opened.
const discarded = new WeakSet<object>();

/** Forgets the pasted words kept for a draft, e.g. when the draft is deleted. */
export const forgetPastedImport = (draftId: string): void => {
  pastedByDraft.delete(draftId);
  askedByDraft.delete(draftId);
};

// The page's own file-input rule outranks the visually-hidden class, so the real picker is parked out of layout
// and out of sight here, while the catalogue-word label stays the target on screen.
function hidePickerInput(input: HTMLInputElement | null): void {
  if (input === null) return;
  input.style.position = 'absolute';
  input.style.width = '0px';
  input.style.height = '0px';
  input.style.margin = '0';
  input.style.padding = '0';
  input.style.overflow = 'hidden';
  input.style.clip = 'rect(0 0 0 0)';
  input.style.whiteSpace = 'nowrap';
  input.style.border = '0';
}

// The same words the screen shows, kept for the pieces that name the notice without rendering the panel. The screen
// takes the text from the catalogue in the interface language instead.
export const PDF_NOT_STORED =
  'The app does not keep the PDF. It adds a line to the list of annexures; attach the file yourself when you file.';

// "3", "3 and 5", "1, 3 and 5": the page numbers joined the way the interface language joins a list.
const pageList = (pages: readonly number[], andWord: string): string => {
  const shown = pages.map((page) => String(page));
  if (shown.length <= 1) return shown.join('');
  return `${shown.slice(0, -1).join(', ')}${andWord}${shown[shown.length - 1]}`;
};

export const ImportPanel: FC<ImportPanelProps> = ({
  accept,
  busy,
  error,
  lastResult,
  resultText,
  onPick,
  onPaste,
  pending,
  onResolvePending,
}: ImportPanelProps) => {
  const ids = {
    heading: useId(),
    paste: useId(),
    pasteHint: useId(),
    importPasted: useId(),
    file: useId(),
    fileHint: useId(),
    question: useId(),
    questionHint: useId(),
  };
  const t = useT();
  const message = useMessage();
  const embedded = useContext(ImportEmbeddedContext);
  const scope = draftScope();
  const [pasted, setPastedState] = useState(() => (scope === '' ? '' : pastedByDraft.get(scope) ?? ''));
  const setPasted = (value: string): void => {
    setPastedState(value);
    if (scope === '') return;
    if (value === '') pastedByDraft.delete(scope);
    else pastedByDraft.set(scope, value);
  };
  // Keep or Discard decides the read text: the pasted words that asked for it are spent with that decision. Words in
  // the box that were never imported, or were changed since, stay: the decision was about another text.
  const resolvePending = (keep: boolean): void => {
    const asked = askedByDraft.get(scope);
    if (asked === undefined || asked === pasted) setPasted('');
    askedByDraft.delete(scope);
    if (!keep && lastResult !== null) discarded.add(lastResult);
    onResolvePending(keep);
  };

  const shown = lastResult !== null && !discarded.has(lastResult) ? lastResult : null;

  const importPasted = (): void => {
    // An empty or blank paste is nothing to import, so the panel does nothing.
    if (pasted.trim().length === 0) return;
    if (!pending && !busy) askedByDraft.set(scope, pasted);
    onPaste(pasted);
  };

  const pickFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const chosen = event.target.files?.[0] ?? null;
    // Clear the field so the same file can be chosen a second time.
    event.target.value = '';
    if (chosen === null) return;
    if (!pending && !busy) askedByDraft.set(scope, null);
    onPick(chosen);
  };

  return (
    <section
      className={embedded ? 'import-panel import-panel--embedded' : 'card'}
      style={embedded ? { ...sectionStyle, padding: 0 } : sectionStyle}
      aria-label={embedded ? t('annexures.import.heading') : undefined}
      aria-labelledby={embedded ? undefined : ids.heading}
    >
      {embedded ? null : (
        <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }} id={ids.heading}>
          <Icon name="upload" size={18} />
          {t('annexures.import.heading')}
        </h2>
      )}
      <p className="muted import-panel__intro">{t('annexures.import.intro')}</p>

      <div className="import-panel__paste" style={{ boxSizing: 'border-box', maxWidth: '100%', marginBottom: 16 }}>
        <label style={labelStyle} htmlFor={ids.paste}>
          {t('annexures.import.paste_label')}
        </label>
        <textarea
          id={ids.paste}
          style={{ ...controlStyle, minHeight: 120, resize: 'vertical' }}
          value={pasted}
          aria-describedby={ids.pasteHint}
          onChange={(event) => setPasted(event.target.value)}
        />
        <span id={ids.pasteHint} className="muted" style={{ display: 'block', fontSize: 'var(--small-text, 13px)', marginTop: 4 }}>
          {t('annexures.import.paste_hint')}
        </span>
        <div style={actionRowStyle}>
          <button
            id={ids.importPasted}
            type="button"
            style={buttonStyle}
            disabled={busy || pending}
            onClick={importPasted}
          >
            <Icon name="upload" size={16} />
            {t('annexures.import.import_pasted')}
          </button>
        </div>
      </div>

      <div className="import-panel__choose" style={{ boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 }}>
        <FileButton
          id={ids.file}
          label={t('annexures.import.choose_file')}
          accept={accept.join(',')}
          disabled={busy || pending}
          inputRef={hidePickerInput}
          onChange={pickFile}
        />
        <span id={ids.fileHint} className="muted" style={{ display: 'block', fontSize: 'var(--small-text, 13px)', marginTop: 4 }}>
          {t('annexures.import.accepted_types', { types: accept.filter((type) => type.startsWith('.')).join(', ') })}
        </span>
      </div>

      {error !== null ? (
        <p role="alert" className="callout callout--danger" style={{ marginTop: 16 }}>
          {error}
        </p>
      ) : null}

      {shown !== null ? (
        <p role="status" className="callout callout--info" style={{ marginTop: 16 }}>
          {resultText(shown.messageKey)}
          {shown.footnotesLeft === true ? ` ${message('imported_footnotes_left')}` : null}
        </p>
      ) : null}

      {/* A PDF the reader found no text in: the plain sentence says so, beside the paste box above. */}
      {shown !== null && shown.annexure?.scanned === true ? (
        <p className="muted" style={{ marginTop: 8 }}>{t('annexures.import.pdf_scanned')}</p>
      ) : null}

      {/* A partly read PDF: the pages with no readable text are named before Keep, beside the paste box above. */}
      {shown !== null && (shown.noTextPages?.length ?? 0) > 0 ? (
        <p className="muted import-panel__no-text" style={{ marginTop: 8 }}>
          {t(
            shown.noTextPages!.length === 1 ? 'annexures.import.no_text.one' : 'annexures.import.no_text.many',
            { pages: pageList(shown.noTextPages!, t('annexures.import.no_text.and')) },
          )}
        </p>
      ) : null}

      {pending ? (
        <div style={questionStyle} role="group" aria-labelledby={ids.question} aria-describedby={ids.questionHint}>
          <h3 className="section-title" id={ids.question} style={{ fontSize: '1rem', margin: '0 0 4px' }}>
            {t('annexures.import.waiting_heading')}
          </h3>
          <p id={ids.questionHint} style={{ margin: '0 0 8px' }}>
            {t('annexures.import.waiting_hint')}
          </p>
          {lastResult !== null && lastResult.annexure !== null ? (
            <p style={{ margin: '0 0 8px' }}>{t('annexures.import.pdf_not_stored')}</p>
          ) : null}
          {/* The text itself, so that it can be read before it is kept. */}
          {lastResult !== null && lastResult.text !== '' ? (
            <textarea readOnly rows={8} aria-label={t('annexures.import.waiting_heading')} value={lastResult.text}
              style={{ width: '100%', boxSizing: 'border-box', margin: '0 0 8px', resize: 'vertical' }} />
          ) : null}
          <div style={actionRowStyle}>
            <button type="button" style={buttonStyle} disabled={busy} onClick={() => resolvePending(true)}>
              <Icon name="check" size={16} />
              {t('annexures.import.keep')}
            </button>
            <button type="button" style={buttonStyle} disabled={busy} onClick={() => resolvePending(false)}>
              <Icon name="x" size={16} />
              {t('annexures.import.discard')}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
};
