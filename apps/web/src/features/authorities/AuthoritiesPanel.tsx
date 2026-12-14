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

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 12,
  padding: 12,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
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

// A heading that a reader moves to after the block above it: twenty pixels of room keeps the two from running together.
const sectionHeadingStyle: CSSProperties = { margin: '20px 0 8px' };

const titleStyle: CSSProperties = { fontWeight: 600, overflowWrap: 'anywhere' };

const metaStyle: CSSProperties = { fontSize: 13, color: '#555', overflowWrap: 'anywhere' };

const snippetStyle: CSSProperties = { margin: '4px 0', overflowWrap: 'anywhere' };

const badgeStyle: CSSProperties = {
  display: 'inline-block',
  padding: '2px 8px',
  borderRadius: 999,
  fontSize: 12,
  border: '1px solid',
  marginRight: 8,
};

const attributionStyle: CSSProperties = { fontSize: 12, color: '#555', margin: '4px 0', overflowWrap: 'anywhere' };

const alertStyle: CSSProperties = { margin: '6px 0', color: '#a33', overflowWrap: 'anywhere' };

const heldStyle: CSSProperties = { margin: '6px 0', color: '#6b4b00', overflowWrap: 'anywhere' };

const noticeStyle: CSSProperties = { margin: '6px 0', color: '#2c5c2c', overflowWrap: 'anywhere' };

const emptyStyle: CSSProperties = { margin: 0, color: '#666' };

/** The Indian Kanoon attribution. Its wording and address come from the response or the prop, never from here. */
const Attribution = ({ attribution }: { attribution: IkAttribution }) => (
  <p style={attributionStyle}>
    <a href={attribution.url} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
      {attribution.text}
    </a>
  </p>
);

const badgeTone = (identity: AuthorityEntry['identity']): CSSProperties => {
  switch (identity) {
    case 'found':
      return { color: '#155724', borderColor: '#155724', background: '#e6f4ea' };
    case 'details_differ':
      return { color: '#8a5a00', borderColor: '#8a5a00', background: '#fff4e0' };
    case 'not_found':
      return { color: '#8a1c1c', borderColor: '#8a1c1c', background: '#fdeaea' };
    case 'lookup_failed':
      return { color: '#5a2d82', borderColor: '#5a2d82', background: '#f3ecfa' };
    case 'pending':
    case 'not_checked':
      return { color: '#444', borderColor: '#999', background: '#f2f2f2' };
  }
};

const IdentityBadge = ({ identity }: { identity: AuthorityEntry['identity'] }) => {
  const t = useT();
  return <span style={{ ...badgeStyle, ...badgeTone(identity) }}>{t(IDENTITY_KEYS[identity])}</span>;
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
  const ids = { query: useId(), link: useId(), results: useId(), list: useId() };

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
      <section aria-label={t('authorities.title')}>
        <h2 id={`${ids.query}-heading`}>{t('authorities.search.heading')}</h2>
        {/* A register with no party in it cannot mask a query, so a search would be refused before it left the browser.
            The box says that in plain words and asks for the party first, instead of offering a search that cannot run. */}
        {registerHasParty === false ? (
          <p role="status" style={noticeStyle}>{t('s2cite.ik.party_first')}</p>
        ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (held !== null && !checked.checked) return;
            void runSearch(query, 0, ticket !== null && checked.checked ? ticket : undefined);
          }}
        >
          <div style={rowStyle}>
            <input
              id={ids.query}
              style={controlStyle}
              type="search"
              aria-label={t('authorities.search.heading')}
              placeholder={t('authorities.search.placeholder')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button type="submit" className="btn-primary" disabled={searching || (held !== null && !checked.checked)}>
              {t('authorities.search.submit')}
            </button>
          </div>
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
        <section aria-labelledby={`${ids.results}-heading`}>
          <h3 id={`${ids.results}-heading`} style={sectionHeadingStyle}>{t('authorities.search.results')}</h3>
          {/* Their terms: the logo stands on top of the results, once for the panel. The attribution line below carries
              the same words as text, so the logo is drawn alone here. */}
          <IkCreditMark attribution={results.attribution} showWords={false} />
          <Attribution attribution={results.attribution} />
          {results.permissions.allowModelTransfer ? null : <p style={metaStyle}>{t('authorities.search.model_blocked')}</p>}
          {results.permissions.allowSessionCache ? null : <p style={metaStyle}>{t('authorities.search.not_cached')}</p>}
          <ul aria-label={t('authorities.search.results')} style={listStyle}>
            {results.hits.map((hit) => {
              const listed = entries.some((entry) => entry.authority.ikDocId.trim() !== ''
                && entry.authority.ikDocId.trim() === hit.docId.trim());
              return (
              <li key={hit.docId} style={cardStyle}>
                <div style={titleStyle}>{hit.title}</div>
                <div style={metaStyle}>{[hit.court, hit.date, hit.citation].filter(Boolean).join(' · ')}</div>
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
            <p style={emptyStyle}>{t(page === 0 ? 'authorities.search.no_results_first' : 'authorities.search.no_results')}</p>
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

      <section aria-labelledby={`${ids.link}-heading`}>
        <h2 id={`${ids.link}-heading`} style={sectionHeadingStyle}>{t('authorities.link.heading')}</h2>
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

      <section aria-labelledby={`${ids.list}-heading`}>
        <h2 id={`${ids.list}-heading`} style={sectionHeadingStyle}>{t('authorities.title')}</h2>
        {/* Every entry in this list was added from Indian Kanoon, so the logo stands on top of the list itself. */}
        {entriesCameFromIk ? <IkCreditMark attribution={attribution} showWords={false} /> : null}
        {listAttribution ? <Attribution attribution={listAttribution} /> : null}
        {entries.length === 0 ? (
          <p style={emptyStyle}>{t('authorities.empty')}</p>
        ) : (
          <ul aria-label={t('authorities.title')} style={listStyle}>
            {entries.map((entry) => (
              <li key={entry.authority.id} style={cardStyle}>
                <div style={titleStyle}>{entry.authority.title}</div>
                <div style={metaStyle}>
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
