// Piece PG4-WEB-SETS: the screen read in Hindi. Every state the advocate can see: the list of sets, a set with its
// values open, a name the library refused, and a removal waiting for the answer. The set names and the document titles
// are data the screen shows as they are.
import { describe, expect, it } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { loadCatalogue } from '@arzi/core/courtTemplate';
import { SAFE_FONTS } from '@arzi/core/pageFormat';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { translate } from '@arzi/core/i18n';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { englishLeft, renderHindi } from '../../i18n/testing';
import type { PageSetLibrary } from '@arzi/core/pageFormat';
import { PageSetsSettings } from './PageSetsSettings';

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1;
const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params);
const T1 = '2026-12-01T10:00:00.000Z';
const BENCH = 'Fictional Forum Bench';
const AUTHORITY = 'Fictional Authority';
const lib: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, defaults: { petition: 'set-a' }, sets: [
  { id: 'set-a', name: BENCH, values: { topMm: 30 }, updatedAt: T1 },
  { id: 'set-b', name: AUTHORITY, values: {}, updatedAt: T1 },
] };
const docTypes = [{ id: 'petition', title: 'Writ petition', confirmed: true, family: 'writ' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'writ' }];
// What the screen may show in English: the names and titles the test put there, and the mm of a value.
const DATA = [BENCH, AUTHORITY, 'Writ petition', 'Stay application'];
const base = { t: hi, library: lib, standard, paperSize: 'A4' as const, docTypes, onChange: () => undefined,
  newId: () => 'new-id', now: () => T1 };

describe('PageSetsSettings in Hindi', () => {
  it('lists the sets, the new-name field and the defaults with no English left but the data', () => {
    const { container } = renderHindi(<PageSetsSettings {...base} />);
    expect(screen.getByRole('heading', { name: translate('hi', 'pages_sets.heading') })).toBeInTheDocument();
    expect(screen.getByLabelText(translate('hi', 'pages_sets.new_name'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: translate('hi', 'pages_sets.create') })).toBeInTheDocument();
    expect(screen.getByLabelText(translate('hi', 'pages_sets.default_for', { doc_type: hi('doctype.title.stay') })))
      .toBeInTheDocument();
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('says the list is empty in Hindi when there is no set yet', () => {
    const { container } = renderHindi(<PageSetsSettings {...base}
      library={{ kind: 'arzi-page-sets', version: 1, sets: [], defaults: {} }} />);
    expect(screen.getByText(translate('hi', 'pages_sets.none_yet'))).toBeInTheDocument();
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('opens the values of a set in Hindi', () => {
    const { container } = renderHindi(<PageSetsSettings {...base} />);
    const card = screen.getByRole('region', { name: BENCH });
    fireEvent.click(within(card).getByRole('button', { name: translate('hi', 'pages_sets.edit') }));
    expect(within(card).getByRole('button', { name: translate('hi', 'pages_sets.edit') })).toBeInTheDocument();
    expect(englishLeft(container, [...DATA, 'A4', 'Legal (F.S.)', 'mm', 'pt', ...SAFE_FONTS])).toEqual([]);
  });

  it('says a refused name in Hindi', () => {
    const { container } = renderHindi(<PageSetsSettings {...base} />);
    const name = screen.getByLabelText(translate('hi', 'pages_sets.new_name'));
    fireEvent.change(name, { target: { value: `  ${BENCH}  ` } });
    fireEvent.click(screen.getByRole('button', { name: translate('hi', 'pages_sets.create') }));
    expect(screen.getByRole('alert')).toHaveTextContent(translate('hi', 'pages_sets.name_taken'));
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('asks before removing, in Hindi, and says what happens to the drafts', () => {
    const { container } = renderHindi(<PageSetsSettings {...base} />);
    const card = screen.getByRole('region', { name: AUTHORITY });
    fireEvent.click(within(card).getByRole('button', { name: translate('hi', 'pages_sets.remove') }));
    expect(within(card).getByText(translate('hi', 'pages_sets.remove_note'))).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: translate('hi', 'pages_sets.remove_confirm') })).toBeInTheDocument();
    expect(englishLeft(container, DATA)).toEqual([]);
  });
});
