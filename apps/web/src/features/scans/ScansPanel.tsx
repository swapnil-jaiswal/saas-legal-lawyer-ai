// The panel of "Prepare scans for filing". Photos and PDFs are read here, in this browser, one file after another. Nothing
// is sent, stored or logged, and the chosen files are never changed. The pages are lost when the panel goes away.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import { SAFE_TOTAL_MB_LAPTOP, SAFE_TOTAL_MB_PHONE } from '@arzi/core/pdfJoinFormat';
import { DEFAULT_OPTIONS, MAX_SCAN_PAGES, NO_EDITS } from '@arzi/core/scans/contract';
import type { ChosenPage, OpenedScan, PageEdits, QuarterTurn, ScanColour, ScanOptions, ScanPage, ScanPaper, ScanRefusal } from '@arzi/core/scans/contract';
import { scanFileName, scanReport } from '@arzi/core/scans/report';
import type { ReportLine } from '@arzi/core/scans/contract';
import type { ScansPanelProps } from '../../scans/contractScans';
import { buildScanPdf } from '../../scans/buildScanPdf';
import { openScanFile } from '../../scans/readPages';
import { pagePicture } from '../../scans/pagePicture';
import { ScanPageCard } from './ScanPageCard';
import { ScanSettings, readLimit } from './ScanSettings';
import { usePagePictures } from './usePagePictures';
import type { ColourPictures, PaperPicture } from './usePagePictures';
import { FileButton } from '../../ui/FileButton';
import './scans.css';

const ACCEPT = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf';
const WAITING: ColourPictures = { grey: { status: 'wait' }, black_white: { status: 'wait' } };
const BOTH: readonly ScanColour[] = ['grey', 'black_white'];

/** A file that still counts: it has pages on the list, or its last removed page can still be put back. */
interface Held { id: number; name: string; bytes: number; close(): void }
interface Entry { page: ScanPage; edits: PageEdits; colour: ScanColour; fileId: number }
/** The one page that was removed last, and the place it had, so that it can be put back. */
interface Removed { entry: Entry; index: number }
interface Store { files: Held[]; entries: Entry[]; removed: Removed | null }
type Outcome =
  | { kind: 'ready'; bytes: Uint8Array; lines: ReportLine[]; pages: number; size: string; downloaded: boolean }
  | { kind: 'failed'; text: string };

// The extras are the draft's workspace asking for the heading to take the focus when the tool is opened or asked for
// again, and the answer "Stay here" to a leave asked for another tool.
export interface ScansPanelExtras {
  /** Counts the times the reader asked for this tool again: its heading takes the focus. */
  focusAsked?: number;
  /** The answer "Stay here" to that ask: no other tool is opened and this one stays. */
  onStay?: () => void;
  /** Says whether prepared pages are held, so the workspace can ask before the draft is left. */
  onHeld?: (held: boolean) => void;
}

