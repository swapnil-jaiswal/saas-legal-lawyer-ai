// The List of dates on the paper (PaperSheet.tsx) and in the exported file (buildDocument, read back from word/document.xml)
// show the same date words and events, and leave out the same rows. Dates and names are invented. The cases marked
// it.fails are known faults: they turn red once the fault is fixed, and then the mark comes off.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ChronologyEntry, MatterBodyV1, SectionSpec } from '@arzi/core/matter';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { ExportGateInput } from '@arzi/core/export';
import { emptyMatter } from '@arzi/core/matterOps';
import { parseCourtTemplate, unconfirmedPaths } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { definitionFor } from '@arzi/core/buildDocument';
import { readZipEntry } from '../../export/zip';
import { runExport } from '../../export/runExport';
import { createExportDeps, inflateRaw } from '../../app/exportDeps';
import { PaperSheet, paperListOfDates } from './PaperSheet';

const NOW = '2026-12-12T10:00:00.000Z';
const spec = (id: SectionSpec['id'], title: string, source: SectionSpec['source']): SectionSpec =>
  ({ id, document: 'petition', title, source, requiresFacts: false, contextFrom: [] });
const withDates: SectionSpec[] = [spec('list_of_dates', 'List of dates', 'code'), spec('grounds', 'Grounds', 'model')];
const renderText = (text: string): string => text;
const noop = vi.fn();

const template = (): CourtTemplateV1 => {
  const parsed = parseCourtTemplate(structuredClone(COURT_TEMPLATE_DATA[0]));
  if (!parsed.ok) throw new Error(`template invalid: ${parsed.errors.join('; ')}`);
  return parsed.template;
};
const row = (id: string, over: Partial<ChronologyEntry>): ChronologyEntry => ({ id, date: null, dateText: '', event: '',
  factIds: [], annexureId: null, quote: null, status: 'confirmed', ...over });
const ONLY_TEXT = row('c1', { dateText: '1 March 2024', event: 'The order was passed.' });
const BOTH = row('c3', { date: '2024-05-09', dateText: '9 May 2024', event: 'The stay was refused.' });
const DATE_ONLY = row('c2', { date: '2024-04-05', dateText: '', event: 'The appeal was filed.' });
const UNCONFIRMED = row('c4', { dateText: '2 June 2024', event: 'Not yet confirmed.', status: 'proposed', quote: 'two june' });
const matterWith = (chronology: ChronologyEntry[]): MatterBodyV1 => ({ ...emptyMatter(), chronology });

const paragraphTexts = (xml: string): string[] =>
  [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) => [...m[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((t) => t[1]).join(''));
// FileReader: jsdom's Blob has no stream(), as in exportDeps.test.ts.
const blobBytes = (b: Blob): Promise<Uint8Array> => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
  r.onerror = () => reject(r.error ?? new Error('read failed'));
  r.readAsArrayBuffer(b);
});

/** The rows of the List of dates on the paper, the heading row first, each row's cells as their words. */
const paperRows = (matter: MatterBodyV1, t: CourtTemplateV1): string[][] => {
  const listOfDates = paperListOfDates(matter, t, definitionFor('petition'));
  render(<PaperSheet catalogue={withDates} document="petition" sections={{}} labels={new Map()} render={renderText} wide
    onOpenParagraph={noop} onOpenSection={noop} listOfDates={listOfDates} onAddDates={noop} />);
  const section = screen.getByRole('region', { name: 'List of dates' });
  return within(section).getAllByRole('row').map((tr) => Array.from(tr.querySelectorAll('th, td')).map((c) => c.textContent ?? ''));
};

