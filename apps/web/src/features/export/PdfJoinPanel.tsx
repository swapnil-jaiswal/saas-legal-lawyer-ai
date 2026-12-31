// Piece S3B-5 (web panel): "one PDF for e-filing" on the Export tab. Closed by default, so no saved screenshot and no
// existing browser test moves. Every word comes through the `t` prop (catalogue area pdf_join, one file per language,
// owner: this piece); a label, a description and a page are the advocate's own data and are never translated.
// The decisions it follows are written in @arzi/core/pdfJoinFormat.ts. The files stay in this component's memory: a
// chosen file is read once, the name is kept only for the read and the join, and nothing is stored, uploaded or logged.
//
// The work is split where the contract puts it: the order, the page each part starts on and the settings are the pure
// @arzi/core functions, the checks are @arzi/core/pdfJoinChecks, and reading and joining are props with a real default,
// so this file draws and decides nothing about a PDF itself.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, DragEvent, FC } from 'react';
import type { Annexure } from '@arzi/core/matter';
import type {
  DeviceClass, FilingRowInput, FilingSettings, JoinPart, NumberPlace, PlanRow, SourceFacts,
} from '@arzi/core/pdfJoinFormat';
import { FILING_LIMITS, MAIN_PART_KEY, NUMBER_PLACES, PRINCIPAL_PAPER_PREFIX } from '@arzi/core/pdfJoinFormat';
import { applicationOfPlanRow, defaultFilingSettings, moveFilingPart, parseFilingSettings, planFiling } from '@arzi/core/pdfJoinPlan';
import { impugnedAnnexuresOf, orderedAnnexures, requiresImpugnedAnnexure } from '@arzi/core/indexPlan';
import { checkFiling, finishedOverLimit, impugnedElsewhereOf, overDeviceMemory, safeTotalMb } from '@arzi/core/pdfJoinChecks';
import type { PdfJoinPanelProps } from '../../contractS3B';
import { readSource } from '../../export/pdfRead';
import { joinPdfs } from '../../export/pdfJoin';
import { Icon } from '../../ui/Icon';
import { FileButton } from '../../ui/FileButton';
import {
  applicationIdsFor, defaultApplicationFor, effectiveApplication, mainPartIsPetition, storedApplicationFor, withAnnexureApplication,
} from '@arzi/core/filingApplications';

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
  padding: 16,
  overflowWrap: 'anywhere',
};

const sectionStyle: CSSProperties = { ...pageStyle, marginTop: 16 };

const headingStyle: CSSProperties = { fontSize: '1.125rem', margin: '0 0 6px' };

const rowHeadingStyle: CSSProperties = { fontSize: '0.9375rem', margin: '0 0 6px', overflowWrap: 'anywhere' };

const lineStyle: CSSProperties = { margin: '0 0 6px', fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' };

const fieldStyle: CSSProperties = { ...pageStyle, marginBottom: 10 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', marginBottom: 4, overflowWrap: 'anywhere' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  maxWidth: 320,
  minWidth: 0,
  minHeight: 44,
  padding: '8px 10px',
  fontSize: '1rem',
};

const rowStyle: CSSProperties = {
  ...pageStyle,
  listStyle: 'none',
  marginTop: 10,
  padding: 10,
  border: '1px solid var(--line)',
  borderRadius: 'var(--radius)',
  background: 'var(--neutral-bg)',
};

const listStyle: CSSProperties = { ...pageStyle, listStyle: 'none', margin: 0, padding: 0 };

const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minHeight: 44,
  padding: '8px 12px',
  fontSize: '0.9375rem',
  cursor: 'pointer',
};

// The open control sits with the PDF and page settings links: a text link, 44 px tall, focus ring kept (Astra 6).
const linkStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-block',
  maxWidth: '100%',
  minHeight: 44,
  padding: '8px 0',
  fontSize: '0.9375rem',
  color: 'var(--accent)',
  background: 'transparent',
  border: 0,
  textDecoration: 'underline',
  textUnderlineOffset: '0.15em',
  textAlign: 'start',
  overflowWrap: 'anywhere',
  cursor: 'pointer',
};

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 };

const checkLineStyle: CSSProperties = { ...pageStyle, marginBottom: 8 };

