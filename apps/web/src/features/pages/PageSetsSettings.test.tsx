// Piece PG4-WEB-SETS. Fails today: PageSetsSettings and the store are stubs. Props: apps/web/src/contractPages.ts.
// The keys named here are fixed by this test; the piece writes their words in i18n-areas/pages_sets.ts.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { loadCatalogue } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { translate } from '@arzi/core/i18n'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { PaperSize } from '@arzi/core/types'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { EMPTY_PAGE_SET_LIBRARY } from '@arzi/core/pageFormat'
import type { PageSetLibrary, PageValueKey, PageValues } from '@arzi/core/pageFormat'
import { PAGE_VALUE_KEYS } from '@arzi/core/pageFormat'
import { applyPageValues, standardPageValues } from '@arzi/core/pageSettings'
import { PageSetsSettings } from './PageSetsSettings'
import { createPageSetStore } from '../../lib/pageSetStore'
import { PAGE_SETS_STORAGE_KEY } from '../../contractPages'

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1
const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params === undefined ? `[${key}]` : `[${key}|${Object.values(params).join(',')}]`
const T1 = '2026-12-01T10:00:00.000Z'
const lib: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, defaults: { petition: 'set-a' }, sets: [
  { id: 'set-a', name: 'Invented Bench', values: { topMm: 30 }, updatedAt: T1 },
  { id: 'set-b', name: 'Invented Authority', values: {}, updatedAt: T1 },
] }
const docTypes = [{ id: 'petition', title: 'Writ petition', confirmed: true, family: 'writ' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'writ' }]
const base = { t, library: lib, standard, paperSize: 'A4' as const, docTypes, onChange: () => undefined,
  newId: () => 'new-id', now: () => T1 }

/** The value the built template prints for one page value, read the way the file reads it. */
const printedValue = (template: CourtTemplateV1, paperSize: PaperSize, key: PageValueKey): unknown => {
  switch (key) {
    case 'paper': return { size: paperSize };
    case 'topMm': case 'bottomMm': case 'leftMm': case 'rightMm': case 'headerMm': case 'footerMm':
      return template.margins[key];
    case 'fontFamily': return template.body.fontFamily;
    case 'fontSizePt': return template.body.fontSizePt;
    case 'lineSpacingMultiple': return template.body.lineSpacingMultiple;
    case 'spaceAfterPt': return template.body.spaceAfterPt;
    case 'firstLineIndentMm': return template.body.firstLineIndentMm;
    case 'alignment': return template.body.alignment;
    case 'pageNumbers': return template.pageNumbers.show;
    case 'pageNumberPlace': return template.pageNumbers.place;
  }
};

const standardValues = standardPageValues(standard, 'A4');
const change = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

/** One page value: a set that says something other than the standard in it, and the gesture back to the standard. */
interface KeyCase { field: PageValueKey; setValue: PageValues[PageValueKey]; back(): void }

const KEYS: readonly KeyCase[] = [
  { field: 'paper', setValue: { size: 'legal' }, back: () => change('[pages_form.paper_size]', 'A4') },
  { field: 'topMm', setValue: 30, back: () => change('[pages_form.top]', '') },
  { field: 'bottomMm', setValue: 20, back: () => change('[pages_form.bottom]', '') },
  { field: 'leftMm', setValue: 35, back: () => change('[pages_form.left]', '') },
  { field: 'rightMm', setValue: 20, back: () => change('[pages_form.right]', '') },
  { field: 'headerMm', setValue: 15, back: () => change('[pages_form.header]', '') },
  { field: 'footerMm', setValue: 15, back: () => change('[pages_form.footer]', '') },
  { field: 'fontFamily', setValue: 'Georgia', back: () => change('[pages_form.font]', String(standardValues.fontFamily)) },
  { field: 'fontSizePt', setValue: 12, back: () => change('[pages_form.font_size]', '') },
  { field: 'lineSpacingMultiple', setValue: 1.5, back: () => change('[pages_form.line_spacing]', '') },
  { field: 'spaceAfterPt', setValue: 6, back: () => change('[pages_form.space_after]', '') },
  { field: 'firstLineIndentMm', setValue: 20, back: () => change('[pages_form.first_line_indent]', '') },
  { field: 'alignment', setValue: 'left', back: () => change('[pages_form.alignment]', 'justify') },
  { field: 'pageNumbers', setValue: false,
    back: () => { fireEvent.click(screen.getByLabelText('[pages_form.page_numbers]')); } },
  { field: 'pageNumberPlace', setValue: 'header_right',
    back: () => change('[pages_form.page_number_place]', String(standardValues.pageNumberPlace)) },
];