/** The rows of the List of dates table in the exported .docx, each row's cells as their words. */
const fileRows = async (matter: MatterBodyV1, t: CourtTemplateV1): Promise<string[][]> => {
  const blobs: Blob[] = [];
  const browser = { createUrl: (b: Blob) => { blobs.push(b); return `blob:fake-${blobs.length}`; }, click: noop, revokeUrl: noop };
  const unconfirmed = unconfirmedPaths(t);
  const gateInput: ExportGateInput = {
    matter, template: t, unconfirmed, citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: { items: [], complete: true }, importPending: false, defects: [],
  };
  const out = await runExport({
    gateInput, fileName: 'Invented-writ-2026-12-12.docx',
    build: { matter, document: 'petition', template: t, usedFallback: false, unconfirmed, paperSize: 'legal',
      title: 'Invented writ', labels: new Map(),
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
      now: NOW, newId: () => 'n' },
  }, createExportDeps(browser));
  if (!out.ok) throw new Error(`export blocked: ${JSON.stringify(out).slice(0, 300)}`);
  const zip = await blobBytes(blobs[0]!);
  const doc = new TextDecoder().decode(await readZipEntry(zip, 'word/document.xml', inflateRaw) ?? new Uint8Array());
  const table = [...doc.matchAll(/<w:tbl[ >][\s\S]*?<\/w:tbl>/g)].map((m) => m[0])
    .find((tbl) => paragraphTexts(tbl).some((p) => p.includes('The order was passed.') || p.includes('The appeal was filed.')
      || p.includes('The stay was refused.'))) ?? '';
  return [...table.matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)].map((tr) =>
    [...tr[0].matchAll(/<w:tc[ >][\s\S]*?<\/w:tc>/g)].map((tc) => paragraphTexts(tc[0]).join('')));
};

/** The paper's rows without its heading row, which the file does not print (see the it.fails case below). */
const paperBody = (rows: string[][]): string[][] => rows.slice(1);

afterEach(cleanup);

describe('the List of dates on the paper and in the exported file', () => {
  it('shows the same date words and events for a row with dateText only', async () => {
    const t = template();
    const m = matterWith([ONLY_TEXT]);
    const expected = [['1 March 2024', 'The order was passed.', '']];
    expect(paperBody(paperRows(m, t))).toEqual(expected);
    expect(await fileRows(m, t)).toEqual(expected);
  });

  it('shows the dateText, not the date, for a row with both, on the paper and in the file', async () => {
    const t = template();
    const m = matterWith([BOTH]);
    const expected = [['9 May 2024', 'The stay was refused.', '']];
    expect(paperBody(paperRows(m, t))).toEqual(expected);
    expect(await fileRows(m, t)).toEqual(expected);
  });

  it('leaves out an unconfirmed row on the paper and in the file, and keeps the confirmed one', async () => {
    const t = template();
    const m = matterWith([ONLY_TEXT, UNCONFIRMED]);
    const expected = [['1 March 2024', 'The order was passed.', '']];
    expect(paperBody(paperRows(m, t))).toEqual(expected);
    expect(await fileRows(m, t)).toEqual(expected);
  });

  // Known fault: PaperSheet.tsx paperListOfDates (about line 85) takes only dateText for the Date cell, and
  // buildDocument.ts chronologyCell does the same, so a row with a date and no dateText is blank on the paper and in
  // the file. The file does not print the date either, so this case stays red until both are fixed together.
  it.fails('shows the date of a row that has a date and no dateText, on the paper and in the file', async () => {
    const t = template();
    const m = matterWith([DATE_ONLY]);
    const onPaper = paperBody(paperRows(m, t));
    const inFile = await fileRows(m, t);
    expect(onPaper[0]?.[0] ?? '').toMatch(/2024/);
    expect(inFile[0]?.[0] ?? '').toMatch(/2024/);
  });

  // Known difference: the paper draws the column headings (Date, Event, Annexure) above the rows, but the file's list
  // of dates is built with header false on every row (buildDocument.ts listOfDatesSection, about line 660), so no
  // heading is printed. Red until the file prints the headings the paper shows.
  it.fails('prints the column headings on the paper above the rows, and in the file too', async () => {
    const t = template();
    const m = matterWith([ONLY_TEXT]);
    const onPaper = paperRows(m, t);
    const inFile = await fileRows(m, t);
    expect(inFile[0]).toEqual(onPaper[0]);
  });
});