const statusStyle = (status: 'pass' | 'warn' | 'block'): CSSProperties => ({
  fontWeight: 600,
  color: status === 'block' ? 'var(--danger)' : status === 'warn' ? 'var(--warn)' : 'var(--ok)',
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
  /** True while the file is being made: the settings stay as they are. */
  disabled?: boolean;
  onValue(next: number | null): void;
}

/**
 * A number box that also reports the empty box. The text is held here rather than in the caller, so an empty box is a
 * change of its own and never a value the caller has to guess at. A number over the range is drawn as the number that
 * is in force, so the box never shows a number the filing does not have.
 */
const NumberBox = ({ id, words, value, limits, emptyMeans, disabled, onValue }: NumberBoxProps) => {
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
        disabled={disabled === true}
        // A box left holding no whole value shows the one in force again, so it never shows a number the filing
        // does not have.
        onBlur={() => { setText(value === null ? '' : String(value)); }}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          if (disabled === true) return;
          // A Hindi keyboard types Devanagari digits: they are the same number.
          const typed = event.target.value.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
          setText(typed);
          if (typed.trim() === '') {
            if (emptyMeans === 'none') onValue(null);
            return;
          }
          const written = numberIn(typed);
          // A box with no number in it changes nothing: what is in force stays in force.
          if (written === null) return;
          // Every number this panel holds is a whole one (a page number, or a limit in whole MB): a fraction is cut
          // to its whole part, so the box never shows a number the filing cannot keep.
          const kept = inside(Math.trunc(written), limits);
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
/** An annexure's own name on the screen: its label and description, as the warnings name it. */
const annexureNameOf = (annexure: Annexure): string => {
  const label = (annexure.label ?? '').trim();
  const own = (annexure.description ?? '').trim();
  return label !== '' && own !== '' ? `${label} ${own}` : label || own;
};

/** An application's name on the screen: its own words, else the document type's title. */
const applicationTitleOf = (t: PdfJoinPanelProps['t'], id: string): string => {
  const own = `pdf_join.application.${id}`;
  const text = t(own);
  return text === own ? t(`doctype.title.${id}`) : text;
};

/** The main part's name on the screen: Main petition, or the draft's own paper where that is no petition (a notice, an appeal). */
const mainPartTitleOf = (t: PdfJoinPanelProps['t'], docType: string | undefined): string =>
  docType === undefined || mainPartIsPetition(docType) ? t('pdf_join.main_petition') : applicationTitleOf(t, docType);

interface Refusal {
  refused: string;
  kept: string;
  why: 'type' | 'memory';
}

/** One read of one chosen file, so a newer choice can cancel it or wait for it to settle. */
interface ActiveRead {
  id: number;
  key: string;
  size: number;
  controller: AbortController;
  /** True once the bytes of the file are being asked for: only then does the read hold memory. */
  started: boolean;
  done: boolean;
  settled: Promise<void>;
  resolveSettled: () => void;
}

/** A reader that takes a signal as its fifth argument can end an old read when it is aborted. */
type ReaderWithSignal = (key: string, name: string, type: string, bytes: Uint8Array,
  signal?: AbortSignal) => Promise<SourceFacts>;

/** Extra props for the application select: the draft's type and the way an annexure change reaches the matter. */
export interface PdfJoinPanelApplicationProps extends PdfJoinPanelProps {
  /** The draft's document type; absent reads as the main petition. */
  docType?: string;
  /** The export document chosen in the draft, so a petition's stay document reads as a stay draft here. */
  document?: string;
  /** Writes the annexures with their chosen application; optional where the caller keeps them read-only. */
  onAnnexureChange?(annexures: Annexure[]): void;
}

export const PdfJoinPanel: FC<PdfJoinPanelApplicationProps> = ({
  t,
  annexures,
  settings,
  onChange,
  draftTitle,
  save,
  read = readSource,
  join = joinPdfs,
  device,
  docType,
  document,
  onAnnexureChange,
}) => {
  const id = useId();
  const bodyId = `${id}-body`;
  // The files stay here, in this component's memory, and go with it. The bytes are kept beside the facts so the join
  // reads nothing a second time. The File sizes are kept for every chosen place, read or still being read, so the
  // device budget can be checked before a byte is read, and the name of the current file is kept for a refusal.
  const bytesOf = useRef<Record<string, Uint8Array>>({});
  const sizesOf = useRef<Record<string, number>>({});
  const namesOf = useRef<Record<string, string>>({});
  // Reads still running after a newer choice replaced them, and the reads of the current choice, by place.
  const activeOf = useRef<Record<string, ActiveRead>>({});
  const drainingOf = useRef<Map<number, { key: string; size: number; settled: Promise<void> }>>(new Map());
  const liveIds = useRef<Set<number>>(new Set());
  const nextReadId = useRef(1);
  const pendingOf = useRef<Record<string, number>>({});
  // A changed choice while the file is being made changes this count, so an old result is never saved under new words.
  const filesRev = useRef(0);
  const making = useRef(false);
  const latestSignature = useRef('');
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<Readonly<Record<string, true>>>({});
  const [waiting, setWaiting] = useState<Readonly<Record<string, number>>>({});
  const [facts, setFacts] = useState<Readonly<Record<string, SourceFacts>>>({});
  const [reading, setReading] = useState(0);
  const [rejected, setRejected] = useState(false);
  const [refused, setRefused] = useState<Readonly<Record<string, Refusal>>>({});
  const [deviceRefused, setDeviceRefused] = useState(false);
  const [madeOver, setMadeOver] = useState<readonly { part: string; over: number; limit: number }[]>([]);
  const [leftOffMarks, setLeftOffMarks] = useState<readonly { file: string | null; pages: readonly number[] }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  const [changedWhileMaking, setChangedWhileMaking] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);

  // A stored record is data: the panel keeps only the values the contract allows and starts at the defaults otherwise.
  const current: FilingSettings = useMemo(
    () => parseFilingSettings(settings ?? defaultFilingSettings()).settings,
    [settings],
  );

  const effectiveDocType = docType === 'petition' && document === 'stay' ? 'stay' : docType;
  const mainIsPetition = docType === undefined || mainPartIsPetition(docType);
  // The main part follows the export document: the stay document is the stay application's own document.
  const mainApplicationIds = useMemo(() => applicationIdsFor(effectiveDocType), [effectiveDocType]);
  const defaultMainApplication = defaultApplicationFor(effectiveDocType);
  const mainApplication = effectiveApplication(current.mainApplication, effectiveDocType);
  // An annexure belongs to the draft's shared default (the main petition unless the draft is an application
  // draft), whichever export document is selected; AnnexureList reads the same function with the same draft type.
  const annexureApplicationIds = useMemo(() => applicationIdsFor(docType), [docType]);
  const annexureDefaultApplication = defaultApplicationFor(docType);
  const applicationLabel = (id: string): string => (id === MAIN_PART_KEY
    ? mainPartTitleOf(t, docType) : applicationTitleOf(t, id));

  const deviceInUse: DeviceClass = device ?? deviceFromWindow();

  // The annexures in the filing order: the stored order first, then any annexure it does not name yet, in list order.
  // An appeal's ticked impugned order or decree comes first, from the same function the index reads (orderedAnnexures),
  // so the PDF and the index never disagree and no annexure is dropped. The stay paper lists none of them.
  const listDocument = document === 'stay' ? 'stay' : (docType ?? 'petition');
  const ordered: readonly Annexure[] = useMemo(
    () => orderedAnnexures(listDocument, annexures, current.order),
    [annexures, current.order, listDocument],
  );
  const askImpugned = document !== 'stay' && requiresImpugnedAnnexure(listDocument);
  const impugnedTicked = impugnedAnnexuresOf(listDocument, annexures).length > 0;

  const principalKey = (application: string): string => `${PRINCIPAL_PAPER_PREFIX}${application}`;

  // Each application with annexures filed with it has its own principal-paper slot, and a principal paper already
  // chosen keeps its slot even when no annexure names that application any more: an application with its own paper
  // but no annexures still gets its own packet. An annexure with no application of its own is filed with the main
  // petition (the select shows Main petition for it), so it never opens a slot.
  const paperApplications: readonly string[] = useMemo(() => {
    const named: string[] = [];
    const add = (application: string): void => {
      if (application === '' || application === MAIN_PART_KEY || application === mainApplication) return;
      if (!named.includes(application)) named.push(application);
    };
    for (const annexure of ordered) add(effectiveApplication(annexure.application, docType));
    for (const application of current.paperApplications ?? []) {
      if (mainApplicationIds.includes(application)) add(application);
    }
    for (const key of Object.keys(chosen)) {
      if (key.startsWith(PRINCIPAL_PAPER_PREFIX)) add(key.slice(PRINCIPAL_PAPER_PREFIX.length));
    }
    return named;
  }, [ordered, docType, mainApplication, chosen, current.paperApplications, mainApplicationIds]);
  const addedPaperApplications: readonly string[] = useMemo(() => {
    const held = current.paperApplications ?? [];
    return held.filter((application) => application !== MAIN_PART_KEY && application !== mainApplication
      && mainApplicationIds.includes(application));
  }, [current.paperApplications, mainApplication, mainApplicationIds]);
  const removablePaperApplications: readonly string[] = useMemo(
    () => paperApplications.filter((application) => addedPaperApplications.includes(application)
      && !ordered.some((annexure) => effectiveApplication(annexure.application, docType) === application)),
    [paperApplications, addedPaperApplications, ordered, docType],
  );
  // Removing an added paper, or a row going away while its Remove button held the focus, keeps the keyboard on the
  // next Remove button, else the previous one, else the Add an application paper list.
  const removeButtons = useRef(new Map<string, HTMLButtonElement>());
  const addPaperSelect = useRef<HTMLSelectElement | null>(null);
  const focusedRemove = useRef<string | null>(null);
  const previousRemovable = useRef<readonly string[]>([]);
  useLayoutEffect(() => {
    const previous = previousRemovable.current;
    previousRemovable.current = removablePaperApplications;
    const held = focusedRemove.current;
    if (held === null || removablePaperApplications.includes(held)) return;
    const active = globalThis.document.activeElement;
    if (active !== null && active !== globalThis.document.body && active.isConnected) return;
    focusedRemove.current = null;
    const at = previous.indexOf(held);
    const after = at < 0 ? [] : [...previous.slice(at + 1), ...previous.slice(0, at).reverse()];
    const next = after.find((application) => removablePaperApplications.includes(application));
    const target = next === undefined ? addPaperSelect.current : removeButtons.current.get(next);
    if (target !== null && target !== undefined) target.focus();
  }, [removablePaperApplications]);
  const availablePaperApplications: readonly string[] = mainApplicationIds.filter((application) =>
    application !== MAIN_PART_KEY && application !== mainApplication && !paperApplications.includes(application));

  // Only a part whose file has been read can be planned, so a part with no file is named by the plan as missing.
  const rowInputs: readonly FilingRowInput[] = useMemo(() => {
    const rows: FilingRowInput[] = [];
    const mainFacts = facts[MAIN_PART_KEY];
    if (mainFacts !== undefined) {
      rows.push({
        key: MAIN_PART_KEY, kind: 'main', label: null, title: draftTitle, annexureId: null,
        application: mainApplication, pages: mainFacts.pages, bytes: mainFacts.bytes,
      });
    }
    for (const application of paperApplications) {
      const paperFacts = facts[principalKey(application)];
      if (paperFacts === undefined) continue;
      rows.push({
        key: principalKey(application), kind: 'main', label: null, title: applicationTitleOf(t, application), annexureId: null,
        application, pages: paperFacts.pages, bytes: paperFacts.bytes,
      });
    }
    for (const annexure of ordered) {
      const fileFacts = facts[annexure.id];
      if (fileFacts === undefined) continue;
      rows.push({
        key: annexure.id, kind: 'annexure', label: annexure.label, title: annexure.description,
        // The select shows Main petition for an annexure with no application of its own; keeping it unnamed there lets
        // the plan file it in the main petition and list it as unassigned, exactly as the warning says.
        annexureId: annexure.id,
        application: storedApplicationFor(annexure.application, docType)
          ?? (effectiveApplication(annexure.application, docType) === MAIN_PART_KEY
            ? undefined : effectiveApplication(annexure.application, docType)),
        pages: fileFacts.pages, bytes: fileFacts.bytes,
      });
    }
    return rows;
  }, [facts, ordered, draftTitle, mainApplication, docType, paperApplications, t]);

  // The plan reads the order the panel shows, so the ticked paper is first in the file as well as on the screen.
  const planSettings = useMemo(() => ({ ...current, order: ordered.map((annexure) => annexure.id) }), [current, ordered]);
  const plan = useMemo(() => planFiling(rowInputs, annexures, planSettings, listDocument), [rowInputs, annexures, planSettings, listDocument]);

  const report = useMemo(
    () => checkFiling(plan, plan.rows.map((row) => facts[row.key]).filter((one): one is SourceFacts => one !== undefined),
      deviceInUse),
    [plan, facts, deviceInUse],
  );

  // One PDF per application: a packet with annexures and no principal paper would be a PDF of annexures alone.
  // Single-PDF mode has no such packet, so the panel names none and the check is not asked.
  const orphanAnnexures: readonly PlanRow[] = useMemo(() => {
    if (!current.onePerApplication) return [];
    const withMain = new Set<string>();
    for (const row of plan.rows) if (row.kind === 'main') withMain.add(applicationOfPlanRow(row));
    return plan.rows.filter((row) => row.kind === 'annexure' && !withMain.has(applicationOfPlanRow(row)));
  }, [plan, current.onePerApplication]);
  const orphanList = orphanAnnexures.map((row) => {
    const label = (row.label ?? '').trim();
    const own = (row.title ?? '').trim();
    return label !== '' && own !== '' ? `${label} ${own}` : label || own;
  }).filter((name) => name !== '').join(', ');

  const everyPartChosen = facts[MAIN_PART_KEY] !== undefined
    && ordered.every((annexure) => facts[annexure.id] !== undefined)
    && addedPaperApplications.every((application) => facts[principalKey(application)] !== undefined)
    && plan.missing.length === 0
    && plan.unmatched.length === 0;
  // Over a limit of this version the join refuses, so the button is off and the reason is on the screen beside it:
  // a press that could only end in the generic error is never offered. The paper, every annexure and every
  // application's principal-paper slot each count as a part.
  const partCount = annexures.length + 1 + paperApplications.length;
  const overParts = partCount > FILING_LIMITS.parts.max;
  const overPages = plan.totalPages > FILING_LIMITS.pages.max;
  // An appeal cannot be made without the impugned order or decree ticked, the same rule the Word index follows.
  const impugnedNeeded = askImpugned && !impugnedTicked;
  const impugnedPlacements = askImpugned ? impugnedAnnexuresOf(listDocument, annexures).map((annexure) => ({
    annexureId: annexure.id,
    name: annexureNameOf(annexure),
    application: effectiveApplication(annexure.application, docType),
  })) : [];
  // The same rule the pure check reads: only in one PDF per application mode, and only when the ticked order is
  // outside the appeal's own packet. A ticked order with no PDF chosen yet still counts, because the assignment is
  // already wrong for the appeal packet.
  const impugnedElsewhereList = impugnedElsewhereOf(impugnedPlacements, mainApplication, current.onePerApplication);
  const impugnedElsewhere = impugnedElsewhereList.length > 0;
  const impugnedElsewhereNames = impugnedElsewhereList.map((one) => one.name).filter((name) => name !== '').join(', ');
  // An appeal also needs the ticked impugned order's own PDF attached, in either filing mode.
  const impugnedUnattached = askImpugned && impugnedTicked
    && impugnedAnnexuresOf(listDocument, annexures).some((annexure) => facts[annexure.id] === undefined);
  const canMake = !report.blocked && !overParts && !overPages && !busy && reading === 0 && everyPartChosen
    && !impugnedNeeded && !impugnedUnattached && !impugnedElsewhere && orphanAnnexures.length === 0
    && Object.keys(refused).length === 0;
  // Why the button is off, in the words the screen already uses for the other reasons. Shown beside the button, and
  // named by it, so a disabled button is never silent.
  const makeReason: string | null = canMake || busy || overParts || overPages ? null
    : reading > 0 ? t('pdf_join.make_reading')
      : Object.keys(refused).length > 0 ? t('pdf_join.make_refused')
        : impugnedNeeded ? t('pdf_join.impugned_missing')
          : impugnedElsewhere ? t('pdf_join.impugned_elsewhere', { list: impugnedElsewhereNames })
            : impugnedUnattached ? t('pdf_join.make_missing')
              : orphanAnnexures.length > 0 ? t(mainIsPetition
                ? 'pdf_join.no_principal_paper' : 'pdf_join.no_principal_paper_main_paper', { list: orphanList })
                : !everyPartChosen ? t('pdf_join.make_missing') : null;

  // A part whose file could not be opened at all (a password, a torn file, a picture renamed .pdf) or that holds no
  // page at all has no page in the plan, so the checks name the block but not the part. Its own words are printed here
  // with the reason, so the advocate knows which file to change.
  const unreadable: readonly { key: string; name: string; why: 'encrypted' | 'damaged' | 'no_pages' }[] = plan.rows.flatMap((row) => {
    const fact = facts[row.key];
    // Only a part with no page at all: one whose pages were read is named page by page by the checks themselves, and
    // "could not be opened" would not be true of it.
    // A locked file, a torn or not-a-PDF file and a sound PDF that simply holds no page each get their own reason.
    if (fact === undefined || (Number.isFinite(fact.pages) && fact.pages > 0)) return [];
    const why = fact.encrypted === true ? 'encrypted' as const
      : fact.damaged === true ? 'damaged' as const : 'no_pages' as const;
    const label = (row.label ?? '').trim();
    const own = (row.title ?? '').trim();
    const name = row.key === MAIN_PART_KEY ? draftTitle : (label !== '' && own !== '' ? `${label} ${own}` : label || own);
    return [{ key: row.key, name, why }];
  });

  // The current settings, order and files as a stamp. The file is made from the stamp it started with, and a result
  // whose stamp moved meanwhile is thrown away instead of being saved under words it was not made with.
  const stamp = JSON.stringify({
    settings: current,
    ordered: ordered.map((annexure) => annexure.id),
    rows: plan.rows.map((row) => [row.key, row.kind, row.label, row.title, row.application, row.pages, row.bytes]),
    draftTitle,
    filesRev: filesRev.current,
  });
  latestSignature.current = stamp;

  // One rule for every settings change: the whole record leaves, never a part of it. While the file is being made the
  // settings are locked, so a change cannot slip under a join that is already running.
  const send = (change: Partial<FilingSettings>) => {
    if (making.current) return;
    setMadeOver([]);
    setLeftOffMarks([]);
    setChangedWhileMaking(false);
    onChange({ ...current, ...change });
  };

  // The main part's application: a choice equal to the document's default leaves the key out of the stored record.
  const sendMainApplication = (application: string) => {
    if (making.current) return;
    const next: FilingSettings = { ...current };
    if (application === defaultMainApplication) delete next.mainApplication;
    else next.mainApplication = application;
    setMadeOver([]);
    setLeftOffMarks([]);
    setChangedWhileMaking(false);
    onChange(next);
  };

  // An annexure's application: a choice equal to the shared annexure default leaves the field out; every other
  // choice is stored explicitly, whichever export document is selected.
  const sendAnnexureApplication = (annexureId: string, application: string) => {
    if (making.current || onAnnexureChange === undefined) return;
    setMadeOver([]);
    setLeftOffMarks([]);
    setChangedWhileMaking(false);
    onAnnexureChange(annexures.map((annexure) =>
      (annexure.id === annexureId
        ? withAnnexureApplication(annexure, application, annexureDefaultApplication) : annexure)));
  };

  const applicationSelect = (key: string, value: string, change: (next: string) => void,
    ids: readonly string[], rowHeadingId: string) => (
    <div style={fieldStyle}>
      <label style={labelStyle} htmlFor={`${id}-application-${elementKey(key)}`}>
        {t('pdf_join.filed_with')}
      </label>
      <select
        id={`${id}-application-${elementKey(key)}`}
        style={controlStyle}
        value={value}
        disabled={busy}
        aria-describedby={rowHeadingId}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => change(event.target.value)}
      >
        {ids.map((applicationId) => (
          <option key={applicationId} value={applicationId}>{applicationLabel(applicationId)}</option>
        ))}
      </select>
    </div>
  );

  // The newest choice for each place, counted. A read that started before a newer choice of the same place, before
  // the file was removed, or before the place left the filing writes nothing when it finishes: the bytes and the facts
  // of the place always belong to the file chosen last, so a slow read of an old file can never be filed under it.
  const choiceOf = useRef<Record<string, number>>({});
  const newestChoice = (key: string): number => {
    const next = (choiceOf.current[key] ?? 0) + 1;
    choiceOf.current[key] = next;
    filesRev.current += 1;
    return next;
  };
  const stillChosen = (key: string, mine: number): boolean => choiceOf.current[key] === mine;

  const markLive = (readId: number): void => {
    liveIds.current.add(readId);
    setReading(liveIds.current.size);
  };
  const unmarkLive = (readId: number): void => {
    if (liveIds.current.delete(readId)) setReading(liveIds.current.size);
  };
  const clearWaiting = (key: string, readId: number): void => {
    setWaiting((held) => {
      if (held[key] !== readId) return held;
      const next = { ...held };
      delete next[key];
      return next;
    });
  };
  const finishRead = (one: ActiveRead): void => {
    if (one.done) return;
    one.done = true;
    drainingOf.current.delete(one.id);
    unmarkLive(one.id);
    if (activeOf.current[one.key] === one) delete activeOf.current[one.key];
    clearWaiting(one.key, one.id);
    one.resolveSettled();
  };
  // A superseded read is cancelled where the reader listens to the signal, and its size stays in the budget until it
  // settles if it had already begun to hold the bytes.
  const retireRead = (one: ActiveRead): void => {
    if (one.done) return;
    unmarkLive(one.id);
    try {
      one.controller.abort();
    } catch {
      // A reader that cannot be cancelled is left to settle on its own.
    }
    if (one.started) drainingOf.current.set(one.id, { key: one.key, size: one.size, settled: one.settled });
  };
  const newRead = (key: string, size: number): ActiveRead => {
    let resolveSettled: () => void = () => {};
    const settled = new Promise<void>((done) => { resolveSettled = done; });
    return {
      id: nextReadId.current++, key, size, controller: new AbortController(), started: false, done: false,
      settled, resolveSettled,
    };
  };

  // A place whose annexure has left the draft keeps no file and no facts, and a read still running for it writes
  // nothing: an annexure that is added again starts with an empty box, never with the file of the annexure it was
  // before. The main part is never dropped, and neither is a place whose annexure is still in the draft.
  const annexureKeys = annexures.map((annexure) => annexure.id).join('\u0000');
  useEffect(() => {
    const live = new Set(annexures.map((annexure) => annexure.id));
    // A principal paper kept for an application (including one whose annexures have all left or moved) is a live
    // place: adding, removing or reordering annexures must never wipe an uploaded application paper.
    for (const application of paperApplications) live.add(principalKey(application));
    const dead = (key: string) => key !== MAIN_PART_KEY && !live.has(key);
    const gone = Object.keys(choiceOf.current).filter(dead);
    const heldFiles = Object.keys(bytesOf.current).filter(dead);
    const heldSizes = Object.keys(sizesOf.current).filter(dead);
    const heldNames = Object.keys(namesOf.current).filter(dead);
    const heldFacts = Object.keys(facts).filter(dead);
    const heldRefused = Object.keys(refused).filter(dead);
    const heldWaiting = Object.keys(waiting).filter(dead);
    if (gone.length === 0 && heldFiles.length === 0 && heldSizes.length === 0 && heldNames.length === 0
      && heldFacts.length === 0 && heldRefused.length === 0 && heldWaiting.length === 0) return;
    for (const key of new Set([...gone, ...heldFiles, ...heldSizes, ...heldNames, ...heldFacts, ...heldRefused])) {
      newestChoice(key);
      pendingOf.current[key] = (pendingOf.current[key] ?? 0) + 1;
      const active = activeOf.current[key];
      if (active !== undefined) retireRead(active);
      delete bytesOf.current[key];
      delete sizesOf.current[key];
      delete namesOf.current[key];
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
    setRefused((held) => {
      const next = { ...held };
      for (const key of heldRefused) delete next[key];
      return next;
    });
    setWaiting((held) => {
      const next = { ...held };
      for (const key of heldWaiting) delete next[key];
      return next;
    });
    // The list of annexures is the only thing this follows: a change of one annexure's own words is not a change here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annexureKeys]);

  const refuseForMemory = (key: string, pickedName: string): void => {
    const kept = namesOf.current[key];
    if (kept !== undefined) {
      // A replacement refused for memory keeps the old file in place with the same Keep this file step as a wrong type.
      setRefused((held) => ({ ...held, [key]: { refused: pickedName, kept, why: 'memory' } }));
      setDeviceRefused(false);
      setRejected(false);
    } else {
      setDeviceRefused(true);
    }
  };

  // One file per part. The name is used for the read and for the join, and for a refused replacement only. Every
  // choice is checked before any byte is read: an unaccepted file never replaces the old one silently, and the sum of
  // the File sizes in hand, still being read included, stays within what the device can hold.
  const choose = async (key: string, list: readonly File[] | null) => {
    if (making.current) return;
    const picked = list !== null && list.length > 0 ? list[0] : undefined;
    if (picked === undefined) {
      // Taking the file away is the newest choice of this place.
      newestChoice(key);
      pendingOf.current[key] = (pendingOf.current[key] ?? 0) + 1;
      const active = activeOf.current[key];
      if (active !== undefined) retireRead(active);
      delete bytesOf.current[key];
      delete sizesOf.current[key];
      delete namesOf.current[key];
      setWaiting((held) => {
        if (held[key] === undefined) return held;
        const next = { ...held };
        delete next[key];
        return next;
      });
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
      setRefused((held) => {
        const next = { ...held };
        delete next[key];
        return next;
      });
      setDeviceRefused(false);
      setMadeOver([]);
      setLeftOffMarks([]);
      setChangedWhileMaking(false);
      return;
    }
    if (!isAccepted(picked)) {
      const kept = namesOf.current[key];
      if (kept !== undefined) {
        // A refused replacement keeps the old file in place, visibly, and holds Make until the advocate keeps it or
        // chooses another. The old read, if one is still running, is left alone.
        setRefused((held) => ({ ...held, [key]: { refused: picked.name, kept, why: 'type' } }));
        setRejected(false);
      } else {
        setRejected(true);
      }
      return;
    }
    const myPending = (pendingOf.current[key] ?? 0) + 1;
    pendingOf.current[key] = myPending;

    // File.size is checked before arrayBuffer. The files held or being read for other places, the superseded reads
    // still draining and this picked file are summed, and the read of this place that is being replaced is not
    // counted against this choice: it is asked to stop and awaited before this read starts. Its bytes stay counted
    // for every other place through draining until it settles.
    const prev = activeOf.current[key];
    const others = Object.entries(sizesOf.current)
      .filter(([other]) => other !== key).map(([, size]) => size);
    const draining = Array.from(drainingOf.current.values())
      .filter((one) => one.key !== key).map((one) => one.size);
    if (overDeviceMemory([...others, ...draining, picked.size], deviceInUse)) {
      refuseForMemory(key, picked.name);
      return;
    }
    // From here on this choice of the place is the newest one, and its size is held in the budget for every other
    // place while it waits for the old read to settle.
    const mine = newestChoice(key);
    const active = newRead(key, picked.size);
    if (prev !== undefined) retireRead(prev);
    activeOf.current[key] = active;
    sizesOf.current = { ...sizesOf.current, [key]: picked.size };
    namesOf.current[key] = picked.name;
    setDeviceRefused(false);
    setRejected(false);
    setError(false);
    setSaved(null);
    setMadeOver([]);
    setLeftOffMarks([]);
    setChangedWhileMaking(false);
    setRefused((held) => {
      const next = { ...held };
      delete next[key];
      return next;
    });
    delete bytesOf.current[key];
    setChosen((held) => ({ ...held, [key]: true }));
    setFacts((held) => {
      const next = { ...held };
      delete next[key];
      return next;
    });
    markLive(active.id);
    try {
      // The new read starts only after the old read of this place has settled, so two reads never hold two files.
      // Until then the screen says the app is waiting for the old read, and a newer choice replaces this waiting one.
      if (prev !== undefined) {
        if (!prev.done) setWaiting((held) => ({ ...held, [key]: active.id }));
        await prev.settled;
        if (!stillChosen(key, mine)) return;
        clearWaiting(key, active.id);
      }
      if (!stillChosen(key, mine)) return;
      // The budget is checked again and reserved in the same step, right before this read starts, with everything
      // that is held, being read or draining now: another place may have started a read while this one waited.
      // A read that was replaced and is still ending is the only thing that may be in the way: its bytes are freed
      // as it settles, so this choice keeps its place and looks again then instead of being refused at once. It is
      // refused only when the files that stay would already be over the budget on their own.
      for (;;) {
        if (!stillChosen(key, mine)) return;
        const heldNow = Object.entries(sizesOf.current)
          .filter(([other]) => other !== key).map(([, size]) => size);
        const ending = Array.from(drainingOf.current.values());
        const drainingNow = ending.map((one) => one.size);
        if (!overDeviceMemory([...heldNow, ...drainingNow, active.size], deviceInUse)) break;
        if (ending.length === 0 || overDeviceMemory([...heldNow, active.size], deviceInUse)) {
          // This file no longer fits: its reserve and its place are dropped, and the memory line says it was not read.
          delete sizesOf.current[key];
          delete namesOf.current[key];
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
          setRefused((held) => {
            const next = { ...held };
            delete next[key];
            return next;
          });
          refuseForMemory(key, picked.name);
          return;
        }
        await Promise.race(ending.map((one) => one.settled));
      }
      sizesOf.current = { ...sizesOf.current, [key]: active.size };
      active.started = true;
      const bytes = new Uint8Array(await picked.arrayBuffer());
      if (!stillChosen(key, mine)) return;
      const reader = read as ReaderWithSignal;
      const readFacts = await reader(key, picked.name, picked.type, bytes, active.controller.signal);
      // A newer choice of this place was made while the file was read: this answer is about a file the advocate has
      // already replaced, so neither its bytes nor its facts are kept.
      if (!stillChosen(key, mine)) return;
      bytesOf.current[key] = bytes;
      setFacts((held) => ({ ...held, [key]: readFacts }));
    } catch {
      // A file that cannot be read leaves nothing behind: no bytes, no facts and no place in the join.
      if (!stillChosen(key, mine)) return;
      delete bytesOf.current[key];
      delete sizesOf.current[key];
      delete namesOf.current[key];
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
      setRefused((held) => {
        const next = { ...held };
        delete next[key];
        return next;
      });
      setError(true);
    } finally {
      // The place is no longer being read by this read, whichever choice of it is in force now.
      finishRead(active);
    }
  };

  /** Both the buttons and the drag end here, so the two can never disagree. */
  const move = (from: number, to: number) => {
    if (making.current) return;
    const currentOrder = ordered.map((annexure) => annexure.id);
    onChange(moveFilingPart(current, currentOrder, from, to));
  };

  /** Adds a paper-only application slot this filing may hold; the choice is stored with the filing settings. */
  const addApplicationPaper = (application: string) => {
    if (making.current || application === '' || application === MAIN_PART_KEY || application === mainApplication
      || !mainApplicationIds.includes(application)) return;
    const held = Array.isArray(current.paperApplications) ? current.paperApplications : [];
    if (held.includes(application)) return;
    setMadeOver([]);
    setLeftOffMarks([]);
    setChangedWhileMaking(false);
    onChange({ ...current, paperApplications: [...held, application] });
  };

  /** Removes an added paper-only slot and its chosen file, so it no longer holds the filing. */
  const removeApplicationPaper = (application: string) => {
    if (making.current) return;
    const held = Array.isArray(current.paperApplications) ? current.paperApplications : [];
    const remaining = held.filter((id) => id !== application);
    setMadeOver([]);
    setLeftOffMarks([]);
    setChangedWhileMaking(false);
    onChange({ ...current, paperApplications: remaining });
    void choose(principalKey(application), null);
  };

  const draggingKey = (event: DragEvent<HTMLElement>): string | null => {
    try {
      const held = event.dataTransfer.getData('text/plain');
      return held === '' ? null : held;
    } catch {
      return null;
    }
  };

  // The part's own words, as the unreadable line names it: the draft's title for the paper and the annexure's label
  // with its description for an annexure. Data, never made up here.
  const partNameOf = (row: PlanRow | undefined): string => {
    if (row === undefined) return t('pdf_join.whole_filing');
    if (row.key === MAIN_PART_KEY) return draftTitle;
    const label = (row.label ?? '').trim();
    const own = (row.title ?? '').trim();
    return label !== '' && own !== '' ? `${label} ${own}` : label || own;
  };

  const make = async () => {
    if (making.current) return;
    // The button is off without the tick; the writer refuses too, so no path can build an appeal PDF unticked.
    if (askImpugned && !impugnedTicked) return;
    if (impugnedUnattached) return;
    if (impugnedElsewhere) return;
    if (orphanAnnexures.length > 0) return;
    making.current = true;
    const usedStamp = latestSignature.current;
    const usedSettings = current;
    const usedRows = plan.rows;
    setBusy(true);
    setError(false);
    setSaved(null);
    setMadeOver([]);
    setLeftOffMarks([]);
    setChangedWhileMaking(false);
    try {
      const parts: readonly JoinPart[] = usedRows.map((row) => ({
        key: row.key, kind: row.kind, label: row.label, title: row.title, pages: row.pages,
        ...(row.application === undefined ? {} : { application: row.application }),
        bytes: bytesOf.current[row.key] ?? new Uint8Array(),
      }));
      const outputs = await join({ parts, settings: usedSettings, mainTitle: draftTitle });
      // The settings, the order or a file moved while the file was made: the result belongs to the old words, so it is
      // thrown away and said aloud rather than saved under words it was not made with.
      if (latestSignature.current !== usedStamp) {
        setChangedWhileMaking(true);
        return;
      }
      // The made files carry overhead the inputs did not have, so their real bytes are checked against the limit
      // before ANY of them is saved. When one is over, every part over it is named with its overrun and none saved.
      const over = finishedOverLimit(outputs, usedSettings.sizeLimitMb);
      if (over.length > 0) {
        const limit = usedSettings.sizeLimitMb ?? 0;
        // In one-per-application mode an output index is the application group's place, not a plan row's place.
        // The groups keep the order their first row appears in, the same way the join groups them.
        const groupKeys: string[] = [];
        if (usedSettings.onePerApplication) {
          for (const row of usedRows) {
            const raw = typeof row.application === 'string' ? row.application.trim() : '';
            const key = raw !== '' ? raw : MAIN_PART_KEY;
            if (!groupKeys.includes(key)) groupKeys.push(key);
          }
        }
        const nameOfOutput = (index: number): string => {
          if (usedSettings.onePerApplication) {
            const madeName = outputs[index]?.fileName;
            if (typeof madeName === 'string' && madeName.trim() !== '') return madeName;
            const groupKey = groupKeys[index];
            if (groupKey !== undefined) {
              return groupKey === MAIN_PART_KEY ? draftTitle : applicationLabel(groupKey);
            }
            return draftTitle;
          }
          return usedSettings.oneFile ? draftTitle : partNameOf(usedRows[index]);
        };
        setMadeOver(over.map((entry) => ({
          part: nameOfOutput(entry.index),
          over: entry.overBytes,
          limit,
        })));
        return;
      }
      const leftOff: { file: string | null; pages: readonly number[] }[] = [];
      for (const output of outputs) {
        for (const warning of output.warnings ?? []) {
          if (warning.pages.length > 0) {
            leftOff.push({
              file: usedSettings.onePerApplication ? output.fileName : null,
              pages: [...warning.pages],
            });
          }
        }
      }
      setLeftOffMarks(leftOff);
      for (const output of outputs) save(output.fileName, output.bytes);
      setSaved(outputs.length);
    } catch {
      if (latestSignature.current !== usedStamp) {
        setChangedWhileMaking(true);
        return;
      }
      setError(true);
    } finally {
      making.current = false;
      setBusy(false);
    }
  };

  const fileId = (key: string) => `${id}-file-${elementKey(key)}`;

  const fileBox = (key: string, words: string) => {
    const refusal = refused[key];
    return (
      <div style={fieldStyle}>
        <FileButton
          id={fileId(key)}
          label={words}
          accept={ACCEPT}
          disabled={busy}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            const input = event.target;
            // Copy the chosen files first, then clear the box, so choosing an updated file with the same name fires
            // a change event instead of leaving the old file in place.
            const picked = input.files === null ? [] : Array.from(input.files);
            input.value = '';
            void choose(key, picked);
          }}
        />
        {refusal === undefined ? null : (
          <div role="alert">
            <p style={lineStyle}>
              {refusal.why === 'memory'
                ? t('pdf_join.device_refused_kept', {
                  refused: refusal.refused, kept: refusal.kept, mb: safeTotalMb(deviceInUse),
                })
                : t('pdf_join.not_accepted_kept', { refused: refusal.refused, kept: refusal.kept })}
            </p>
            <button
              type="button"
              style={buttonStyle}
              onClick={() => {
                setRefused((held) => {
                  const next = { ...held };
                  delete next[key];
                  return next;
                });
              }}
            >
              {t('pdf_join.keep_old')}
            </button>
          </div>
        )}
        {facts[key] === undefined && chosen[key] === true ? (waiting[key] !== undefined
          ? <p style={lineStyle} role="status">{t('pdf_join.waiting')}</p>
          : <p style={lineStyle}>{t('pdf_join.busy')}</p>) : null}
      </div>
    );
  };

  const checkBox = (key: string, words: string, checked: boolean, change: (next: boolean) => void) => (
    <div style={inlineBox}>
      <input
        id={`${id}-${key}`}
        type="checkbox"
        style={{ boxSizing: 'border-box', flex: '0 0 auto', width: 24, height: 24, margin: 0 }}
        checked={checked}
        disabled={busy}
        onChange={(event: ChangeEvent<HTMLInputElement>) => change(event.target.checked)}
      />
      <label style={{ ...labelStyle, marginBottom: 0, display: 'inline-flex', alignItems: 'center',
        minHeight: 'var(--tap-min, 44px)' }} htmlFor={`${id}-${key}`}>{words}</label>
    </div>
  );

  return (
    <section style={pageStyle} aria-label={t('pdf_join.open')}>
      <button
        type="button"
        style={linkStyle}
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((was) => !was)}
      >
        {t('pdf_join.open')}
      </button>

      <div id={bodyId} hidden={!open} className="card" style={panelStyle}>
        {open ? (
          <>
            <p style={lineStyle}>{t('pdf_join.intro')}</p>
            <p style={lineStyle}>{t('pdf_join.files_lost')}</p>
            {rejected ? <p style={lineStyle} role="alert">{t('pdf_join.not_accepted')}</p> : null}
            {deviceRefused ? (
              <p style={lineStyle} role="alert">
                {t('pdf_join.device_refused', { mb: safeTotalMb(deviceInUse) })}
              </p>
            ) : null}

            <div style={sectionStyle}>
              <h2 className="section-title" style={headingStyle}>{t('pdf_join.order')}</h2>
              <p style={lineStyle}>{t('pdf_join.order_note')}</p>
              {askImpugned && !impugnedTicked ? <p style={lineStyle} role="status">{t('pdf_join.impugned_missing')}</p> : null}
              <ul style={listStyle}>
                <li style={rowStyle} key="main">
                  <h3 id={`${id}-part-main`} className="section-title" style={rowHeadingStyle}>{draftTitle}</h3>
                  {applicationSelect(MAIN_PART_KEY, mainApplication, sendMainApplication, mainApplicationIds, `${id}-part-main`)}
                  {fileBox(MAIN_PART_KEY, t('pdf_join.main_file'))}
                </li>
                {paperApplications.map((application) => (
                  <li style={rowStyle} key={principalKey(application)}>
                    <h3 className="section-title" style={rowHeadingStyle}>{applicationLabel(application)}</h3>
                    {fileBox(principalKey(application), t('pdf_join.principal_file', { application: applicationLabel(application) }))}
                    {removablePaperApplications.includes(application) ? (
                      <div style={buttonRowStyle}>
                        <button
                          type="button"
                          style={buttonStyle}
                          disabled={busy}
                          ref={(node) => {
                            if (node === null) removeButtons.current.delete(application);
                            else removeButtons.current.set(application, node);
                          }}
                          onFocus={() => { focusedRemove.current = application; }}
                          onBlur={(event) => {
                            if (event.relatedTarget !== null) focusedRemove.current = null;
                          }}
                          onClick={() => removeApplicationPaper(application)}
                        >
                          {t('pdf_join.remove_paper', { application: applicationLabel(application) })}
                        </button>
                      </div>
                    ) : null}
                  </li>
                ))}
                {ordered.map((annexure, at) => (
                  <li
                    key={annexure.id}
                    style={rowStyle}
                    draggable={!busy}
                    onDragStart={(event: DragEvent<HTMLElement>) => {
                      if (making.current) return;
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
                      if (making.current) return;
                      const from = dragging ?? draggingKey(event);
                      setDragging(null);
                      if (from === null) return;
                      const fromAt = ordered.findIndex((one) => one.id === from);
                      const toAt = ordered.findIndex((one) => one.id === annexure.id);
                      if (fromAt < 0 || toAt < 0 || fromAt === toAt) return;
                      move(fromAt, toAt);
                    }}
                  >
                    <h3 id={`${id}-part-${elementKey(annexure.id)}`} className="section-title" style={rowHeadingStyle}>
                      {annexure.label}
                    </h3>
                    {annexure.description === '' ? null : <p style={lineStyle}>{annexure.description}</p>}
                    {askImpugned && annexure.impugned === true ? <p style={lineStyle}>{t('pdf_join.impugned_first')}</p> : null}
                    {applicationSelect(annexure.id, effectiveApplication(annexure.application, docType),
                      (next) => sendAnnexureApplication(annexure.id, next), annexureApplicationIds,
                      `${id}-part-${elementKey(annexure.id)}`)}
                    {fileBox(annexure.id, t('pdf_join.annexure_file', { label: annexure.label }))}
                    {facts[annexure.id] === undefined
                      ? <p style={lineStyle}>{t('pdf_join.missing', { label: annexure.label })}</p>
                      : null}
                    <div style={buttonRowStyle}>
                      <button
                        type="button"
                        style={buttonStyle}
                        disabled={busy || at === 0}
                        onClick={() => move(at, at - 1)}
                      >
                        {t('pdf_join.move_up')}
                      </button>
                      <button
                        type="button"
                        style={buttonStyle}
                        disabled={busy || at === ordered.length - 1}
                        onClick={() => move(at, at + 1)}
                      >
                        {t('pdf_join.move_down')}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              {availablePaperApplications.length > 0 ? (
                <div style={fieldStyle}>
                  <label style={labelStyle} htmlFor={`${id}-add-paper`}>{t('pdf_join.add_application_paper')}</label>
                  <select
                    id={`${id}-add-paper`}
                    ref={addPaperSelect}
                    style={controlStyle}
                    value=""
                    disabled={busy}
                    onChange={(event: ChangeEvent<HTMLSelectElement>) => addApplicationPaper(event.target.value)}
                  >
                    <option value="">{t('pdf_join.add_application_placeholder')}</option>
                    {availablePaperApplications.map((applicationId) => (
                      <option key={applicationId} value={applicationId}>{applicationLabel(applicationId)}</option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            <div style={sectionStyle}>
              <h2 className="section-title" style={headingStyle}>{t('pdf_join.settings')}</h2>
              {checkBox('one-file', t('pdf_join.one_file'), !current.onePerApplication,
                (next) => send(next ? { oneFile: true, onePerApplication: false }
                  : { oneFile: false, onePerApplication: true }))}
              {checkBox('one-per-application', t('pdf_join.one_per_application'), current.onePerApplication,
                (next) => send(next ? { onePerApplication: true, oneFile: false }
                  : { onePerApplication: false, oneFile: true }))}
              {current.onePerApplication && plan.unassigned.length > 0 && orphanAnnexures.length === 0 ? (
                <p style={lineStyle} role="alert">
                  {t(mainIsPetition
                    ? 'pdf_join.unassigned_warning' : 'pdf_join.unassigned_warning_main_paper', {
                    list: plan.unassigned.map((id) => annexures.find((a) => a.id === id)?.label ?? id).join(', '),
                  })}
                </p>
              ) : null}
              {current.onePerApplication && plan.withoutPaper.length > 0 ? (
                <p style={lineStyle} role="alert">
                  {t(mainIsPetition ? 'pdf_join.without_paper' : 'pdf_join.without_paper_main_paper', {
                    list: plan.withoutPaper.map((application) => applicationLabel(application)).join(', '),
                  })}
                </p>
              ) : null}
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
                      disabled={busy}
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
                    disabled={busy}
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
                disabled={busy}
                onValue={(next) => send({ sizeLimitMb: next })}
              />
              {current.sizeLimitMb === null ? <p style={lineStyle}>{t('pdf_join.size_limit_none')}</p> : null}
            </div>

            <div style={sectionStyle}>
              <h2 className="section-title" style={headingStyle}>{t('pdf_join.checks')}</h2>
              <p style={lineStyle}>{t('pdf_join.device', { mb: safeTotalMb(deviceInUse) })}</p>
              {overParts ? (
                <p style={lineStyle}>
                  {t('pdf_join.limits_parts', { count: partCount, most: FILING_LIMITS.parts.max })}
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
                  <span>{t(item.status === 'pass' ? `pdf_join.check_ok.${item.id}` : `pdf_join.check.${item.id}`)}</span>
                  {item.pages.length === 0 ? null : (
                    <>
                      {' '}
                      <span className="figures">{t('pdf_join.pages', { pages: item.pages.join(', ') })}</span>
                    </>
                  )}
                </div>
              ))}
            </div>

            <div style={sectionStyle}>
              {unreadable.map((part) => (
                <p style={lineStyle} role="alert" key={part.key}>
                  {part.why === 'no_pages'
                    ? t('pdf_join.cannot_open.no_pages', { file: part.name })
                    : t('pdf_join.cannot_open', { file: part.name, why: t(`pdf_join.cannot_open.${part.why}`) })}
                </p>
              ))}
              <p style={lineStyle}>{t('pdf_join.read_before')}</p>
              <button
                type="button"
                style={{ ...buttonStyle, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                disabled={!canMake}
                aria-describedby={
                  [report.blocked ? `${id}-blocked` : null, overParts || overPages ? `${id}-over-limits` : null,
                    makeReason === null ? null : `${id}-make-reason`]
                    .filter((one): one is string => one !== null).join(' ') || undefined
                }
                onClick={() => { void make(); }}
              >
                <Icon name="paperclip" size={18} />
                {t('pdf_join.download')}
              </button>
              <p role="note" style={lineStyle}>{t('pdf_join.sign_notice')}</p>
              <p id={`${id}-make-reason`} role="status" aria-live="polite" style={lineStyle}>{makeReason ?? ''}</p>
              {report.blocked ? <p id={`${id}-blocked`} style={lineStyle}>{t('pdf_join.blocked')}</p> : null}
              {overParts || overPages ? <p id={`${id}-over-limits`} style={lineStyle}>{t('pdf_join.over_limits')}</p> : null}
              {busy ? <p style={lineStyle} role="status">{t('pdf_join.busy')}</p> : null}
              {changedWhileMaking ? (
                <p style={lineStyle} role="alert">{t('pdf_join.changed_while_making')}</p>
              ) : null}
              {error ? <p style={lineStyle} role="alert">{t('pdf_join.error')}</p> : null}
              {madeOver.map((item, at) => (
                <p style={lineStyle} role="alert" key={`${at}-${item.part}`}>
                  {t(item.over === 1 ? 'pdf_join.made_too_large_one' : 'pdf_join.made_too_large',
                    { part: item.part, over: item.over, limit: item.limit })}
                </p>
              ))}
              {madeOver.length === 0 ? null : <p style={lineStyle}>{t('pdf_join.made_nothing_saved')}</p>}
              {leftOffMarks.map((item, at) => {
                const line = t('pdf_join.warning.marks_left_off', { pages: item.pages.join(', ') });
                return (
                  <p style={lineStyle} role="status" key={`${at}-${item.file ?? 'one'}`}>
                    {item.file === null ? line : `${item.file}: ${line}`}
                  </p>
                );
              })}
              {saved === null ? null : <p style={lineStyle}>{t('pdf_join.saved', { count: saved })}</p>}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
};