export const ScansPanel: FC<ScansPanelProps & ScansPanelExtras> = ({ t, title, save, onClose, open = openScanFile, build = buildScanPdf, picture, safeTotalMb,
  focusAsked, leaveAsked, onStay, onHeld }) => {
  const headingId = useId();
  const inputId = useId();
  const askId = useId();
  const allWaitId = useId();
  const makeWaitId = useId();
  const rootRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const limitInput = useRef<HTMLInputElement>(null);
  const noRef = useRef<HTMLButtonElement>(null);
  const alive = useRef(false);
  const stop = useRef(false);
  // Set while a PDF is being made and while chosen files are still being read, so that a second press does nothing.
  const working = useRef(false);
  const reads = useRef(0);
  const lastFile = useRef(0);
  const focusNext = useRef<string[] | null>(null);
  const storeRef = useRef<Store>({ files: [], entries: [], removed: null });
  const outcomeRef = useRef<Outcome | null>(null);

  const [store, setStore] = useState<Store>(storeRef.current);
  const [reading, setReading] = useState<string | null>(null);
  const [making, setMaking] = useState<{ n: number; total: number } | null>(null);
  const [refusals, setRefusals] = useState<string[]>([]);
  const [outcome, setOutcomeState] = useState<Outcome | null>(null);
  // The newest message, in the one status region. A quiet one is shown but not spoken (see the making progress).
  const [notice, setNotice] = useState({ text: '', quiet: false });
  const [trimOpen, setTrimOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [paper, setPaper] = useState<ScanPaper>(DEFAULT_OPTIONS.paper);
  const [limit, setLimit] = useState('');
  const [limitBad, setLimitBad] = useState(false);
  // The colours each page had before "All pages black and white" was pressed, the pages the advocate touched since,
  // so that Undo changes only the pages whose colour All changed and nobody chose again.
  const [colourUndo, setColourUndo] = useState<{ before: Record<string, ScanColour>; touched: Record<string, true> } | null>(null);
  // The picture is made with the paper the PDF will use; a test's stand-in takes the same four.
  const drawPicture = useCallback<PaperPicture>((page, edits, colour, chosen) => (
    picture === undefined
      ? pagePicture(page, edits, colour, chosen)
      : (picture as PaperPicture)(page, edits, colour, chosen)
  ), [picture]);
  const { views, retry } = usePagePictures(store.entries, BOTH, drawPicture, paper);

  useEffect(() => {
    alive.current = true;
    stop.current = false;
    return () => {
      alive.current = false;
      stop.current = true;
      for (const file of storeRef.current.files) file.close();
    };
  }, []);

  useEffect(() => {
    if (asking) noRef.current?.focus();
  }, [asking]);

  // Its heading takes the focus when the tool is opened or asked for again from the menu.
  useEffect(() => {
    if (focusAsked !== undefined && focusAsked > 0) headingRef.current?.focus();
  }, [focusAsked]);

  // After a move, a removal or a making, the focus goes where the keyboard user was, once the new buttons are drawn.
  useLayoutEffect(() => {
    const keys = focusNext.current;
    if (!keys) return;
    focusNext.current = null;
    // Someone who went on typing in the draft while the PDF was made is left there.
    const now = document.activeElement;
    if (now !== null && now !== document.body && !rootRef.current?.contains(now)) return;
    for (const key of keys) {
      const button = rootRef.current?.querySelector<HTMLButtonElement>(`[data-focus="${key}"]`);
      if (button && !button.disabled) {
        button.focus();
        return;
      }
    }
  });

  const setOutcome = (next: Outcome | null) => {
    outcomeRef.current = next;
    setOutcomeState(next);
  };

  const say = (text: string, quiet = false) => {
    setNotice({ text, quiet });
  };

  /** Something the PDF was made from has changed: the finished PDF is taken away and the screen says so. */
  const touch = () => {
    if (outcomeRef.current?.kind === 'ready') say(t('scans.changed'));
    setOutcome(null);
  };

  /** Changes the pages, then closes any file that no longer has a page or a removed page that can be put back. */
  const apply = (change: (s: Store) => Store) => {
    const next = change(storeRef.current);
    const keep = new Set<number>(next.entries.map((e) => e.fileId));
    if (next.removed) keep.add(next.removed.entry.fileId);
    const files: Held[] = [];
    for (const file of next.files) {
      if (keep.has(file.id)) files.push(file);
      else file.close();
    }
    storeRef.current = { ...next, files };
    setStore(storeRef.current);
    // The question about closing is taken away when there is nothing left to lose and the focus goes to Close.
    if (files.length === 0) {
      setAsking(false);
      focusNext.current = ['close'];
    }
    touch();
  };

  const refuse = (name: string, reason: ScanRefusal, max = 0) => {
    setRefusals((prev) => [...prev, t(`scans.refused.${reason}`, { name, max })]);
  };

  const addFile = async (file: File): Promise<void> => {
    const id = ++lastFile.current;
    const limitMb = safeTotalMb ?? (window.innerWidth < 600 ? SAFE_TOTAL_MB_PHONE : SAFE_TOTAL_MB_LAPTOP);
    const heldBytes = storeRef.current.files.reduce((sum, f) => sum + f.bytes, 0);
    if ((heldBytes + file.size) / 1_000_000 > limitMb) {
      refuse(file.name, 'too_large', limitMb);
      return;
    }
    setReading(file.name);
    const reading = t('scans.reading', { name: file.name });
    say(reading);
    try {
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        refuse(file.name, 'damaged');
        return;
      }
      const now = storeRef.current;
      const room = MAX_SCAN_PAGES - now.entries.length - (now.removed ? 1 : 0);
      let result: OpenedScan;
      try {
        result = await open({ name: file.name, type: file.type, bytes }, room);
      } catch {
        refuse(file.name, 'damaged');
        return;
      }
      // The panel may have gone while the file was opening: the file is closed at once then.
      if (!alive.current) {
        if (result.ok) result.close();
        return;
      }
      if (!result.ok) {
        refuse(file.name, result.reason, MAX_SCAN_PAGES);
        return;
      }
      const opened = result;
      let shut = false;
      const close = () => {
        if (shut) return;
        shut = true;
        opened.close();
      };
      apply((s) => ({
        ...s,
        files: [...s.files, { id, name: file.name, bytes: file.size, close }],
        entries: [...s.entries, ...opened.pages.map((page) => ({ page, edits: NO_EDITS, colour: DEFAULT_OPTIONS.colour, fileId: id }))],
      }));
    } finally {
      // Whether the file was added or refused, the screen no longer says that it is being read.
      if (alive.current) {
        setReading(null);
        setNotice((prev) => (prev.text === reading ? { text: '', quiet: false } : prev));
      }
    }
  };

  const choose = async (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    // Cleared so that the same file can be chosen again.
    if (fileInput.current) fileInput.current.value = '';
    setRefusals([]);
    reads.current += 1;
    // A PDF that was ready before this choice is taken away by the first file added; the later files must not leave
    // the screen blank, so the notice is said again when the whole choice is in.
    const hadPdf = outcomeRef.current?.kind === 'ready';
    try {
      for (const file of files) {
        if (!alive.current) return;
        await addFile(file);
      }
    } finally {
      reads.current -= 1;
    }
    if (alive.current) {
      setReading(null);
      if (hadPdf && outcomeRef.current?.kind !== 'ready') say(t('scans.changed'));
    }
  };

  const editPage = (id: string, change: (edits: PageEdits) => PageEdits) => {
    apply((s) => ({ ...s, entries: s.entries.map((e) => (e.page.id === id ? { ...e, edits: change(e.edits) } : e)) }));
  };

  const turnPage = (id: string, by: 90 | 270) => {
    editPage(id, (edits) => ({ ...edits, turn: ((edits.turn + by) % 360) as QuarterTurn }));
  };

  const movePage = (id: string, step: -1 | 1) => {
    const from = storeRef.current.entries.findIndex((e) => e.page.id === id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= storeRef.current.entries.length) return;
    const hadPdf = outcomeRef.current?.kind === 'ready';
    apply((s) => {
      const list = [...s.entries];
      const moved = list.splice(from, 1)[0]!;
      list.splice(to, 0, moved);
      return { ...s, entries: list };
    });
    const moved = t('scans.moved', { n: to + 1 });
    // A finished PDF that was not downloaded is taken away, so the lawyer reads both what was done and why it is gone.
    say(hadPdf ? `${moved} ${t('scans.changed')}` : moved);
    // A move to either end disables the button that was pressed, so the other one takes the focus.
    focusNext.current = step < 0 ? [`${id}:earlier`, `${id}:later`] : [`${id}:later`, `${id}:earlier`];
  };

  const removePage = (id: string) => {
    const index = storeRef.current.entries.findIndex((e) => e.page.id === id);
    if (index < 0) return;
    const entry = storeRef.current.entries[index]!;
    const hadPdf = outcomeRef.current?.kind === 'ready';
    apply((s) => ({ ...s, entries: s.entries.filter((e) => e.page.id !== id), removed: { entry, index } }));
    setTrimOpen((open) => (open === id ? null : open));
    say(hadPdf ? `${t('scans.removed', { n: index + 1 })} ${t('scans.changed')}` : '');
    focusNext.current = ['put-back'];
  };

  const putBack = () => {
    const removed = storeRef.current.removed;
    if (!removed) return;
    const hadPdf = outcomeRef.current?.kind === 'ready';
    apply((s) => {
      const list = [...s.entries];
      list.splice(Math.min(removed.index, list.length), 0, removed.entry);
      return { ...s, entries: list, removed: null };
    });
    say(hadPdf ? `${t('scans.put_back_done')} ${t('scans.changed')}` : t('scans.put_back_done'));
    focusNext.current = [`${removed.entry.page.id}:remove`];
  };

  const changeColour = (id: string, next: ScanColour) => {
    const n = storeRef.current.entries.findIndex((e) => e.page.id === id) + 1;
    const taken = outcomeRef.current?.kind === 'ready';
    apply((s) => ({ ...s, entries: s.entries.map((e) => (e.page.id === id ? { ...e, colour: next } : e)) }));
    setColourUndo((undo) => (undo === null || undo.touched[id] ? undo : { ...undo, touched: { ...undo.touched, [id]: true } }));
    const said = t('scans.colour_changed', { n, colour: t(next === 'grey' ? 'scans.colour_grey' : 'scans.colour_bw') });
    if (taken) say(`${said} ${t('scans.changed')}`);
    else say(said);
  };
  const allBlackWhite = () => {
    // A second All that changes no page keeps the Undo of the first; only a press that changes a page records a new one.
    if (storeRef.current.entries.some((e) => e.colour !== 'black_white')) {
      const before: Record<string, ScanColour> = {};
      for (const e of storeRef.current.entries) before[e.page.id] = e.colour;
      setColourUndo({ before, touched: {} });
    }
    const taken = outcomeRef.current?.kind === 'ready';
    apply((s) => ({ ...s, entries: s.entries.map((e) => ({ ...e, colour: 'black_white' as const })) }));
    say(taken ? `${t('scans.all_bw_done')} ${t('scans.changed')}` : t('scans.all_bw_done'));
  };
  const undoColours = () => {
    const undo = colourUndo;
    if (undo === null) return;
    setColourUndo(null);
    // Only pages whose choice All made and nobody touched since; a page taken out meanwhile is restored too.
    const restore = (e: Entry): Entry => {
      const was = undo.before[e.page.id];
      if (was === undefined || undo.touched[e.page.id] || e.colour !== 'black_white') return e;
      return { ...e, colour: was };
    };
    const taken = outcomeRef.current?.kind === 'ready';
    apply((s) => ({
      ...s,
      entries: s.entries.map(restore),
      removed: s.removed === null ? null : { ...s.removed, entry: restore(s.removed.entry) },
    }));
    say(taken ? `${t('scans.undo_done')} ${t('scans.changed')}` : t('scans.undo_done'));
  };
  const changePaper = (next: ScanPaper) => {
    setPaper(next);
    touch();
  };
  const changeLimit = (text: string) => {
    setLimit(text);
    setLimitBad(false);
    touch();
  };

  const make = async () => {
    if (working.current || reads.current > 0 || !allPictured) return;
    const parsed = readLimit(limit);
    if (parsed === undefined) {
      setLimitBad(true);
      limitInput.current?.focus();
      return;
    }
    working.current = true;
    setLimitBad(false);
    const options: ScanOptions = { colour: DEFAULT_OPTIONS.colour, paper, sizeLimitMb: parsed };
    const chosen: ChosenPage[] = storeRef.current.entries.map((e) => ({ page: e.page, edits: e.edits, colour: e.colour }));
    stop.current = false;
    say('');
    setOutcome(null);
    setMaking({ n: 1, total: chosen.length });
    // The Make button is replaced by Stop while the PDF is made.
    focusNext.current = ['stop'];
    try {
      const built = await build(chosen, options, {
        // Page 1 and then about every tenth page are said aloud; the visible text shows every page.
        onPage: (n) => {
          if (!alive.current) return;
          setMaking({ n, total: chosen.length });
          // Every page is shown, but only page 1 and about every tenth page are spoken.
          say(t('scans.making', { n, total: chosen.length }), n !== 1 && n % 10 !== 0);
        },
        isCancelled: () => stop.current,
      });
      if (!alive.current) return;
      if (built.ok) {
        const lines = scanReport(built.facts);
        const size = String(lines[0]?.params.size ?? '');
        setOutcome({ kind: 'ready', bytes: built.bytes, lines, pages: chosen.length, size, downloaded: false });
        say(chosen.length === 1 ? t('scans.ready_one', { size }) : t('scans.ready', { pages: chosen.length, size }));
      } else if (built.reason === 'cancelled') {
        setOutcome({ kind: 'failed', text: t('scans.cancelled') });
        say(t('scans.cancelled'));
      } else {
        setOutcome({ kind: 'failed', text: t('scans.failed', { n: built.page }) });
        say(t('scans.failed', { n: built.page }));
      }
    } catch {
      if (alive.current) {
        setOutcome({ kind: 'failed', text: t('scans.failed_whole') });
        say(t('scans.failed_whole'));
      }
    } finally {
      working.current = false;
      if (alive.current) {
        setMaking(null);
        // The Stop button goes, so the focus goes to Download when the PDF is ready, else back to Make.
        focusNext.current = ['download', 'make'];
      }
    }
  };

  const download = () => {
    const current = outcomeRef.current;
    if (current?.kind !== 'ready') return;
    save(scanFileName(title), current.bytes);
    setOutcome({ ...current, downloaded: true });
  };

  const leave = () => {
    stop.current = true;
    onClose();
  };

  const requestClose = () => {
    const current = outcomeRef.current;
    const held = storeRef.current.entries.length > 0 || storeRef.current.removed !== null;
    const downloaded = current?.kind === 'ready' && current.downloaded;
    if (held && !downloaded) {
      setAsking(true);
      return;
    }
    leave();
  };

  // The workspace asked to close this tool for another one chosen from the menu: what would be lost is asked about
  // first, and pages that were already downloaded or never chosen close at once.
  // Mounted with a leave already asked (the choice made while the lazy chunk loaded): the count must exceed the
  // seen one, so a count already standing counts as the leave to honour now, not as one already answered.
  const leaveOnMount = leaveAsked ?? 0;
  const leaveAskedSeen = useRef(leaveOnMount > 0 ? leaveOnMount - 1 : 0);
  useEffect(() => {
    const count = leaveAsked ?? 0;
    if (count <= leaveAskedSeen.current) return;
    leaveAskedSeen.current = count;
    requestClose();
    // requestClose reads the refs of the latest render, so the counter alone decides when it is asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaveAsked]);

  const busy = making !== null;
  const { entries } = store;
  const hasPages = entries.length > 0;
  const ready = outcome?.kind === 'ready' ? outcome : null;
  // Pages are prepared, and a made PDF has not been downloaded: leaving now loses them, as Close asks.
  const prepared = (hasPages || store.removed !== null) && !(ready !== null && ready.downloaded);
  // The host asks before it leaves the draft, and the browser asks before the tab is closed.
  useEffect(() => {
    if (onHeld === undefined) return undefined;
    onHeld(prepared);
    return () => { onHeld(false); };
  }, [onHeld, prepared]);
  useEffect(() => {
    if (!prepared) return undefined;
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [prepared]);
  // A page's colour may be chosen only once both its pictures are drawn; All waits for every page.
  const drawn = (id: string): boolean => views[id]?.grey.status === 'ready' && views[id]?.black_white.status === 'ready';
  const allDrawn = hasPages && entries.every((e) => drawn(e.page.id));
  // Make waits until every page's chosen picture, in its present turn, cut and colour, has been drawn, whether or not
  // one was drawn before. The line beside Make counts the pages whose picture is still being prepared.
  const pictureStatus = (entry: Entry): 'wait' | 'ready' | 'failed' => views[entry.page.id]?.[entry.colour]?.status ?? 'wait';
  const allPictured = hasPages && entries.every((e) => pictureStatus(e) === 'ready');
  const pendingPictures = entries.filter((e) => pictureStatus(e) !== 'ready').length;
  const failedPictures = entries
    .map((e, i) => ({ n: i + 1, id: e.page.id, colour: e.colour, status: pictureStatus(e) }))
    .filter((one) => one.status === 'failed');

  return (
    <section className="scans" ref={rootRef} aria-labelledby={headingId}>
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className="scans__heading">{t('scans.open')}</h2>
      <p className="scans__intro">{t('scans.intro')}</p>
      <p className="scans__kept">{t('scans.not_kept')}</p>
      {/* The browser's own file control writes English on a Hindi screen, so the shared button carries the words. */}
      <div className="scans__file">
        <FileButton label={t('scans.add')} id={inputId} inputRef={fileInput} multiple accept={ACCEPT}
          disabled={reading !== null || busy} onChange={(e) => { void choose(e.currentTarget.files); }} />
      </div>
      {refusals.length > 0 && (
        <div role="alert" className="scans__alert">
          {refusals.map((text, i) => <p key={i}>{text}</p>)}
        </div>
      )}
      {/* Always on the screen, so that a removal is spoken. The line stays while the page can be put back. */}
      <div aria-live="polite" className="scans__removed">
        {store.removed && (
          <>
            <span>{t('scans.removed', { n: store.removed.index + 1 })}</span>
            <button type="button" className="scans__btn" data-focus="put-back" disabled={busy} onClick={putBack}>
              {t('scans.put_back')}
            </button>
          </>
        )}
      </div>

      {(hasPages || store.removed) && (
        <>
          <h3 className="scans__sub">{t('scans.pages')}</h3>
          <ol className="scans__list">
            {entries.map((entry, i) => {
              const id = entry.page.id;
              return (
                <ScanPageCard
                  key={id}
                  t={t}
                  page={entry.page}
                  edits={entry.edits}
                  n={i + 1}
                  first={i === 0}
                  last={i === entries.length - 1}
                  pictures={views[id] ?? WAITING}
                  colour={entry.colour}
                  colourReady={drawn(id)}
                  paper={paper}
                  trimOpen={trimOpen === id}
                  disabled={busy}
                  onColour={(next) => { changeColour(id, next); }}
                  onRetry={(which) => { retry(id, which); }}
                  onTurn={(by) => { turnPage(id, by); }}
                  onMove={(step) => { movePage(id, step); }}
                  onRemove={() => { removePage(id); }}
                  onTrim={() => { setTrimOpen((open) => (open === id ? null : id)); }}
                  onEdit={(change) => { editPage(id, change); }}
                  onReset={() => { editPage(id, (edits) => ({ ...edits, tilt: 0, crop: { top: 0, right: 0, bottom: 0, left: 0 } })); }}
                />
              );
            })}
          </ol>
          <div className="scans__all-colour">
            <button type="button" className="scans__btn" disabled={busy || !allDrawn} aria-describedby={!allDrawn ? allWaitId : undefined} onClick={allBlackWhite}>{t('scans.all_bw')}</button>
            {colourUndo !== null && (
              <button type="button" className="scans__btn" disabled={busy} onClick={undoColours}>{t('scans.undo')}</button>
            )}
            {!allDrawn && <p id={allWaitId} className="scans__help">{t('scans.all_colour_wait')}</p>}
            <p className="scans__help">{t('scans.bw_warning')}</p>
          </div>
        </>
      )}

      {hasPages && (
        <>
          <ScanSettings
            t={t}
            paper={paper}
            limit={limit}
            limitBad={limitBad}
            disabled={busy}
            limitRef={limitInput}
            onPaper={changePaper}
            onLimit={changeLimit}
          />
          {making ? (
            <div className="scans__making">
              <button type="button" className="scans__btn" data-focus="stop" onClick={() => { stop.current = true; }}>{t('scans.cancel')}</button>
            </div>
          ) : (
            <>
              {!allPictured && (
                <div id={makeWaitId} className="scans__help">
                  {failedPictures.length > 0
                    ? failedPictures.map((one) => (
                      <p key={one.n} className="scans__help">
                        <span>{t(one.colour === 'grey' ? 'scans.make_picture_failed_grey' : 'scans.make_picture_failed', { n: one.n })}</span>{' '}
                        <button
                          type="button"
                          className="scans__btn"
                          aria-label={t('scans.on_page', { action: t('scans.retry_picture'), n: one.n })}
                          onClick={() => { retry(one.id, one.colour); }}
                        >
                          {t('scans.retry_picture')}
                        </button>
                      </p>
                    ))
                    : <p className="scans__help">{t('scans.make_picture_wait', { n: pendingPictures, total: entries.length })}</p>}
                </div>
              )}
              <button type="button" className={ready ? 'scans__btn' : 'btn-primary'} data-focus="make" disabled={reading !== null || !allPictured} aria-describedby={!allPictured ? makeWaitId : undefined} onClick={() => { void make(); }}>
                {t('scans.make')}
              </button>
            </>
          )}
        </>
      )}

      {/* Always on the screen, so that what is said is read out. Its text is also what is shown: reading, progress, stop, changes, failures and ready. */}
      <div role="status" aria-live={notice.quiet ? 'off' : 'polite'} className="scans__notice">{notice.text}</div>
      {ready && (
        <div className="scans__result">
          <ul className="scans__report">
            {ready.lines.map((line, i) => (
              <li key={i}>
                <span className="scans__word">{line.met === null ? t('scans.note') : line.met ? t('scans.met') : t('scans.not_met')}</span>{' '}
                <span>{t(line.key, line.params)}</span>
              </li>
            ))}
          </ul>
          <button type="button" className="btn-primary" data-focus="download" onClick={download}>{t('scans.download')}</button>
        </div>
      )}

      <div className="scans__actions">
        <button type="button" className="scans__btn" data-focus="close" onClick={requestClose}>{t('scans.close')}</button>
      </div>
      {asking && (
        <div role="group" aria-labelledby={askId} className="scans__ask">
          <p id={askId}>{t('scans.close_ask')}</p>
          <button type="button" className="scans__btn" onClick={leave}>{t('scans.close_yes')}</button>
          <button
            type="button"
            ref={noRef}
            className="scans__btn"
            onClick={() => {
              setAsking(false);
              focusNext.current = ['close'];
              onStay?.();
            }}
          >
            {t('scans.close_no')}
          </button>
        </div>
      )}
    </section>
  );
};
