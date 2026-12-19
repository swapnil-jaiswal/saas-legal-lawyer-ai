// Authorities: search Indian Kanoon, add a hit or a pasted link, and keep the
// matter's authority list with its identity status. The panel is controlled: it
// holds no store and makes no request of its own, every action is a prop.
import { useId, useState } from 'react';
import type { CSSProperties, FC } from 'react';
import type { AuthoritiesPanelProps, CallResult } from '../../contract';
import type { T } from '../../contractNext';
import type { IkAttribution, IkSearchResponse } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import { showInLang, useT } from '../../i18n/language';
import { IkCreditMark } from './IkNotice';
import { CheckedTick, useChecked } from '../matter/CheckedTick';
import { warningKeys } from '../matter/MaskPreview';
import type { HeldText } from './heldText';
import { heldTicket } from '../../app/useAuthorities';
// N5: a refused search is told from its code, in the advocate's words, and never in the relay's own English.
import { isKnownFaultCode, relayFault } from '@arzi/core/relayFaults';
import type { RelayFault } from '@arzi/core/relayFaults';
import { RelayFaultNotice } from '../../ui/RelayFaultNotice';
import { Icon } from '../../ui/Icon';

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
  fontSize: 16,
};

const labelStyle: CSSProperties = { display: 'block', fontSize: 14, marginBottom: 4, flexBasis: '100%' };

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

const searchHintStyle: CSSProperties = { margin: 0, fontSize: 14, maxWidth: '100%', overflowWrap: 'anywhere' };

// A heading that a reader moves to after the block above it: twenty pixels of room keeps the two from running together.
const sectionHeadingStyle: CSSProperties = { margin: '20px 0 8px', display: 'flex', alignItems: 'center', gap: 8 };

const titleStyle: CSSProperties = { fontWeight: 600, overflowWrap: 'anywhere' };

const metaStyle: CSSProperties = { fontSize: 13, overflowWrap: 'anywhere' };

const snippetStyle: CSSProperties = { margin: '4px 0', overflowWrap: 'anywhere' };

const badgeStyle: CSSProperties = { marginRight: 8 };

const attributionStyle: CSSProperties = { fontSize: 12, color: 'var(--ink-soft)', margin: '4px 0', overflowWrap: 'anywhere' };

const alertStyle: CSSProperties = { margin: '6px 0', color: 'var(--danger)', overflowWrap: 'anywhere' };

const heldStyle: CSSProperties = { margin: '6px 0', color: 'var(--warn)', overflowWrap: 'anywhere' };

const noticeStyle: CSSProperties = { margin: '6px 0', color: 'var(--ok)', overflowWrap: 'anywhere' };

const emptyStyle: CSSProperties = { margin: 0 };

/** The Indian Kanoon attribution. Its wording and address come from the response or the prop, never from here. */
const Attribution = ({ attribution }: { attribution: IkAttribution }) => (
  <p style={attributionStyle}>
    <a href={attribution.url} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
      {attribution.text}
    </a>
  </p>
);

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
const searchErrorLine = (answer: SearchError): Line | RelayFault =>
  answer.code === 'unmasked_name' ? { key: 'authorities.search.remove_names' } : relayFault('ik', answer.code);

/** A refused link lookup: the relay's code when it sent one, else the panel's own line for that press. */
const linkErrorLine = (answer: { message: string; code?: string }): Line | RelayFault =>
  answer.code !== undefined && isKnownFaultCode(answer.code) ? relayFault('ik', answer.code) : { text: answer.message };

