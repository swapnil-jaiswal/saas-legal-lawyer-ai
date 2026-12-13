// Piece S3B-5 (web panel): "one PDF for e-filing" on the Export tab. Closed by default, so no saved screenshot and no
// existing browser test moves. Every word comes through the `t` prop (catalogue area pdf_join, one file per language,
// owner: this piece); a label, a description and a page are the advocate's own data and are never translated.
// The decisions it follows are written in @arzi/core/pdfJoinFormat.ts. The files stay in this component's memory: a
// chosen file is read once, the name is kept only for the read and the join, and nothing is stored, uploaded or logged.
//
// The work is split where the contract puts it: the order, the page each part starts on and the settings are the pure
// @arzi/core functions, the checks are @arzi/core/pdfJoinChecks, and reading and joining are props with a real default,
// so this file draws and decides nothing about a PDF itself.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, DragEvent, FC } from 'react';
import type { Annexure } from '@arzi/core/matter';
import type {
  DeviceClass, FilingRowInput, FilingSettings, JoinPart, NumberPlace, SourceFacts,
} from '@arzi/core/pdfJoinFormat';
import { FILING_LIMITS, MAIN_PART_KEY, NUMBER_PLACES } from '@arzi/core/pdfJoinFormat';
import { defaultFilingSettings, moveFilingPart, parseFilingSettings, planFiling } from '@arzi/core/pdfJoinPlan';
import { checkFiling, safeTotalMb } from '@arzi/core/pdfJoinChecks';
import type { PdfJoinPanelProps } from '../../contractS3B';
import { readSource } from '../../export/pdfRead';
import { joinPdfs } from '../../export/pdfJoin';

/** The kinds a part may be. Anything else is named as not accepted, never guessed at. */
const ACCEPT = 'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png';

const isAccepted = (file: File): boolean =>
  ['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)
  || /\.(pdf|jpe?g|png)$/i.test(file.name);

/**
 * The five places, in words that already exist in the page settings area. No place word is written in this file.
 * The panel takes `t` as a prop, so the wiring piece resolves these keys from the merged catalogue.
 */
const PLACE_WORDS: Readonly<Record<NumberPlace, string>> = {
  bottom_centre: 'pages_form.place_footer_center',
  bottom_right: 'pages_form.place_footer_right',
  bottom_left: 'pages_form.place_footer_left',
  top_centre: 'pages_form.place_header_center',
  top_right: 'pages_form.place_header_right',
};

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };

const panelStyle: CSSProperties = {
  ...pageStyle,
  marginTop: 20,
  padding: 12,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
  overflowWrap: 'anywhere',
};

const sectionStyle: CSSProperties = { ...pageStyle, marginTop: 16 };

const headingStyle: CSSProperties = { fontSize: 16, margin: '0 0 6px' };

const rowHeadingStyle: CSSProperties = { fontSize: 15, margin: '0 0 6px', overflowWrap: 'anywhere' };

const lineStyle: CSSProperties = { margin: '0 0 6px', fontSize: 13, overflowWrap: 'anywhere' };

const fieldStyle: CSSProperties = { ...pageStyle, marginBottom: 10 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4, overflowWrap: 'anywhere' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  maxWidth: 320,
  minWidth: 0,
  minHeight: 44,
  padding: '8px 10px',
  fontSize: 16,
  background: '#fff',
};

const rowStyle: CSSProperties = {
  ...pageStyle,
  listStyle: 'none',
  marginTop: 10,
  padding: 10,
  border: '1px solid #e0e0e0',
  borderRadius: 8,
  background: '#fafafa',
};

const listStyle: CSSProperties = { ...pageStyle, listStyle: 'none', margin: 0, padding: 0 };

const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minHeight: 44,
  padding: '8px 12px',
  fontSize: 15,
  cursor: 'pointer',
};

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 };

const checkLineStyle: CSSProperties = { ...pageStyle, marginBottom: 8 };

const statusStyle = (status: 'pass' | 'warn' | 'block'): CSSProperties => ({
  fontWeight: 600,
  color: status === 'block' ? '#8a1c1c' : status === 'warn' ? '#7a4b00' : '#1c5c2a',
});

const inlineBox: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 };

/** The device in use, when the wiring does not name one: a narrow window is the phone budget. */
const deviceFromWindow = (): DeviceClass =>
  (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth <= 480 ? 'phone' : 'laptop');

