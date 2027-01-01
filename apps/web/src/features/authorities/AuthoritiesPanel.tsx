// Authorities: search Indian Kanoon, add a hit or a pasted link, and keep the
// matter's authority list with its identity status. The panel is controlled: it
// holds no store and makes no request of its own, every action is a prop.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { screenDateBy } from '@arzi/core/screenDate';
import type { CSSProperties, FC } from 'react';
import type { AuthoritiesPanelProps, CallResult } from '../../contract';
import type { T } from '../../contractNext';
import type { IkAttribution, IkSearchResponse } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import { showInLang, useT } from '../../i18n/language';
import { useTouchScreen } from '../dictation/dictationScreen';
import { useWide } from '../../ui/useWide';
import { IkCreditMark, safeHref } from './IkNotice';
import { CheckedTick, useChecked } from '../matter/CheckedTick';
import { warningKeys } from '../matter/MaskPreview';
import type { HeldText } from './heldText';
import { heldTicket } from '../../app/useAuthorities';
import { ManualConfirmForm } from './ManualConfirmForm';
import { acceptedManualConfirmation } from '@arzi/core/exportGate';
import { orderCitationText } from '@arzi/core/reportOrder';
import { useReportOrder } from '../settings/reportOrderStore';
// N5: a refused search is told from its code, in the advocate's words, and never in the relay's own English.
import { isKnownFaultCode, relayFault } from '@arzi/core/relayFaults';
import type { RelayFault } from '@arzi/core/relayFaults';
import { RelayFaultNotice } from '../../ui/RelayFaultNotice';
import { Icon } from '../../ui/Icon';
import { announce } from '../../ui/announce';

/** The identity badges. 'pending' is what the list shows until the lookup answers. Keys: the words are read at render. */
const IDENTITY_KEYS: Record<AuthorityEntry['identity'], string> = {
  pending: 'authorities.identity.pending',
  found: 'authorities.identity.found',
  details_differ: 'authorities.identity.details_differ',
  not_found: 'authorities.identity.not_found',
  lookup_failed: 'authorities.identity.lookup_failed',
  not_checked: 'authorities.identity.not_checked',
};

const panelStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%' };

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

// The rows sit in the card below: the card draws the edge, only the lines between rows remain.
const rowListStyle: CSSProperties = {
  ...listStyle,
  margin: '8px 0',
  background: 'transparent',
  border: 'none',
  borderRadius: 0,
  boxShadow: 'none',
};

const rowItemStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  padding: '14px 0',
};

const rowStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  maxWidth: '100%',
};

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  flex: '1 1 160px',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: '1rem',
};

const labelStyle: CSSProperties = { display: 'block', fontSize: '0.875rem', marginBottom: 4, flexBasis: '100%' };

// Decision 24: one column, so the field takes its own row and Search stands below it on every width; the hint is a
// line under the field that the field points at with aria-describedby.
const searchFormStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 6,
  maxWidth: '100%',
};

const searchFieldStyle: CSSProperties = { ...controlStyle, flex: 'none', width: '100%' };

const searchHintStyle: CSSProperties = { margin: 0, fontSize: '0.875rem', maxWidth: '100%', overflowWrap: 'anywhere' };

// A heading that a reader moves to after the block above it: twenty pixels of room keeps the two from running together.
const sectionHeadingStyle: CSSProperties = { margin: '20px 0 8px', display: 'flex', alignItems: 'center', gap: 8 };

const titleStyle: CSSProperties = { fontWeight: 600, overflowWrap: 'anywhere' };

const metaStyle: CSSProperties = { fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' };

// An extract on a phone is three lines until the advocate asks for the rest (item 14); "More" opens it in full.
// The folding itself is the phone-only .authorities-snippet--clamped rule in global.css, so a laptop is unchanged.
const snippetStyle: CSSProperties = { margin: '4px 0', overflowWrap: 'anywhere' };
// About three lines of the extract at the width of a phone panel. The fold is decided from the rendered box; this
// length is only the fallback where no box can be measured (jsdom reports zero heights), so a test still sees More
// on a long extract and none on a short one.
const SNIPPET_MORE_AT = 120;

/** Whether two measured overflow maps say the same thing; a re-check that changes nothing keeps the old state. */
const sameOverflow = (a: Readonly<Record<string, boolean>>, b: Readonly<Record<string, boolean>>): boolean => {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => a[key] === b[key]);
};

