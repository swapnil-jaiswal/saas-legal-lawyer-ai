// The hearing sheet panel: the dates the advocate ticks, the sheet itself and Print, Copy as text and Close. Nothing
// here is saved or sent. The sheet is React text only, so a word of the draft never runs as markup.
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { choosableDates, hearingSheet, hearingSheetText, restoreNames, rowDay, shownDate, shownText } from '@arzi/core/hearingSheet';
import type { HearingSheetT } from '@arzi/core/hearingSheet';
import { HEARING_DATES_MAX } from '@arzi/core/hearingSheetTypes';
import type { HearingSheetInput } from '@arzi/core/hearingSheetTypes';
import type { DocumentId, MatterBodyV1 } from '@arzi/core/matter';
import type { IsoDate } from '@arzi/core/types';
import './hearingSheet.css';

const PRINT_CLASS = 'printing-hearing-sheet';
const COPY_CLASS = 'hearing-sheet-print';

// While the browser prints, a copy of the sheet stands beside the app and the app is hidden, so the pages behind the
// sheet add no blank paper.
const clearPrint = (): void => {
  document.documentElement.classList.remove(PRINT_CLASS);
  for (const copy of document.querySelectorAll(`body > .${COPY_CLASS}`)) copy.remove();
};

export interface HearingSheetPanelProps {
  t: HearingSheetT;
  matter: MatterBodyV1;
  title: string;
  nextDate: IsoDate | null;
  orderNote: string;
  courtName: string;
  labelOf: (n: number) => string;
  /** The paper open in the workspace: whose prayer the sheet shows when the draft holds more than one. */
  document?: DocumentId;
  /** The text of the draft as the paper prints it: paragraph numbers and citations in place of their marks. */
  renderText?: (text: string) => string;
  onClose: () => void;
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

export function HearingSheetPanel(props: HearingSheetPanelProps): ReactElement {
  const { t, matter, title, nextDate, orderNote, courtName, labelOf, document: openDocument, renderText, onClose } = props;
  // null: the advocate has not chosen, so the five newest dates stand.
  const [chosen, setChosen] = useState<string[] | null>(null);
  // The status belongs to the words copied, so it goes as soon as the sheet shows other words.
  const [copyState, setCopyState] = useState<{ kind: 'idle' | 'copied' | 'failed'; text: string }>({ kind: 'idle', text: '' });

  // The mark is taken off after printing and when the panel goes away while the print dialog is open.
  useEffect(() => {
    window.addEventListener('afterprint', clearPrint);
    return () => {
      window.removeEventListener('afterprint', clearPrint);
      clearPrint();
    };
  }, []);

  const input: HearingSheetInput = { matter, title, nextDate, orderNote, courtName, labelOf, chosen,
    ...(openDocument === undefined ? {} : { document: openDocument }), ...(renderText === undefined ? {} : { renderText }) };
  const sheet = hearingSheet(input);
  const shownIds = sheet.dates.map((one) => one.id);
  const rows = choosableDates(matter);

  const toggle = (id: string, ticked: boolean) => {
    // The words copied before are no longer the words on the sheet.
    setCopyState({ kind: 'idle', text: '' });
    setChosen(ticked ? shownIds.filter((held) => held !== id) : [...shownIds, id]);
  };

  const copy = async () => {
    const words = hearingSheetText(sheet, t);
    try {
      await navigator.clipboard.writeText(words);
      setCopyState({ kind: 'copied', text: words });
    } catch {
      setCopyState({ kind: 'failed', text: words });
    }
  };

  const paper = useRef<HTMLElement | null>(null);
  const print = () => {
    clearPrint();
    if (paper.current === null) return;
    const copy = document.createElement('div');
    copy.className = COPY_CLASS;
    copy.append(paper.current.cloneNode(true));
    document.body.append(copy);
    document.documentElement.classList.add(PRINT_CLASS);
    window.print();
  };

  const dateOf = (text: string, event: string): string => (text === '' ? event : `${text}: ${event}`);
  const lastOrderMeta = sheet.lastOrder === null ? '' : [
    shownDate(sheet.lastOrder.date),
    shownText(sheet.lastOrder.court, t),
  ].filter((part) => part !== '').join(', ');

  return (
    <section className="card hearing-sheet-panel">
      <h2 tabIndex={-1}>{t('hearing_sheet.open')}</h2>
      <p>{t('hearing_sheet.intro')}</p>
      <fieldset>
        <legend>{t('hearing_sheet.choose', { count: HEARING_DATES_MAX })}</legend>
        {rows.map((row) => {
          const ticked = shownIds.includes(row.id);
          // The label reads as the sheet's own line: hidden names put back, or the line of the language.
          const when = shownText(restoreNames(textOf(row.dateText) || shownDate(rowDay(row)), matter.parties), t);
          const what = shownText(restoreNames(textOf(row.event), matter.parties), t);
          const label = dateOf(when, what);
          return (
            <label key={row.id}>
              <input
                type="checkbox"
                checked={ticked}
                disabled={!ticked && shownIds.length >= HEARING_DATES_MAX}
                onChange={() => toggle(row.id, ticked)}
              />
              <span>{label}</span>
            </label>
          );
        })}
      </fieldset>
      <div className="hearing-sheet-actions">
        <button type="button" onClick={print}>{t('hearing_sheet.print')}</button>
        <button type="button" onClick={() => { void copy(); }}>{t('hearing_sheet.copy')}</button>
        <button type="button" onClick={onClose}>{t('hearing_sheet.close')}</button>
      </div>
      <p role="status">{copyState.kind === 'copied' && copyState.text === hearingSheetText(sheet, t) ? t('hearing_sheet.copied') : ''}</p>
      {copyState.kind === 'failed' && copyState.text === hearingSheetText(sheet, t) && <p role="alert">{t('hearing_sheet.copy_failed')}</p>}

      <article ref={paper} className="hearing-sheet" aria-label={t('hearing_sheet.open')}>
        {sheet.title !== '' && <p className="hearing-sheet-title">{shownText(sheet.title, t)}</p>}
        {(sheet.sides.first.length > 0 || sheet.sides.second.length > 0) && (
          <p>
            {sheet.sides.first.map((name) => shownText(name, t)).join(', ')}
            {sheet.sides.first.length > 0 && sheet.sides.second.length > 0 && ` ${t('hearing_sheet.versus')} `}
            {sheet.sides.second.map((name) => shownText(name, t)).join(', ')}
          </p>
        )}
        <dl>
          {sheet.court !== '' && (<><dt>{t('hearing_sheet.court')}</dt><dd>{shownText(sheet.court, t)}</dd></>)}
          {sheet.caseNumber !== '' && (<><dt>{t('hearing_sheet.case_number')}</dt><dd>{shownText(sheet.caseNumber, t)}</dd></>)}
          {sheet.counselFor !== '' && (<><dt>{t('hearing_sheet.counsel_for')}</dt><dd>{shownText(sheet.counselFor, t)}</dd></>)}
          {sheet.nextDate !== null && (<><dt>{t('hearing_sheet.next_date')}</dt><dd>{shownDate(sheet.nextDate)}</dd></>)}
          {sheet.lastOrder !== null && (
            <>
              <dt>{t('hearing_sheet.last_order')}</dt>
              {lastOrderMeta !== '' && <dd>{lastOrderMeta}</dd>}
              {sheet.lastOrder.text !== '' && <dd>{shownText(sheet.lastOrder.text, t)}</dd>}
            </>
          )}
          {sheet.impugned !== null && (
            <>
              <dt>{t('hearing_sheet.impugned')}</dt>
              <dd>{[shownDate(sheet.impugned.date), shownText(sheet.impugned.authority, t), shownText(sheet.impugned.reference, t)].filter((part) => part !== '').join(', ')}</dd>
            </>
          )}
        </dl>
        {sheet.relief !== '' && (<><h3>{t('hearing_sheet.relief')}</h3><p>{shownText(sheet.relief, t)}</p>
          {sheet.reliefNote === 'not_approved' && <p className="hearing-sheet-note">{t('hearing_sheet.not_approved')}</p>}</>)}
        {sheet.interim !== '' && (<><h3>{t('hearing_sheet.interim')}</h3><p>{shownText(sheet.interim, t)}</p>
          {sheet.interimNote === 'not_approved' && <p className="hearing-sheet-note">{t('hearing_sheet.not_approved')}</p>}</>)}
        {sheet.dates.length > 0 && (
          <>
            <h3>{t('hearing_sheet.dates')}</h3>
            <ul>
              {sheet.dates.map((one) => (
                <li key={one.id}>
                  {dateOf(shownText(one.dateText, t), shownText(one.event, t))}
                  {one.annexure !== null && <span> ({shownText(one.annexure, t)})</span>}
                </li>
              ))}
            </ul>
          </>
        )}
        {sheet.annexures.length > 0 && (
          <>
            <h3>{t('hearing_sheet.annexures')}</h3>
            <ul>
              {sheet.annexures.map((one, index) => (
                <li key={`${index}-${one.label}`}>{one.description === '' ? shownText(one.label, t) : `${shownText(one.label, t)}: ${shownText(one.description, t)}`}</li>
              ))}
            </ul>
          </>
        )}
        {sheet.authorities.length > 0 && (
          <>
            <h3>{t('hearing_sheet.authorities')}</h3>
            <ul>
              {sheet.authorities.map((one, index) => {
                const paragraph = one.paragraph === '' ? '' : t('hearing_sheet.paragraph', { number: shownText(one.paragraph, t) });
                const citationNote = one.citationNote === '' ? '' : t(`hearing_sheet.citation_${one.citationNote}`);
                return (
                  <li key={`${index}-${one.title}`}>
                    {[shownText(one.title, t), shownText(one.citation, t), paragraph, citationNote]
                      .filter((part) => part !== '').join(', ')}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {sheet.moreDates !== undefined && sheet.moreDates > 0 && (
          <p>{t('hearing_sheet.more_dates', { count: sheet.moreDates })}</p>
        )}
        {sheet.missing.length > 0 && (
          <p>{t('hearing_sheet.missing', { items: sheet.missing.map((gap) => t(`hearing_sheet.${gap}`)).join(', ') })}</p>
        )}
      </article>
    </section>
  );
}