/** Id-safe part key for an element id. A key is an annexure id, which is data. */
const elementKey = (key: string): string => key.replace(/[^A-Za-z0-9_-]/g, '_');

/** The number a box may hold, read as written. null when the box holds no number at all. */
const numberIn = (text: string): number | null => {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
};

const inside = (value: number, limits: { min: number; max: number }): number =>
  Math.min(limits.max, Math.max(limits.min, value));

interface NumberBoxProps {
  id: string;
  words: string;
  /** The value in force, or null for an empty box. */
  value: number | null;
  limits: { min: number; max: number };
  /** True when an empty box has a meaning (no size limit), false when it must change nothing. */
  emptyMeans: 'none' | 'nothing';
  onValue(next: number | null): void;
}

/**
 * A number box that also reports the empty box. The text is held here rather than in the caller, so an empty box is a
 * change of its own and never a value the caller has to guess at. A number over the range is drawn as the number that
 * is in force, so the box never shows a number the filing does not have.
 */
const NumberBox = ({ id, words, value, limits, emptyMeans, onValue }: NumberBoxProps) => {
  const [text, setText] = useState(value === null ? '' : String(value));
  return (
    <div style={fieldStyle}>
      <label style={labelStyle} htmlFor={id}>{words}</label>
      <input
        id={id}
        style={controlStyle}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const typed = event.target.value;
          setText(typed);
          if (typed.trim() === '') {
            if (emptyMeans === 'none') onValue(null);
            return;
          }
          const written = numberIn(typed);
          // A box with no number in it changes nothing: what is in force stays in force.
          if (written === null) return;
          const kept = inside(written, limits);
          if (kept !== written) setText(String(kept));
          onValue(kept);
        }}
      />
    </div>
  );
};

/**
 * What the panel renders, in this order, when it is open:
 *
 * 1. The intro line (pdf_join.intro) and the line that the files are not saved with the draft (pdf_join.files_lost).
 * 2. A file box for the finished Word file, labelled pdf_join.main_file.
 * 3. The order list (pdf_join.order): the main part first and not moveable, then one row per annexure of the draft in
 *    the filing order. Each annexure row holds its label (data), its own file box labelled with pdf_join.annexure_file
 *    and the label, and the buttons pdf_join.move_up and pdf_join.move_down, disabled where they would do nothing.
 *    Every row is draggable and takes a drop from another row; drag and the buttons both call moveFilingPart, so they
 *    can never disagree. A row whose annexure has no file says so (pdf_join.missing).
 *    Each row's own name is a level-3 heading (the paper's draft title, an annexure's label), so a list of rows reads
 *    aloud as a list of parts and never as one run of text.
 * 4. The settings (pdf_join.settings): pdf_join.one_file, pdf_join.bookmarks, pdf_join.page_numbers,
 *    pdf_join.number_place (five places), pdf_join.number_start, pdf_join.label_annexures, pdf_join.check_paper,
 *    pdf_join.size_limit (empty means none, and pdf_join.size_limit_none is shown then).
 * 5. The checks (pdf_join.checks) from checkFiling: one line per check with its status word
 *    (pdf_join.status.pass / warn / block), its words (pdf_join.check.<id>) and its pages (pdf_join.pages).
 * 6. pdf_join.read_before, said plainly in both languages, and pdf_join.download, disabled while a check blocks,
 *    while a read is running or while every file is not chosen. On click: plan, join, then save each output once. A
 *    failing read or join shows pdf_join.error.
 *
 * The whole panel is a region named by pdf_join.open, whose button carries aria-expanded. Nothing is read and no
 * pdf-lib or pdfjs code is loaded while the panel is closed or before a file is chosen.
 */