type AuthoritiesHeldProps = Omit<AuthoritiesPanelProps, 'onSearch'> & {
  onSearch(q: string, page: number, confirmed?: string): Promise<CallResult<IkSearchResponse>>;
  /** Parts of a name or numbers still visible in the query; the search waits for the tick of this exact text. */
  searchHold?(query: string): HeldText | null;
  /**
   * True when Indian Kanoon is not set up. Only what needs the service goes: the search box and its results (so no
   * judgment can be added from a search). The list, its retry, open and remove buttons, the link box and the plain
   * notice above the panel all stay, because every one of them is a local action that costs nothing, and removing a
   * marker is the only way an advocate can clear a citation that holds the download back.
   */
  ikNotConnected?: boolean;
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
}: AuthoritiesHeldProps) => {
  const t = useT();
  const ids = { query: useId(), link: useId(), results: useId(), list: useId(), hint: useId() };

  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [results, setResults] = useState<IkSearchResponse | null>(null);
  const [searchError, setSearchError] = useState<Line | RelayFault | null>(null);
  const [searching, setSearching] = useState(false);
  const [hitNotice, setHitNotice] = useState<Line | null>(null);

  const held = searchHold?.(query) ?? null;
  const ticket = held === null ? null : heldTicket(held, [query]);
  const checked = useChecked(ticket);

  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState<Line | RelayFault | null>(null);
  const [linkNotice, setLinkNotice] = useState<Line | null>(null);
  const [addingLink, setAddingLink] = useState(false);

  const runSearch = async (text: string, wantedPage: number, confirmed?: string): Promise<void> => {
    setSearching(true);
    setSearchError(null);
    setHitNotice(null);
    try {
      const answer = confirmed === undefined ? await onSearch(text, wantedPage)
        : await onSearch(text, wantedPage, confirmed);
      if (answer.ok) {
        setResults(answer.data);
        setPage(wantedPage);
      } else {
        setSearchError(searchErrorLine(answer));
      }
    } catch {
      setSearchError({ key: 'authorities.search.failed' });
    } finally {
      setSearching(false);
    }
  };

  const addLink = async (): Promise<void> => {
    const url = link.trim();
    setLinkError(null);
    setLinkNotice(null);
    if (url.length === 0) {
      setLinkError({ key: 'authorities.link.empty' });
      return;
    }
    setAddingLink(true);
    try {
      const answer = await onAddLink(url);
      if (answer.ok) {
        const already = (answer as { alreadyListed?: boolean }).alreadyListed === true;
        if (!already) setLink('');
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
            void runSearch(query, 0, ticket !== null && checked.checked ? ticket : undefined);
          }}
        >
          {/* Decision 24: the field keeps a row of its own, the hint stands under it in words a reader hears through
              aria-describedby, and Search sits below so a phone never cuts the field or the button short. */}
          <input
            id={ids.query}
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
            void runSearch(query, page, ticket !== null && checked.checked ? ticket : undefined)} />
        ) : (
          <p role="alert" style={alertStyle}>
            {lineText(searchError, t)}
          </p>
        )) : null}
      </section>

      {results && !(searchError && results.hits.length === 0) ? (
        <section className="card" style={{ padding: '0 16px 16px' }} aria-labelledby={`${ids.results}-heading`}>
          <h3 id={`${ids.results}-heading`} className="section-title" style={sectionHeadingStyle}>
            <Icon name="file-text" size={18} />
            {t('authorities.search.results')}
          </h3>
          {/* Their terms: the logo stands on top of the results, once for the panel. The attribution line below carries
              the same words as text, so the logo is drawn alone here. */}
          <IkCreditMark attribution={results.attribution} showWords={false} />
          <Attribution attribution={results.attribution} />
          {results.permissions.allowModelTransfer ? null : <p className="muted" style={metaStyle}>{t('authorities.search.model_blocked')}</p>}
          {results.permissions.allowSessionCache ? null : <p className="muted" style={metaStyle}>{t('authorities.search.not_cached')}</p>}
          <ul aria-label={t('authorities.search.results')} className="row-list" style={rowListStyle}>
            {results.hits.map((hit) => {
              const listed = entries.some((entry) => entry.authority.ikDocId.trim() !== ''
                && entry.authority.ikDocId.trim() === hit.docId.trim());
              return (
              <li key={hit.docId} style={rowItemStyle}>
                <div style={titleStyle}>{hit.title}</div>
                <div className="muted figures" style={metaStyle}>{[hit.court, hit.date, hit.citation].filter(Boolean).join(' · ')}</div>
                <p style={snippetStyle}>{hit.snippet}</p>
                <button type="button" onClick={() => {
                  if (listed) {
                    setHitNotice({ key: 'authorities.link.duplicate' });
                    return;
                  }
                  setHitNotice(null);
                  void onAddHit(hit);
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
          {results.hits.length === 0 ? (
            <p className="muted" style={emptyStyle}>{t(page === 0 ? 'authorities.search.no_results_first' : 'authorities.search.no_results')}</p>
          ) : null}
          {results.hits.length === 0 ? null : (
            <button type="button" disabled={searching || (held !== null && !checked.checked)}
              onClick={() => void runSearch(query, page + 1, ticket !== null && checked.checked ? ticket : undefined)}>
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

      <section className="card" style={{ padding: '0 16px 16px' }} aria-labelledby={`${ids.list}-heading`}>
        <h2 id={`${ids.list}-heading`} className="section-title" style={sectionHeadingStyle}>
          <Icon name="book-open" size={18} />
          {t('authorities.title')}
        </h2>
        {/* Every entry in this list was added from Indian Kanoon, so the logo stands on top of the list itself. */}
        {entriesCameFromIk ? <IkCreditMark attribution={attribution} showWords={false} /> : null}
        {listAttribution ? <Attribution attribution={listAttribution} /> : null}
        {entries.length === 0 ? (
          <p className="muted" style={emptyStyle}>{t('authorities.empty')}</p>
        ) : (
          <ul aria-label={t('authorities.title')} className="row-list" style={rowListStyle}>
            {entries.map((entry) => (
              <li key={entry.authority.id} style={rowItemStyle}>
                <div style={titleStyle}>{entry.authority.title}</div>
                <div className="muted figures" style={metaStyle}>
                  {[entry.authority.citation, entry.authority.court, entry.authority.date].filter(Boolean).join(' · ')}
                </div>
                <div style={{ margin: '6px 0' }}>
                  <IdentityBadge identity={entry.identity} />
                  {entry.identity === 'lookup_failed' ? (
                    // The panel runs no lookup itself: opening the authority again is the
                    // workspace's retry path, which reads its details afresh.
                    <button type="button" onClick={() => onOpen(entry.authority.id)}>
                      {t('authorities.retry')}
                    </button>
                  ) : null}
                </div>
                <div style={rowStyle}>
                  <button type="button" onClick={() => onOpen(entry.authority.id)}>
                    {t('authorities.open')}
                  </button>
                  <button type="button" onClick={() => onRemove(entry.authority.id)}>
                    {t('authorities.remove')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
