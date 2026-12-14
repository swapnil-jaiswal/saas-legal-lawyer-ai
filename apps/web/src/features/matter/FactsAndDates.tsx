// Facts and chronology editor. Every change leaves through onChange and the
// workspace owns the arrays, the persistence and the merge, so a row here holds
// nothing of its own. A proposed row needs confirming before it travels further,
// each fact keeps the quote it was extracted from, and a contradiction is shown
// on the row it names, matched by section id and paragraph id.
import { useId } from 'react';
import type { CSSProperties, FC } from 'react';
import type { FactsAndDatesProps } from '../../contract';
import type { ChronologyEntry, Contradiction, Fact, SectionId } from '@arzi/core/matter';
import { contradictionIn } from '../../i18n/contradictions';
import { useT } from '../../i18n/language';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';

/** Ids for rows the advocate adds here; the workspace may replace them on save. */
let added = 0;
const newRowId = (prefix: string): string => {
  added += 1;
  return `${prefix}-${Date.now().toString(36)}-${added}`;
};

const stack: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.5rem', minWidth: 0 };
const list: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' };
const row: CSSProperties = { border: '1px solid #d0d5dd', borderRadius: '0.4rem', padding: '0.5rem',
  display: 'flex', flexDirection: 'column', gap: '0.4rem', minWidth: 0 };