describe('PageSetsSettings', () => {
  it('lists the sets by name', () => {
    render(<PageSetsSettings {...base} />)
    expect(screen.getByRole('heading', { name: 'Invented Bench' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Invented Authority' })).toBeInTheDocument()
  })

  it('makes a new set with a name, and refuses an empty or taken name in plain words', () => {
    const onChange = vi.fn()
    render(<PageSetsSettings {...base} onChange={onChange} />)
    const name = screen.getByLabelText('[pages_sets.new_name]')
    fireEvent.change(name, { target: { value: 'invented bench' } })
    fireEvent.click(screen.getByRole('button', { name: '[pages_sets.create]' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('[pages_sets.name_taken]')
    fireEvent.change(name, { target: { value: 'Invented Tribunal' } })
    fireEvent.click(screen.getByRole('button', { name: '[pages_sets.create]' }))
    const next = onChange.mock.calls[0]![0] as PageSetLibrary
    expect(next.sets.map((s) => s.name)).toEqual(['Invented Bench', 'Invented Authority', 'Invented Tribunal'])
    expect(next.sets[2]).toMatchObject({ id: 'new-id', values: {}, updatedAt: T1 })
  })

  it('copies a set under a new name from the catalogue', () => {
    const onChange = vi.fn()
    render(<PageSetsSettings {...base} onChange={onChange} />)
    const card = screen.getByRole('region', { name: 'Invented Bench' })
    fireEvent.click(within(card).getByRole('button', { name: '[pages_sets.copy]' }))
    const next = onChange.mock.calls[0]![0] as PageSetLibrary
    expect(next.sets[2]).toMatchObject({ id: 'new-id', name: '[pages_sets.copy_name|Invented Bench]', values: { topMm: 30 } })
  })

  it('removes a set only after asking, and drafts are not touched', () => {
    const onChange = vi.fn()
    render(<PageSetsSettings {...base} onChange={onChange} />)
    const card = screen.getByRole('region', { name: 'Invented Bench' })
    fireEvent.click(within(card).getByRole('button', { name: '[pages_sets.remove]' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(within(card).getByText('[pages_sets.remove_note]')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: '[pages_sets.remove_confirm]' }))
    const next = onChange.mock.calls[0]![0] as PageSetLibrary
    expect(next.sets.map((s) => s.id)).toEqual(['set-b'])
    expect(next.defaults).toEqual({})
  })

  it('edits the values of a set through the form', () => {
    const onChange = vi.fn()
    render(<PageSetsSettings {...base} onChange={onChange} />)
    const card = screen.getByRole('region', { name: 'Invented Authority' })
    fireEvent.click(within(card).getByRole('button', { name: '[pages_sets.edit]' }))
    fireEvent.change(within(card).getByLabelText('[pages_form.top]'), { target: { value: '20' } })
    const next = onChange.mock.calls.at(-1)![0] as PageSetLibrary
    expect(next.sets.find((s) => s.id === 'set-b')?.values).toEqual({ topMm: 20 })
  })

  it('shows a stored margin of 5 mm in a set with no range alarm', () => {
    const oneSet: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, defaults: {},
      sets: [{ id: 'set-a', name: 'Invented Bench', values: { topMm: 5 }, updatedAt: T1 }] };
    render(<PageSetsSettings {...base} library={oneSet} />);
    fireEvent.click(screen.getByRole('button', { name: '[pages_sets.edit]' }));
    const top = screen.getByLabelText('[pages_form.top]') as HTMLInputElement;
    expect(top.value).toBe('5');
    expect(top).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('accepts 5 mm and 80 mm in a set without a range alarm', () => {
    const onChange = vi.fn();
    render(<PageSetsSettings {...base} onChange={onChange} />);
    const card = screen.getByRole('region', { name: 'Invented Bench' });
    fireEvent.click(within(card).getByRole('button', { name: '[pages_sets.edit]' }));
    const top = within(card).getByLabelText('[pages_form.top]') as HTMLInputElement;
    fireEvent.change(top, { target: { value: '5' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect((onChange.mock.calls.at(-1)![0] as PageSetLibrary).sets.find((s) => s.id === 'set-a')?.values)
      .toEqual({ topMm: 5 });
    fireEvent.change(top, { target: { value: '80' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect((onChange.mock.calls.at(-1)![0] as PageSetLibrary).sets.find((s) => s.id === 'set-a')?.values)
      .toEqual({ topMm: 80 });
  });

  it('chooses the default set of each document type', () => {
    const onChange = vi.fn()
    render(<PageSetsSettings {...base} onChange={onChange} />)
    const stay = screen.getByLabelText('[pages_sets.default_for|Stay application]') as HTMLSelectElement
    expect(stay.value).toBe('')
    fireEvent.change(stay, { target: { value: 'set-b' } })
    expect((onChange.mock.calls[0]![0] as PageSetLibrary).defaults).toEqual({ petition: 'set-a', stay: 'set-b' })
  })

  it('names every page value once, so the loop below covers them all', () => {
    expect(KEYS.map((one) => one.field)).toEqual([...PAGE_VALUE_KEYS]);
  });

  it.each(KEYS)('writes no $field into a set when the value equals the standard', (one) => {
    const onChange = vi.fn();
    const values = { [one.field]: one.setValue } as PageValues;
    const oneSet: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, defaults: {},
      sets: [{ id: 'set-b', name: 'Invented Authority', values, updatedAt: T1 }] };
    render(<PageSetsSettings {...base} library={oneSet} onChange={onChange} />);

    // The set in hand says something other than the standard in that key.
    expect(JSON.stringify(one.setValue)).not.toBe(JSON.stringify(standardValues[one.field]));

    fireEvent.click(screen.getByRole('button', { name: '[pages_sets.edit]' }));
    one.back();

    const next = onChange.mock.calls.at(-1)?.[0] as PageSetLibrary | undefined;
    expect(next).toBeDefined();
    if (next === undefined) return;
    const recorded = next.sets.find((set) => set.id === 'set-b');
    expect(recorded).toBeDefined();
    // The set keeps its present behaviour: a value equal to the standard is not written into it.
    expect(recorded?.values).toEqual({});
    // And what the set now lays over the template is the standard value for that key.
    const applied = applyPageValues(standard, recorded?.values ?? {}, 'A4');
    expect(printedValue(applied.template, applied.paperSize, one.field)).toEqual(standardValues[one.field]);
  });

  it('reads in Hindi with no English left but the data', () => {
    const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params)
    const { container } = renderHindi(<PageSetsSettings {...base} t={hi} library={EMPTY_PAGE_SET_LIBRARY} />)
    expect(englishLeft(container, ['Writ petition', 'Stay application'])).toEqual([])
  })
})

describe('the page set store', () => {
  const memory = (initial: string | null) => {
    let saved = initial
    return { getItem: vi.fn(() => saved), setItem: vi.fn((_k: string, v: string) => { saved = v }) }
  }

  it('keeps the library in this browser under its own key and reads it back', () => {
    const storage = memory(null)
    const store = createPageSetStore(storage)
    expect(store.load()).toEqual(EMPTY_PAGE_SET_LIBRARY)
    expect(store.save(lib)).toBe(true)
    expect(storage.setItem).toHaveBeenCalledWith(PAGE_SETS_STORAGE_KEY, expect.any(String))
    expect(createPageSetStore(storage).load()).toEqual(lib)
  })

  it('never throws: no storage, denied storage or damaged text gives what can be read', () => {
    expect(createPageSetStore(null).load()).toEqual(EMPTY_PAGE_SET_LIBRARY)
    expect(createPageSetStore(null).save(lib)).toBe(false)
    const denied = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('full') } }
    expect(createPageSetStore(denied).load()).toEqual(EMPTY_PAGE_SET_LIBRARY)
    expect(createPageSetStore(denied).save(lib)).toBe(false)
    expect(createPageSetStore(memory('{not json')).load()).toEqual(EMPTY_PAGE_SET_LIBRARY)
  })
})