const badgeStyle: CSSProperties = { marginRight: 8 };

const attributionStyle: CSSProperties = { fontSize: '0.75rem', color: 'var(--ink-soft)', margin: '4px 0', overflowWrap: 'anywhere' };

const alertStyle: CSSProperties = { margin: '6px 0', color: 'var(--danger)', overflowWrap: 'anywhere' };

const heldStyle: CSSProperties = { margin: '6px 0', color: 'var(--warn)', overflowWrap: 'anywhere' };

const noticeStyle: CSSProperties = { margin: '6px 0', color: 'var(--ok)', overflowWrap: 'anywhere' };

const emptyStyle: CSSProperties = { margin: 0 };

/** The Indian Kanoon attribution. Its wording and address come from the response or the prop, never from here. */
const Attribution = ({ attribution }: { attribution: IkAttribution }) => {
  const href = safeHref(attribution.url);
  return (
    <p style={attributionStyle}>
      {href === null ? <span>{attribution.text}</span> : (
        <a href={href} target="_blank" rel="noreferrer noopener" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
          {attribution.text}
        </a>
      )}
    </p>
  );
};

const badgeTone = (identity: AuthorityEntry['identity']): string => {
  switch (identity) {
    case 'found':
      return 'badge badge--ok';
    case 'details_differ':
      return 'badge badge--warn';
    case 'not_found':
    case 'lookup_failed':
      return 'badge badge--danger';
    case 'pending':
    case 'not_checked':
      return 'badge';
  }
};

const IdentityBadge = ({ identity }: { identity: AuthorityEntry['identity'] }) => {
  const t = useT();
  return <span className={badgeTone(identity)} style={badgeStyle}>{t(IDENTITY_KEYS[identity])}</span>;
};

type SearchError = Extract<CallResult<IkSearchResponse>, { ok: false }>;

/**
 * A line the panel wrote itself, or one an answer brought: a key is read in the interface language at render, so a change
 * of the language while the line is shown is enough. Text that came from the relay is data and stays as it is.
 */
type Line = { key: string } | { text: string };

const lineText = (line: Line, t: T): string => ('key' in line ? t(line.key) : showInLang(t, line.text));

/** A refused query: the remove-names instruction for an unmasked name, else the relay's refusal in the advocate's
 *  words. The relay's own message is English and speaks to the owner, so it is never shown. */
const searchErrorLine = (answer: SearchError, blocked: readonly string[]): Line | RelayFault =>
  answer.code === 'unmasked_name'
    ? (blocked.includes(answer.message) ? { text: answer.message } : { key: 'authorities.search.remove_names' })
    : relayFault('ik', answer.code);

/** A refused link lookup: the relay's code when it sent one, else the panel's own line for that press. */
const linkErrorLine = (answer: { message: string; code?: string }): Line | RelayFault =>
  answer.code !== undefined && isKnownFaultCode(answer.code) ? relayFault('ik', answer.code) : { text: answer.message };

type AuthoritiesHeldProps = Omit<AuthoritiesPanelProps, 'onSearch'> & {
  onSearch(q: string, page: number, confirmed?: string, retry?: () => void): Promise<CallResult<IkSearchResponse>>;
  /** Parts of a name or numbers still visible in the query; the search waits for the tick of this exact text. */
  searchHold?(query: string): HeldText | null;
  /**
   * True when Indian Kanoon is not set up. Only what needs the service goes: the search box and its results (so no
   * judgment can be added from a search). The list, its retry, open and remove buttons, the link box and the plain
   * notice above the panel all stay, because every one of them is a local action that costs nothing, and removing a
   * marker is the only way an advocate can clear a citation that holds the download back.
   */
  ikNotConnected?: boolean;
  /** The judgment whose marked passage is not yet in the petition: offers a plain link to its marked passages beside the badge. */
  reviseGroundsId?: string | null;
  onReviseGrounds?(authorityId: string, title: string): void;
};