const fields: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '0.5rem', minWidth: 0 };
const fieldBox: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 8rem', minWidth: 0 };
const field: CSSProperties = { width: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' };
const quote: CSSProperties = { margin: 0, paddingLeft: '0.5rem', borderLeft: '3px solid #98a2b3',
  overflowWrap: 'anywhere', fontSize: '0.9em' };
const marker: CSSProperties = { margin: 0, overflowWrap: 'anywhere', fontWeight: 600 };
const buttons: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' };
const count: CSSProperties = { margin: '0 0 0.5rem', color: '#475467' };

const contains = (ids: readonly string[], id: string): boolean => ids.includes(id);

export const FactsAndDates: FC<FactsAndDatesProps> = ({
  facts,
  chronology,
  contradictions,
  onChange,
}: FactsAndDatesProps) => {
  const factsLabelId = useId();
  const datesLabelId = useId();
  const t = useT();

  // The count of facts confirmed, in one line above the list. One fact is said in words, not counted; a screen with
  // no fact at all has nothing to count, and the words that say the list is empty stand there already.
  const confirmedFacts = facts.filter((fact) => fact.status === 'confirmed').length;
  const countLine = facts.length === 0
    ? null
    : facts.length === 1
      ? t(confirmedFacts === 1 ? 'facts.count_one_confirmed' : 'facts.count_one_unconfirmed')
      : t('facts.count', { confirmed: confirmedFacts, total: facts.length });

  /** A contradiction marks a row only when it names both the section and the row id. */
  const marksFor = (section: SectionId, id: string): Contradiction[] =>
    contradictions.filter((c) => contains(c.sectionIds, section) && contains(c.paragraphIds, id));

  const editFact = (id: string, patch: Partial<Fact>): void => {
    onChange({ facts: facts.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  };

  const editEntry = (id: string, patch: Partial<ChronologyEntry>): void => {
    onChange({ chronology: chronology.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  };

  const addFact = (): void => {
    const fact: Fact = { id: newRowId('fact'), text: '', source: 'advocate', status: 'proposed',
      quote: null, createdAt: new Date().toISOString() };
    onChange({ facts: [...facts, fact] });
  };

  const addDate = (): void => {
    const entry: ChronologyEntry = { id: newRowId('date'), date: null, dateText: '', event: '',
      factIds: [], annexureId: null, quote: null, status: 'proposed' };
    onChange({ chronology: [...chronology, entry] });
  };

  return (
    <div style={stack}>
      <section aria-labelledby={factsLabelId}>
        <h3 id={factsLabelId}>{t('facts.heading')}</h3>
        {countLine === null ? null : <p style={count}>{countLine}</p>}
        <ul aria-labelledby={factsLabelId} style={list}>
          {facts.map((fact, index) => {
            const textId = `${factsLabelId}-fact-${index}`;
            return (
              <li key={fact.id} style={row}>
                <label htmlFor={textId}>{t('facts.fact_label')}</label>
                <textarea
                  id={textId}
                  rows={3}
                  style={field}
                  value={fact.text}
                  onChange={(event) => editFact(fact.id, { text: event.target.value })}
                />
                {fact.quote === null ? null : <blockquote style={quote}>{fact.quote}</blockquote>}
                {marksFor('facts', fact.id).map((c) => (
                  <p key={c.id} role="alert" style={marker}>
                    {contradictionIn(t, c)}
                  </p>
                ))}
                <div style={buttons}>
                  {fact.status === 'proposed' ? (
                    <button type="button" onClick={() => editFact(fact.id, { status: 'confirmed' })}>
                      {t('facts.confirm')}
                    </button>
                  ) : (
                    <span>{t('facts.confirmed')}</span>
                  )}
                  <button type="button" onClick={() => onChange({ facts: facts.filter((f) => f.id !== fact.id) })}>
                    {t('facts.delete')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {facts.length === 0 ? <p>{t('facts.no_facts')}</p> : null}
        <button type="button" onClick={addFact} style={{ marginTop: '0.5rem' }}>
          {t('facts.add_fact')}
        </button>
      </section>

      <section id="chronology-list" aria-labelledby={datesLabelId}>
        <h3 id={datesLabelId}>{t('facts.dates_heading')}</h3>
        <ul aria-labelledby={datesLabelId} style={list}>
          {chronology.map((entry, index) => {
            const writtenId = `${datesLabelId}-written-${index}`;
            const dateId = `${datesLabelId}-date-${index}`;
            const eventId = `${datesLabelId}-event-${index}`;
            return (
              <li key={entry.id} style={row}>
                <div style={fields}>
                  <div style={fieldBox}>
                    <label htmlFor={writtenId}>{t('facts.date_as_written')}</label>
                    <input
                      id={writtenId}
                      type="text"
                      style={field}
                      value={entry.dateText}
                      onChange={(event) => editEntry(entry.id, { dateText: event.target.value })}
                    />
                  </div>
                  <div style={fieldBox}>
                    <label htmlFor={dateId}>{t('facts.date_label')}</label>
                    <input
                      id={dateId}
                      type="date"
                      style={field}
                      value={entry.date ?? ''}
                      aria-describedby={dateBoxDescribedBy(dateId, entry.date ?? '')}
                      onChange={(event) =>
                        editEntry(entry.id, { date: event.target.value === '' ? null : event.target.value })
                      }
                    />
                    <DateWords id={dateId} value={entry.date ?? ''} />
                  </div>
                </div>
                <label htmlFor={eventId}>{t('facts.event_label')}</label>
                <textarea
                  id={eventId}
                  rows={2}
                  style={field}
                  value={entry.event}
                  onChange={(event) => editEntry(entry.id, { event: event.target.value })}
                />
                {entry.quote === null ? null : <blockquote style={quote}>{entry.quote}</blockquote>}
                {marksFor('list_of_dates', entry.id).map((c) => (
                  <p key={c.id} role="alert" style={marker}>
                    {contradictionIn(t, c)}
                  </p>
                ))}
                <div style={buttons}>
                  {entry.status === 'proposed' ? (
                    <button type="button" onClick={() => editEntry(entry.id, { status: 'confirmed' })}>
                      {t('facts.confirm')}
                    </button>
                  ) : (
                    <span>{t('facts.confirmed')}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onChange({ chronology: chronology.filter((e) => e.id !== entry.id) })}
                  >
                    {t('facts.delete')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {chronology.length === 0 ? <p>{t('facts.no_dates')}</p> : null}
        <button type="button" onClick={addDate} style={{ marginTop: '0.5rem' }}>
          {t('facts.add_date')}
        </button>
      </section>
    </div>
  );
};
