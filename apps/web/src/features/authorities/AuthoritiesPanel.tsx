// Authorities: search Indian Kanoon, add a hit or a pasted link, and keep the
// matter's authority list with its identity status. The panel is controlled: it
// holds no store and makes no request of its own, every action is a prop.
import { useId, useState } from 'react';
import type { CSSProperties, FC } from 'react';
import type { AuthoritiesPanelProps, CallResult } from '../../contract';
import type { IkAttribution, IkSearchResponse } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';

/** The identity badges. 'pending' is what the list shows until the lookup answers. */
const IDENTITY_LABELS: Record<AuthorityEntry['identity'], string> = {
  pending: 'Checking',
  found: 'Found',
  details_differ: 'Details differ',
  not_found: 'Not found',
  lookup_failed: 'Lookup failed',
  not_checked: 'Not checked yet',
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

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4, flexBasis: '100%' };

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

const IdentityBadge = ({ identity }: { identity: AuthorityEntry['identity'] }) => (
  <span style={{ ...badgeStyle, ...badgeTone(identity) }}>{IDENTITY_LABELS[identity]}</span>
);

type SearchError = Extract<CallResult<IkSearchResponse>, { ok: false }>;

/** A refused query for unmasked names gets the instruction, every other failure its own message. */
const searchErrorMessage = (answer: SearchError): string =>
  answer.code === 'unmasked_name' ? 'Remove party names from the search' : answer.message;

export const AuthoritiesPanel: FC<AuthoritiesPanelProps> = ({
  entries,
  attribution,
  onSearch,
  onAddHit,
  onAddLink,
  onRemove,
  onOpen,
}: AuthoritiesPanelProps) => {
  const ids = { query: useId(), link: useId(), results: useId(), list: useId() };

  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [results, setResults] = useState<IkSearchResponse | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);
  const [addingLink, setAddingLink] = useState(false);

  const runSearch = async (text: string, wantedPage: number): Promise<void> => {
    setSearching(true);
    setSearchError(null);
    try {
      const answer = await onSearch(text, wantedPage);
      if (answer.ok) {
        setResults(answer.data);
        setPage(wantedPage);
      } else {
        setSearchError(searchErrorMessage(answer));
      }
    } catch {
      setSearchError('The search could not run. Try again.');
    } finally {
      setSearching(false);
    }
  };

  const addLink = async (): Promise<void> => {
    const url = link.trim();
    setLinkError(null);
    setLinkNotice(null);
    if (url.length === 0) {
      setLinkError('Paste an Indian Kanoon link first.');
      return;
    }
    setAddingLink(true);
    try {
      const answer = await onAddLink(url);
      if (answer.ok) {
        setLink('');
        setLinkNotice('Authority added.');
      } else {
        setLinkError(answer.message);
      }
    } catch {
      setLinkError('The link could not be read. Try again.');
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

  return (
    <div style={panelStyle}>
      <section aria-label="Authorities">
        <h2 id={`${ids.query}-heading`}>Search Indian Kanoon</h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch(query, 0);
          }}
        >
          <div style={rowStyle}>
            <input
              id={ids.query}
              style={controlStyle}
              type="search"
              aria-label="Search Indian Kanoon"
              placeholder="Case name, section or words"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button type="submit" disabled={searching}>
              Search
            </button>
          </div>
        </form>
        {searchError ? (
          <p role="alert" style={alertStyle}>
            {searchError}
          </p>
        ) : null}
      </section>

      {results ? (
        <section aria-labelledby={`${ids.results}-heading`}>
          <h3 id={`${ids.results}-heading`}>Search results</h3>
          <Attribution attribution={results.attribution} />
          {results.permissions.allowModelTransfer ? null : <p style={metaStyle}>Text may not be sent to the model</p>}
          {results.permissions.allowSessionCache ? null : <p style={metaStyle}>Results are not kept after this session</p>}
          <ul aria-label="Search results" style={listStyle}>
            {results.hits.map((hit) => (
              <li key={hit.docId} style={cardStyle}>
                <div style={titleStyle}>{hit.title}</div>
                <div style={metaStyle}>{[hit.court, hit.date, hit.citation].filter(Boolean).join(' · ')}</div>
                <p style={snippetStyle}>{hit.snippet}</p>
                <button type="button" onClick={() => void onAddHit(hit)}>
                  Add
                </button>
              </li>
            ))}
          </ul>
          {results.hits.length === 0 ? <p style={emptyStyle}>No results on this page.</p> : null}
          <button type="button" disabled={searching} onClick={() => void runSearch(query, page + 1)}>
            Next page
          </button>
        </section>
      ) : null}

      <section aria-labelledby={`${ids.link}-heading`}>
        <h2 id={`${ids.link}-heading`}>Add from a link</h2>
        <div style={rowStyle}>
          <label style={labelStyle} htmlFor={ids.link}>
            Indian Kanoon link
          </label>
          <input
            id={ids.link}
            style={controlStyle}
            type="text"
            value={link}
            onChange={(event) => setLink(event.target.value)}
          />
          <button type="button" disabled={addingLink} onClick={() => void addLink()}>
            Add link
          </button>
        </div>
        {linkError ? (
          <p role="alert" style={alertStyle}>
            {linkError}
          </p>
        ) : null}
        {linkNotice ? (
          <p role="status" style={noticeStyle}>
            {linkNotice}
          </p>
        ) : null}
      </section>

      <section aria-labelledby={`${ids.list}-heading`}>
        <h2 id={`${ids.list}-heading`}>Authorities</h2>
        {listAttribution ? <Attribution attribution={listAttribution} /> : null}
        {entries.length === 0 ? (
          <p style={emptyStyle}>No authorities yet.</p>
        ) : (
          <ul aria-label="Authorities" style={listStyle}>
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
                      Retry
                    </button>
                  ) : null}
                </div>
                <div style={rowStyle}>
                  <button type="button" onClick={() => onOpen(entry.authority.id)}>
                    Open
                  </button>
                  <button type="button" onClick={() => onRemove(entry.authority.id)}>
                    Remove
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
