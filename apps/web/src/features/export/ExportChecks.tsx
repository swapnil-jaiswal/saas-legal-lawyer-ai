// The part the two Export screens share: the checks before the file is written, the paper control, the note on a
// layout nobody has confirmed and the one Download with its reason. Both the version 1 panel and the panel of a
// document type draw these, so the two screens can never say different words about the same file.
// Nothing here knows a court, a paper size or a format value: every action is a prop and every word is a catalogue key.
import { useId, useState } from 'react';
import type { CSSProperties, FC } from 'react';
import type { ExportGate, ExportGateItem, ExportGateItemId } from '@arzi/core/export';
import type { PaperSize } from '@arzi/core/types';
import { useT } from '../../i18n/language';

/**
 * The items whose detail is a list of places in the advocate's own file, with the name the list is read out as. Each
 * entry is a short fixed phrase: never a value from the matter and never a name.
 */
export const PLACES: Partial<Record<ExportGateItemId, string>> = {
  citations: 'export_panel.places.citations',
  details_missing: 'export_panel.places.details_missing',
  refs_missing: 'export_panel.places.refs_missing',
  token_unknown: 'export_panel.places.token_unknown',
  placeholder_left: 'export_panel.places.placeholder_left',
  dates_not_printed: 'export_panel.places.dates_not_printed',
};

/** Status is always a word, so it never depends on colour alone. */
const STATUS_KEY: Readonly<Record<ExportGateItem['status'], string>> = {
  pass: 'export_panel.status.pass',
  warn: 'export_panel.status.warn',
  block: 'export_panel.status.block',
};

/** The name of a check, in the reader's words: every id the gate can report has one. */
export const checkName = (id: ExportGateItemId): string => `export_panel.check.${id}`;

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };

const lineStyle: CSSProperties = { ...pageStyle, margin: '0 0 6px', overflowWrap: 'anywhere' };

const listStyle: CSSProperties = { ...pageStyle, listStyle: 'none', margin: 0, padding: 0 };

const itemStyle: CSSProperties = {
  ...pageStyle,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: 8,
  padding: '6px 0',
  borderBottom: '1px solid currentColor',
};

const itemTextStyle: CSSProperties = { ...pageStyle, flex: '1 1 auto', overflowWrap: 'anywhere' };

const nameStyle: CSSProperties = { fontWeight: 600 };

const statusStyle: CSSProperties = { flex: '0 0 auto', fontWeight: 600 };

const pathStyle: CSSProperties = { ...pageStyle, display: 'block', overflowWrap: 'anywhere' };

/** A control is 44 px high whatever the text around it does, and it never sets a colour of its own. */
const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-block',
  maxWidth: '100%',
  minHeight: 44,
  padding: '10px 16px',
  fontSize: 16,
};

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  maxWidth: 320,
  minWidth: 0,
  minHeight: 44,
  padding: '8px 10px',
  fontSize: 16,
};

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4 };

/**
 * One row of the checks. A blocked or warning check says its name, the step to take, the places it stands at and its
 * status word; a check that passed says its name and its status word alone, never a step it does not have.
 */