export const AuthoritiesPanel: FC<AuthoritiesHeldProps> = ({
  entries,
  attribution,
  registerHasParty,
  onSearch,
  onAddHit,
  onAddLink,
  onRemove,
  onOpen,
  searchHold,
  ikNotConnected,
  onManualConfirm,
  reviseGroundsId,
  onReviseGrounds,
}: AuthoritiesHeldProps) => {
  const t = useT();
  const [reportOrder] = useReportOrder();
  const ids = { query: useId(), link: useId(), results: useId(), list: useId(), hint: useId() };
  // True on a laptop; false on a phone, where item 14's keyboard and scroll apply.
  const wide = useWide('(min-width: 640px)');
  const touch = useTouchScreen();
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  const queryRef = useRef<HTMLInputElement>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  // Each search that found judgments raises this count, so the same scroll and blur run after every one of them.
  const [landAtResults, setLandAtResults] = useState(0);
  const landedAt = useRef(0);
  // The extracts the advocate opened with "More", by judgment id. A new search keeps what is already open.
  const [openSnippets, setOpenSnippets] = useState<Readonly<Record<string, boolean>>>({});
  // On a phone, whether each closed extract overflows the three-line fold, by judgment id, as measured from the
  // rendered box. Missing while unmeasured; false once it is known to fit, which removes the fold and draws no More.
  const [snippetOverflow, setSnippetOverflow] = useState<Readonly<Record<string, boolean>>>({});
  const resultsListRef = useRef<HTMLUListElement>(null);

  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [results, setResults] = useState<IkSearchResponse | null>(null);
  const [searchError, setSearchError] = useState<Line | RelayFault | null>(null);
  const [searching, setSearching] = useState(false);
  const [hitNotice, setHitNotice] = useState<Line | null>(null);
  // True once a judgment was added in this panel: the line under the list says only marked passages are used.
  const [passageOfferOn, setPassageOfferOn] = useState(false);

  const held = searchHold?.(query) ?? null;
  const ticket = held === null ? null : heldTicket(held, [query]);
  const checked = useChecked(ticket);

  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState<Line | RelayFault | null>(null);
  const [linkNotice, setLinkNotice] = useState<Line | null>(null);
  const [addingLink, setAddingLink] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const manualButtonRef = useRef<HTMLButtonElement>(null);
  const wasManualOpen = useRef(false);
  const [manualError, setManualError] = useState<string | null>(null);

  // Each search takes a ticket; only the latest one's answer is shown, so an older answer that arrives later never
  // overwrites a newer query's results.
  const searchSeq = useRef(0);
  // The search last sent and the search whose results stand on screen. Try again repeats the first and Next page goes
  // on with the second, whatever has been typed in the box since.
  const asked = useRef<{ text: string; page: number; confirmed?: string }>({ text: '', page: 0 });
  const shown = useRef<{ text: string; confirmed?: string }>({ text: '' });
  /** The tick that goes with a repeated text: the one on screen when the box still holds it, else the one it went with. */
  const tickFor = (sent: { text: string; confirmed?: string }): string | undefined =>
    (sent.text !== query ? sent.confirmed : ticket !== null && checked.checked ? ticket : undefined);
  const runSearchRef = useRef<(text: string, wantedPage: number, confirmed?: string) => Promise<void>>(
    () => Promise.resolve());
  const runSearch = async (text: string, wantedPage: number, confirmed?: string): Promise<void> => {
    const seq = searchSeq.current + 1;
    searchSeq.current = seq;
    const sent = { text, page: wantedPage, ...(confirmed === undefined ? {} : { confirmed }) };
    asked.current = sent;
    setSearching(true);
    setSearchError(null);
    setHitNotice(null);
    // The search of the newest render: the names answered on the card are read by it, not by the one that was held.
    const again = (): void => { void runSearchRef.current(text, wantedPage, confirmed); };
    try {
      const answer = confirmed === undefined ? await onSearch(text, wantedPage, undefined, again)
        : await onSearch(text, wantedPage, confirmed, again);
      if (seq !== searchSeq.current) return;
      if (answer.ok) {
        shown.current = sent;
        setResults(answer.data);
        setPage(wantedPage);
        if (answer.data.hits.length > 0) setLandAtResults((count) => count + 1);
        // The list is drawn silently: a screen reader is told what arrived.
        const found = answer.data.hits.length;
        announce(found > 0 ? `${t('authorities.search.results')}: ${found}`
          : t(wantedPage === 0 ? 'authorities.search.no_results_first' : 'authorities.search.no_results'));
      } else if (!(answer.code === 'unmasked_name' && answer.message === '' && answer.retryable)) {
        // A held query is answered once the name card is done: nothing is shown as a refusal here.
        setSearchError(searchErrorLine(answer, [t('case_register.missing'), t('case_register.send_unread')]));
      }
    } catch {
      if (seq === searchSeq.current) setSearchError({ key: 'authorities.search.failed' });
    } finally {
      if (seq === searchSeq.current) setSearching(false);
    }
  };

  runSearchRef.current = runSearch;

  // Item 14: after a search that found judgments on a phone, the keyboard goes down (the field that had the focus
  // lets it go) and the "Search results" heading comes to the top, so the first authority is on the screen. On a
  // laptop the results already stand beside the search box and the page stays where it is.
  useEffect(() => {
    if (manualOpen) {
      wasManualOpen.current = true;
      return;
    }
    if (!wasManualOpen.current) return;
    wasManualOpen.current = false;
    manualButtonRef.current?.focus();
  }, [manualOpen]);

  useEffect(() => {
    if (landAtResults === 0 || landAtResults === landedAt.current || wide) return;
    landedAt.current = landAtResults;
    const heading = resultsHeadingRef.current;
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      // The heading brings no keyboard up: the focus Next page gave it stays.
      if (document.activeElement !== heading) document.activeElement.blur();
    } else {
      queryRef.current?.blur();
    }
    if (heading === null || typeof heading.scrollIntoView !== 'function') return;
    heading.scrollIntoView({ block: 'start' });
    // The page lands on a whole pixel: a heading whose top falls between two pixels is otherwise scrolled a fraction
    // of a pixel past the top edge, and its first line is cut by that fraction. It goes back down to the pixel above.
    const top = heading.getBoundingClientRect().top;
    if (top < 0 && top > -1) {
      try {
        window.scrollTo(0, Math.floor(window.scrollY + top));
      } catch {
        // A browser that will not scroll keeps the heading where scrollIntoView put it.
      }
    }
  }, [landAtResults, wide]);

  // Item 14, measured: a phone folds an extract to three lines only when it really overflows three lines, and "More"
  // is drawn on that same overflow, so a short extract that wraps past three lines is never cut with no way to open.
  // While a closed extract is still unmeasured it carries the fold so its full height can be read; a closed extract
  // that fits has no fold, so the read puts it on for that turn only. Where no box can be measured (jsdom reports
  // zero heights) the length of about three lines decides. Resize, a late font load, a language switch and new
  // results all re-check, because text size and width both move the line count.
  useLayoutEffect(() => {
    const measure = (): void => {
      if (wide) return;
      const list = resultsListRef.current;
      if (list === null) return;
      const next: Record<string, boolean> = {};
      list.querySelectorAll<HTMLParagraphElement>('p[data-snippet]').forEach((el) => {
        const docId = el.dataset.snippet;
        if (docId === undefined) return;
        if (el.dataset.snippetOpen === 'true') {
          // An open extract keeps its "Less" control; once it closes, the next measure reads its fold afresh.
          next[docId] = true;
          return;
        }
        const fold = 'authorities-snippet--clamped';
        const added = !el.classList.contains(fold);
        if (added) el.classList.add(fold);
        next[docId] = el.clientHeight > 0 ? el.scrollHeight > el.clientHeight
          : (el.textContent ?? '').length > SNIPPET_MORE_AT;
        if (added) el.classList.remove(fold);
      });
      setSnippetOverflow((prev) => (sameOverflow(prev, next) ? prev : next));
    };
    measure();
    window.addEventListener('resize', measure);
    const fonts = (document as Document & { fonts?: EventTarget }).fonts;
    fonts?.addEventListener?.('loadingdone', measure);
    return () => {
      window.removeEventListener('resize', measure);
      fonts?.removeEventListener?.('loadingdone', measure);
    };
  }, [results, wide, openSnippets, t]);

  const addLink = async (): Promise<void> => {
    const url = link.trim();
    setLinkError(null);
    setLinkNotice(null);
    if (url.length === 0) {
      setLinkError({ key: 'authorities.link.empty' });
      return;
    }
    // Add link is disabled while it runs, and a disabled button drops the focus. A touch screen is left alone.
    if (wide && !touch) linkRef.current?.focus();
    setAddingLink(true);
    try {
      const answer = await onAddLink(url);
      if (answer.ok) {
        const already = (answer as { alreadyListed?: boolean }).alreadyListed === true;
        // Only the address that was looked up is cleared: another typed while it ran stays in the box.
        if (!already) {
          setLink((typed) => (typed.trim() === url ? '' : typed));
          setPassageOfferOn(true);
        }
        setLinkNotice({ key: already ? 'authorities.link.duplicate' : 'authorities.link.added' });
      } else {
        setLinkError(linkErrorLine(answer));
      }
    } catch {
      setLinkError({ key: 'authorities.link.failed' });
    } finally {
      setAddingLink(false);
    }
  };

  // The attribution beside the list is the one the workspace last saw, unless the
  // results above already show exactly it.
  const listAttribution =
    attribution &&
    !(results && results.attribution.text === attribution.text && results.attribution.url === attribution.url)
      ? attribution
      : null;

  // A list entry exists only from a search or a pasted Indian Kanoon link, so any entry means their data is shown here.
  const entriesCameFromIk = entries.some((entry) => entry.authority.ikDocId.trim() !== '');
  // The search answer as one polite status line that is on the page before and after every search.
  const resultsShown = results !== null && !(searchError && results.hits.length === 0);
  const resultsStatus = searching ? t('authorities.search.searching')
    : results === null || !resultsShown ? ''
    : results.hits.length > 0 ? `${t('authorities.search.results')}: ${results.hits.length}`
    : t(page === 0 ? 'authorities.search.no_results_first' : 'authorities.search.no_results');

  return (
    <div style={panelStyle}>
      {/* Search and its results need Indian Kanoon. With the service not set up only these go: everything below them is
          local and stays, so the list can still be read, opened and pruned, and a judgment can still be added by its
          address. */}
      {ikNotConnected === true ? null : (
      <>
      <section className="card" style={{ padding: '0 16px 16px' }} aria-label={t('authorities.title')}>
        <h2 id={`${ids.query}-heading`} className="section-title" style={sectionHeadingStyle}>
          <Icon name="search" size={18} />
          {t('authorities.search.heading')}
        </h2>
        {/* A register with no party in it cannot mask a query, so a search would be refused before it left the browser.
            The box says that in plain words and asks for the party first, instead of offering a search that cannot run. */}
        {registerHasParty === false ? (
          <p role="status" style={noticeStyle}>{t('s2cite.ik.party_first')}</p>
        ) : (
        <form
          style={searchFormStyle}
          onSubmit={(event) => {
            event.preventDefault();
            if (held !== null && !checked.checked) return;
            // Search is disabled while it runs, and a disabled button drops the focus. A phone is left alone: the box
            // would bring the keyboard up.
            // On a touch screen that would open the keyboard over the results.
            if (wide && !touch) queryRef.current?.focus();
            if (query.trim() === '') {
              setHitNotice(null);
              setSearchError({ key: 'authorities.search.empty_query' });
              return;
            }
            void runSearch(query, 0, ticket !== null && checked.checked ? ticket : undefined);
          }}
        >
          {/* Decision 24: the field keeps a row of its own, the hint stands under it in words a reader hears through
              aria-describedby, and Search sits below so a phone never cuts the field or the button short. */}
          <input
            id={ids.query}
            ref={queryRef}
            style={searchFieldStyle}
            type="search"
            aria-label={t('authorities.search.heading')}
            aria-describedby={ids.hint}
            placeholder={t('authorities.search.placeholder')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <p id={ids.hint} className="muted" style={searchHintStyle}>{t('authorities.search.placeholder')}</p>
          <button type="submit" className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            disabled={searching || (held !== null && !checked.checked)}>
            <Icon name="search" size={18} />
            {t('authorities.search.submit')}
          </button>
        </form>
        )}
        {registerHasParty === false ? null : (
          <p role="status" aria-live="polite" data-search-results-status style={emptyStyle}
            className={searching || (results !== null && resultsShown && results.hits.length === 0) ? 'muted' : 'visually-hidden'}>
            {resultsStatus}
          </p>
        )}
        {held !== null && registerHasParty !== false ? (
          <div>
            {held.names.length > 0 ? (
              <p style={heldStyle}>
                {t(held.names.length === 1 ? 'authorities.search.held_name_one' : 'authorities.search.held_name_many',
                  { word: held.names[0] ?? '', words: held.names.join(', ') })}
              </p>
            ) : null}
            {held.numbers.map((kind) => (
              <p key={kind} style={heldStyle}>{t(warningKeys[kind])}</p>
            ))}
            <CheckedTick state={checked} t={t} disabled={searching} />
          </div>
        ) : null}
        {searchError ? ('keys' in searchError ? (
          <RelayFaultNotice fault={searchError} onTryAgain={() =>
            void runSearch(asked.current.text, asked.current.page, tickFor(asked.current))} />
        ) : (
          <p role="alert" style={alertStyle}>
            {lineText(searchError, t)}
          </p>
        )) : null}
      </section>

      {results && !(searchError && results.hits.length === 0) ? (
        <section className="card" style={{ padding: '0 16px 16px' }} aria-labelledby={`${ids.results}-heading`}>
          <h3 id={`${ids.results}-heading`} ref={resultsHeadingRef} tabIndex={-1} className="section-title" style={sectionHeadingStyle}>
            <Icon name="file-text" size={18} />
            {t('authorities.search.results')}
          </h3>
          {/* Their terms: the logo stands on top of the results, once for the panel. The attribution line below carries
              the same words as text, so the logo is drawn alone here. */}
          <IkCreditMark attribution={results.attribution} showWords={false} />
          <Attribution attribution={results.attribution} />
          {results.permissions.allowModelTransfer ? null : <p className="muted" style={metaStyle}>{t('authorities.search.model_blocked')}</p>}
          {results.permissions.allowSessionCache ? null : <p className="muted" style={metaStyle}>{t('authorities.search.not_cached')}</p>}
          <ul ref={resultsListRef} aria-label={t('authorities.search.results')} className="row-list" style={rowListStyle}>
            {results.hits.map((hit) => {
              const listed = entries.some((entry) => entry.authority.ikDocId.trim() !== ''
                && entry.authority.ikDocId.trim() === hit.docId.trim());
              const open = openSnippets[hit.docId] === true;
              // A phone folds an extract to three lines when it really overflows, and "More" opens it in full.
              // Missing means the measurement has not run yet: the fold stands ready to be measured, and More is
              // drawn as soon as the overflow is known, so a folded extract always has a way to open it.
              const overflow = snippetOverflow[hit.docId];
              const longExtract = !wide && overflow === true;
              const clamped = !wide && !open && overflow !== false;
              return (
              <li key={hit.docId} style={rowItemStyle}>
                <div style={titleStyle}>{hit.title}</div>
                <div className="muted figures" style={metaStyle}>{[hit.court, screenDateBy(hit.date, t), hit.citation].filter(Boolean).join(' · ')}</div>
                <p data-snippet={hit.docId} data-snippet-open={open ? 'true' : undefined}
                  className={clamped ? 'authorities-snippet--clamped' : undefined} style={snippetStyle}>{hit.snippet}</p>
                {longExtract ? (
                  <button type="button" aria-expanded={open}
                    onClick={() => setOpenSnippets((prev) => ({ ...prev, [hit.docId]: !open }))}>
                    {t(open ? 'design_m.less' : 'design_m.more')}
                  </button>
                ) : null}
                <button type="button" onClick={() => {
                  if (listed) {
                    setHitNotice({ key: 'authorities.link.duplicate' });
                    return;
                  }
                  setHitNotice(null);
                  void (async () => {
                    await onAddHit(hit);
                    setPassageOfferOn(true);
                    announce(t('authorities.link.added'));
                  })();
                }}>
                  {t('authorities.search.add')}
                </button>
              </li>
              );
            })}
          </ul>
          {hitNotice ? (
            <p role="status" style={noticeStyle}>
              {lineText(hitNotice, t)}
            </p>
          ) : null}
          {results.hits.length === 0 ? null : (
            <button type="button"
              disabled={searching || (shown.current.text === query && held !== null && !checked.checked)}
              onClick={() => {
                // Next page is disabled while it runs and would drop the focus: the new results start at the heading.
                resultsHeadingRef.current?.focus({ preventScroll: true });
                void runSearch(shown.current.text, page + 1, tickFor(shown.current));
              }}>
              {t('authorities.search.next_page')}
            </button>
          )}
        </section>
      ) : null}
      </>
      )}

      <section className="card" style={{ padding: '0 16px 16px' }} aria-labelledby={`${ids.link}-heading`}>
        <h2 id={`${ids.link}-heading`} className="section-title" style={sectionHeadingStyle}>
          <Icon name="external-link" size={18} />
          {t('authorities.link.heading')}
        </h2>
        <div style={rowStyle}>
          <label style={labelStyle} htmlFor={ids.link}>
            {t('authorities.link.label')}
          </label>
          <input
            id={ids.link}
            ref={linkRef}
            style={controlStyle}
            type="text"
            value={link}
            onChange={(event) => setLink(event.target.value)}
          />
          <button type="button" disabled={addingLink} onClick={() => void addLink()}>
            {t('authorities.link.submit')}
          </button>
        </div>
        {linkError ? ('keys' in linkError ? (
          <RelayFaultNotice fault={linkError} onTryAgain={() => void addLink()} />
        ) : (
          <p role="alert" style={alertStyle}>
            {lineText(linkError, t)}
          </p>
        )) : null}
        {linkNotice ? (
          <p role="status" style={noticeStyle}>
            {lineText(linkNotice, t)}
          </p>
        ) : null}
      </section>

      {onManualConfirm === undefined ? null : (
        <section className="card" style={{ padding: 16 }}
          aria-label={manualOpen ? t('authorities.manual.open') : undefined}>
          {manualError !== null ? <p role="alert" style={alertStyle}>{manualError}</p> : null}
          {manualOpen ? (
            <ManualConfirmForm
              citation=""
              onConfirm={(citation, entry) => {
                if (onManualConfirm === undefined) return;
                void (async () => {
                  try {
                    const result = await onManualConfirm(citation, entry);
                    if (result === undefined || result.ok) {
                      setManualError(null);
                      setPassageOfferOn(true);
                      setManualOpen(false);
                      return;
                    }
                    setManualError(t(result.code === 'ik_listed'
                      ? 'authorities.manual.problem.ik_listed' : 'authorities.manual.problem.failed'));
                  } catch {
                    setManualError(t('authorities.manual.problem.failed'));
                  }
                })();
              }}
              onCancel={() => { setManualOpen(false); setManualError(null); }}
            />
          ) : (
            <button ref={manualButtonRef} type="button" onClick={() => { setManualError(null); setManualOpen(true); }}>
              {t('authorities.manual.open')}
            </button>
          )}
        </section>
      )}

      <section className="card" style={{ padding: '0 16px 16px' }} aria-labelledby={`${ids.list}-heading`}>
        <h2 id={`${ids.list}-heading`} ref={listHeadingRef} tabIndex={-1} className="section-title" style={sectionHeadingStyle}>
          <Icon name="book-open" size={18} />
          {t('authorities.title')}
        </h2>
        {passageOfferOn ? (
          <p role="status" style={{ margin: '0 0 8px', fontSize: 14 }}>{t('authorities.passage_offer')}</p>
        ) : null}
        {/* Every entry in this list was added from Indian Kanoon, so the logo stands on top of the list itself. */}
        {entriesCameFromIk ? <IkCreditMark attribution={attribution} showWords={false} /> : null}
        {listAttribution ? <Attribution attribution={listAttribution} /> : null}
        {entries.length === 0 ? (
          <p className="muted" style={emptyStyle}>{t('authorities.empty')}</p>
        ) : (
          <ul aria-label={t('authorities.title')} className="row-list" style={rowListStyle}>
            {entries.map((entry) => {
              // The same rule the export gate reads: a manual record on an Indian Kanoon entry is not shown as
              // confirmed, and the row keeps its normal Indian Kanoon state.
              const confirmed = acceptedManualConfirmation(entry);
              return (
              <li key={entry.authority.id} style={rowItemStyle}>
                <div style={titleStyle}>{entry.authority.title}</div>
                <div className="muted figures" style={metaStyle}>
                  {[orderCitationText(entry.authority.citation, reportOrder), entry.authority.court, screenDateBy(entry.authority.date, t)].filter(Boolean).join(' · ')}
                </div>
                <div style={{ margin: '6px 0' }}>
                  {confirmed === null ? (
                    <IdentityBadge identity={entry.identity} />
                  ) : (
                    <>
                      <span className="badge" style={badgeStyle}>{t('authorities.manual.badge_confirmed')}</span>
                      <p className="muted" style={metaStyle}>{t('authorities.manual.not_app_checked')}</p>
                      <p className="muted" style={metaStyle}>
                        {t('authorities.manual.paragraph_line', { paragraph: confirmed.paragraphNumber })}
                      </p>
                      <p style={metaStyle}>{confirmed.sourceUrl}</p>
                      <a href={confirmed.sourceUrl} target="_blank" rel="noopener noreferrer">
                        {t('authorities.manual.source_open')}
                      </a>
                    </>
                  )}
                  {entry.identity === 'lookup_failed' ? (
                    // The panel runs no lookup itself: opening the authority again is the
                    // workspace's retry path, which reads its details afresh.
                    <button type="button" onClick={() => onOpen(entry.authority.id)}>
                      {t('authorities.retry')}
                    </button>
                  ) : null}
                </div>
                <div style={rowStyle}>
                  {confirmed === null ? (
                    <button type="button" onClick={() => onOpen(entry.authority.id)}>
                      {t('authorities.open')}
                    </button>
                  ) : null}
                  {entry.passages.length > 0 ? (
                    <span className="badge badge--ok" style={badgeStyle}>{t('authorities.passage_marked')}</span>
                  ) : null}
                  {/* "Revise Grounds using this passage" stands once, in the Marked passages list beside the marked words;
                      here a plain link opens that judgment so its marked passages show. */}
                  {reviseGroundsId === entry.authority.id && onReviseGrounds !== undefined ? (
                    <button type="button" className="btn-quiet" onClick={() => onOpen(entry.authority.id)}>
                      {t('authorities.see_marked_passages')}
                    </button>
                  ) : null}
                  <button type="button" onClick={() => { listHeadingRef.current?.focus({ preventScroll: true }); onRemove(entry.authority.id); }}>
                    {t('authorities.remove')}
                  </button>
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
