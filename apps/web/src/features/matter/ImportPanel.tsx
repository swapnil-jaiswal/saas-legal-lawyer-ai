// Import panel: paste text, or pick a .txt, .docx or .pdf file, and see what the last
// import produced. Everything here is told to the panel by props: the accepted types, the
// words shown for a result and the decision about text that is waiting. The panel never
// shows a file name, and never keeps the imported text itself.
import { useId, useState } from 'react';
import type { ChangeEvent, CSSProperties, FC } from 'react';
import type { ImportPanelProps } from '../../contract45';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { FileButton } from '../../ui/FileButton';

const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, padding: 16 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  // 16px keeps mobile browsers from zooming into the field.
  fontSize: 16,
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
  fontSize: 16,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  // Long button words wrap instead of pushing the page sideways on a narrow screen.
  whiteSpace: 'normal',
};

const questionStyle: CSSProperties = { ...sectionStyle, padding: 0, marginTop: 16 };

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
  const [pasted, setPasted] = useState('');

  const importPasted = (): void => {
    // An empty or blank paste is nothing to import, so the panel does nothing.
    if (pasted.trim().length === 0) return;
    onPaste(pasted);
  };

  const pickFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const chosen = event.target.files?.[0] ?? null;
    // Clear the field so the same file can be chosen a second time.
    event.target.value = '';
    if (chosen === null) return;
    onPick(chosen);
  };

  return (
    <section className="card" style={sectionStyle} aria-labelledby={ids.heading}>
      <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }} id={ids.heading}>
        <Icon name="upload" size={18} />
        {t('annexures.import.heading')}
      </h2>
      <p className="muted">{t('annexures.import.intro')}</p>

      <div style={{ boxSizing: 'border-box', maxWidth: '100%', marginBottom: 16 }}>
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
        <span id={ids.pasteHint} className="muted" style={{ display: 'block', fontSize: 13, marginTop: 4 }}>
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

      <div style={{ boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 }}>
        <FileButton
          id={ids.file}
          label={t('annexures.import.choose_file')}
          accept={accept.join(',')}
          disabled={busy || pending}
          inputRef={hidePickerInput}
          onChange={pickFile}
        />
        <span id={ids.fileHint} className="muted" style={{ display: 'block', fontSize: 13, marginTop: 4 }}>
          {t('annexures.import.accepted_types', { types: accept.filter((type) => type.startsWith('.')).join(', ') })}
        </span>
      </div>

      {error !== null ? (
        <p role="alert" className="callout callout--danger" style={{ marginTop: 16 }}>
          {error}
        </p>
      ) : null}

      {lastResult !== null ? (
        <p role="status" className="callout callout--info" style={{ marginTop: 16 }}>
          {resultText(lastResult.messageKey)}
        </p>
      ) : null}

      {/* A PDF the reader found no text in: the plain sentence says so, beside the paste box above. */}
      {lastResult !== null && lastResult.annexure?.scanned === true ? (
        <p className="muted" style={{ marginTop: 8 }}>{t('annexures.import.pdf_scanned')}</p>
      ) : null}

      {pending ? (
        <div style={questionStyle} role="group" aria-labelledby={ids.question} aria-describedby={ids.questionHint}>
          <h3 className="section-title" id={ids.question} style={{ fontSize: 16, margin: '0 0 4px' }}>
            {t('annexures.import.waiting_heading')}
          </h3>
          <p id={ids.questionHint} style={{ margin: '0 0 8px' }}>
            {t('annexures.import.waiting_hint')}
          </p>
          {lastResult !== null && lastResult.annexure !== null ? (
            <p style={{ margin: '0 0 8px' }}>{t('annexures.import.pdf_not_stored')}</p>
          ) : null}
          <div style={actionRowStyle}>
            <button type="button" style={buttonStyle} disabled={busy} onClick={() => onResolvePending(true)}>
              <Icon name="check" size={16} />
              {t('annexures.import.keep')}
            </button>
            <button type="button" style={buttonStyle} disabled={busy} onClick={() => onResolvePending(false)}>
              <Icon name="x" size={16} />
              {t('annexures.import.discard')}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
};