export const PdfJoinPanel: FC<PdfJoinPanelProps> = ({
  t,
  annexures,
  settings,
  onChange,
  draftTitle,
  save,
  read = readSource,
  join = joinPdfs,
  device,
}) => {
  const id = useId();
  const bodyId = `${id}-body`;
  // The files stay here, in this component's memory, and go with it. The bytes are kept beside the facts so the join
  // reads nothing a second time.
  const bytesOf = useRef<Record<string, Uint8Array>>({});
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<Readonly<Record<string, true>>>({});
  const [facts, setFacts] = useState<Readonly<Record<string, SourceFacts>>>({});
  const [reading, setReading] = useState(0);
  const [rejected, setRejected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  // A stored record is data: the panel keeps only the values the contract allows and starts at the defaults otherwise.
  const current: FilingSettings = useMemo(
    () => parseFilingSettings(settings ?? defaultFilingSettings()).settings,
    [settings],
  );

  const deviceInUse: DeviceClass = device ?? deviceFromWindow();

  // The annexures in the filing order: the stored order first, then any annexure it does not name yet, in list order.
  const ordered: readonly Annexure[] = useMemo(() => {
    const byId = new Map(annexures.map((annexure) => [annexure.id, annexure]));
    const named = Array.from(new Set(current.order)).filter((key) => byId.has(key));
    const namedSet = new Set(named);
    const rest = annexures.filter((annexure) => !namedSet.has(annexure.id)).map((annexure) => annexure.id);
    return [...named, ...rest].map((key) => byId.get(key)!);
  }, [annexures, current.order]);

  // Only a part whose file has been read can be planned, so a part with no file is named by the plan as missing.
  const rowInputs: readonly FilingRowInput[] = useMemo(() => {
    const rows: FilingRowInput[] = [];
    const mainFacts = facts[MAIN_PART_KEY];
    if (mainFacts !== undefined) {
      rows.push({
        key: MAIN_PART_KEY, kind: 'main', label: null, title: draftTitle, annexureId: null,
        pages: mainFacts.pages, bytes: mainFacts.bytes,
      });
    }
    for (const annexure of ordered) {
      const fileFacts = facts[annexure.id];
      if (fileFacts === undefined) continue;
      rows.push({
        key: annexure.id, kind: 'annexure', label: annexure.label, title: annexure.description,
        annexureId: annexure.id, pages: fileFacts.pages, bytes: fileFacts.bytes,
      });
    }
    return rows;
  }, [facts, ordered, draftTitle]);

  const plan = useMemo(() => planFiling(rowInputs, annexures, current), [rowInputs, annexures, current]);

  const report = useMemo(
    () => checkFiling(plan, plan.rows.map((row) => facts[row.key]).filter((one): one is SourceFacts => one !== undefined),
      deviceInUse),
    [plan, facts, deviceInUse],
  );

  const everyPartChosen = plan.rows.length === ordered.length + 1
    && plan.missing.length === 0
    && plan.unmatched.length === 0;
  // Over a limit of this version the join refuses, so the button is off and the reason is on the screen beside it:
  // a press that could only end in the generic error is never offered.
  const overParts = annexures.length + 1 > FILING_LIMITS.parts.max;
  const overPages = plan.totalPages > FILING_LIMITS.pages.max;
  const canMake = !report.blocked && !overParts && !overPages && !busy && reading === 0 && everyPartChosen;

  // A part whose file could not be opened at all (a password, a torn file, a picture renamed .pdf) has no page in the
  // plan, so the checks name the block but not the part. Its own words are printed here with the reason, so the
  // advocate knows which file to change.
  const unreadable: readonly { key: string; name: string; why: 'encrypted' | 'damaged' }[] = plan.rows.flatMap((row) => {
    const fact = facts[row.key];
    // Only a part with no page at all: one whose pages were read is named page by page by the checks themselves, and
    // "could not be opened" would not be true of it.
    if (fact === undefined || (Number.isFinite(fact.pages) && fact.pages > 0)) return [];
    const why = fact.encrypted === true ? 'encrypted' as const : fact.damaged === true ? 'damaged' as const : null;
    if (why === null) return [];
    const label = (row.label ?? '').trim();
    const own = (row.title ?? '').trim();
    const name = row.kind === 'main' ? draftTitle : (label !== '' && own !== '' ? `${label} ${own}` : label || own);
    return [{ key: row.key, name, why }];
  });

  // One rule for every settings change: the whole record leaves, never a part of it.
  const send = (change: Partial<FilingSettings>) => onChange({ ...current, ...change });

  // The newest choice for each place, counted. A read that started before a newer choice of the same place, before
  // the file was removed, or before the place left the filing writes nothing when it finishes: the bytes and the facts
  // of the place always belong to the file chosen last, so a slow read of an old file can never be filed under it.
  const choiceOf = useRef<Record<string, number>>({});
  const newestChoice = (key: string): number => {
    const next = (choiceOf.current[key] ?? 0) + 1;
    choiceOf.current[key] = next;
    return next;
  };
  const stillChosen = (key: string, mine: number): boolean => choiceOf.current[key] === mine;

  // A place whose annexure has left the draft keeps no file and no facts, and a read still running for it writes
  // nothing: an annexure that is added again starts with an empty box, never with the file of the annexure it was
  // before. The main part is never dropped, and neither is a place whose annexure is still in the draft.
  const annexureKeys = annexures.map((annexure) => annexure.id).join('\u0000');
  useEffect(() => {
    const live = new Set(annexures.map((annexure) => annexure.id));
    const gone = Object.keys(choiceOf.current).filter((key) => key !== MAIN_PART_KEY && !live.has(key));
    const heldFiles = Object.keys(bytesOf.current).filter((key) => key !== MAIN_PART_KEY && !live.has(key));
    const heldFacts = Object.keys(facts).filter((key) => key !== MAIN_PART_KEY && !live.has(key));
    if (gone.length === 0 && heldFiles.length === 0 && heldFacts.length === 0) return;
    for (const key of new Set([...gone, ...heldFiles, ...heldFacts])) {
      newestChoice(key);
      delete bytesOf.current[key];
    }
    setChosen((held) => {
      const next = { ...held };
      for (const key of heldFacts) delete next[key];
      return next;
    });
    setFacts((held) => {
      const next = { ...held };
      for (const key of heldFacts) delete next[key];
      return next;
    });
    // The list of annexures is the only thing this follows: a change of one annexure's own words is not a change here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annexureKeys]);

  // One file per part. The name is used for the read and for nothing else: it is never drawn.
  const choose = async (key: string, list: FileList | null) => {
    const picked = list !== null && list.length > 0 ? list[0] : undefined;
    // Every choice of a place, a removal included, is the newest one from here on.
    const mine = newestChoice(key);
    if (picked === undefined) {
      delete bytesOf.current[key];
      setChosen((held) => {
        const next = { ...held };
        delete next[key];
        return next;
      });
      setFacts((held) => {
        const next = { ...held };
        delete next[key];
        return next;
      });
      return;
    }
    if (!isAccepted(picked)) {
      setRejected(true);
      return;
    }
    setRejected(false);
    setError(false);
    setSaved(null);
    delete bytesOf.current[key];
    setChosen((held) => ({ ...held, [key]: true }));
    setFacts((held) => {
      const next = { ...held };
      delete next[key];
      return next;
    });
    setReading((count) => count + 1);
    try {
      const bytes = new Uint8Array(await picked.arrayBuffer());
      const readFacts = await read(key, picked.name, picked.type, bytes);
      // A newer choice of this place was made while the file was read: this answer is about a file the advocate has
      // already replaced, so neither its bytes nor its facts are kept.
      if (!stillChosen(key, mine)) return;
      bytesOf.current[key] = bytes;
      setFacts((held) => ({ ...held, [key]: readFacts }));
    } catch {
      // A file that cannot be read leaves nothing behind: no bytes, no facts and no place in the join.
      if (!stillChosen(key, mine)) return;
      delete bytesOf.current[key];
      setChosen((held) => {
        const next = { ...held };
        delete next[key];
        return next;
      });
      setFacts((held) => {
        const next = { ...held };
        delete next[key];
        return next;
      });
      setError(true);
    } finally {
      // The place is no longer being read, whichever choice of it is in force now.
      setReading((count) => count - 1);
    }
  };

  /** Both the buttons and the drag end here, so the two can never disagree. */
  const move = (from: number, to: number) => {
    const currentOrder = ordered.map((annexure) => annexure.id);
    onChange(moveFilingPart(current, currentOrder, from, to));
  };

  const draggingKey = (event: DragEvent<HTMLElement>): string | null => {
    try {
      const held = event.dataTransfer.getData('text/plain');
      return held === '' ? null : held;
    } catch {
      return null;
    }
  };

  const make = async () => {
    setBusy(true);
    setError(false);
    setSaved(null);
    try {
      const parts: readonly JoinPart[] = plan.rows.map((row) => ({
        key: row.key, kind: row.kind, label: row.label, title: row.title, pages: row.pages,
        bytes: bytesOf.current[row.key] ?? new Uint8Array(),
      }));
      const outputs = await join({ parts, settings: current, mainTitle: draftTitle });
      for (const output of outputs) save(output.fileName, output.bytes);
      setSaved(outputs.length);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const fileId = (key: string) => `${id}-file-${elementKey(key)}`;

  const fileBox = (key: string, words: string) => (
    <div style={fieldStyle}>
      <label style={labelStyle} htmlFor={fileId(key)}>{words}</label>
      <input
        id={fileId(key)}
        style={controlStyle}
        type="file"
        accept={ACCEPT}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          void choose(key, event.target.files);
        }}
      />
      {facts[key] === undefined && chosen[key] === true ? <p style={lineStyle}>{t('pdf_join.busy')}</p> : null}
    </div>
  );

  const checkBox = (key: string, words: string, checked: boolean, change: (next: boolean) => void) => (
    <div style={inlineBox}>
      <input
        id={`${id}-${key}`}
        type="checkbox"
        checked={checked}
        onChange={(event: ChangeEvent<HTMLInputElement>) => change(event.target.checked)}
      />
      <label style={{ ...labelStyle, marginBottom: 0 }} htmlFor={`${id}-${key}`}>{words}</label>
    </div>
  );

  return (
    <section style={pageStyle} aria-label={t('pdf_join.open')}>
      <button
        type="button"
        style={buttonStyle}
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((was) => !was)}
      >
        {t('pdf_join.open')}
      </button>

      <div id={bodyId} hidden={!open} style={panelStyle}>
        {open ? (
          <>
            <p style={lineStyle}>{t('pdf_join.intro')}</p>
            <p style={lineStyle}>{t('pdf_join.files_lost')}</p>
            {rejected ? <p style={lineStyle} role="alert">{t('pdf_join.not_accepted')}</p> : null}

            <div style={sectionStyle}>
              <h2 style={headingStyle}>{t('pdf_join.order')}</h2>
              <p style={lineStyle}>{t('pdf_join.order_note')}</p>
              <ul style={listStyle}>
                <li style={rowStyle} key="main">
                  <h3 style={rowHeadingStyle}>{draftTitle}</h3>
                  {fileBox(MAIN_PART_KEY, t('pdf_join.main_file'))}
                </li>
                {ordered.map((annexure, at) => (
                  <li
                    key={annexure.id}
                    style={rowStyle}
                    draggable
                    onDragStart={(event: DragEvent<HTMLElement>) => {
                      setDragging(annexure.id);
                      event.dataTransfer.setData('text/plain', annexure.id);
                      event.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => setDragging(null)}
                    onDragOver={(event: DragEvent<HTMLElement>) => {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                    }}
                    onDrop={(event: DragEvent<HTMLElement>) => {
                      event.preventDefault();
                      const from = dragging ?? draggingKey(event);
                      setDragging(null);
                      if (from === null) return;
                      const fromAt = ordered.findIndex((one) => one.id === from);
                      const toAt = ordered.findIndex((one) => one.id === annexure.id);
                      if (fromAt < 0 || toAt < 0 || fromAt === toAt) return;
                      move(fromAt, toAt);
                    }}
                  >
                    <h3 style={rowHeadingStyle}>{annexure.label}</h3>
                    {annexure.description === '' ? null : <p style={lineStyle}>{annexure.description}</p>}
                    {fileBox(annexure.id, t('pdf_join.annexure_file', { label: annexure.label }))}
                    {facts[annexure.id] === undefined
                      ? <p style={lineStyle}>{t('pdf_join.missing', { label: annexure.label })}</p>
                      : null}
                    <div style={buttonRowStyle}>
                      <button
                        type="button"
                        style={buttonStyle}
                        disabled={at === 0}
                        onClick={() => move(at, at - 1)}
                      >
                        {t('pdf_join.move_up')}
                      </button>
                      <button
                        type="button"
                        style={buttonStyle}
                        disabled={at === ordered.length - 1}
                        onClick={() => move(at, at + 1)}
                      >
                        {t('pdf_join.move_down')}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div style={sectionStyle}>
              <h2 style={headingStyle}>{t('pdf_join.settings')}</h2>
              {checkBox('one-file', t('pdf_join.one_file'), current.oneFile, (next) => send({ oneFile: next }))}
              {checkBox('bookmarks', t('pdf_join.bookmarks'), current.bookmarks, (next) => send({ bookmarks: next }))}
              {checkBox('page-numbers', t('pdf_join.page_numbers'), current.pageNumbers,
                (next) => send({ pageNumbers: next }))}

              {current.pageNumbers ? (
                <>
                  <div style={fieldStyle}>
                    <label style={labelStyle} htmlFor={`${id}-number-place`}>{t('pdf_join.number_place')}</label>
                    <select
                      id={`${id}-number-place`}
                      style={controlStyle}
                      value={current.numberPlace}
                      onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                        send({ numberPlace: event.target.value as NumberPlace })}
                    >
                      {NUMBER_PLACES.map((place) => (
                        <option key={place} value={place}>{t(PLACE_WORDS[place])}</option>
                      ))}
                    </select>
                  </div>

                  <NumberBox
                    id={`${id}-number-start`}
                    words={t('pdf_join.number_start')}
                    value={current.numberStart}
                    limits={FILING_LIMITS.numberStart}
                    emptyMeans="nothing"
                    onValue={(next) => {
                      // An empty box changes nothing: the number in force stays.
                      if (next !== null) send({ numberStart: next });
                    }}
                  />
                </>
              ) : null}

              {checkBox('label-annexures', t('pdf_join.label_annexures'), current.labelAnnexures,
                (next) => send({ labelAnnexures: next }))}
              {checkBox('check-paper', t('pdf_join.check_paper'), current.checkPaper,
                (next) => send({ checkPaper: next }))}

              <NumberBox
                id={`${id}-size-limit`}
                words={t('pdf_join.size_limit')}
                value={current.sizeLimitMb}
                limits={FILING_LIMITS.sizeLimitMb}
                emptyMeans="none"
                onValue={(next) => send({ sizeLimitMb: next })}
              />
              {current.sizeLimitMb === null ? <p style={lineStyle}>{t('pdf_join.size_limit_none')}</p> : null}
            </div>

            <div style={sectionStyle}>
              <h2 style={headingStyle}>{t('pdf_join.checks')}</h2>
              <p style={lineStyle}>{t('pdf_join.device', { mb: safeTotalMb(deviceInUse) })}</p>
              {overParts ? (
                <p style={lineStyle}>
                  {t('pdf_join.limits_parts', { count: annexures.length + 1, most: FILING_LIMITS.parts.max })}
                </p>
              ) : null}
              {overPages ? (
                <p style={lineStyle}>
                  {t('pdf_join.limits_pages', { count: plan.totalPages, most: FILING_LIMITS.pages.max })}
                </p>
              ) : null}
              {report.items.map((item) => (
                <div style={checkLineStyle} key={item.id}>
                  <span style={statusStyle(item.status)}>{t(`pdf_join.status.${item.status}`)}</span>
                  {' '}
                  <span>{t(`pdf_join.check.${item.id}`)}</span>
                  {item.pages.length === 0 ? null : (
                    <>
                      {' '}
                      <span>{t('pdf_join.pages', { pages: item.pages.join(', ') })}</span>
                    </>
                  )}
                </div>
              ))}
            </div>

            <div style={sectionStyle}>
              {unreadable.map((part) => (
                <p style={lineStyle} role="alert" key={part.key}>
                  {t('pdf_join.cannot_open', { file: part.name, why: t(`pdf_join.cannot_open.${part.why}`) })}
                </p>
              ))}
              <p style={lineStyle}>{t('pdf_join.read_before')}</p>
              <button type="button" style={buttonStyle} disabled={!canMake} onClick={() => { void make(); }}>
                {t('pdf_join.download')}
              </button>
              {report.blocked ? <p style={lineStyle}>{t('pdf_join.blocked')}</p> : null}
              {overParts || overPages ? <p style={lineStyle}>{t('pdf_join.over_limits')}</p> : null}
              {busy ? <p style={lineStyle} role="status">{t('pdf_join.busy')}</p> : null}
              {error ? <p style={lineStyle} role="alert">{t('pdf_join.error')}</p> : null}
              {saved === null ? null : <p style={lineStyle}>{t('pdf_join.saved', { count: saved })}</p>}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
};