const CheckRow: FC<{ item: ExportGateItem; sentence: string }> = ({ item, sentence }) => {
  const t = useT();
  const placesKey = PLACES[item.id];
  return (
    <li style={itemStyle}>
      <div style={itemTextStyle}>
        <span style={nameStyle}>{t(checkName(item.id))}</span>
        {sentence === '' ? null : (
          <>
            {' '}
            <span>{sentence}</span>
          </>
        )}
        {/* The details still to fill in and the places a citation, a reference or a missing name stands at are named one
            by one, so the advocate knows what is blank before the file is written. Labels only: never a value and
            never a name. */}
        {placesKey !== undefined && item.detail.length > 0 ? (
          <ul style={{ ...listStyle, marginTop: 4 }} aria-label={t(placesKey)}>
            {item.detail.map((label) => (
              <li style={pathStyle} key={label}>
                {label}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <span style={statusStyle}>{t(STATUS_KEY[item.status])}</span>
    </li>
  );
};

/**
 * The checks of one export, shared by both panels: the blocked rows first, then the warnings, in the order the gate
 * reports them, then one quiet button that counts the checks that passed and unfolds their rows. A blocked or warning
 * row is never folded: what holds the file back stays in sight.
 */
export const ExportChecks: FC<{ gate: ExportGate; gateText(id: ExportGateItemId): string }> = ({ gate, gateText }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  const passedId = useId();
  const of = (status: ExportGateItem['status']): readonly ExportGateItem[] =>
    gate.items.filter((item) => item.status === status);
  const blocked = of('block');
  const warnings = of('warn');
  const passed = of('pass');
  const needing = [...blocked, ...warnings];

  return (
    <>
      {needing.length === 0 ? null : (
        <ul style={listStyle} aria-label={t('export_panel.checks_label')}>
          {needing.map((item) => (
            <CheckRow key={item.id} item={item} sentence={gateText(item.id)} />
          ))}
        </ul>
      )}
      {passed.length === 0 ? null : (
        <>
          <button
            type="button"
            className="btn-quiet"
            style={buttonStyle}
            aria-expanded={open}
            aria-controls={open ? passedId : undefined}
            onClick={() => { setOpen(!open); }}
          >
            {t(passed.length === 1 ? 'export_panel.check_passed' : 'export_panel.checks_passed',
              { count: String(passed.length) })}
          </button>
          {open ? (
            <ul id={passedId} style={{ ...listStyle, marginTop: 4 }} aria-label={t('export_panel.passed_label')}>
              {passed.map((item) => (
                <CheckRow key={item.id} item={item} sentence="" />
              ))}
            </ul>
          ) : null}
        </>
      )}
    </>
  );
};

/** The sentinel a paper list carries for the draft's own size: never one of the named sizes, never sent back out. */
export const OWN_SIZE = 'own_paper_size';
type PaperListValue = PaperSize | typeof OWN_SIZE;

/**
 * The paper control of both panels. A draft whose page values really print on a size of their own shows that size as
 * the chosen one, so the list never says A4 beside a file that is 203 by 330 mm; a named size still calls back with
 * the same value as before, and the own size is only a reading aid of the list.
 */
export const PaperField: FC<{
  id: string;
  label: string;
  value: PaperSize;
  options: readonly { value: PaperSize; label: string }[];
  customPaper?: { widthMm: number; heightMm: number } | null;
  disabled?: boolean;
  onPaperSize(paper: PaperSize): void;
}> = ({ id, label, value, options, customPaper, disabled, onPaperSize }) => {
  const t = useT();
  const own = customPaper ?? null;
  const chosen: PaperListValue = own === null ? value : OWN_SIZE;
  return (
    <div style={{ ...pageStyle, marginBottom: 12 }}>
      <label style={labelStyle} htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        style={controlStyle}
        value={chosen}
        disabled={disabled === true}
        onChange={(event) => {
          // The own size names what the file already prints on: it is not a choice the export can be changed to.
          if (event.target.value === OWN_SIZE) return;
          onPaperSize(event.target.value as PaperSize);
        }}
      >
        {own === null ? null : (
          <option value={OWN_SIZE}>
            {t('export_panel.own_paper', { width: String(own.widthMm), height: String(own.heightMm) })}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
};

/**
 * The layout the file prints with when nobody has confirmed it: one sentence naming the layout and its revision, and
 * one quiet button that unfolds the settings it came with. Folded at first, so no internal setting name is in sight
 * until the advocate asks for it.
 */
export const ExportLayoutNote: FC<{
  unconfirmed: readonly string[];
  templateName: string;
  templateRevision: number;
}> = ({ unconfirmed, templateName, templateRevision }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <>
      <p style={lineStyle}>
        {t('export_panel.unconfirmed_sentence', {
          template_name: templateName,
          template_revision: String(templateRevision),
        })}
      </p>
      <button
        type="button"
        className="btn-quiet"
        style={buttonStyle}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => { setOpen(!open); }}
      >
        {open
          ? t('export_panel.hide_layout_settings')
          : t('export_panel.show_layout_settings', { count: String(unconfirmed.length) })}
      </button>
      {open ? (
        <ul id={listId} style={{ ...listStyle, marginTop: 4 }} aria-label={t('export_panel.unconfirmed_label')}>
          {unconfirmed.map((path) => (
            <li style={pathStyle} key={path}>
              {path}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
};

/**
 * The one next step of the panel, and the reason it is off in a line directly under it that the button points at, so a
 * reader who lands on the button hears why it cannot be pressed yet.
 */
export const DownloadAction: FC<{ canExport: boolean; busy: boolean; onExport(): void }> = ({ canExport, busy, onExport }) => {
  const t = useT();
  const reasonId = useId();
  const reason = busy
    ? t('export_panel.download_off_busy')
    : canExport ? null : t('export_panel.download_off_blocked');
  return (
    <>
      <button
        type="button"
        className="btn-primary"
        style={buttonStyle}
        disabled={!canExport || busy}
        aria-busy={busy ? true : undefined}
        aria-describedby={reason === null ? undefined : reasonId}
        onClick={onExport}
      >
        {t('export_panel.download_button')}
      </button>
      {reason === null ? null : <p id={reasonId} style={{ ...lineStyle, marginTop: 6 }}>{reason}</p>}
    </>
  );
};
