// Piece PG5-WEB-DRAFT. Fails today: DraftPagePanel is a stub. Props: apps/web/src/contractPages.ts.
// The keys named here are fixed by this test; the piece writes their words in i18n-areas/pages_draft.ts.
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { loadCatalogue } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { translate } from '@arzi/core/i18n'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { PaperSize } from '@arzi/core/types'
import { englishLeft, renderHindi } from '../../i18n/testing'
import type { DraftPageSettings, PageValueKey, PageValues, PageSetLibrary } from '@arzi/core/pageFormat'
import { PAGE_VALUE_KEYS } from '@arzi/core/pageFormat'
import { applyPageValues, standardPageValues } from '@arzi/core/pageSettings'
import { effectivePageValues } from '@arzi/core/pageSets'
import { DraftPagePanel } from './DraftPagePanel'
import { MarginRangeContext } from './PageValuesForm'

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1
const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params === undefined ? `[${key}]` : `[${key}|${Object.values(params).join(',')}]`
const T1 = '2026-12-01T10:00:00.000Z'
const lib: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, defaults: {}, sets: [
  { id: 'set-a', name: 'Invented Bench', values: { topMm: 30 }, updatedAt: T1 },
  { id: 'set-b', name: 'Invented Authority', values: { fontSizePt: 12 }, updatedAt: T1 },
] }
const fromA: DraftPageSettings = { kind: 'arzi-draft-page', version: 1, setId: 'set-a', setName: 'Invented Bench',
  fromSet: { topMm: 30 }, own: {} }
const base = { t, settings: null, library: lib, standard, paperSize: 'A4' as const, onChange: () => undefined };

const standardValues = standardPageValues(standard, 'A4');

/** The value the built template prints for one page value, read the way the file reads it. */
const printedValue = (template: CourtTemplateV1, paperSize: PaperSize, key: PageValueKey): unknown => {
  switch (key) {
    case 'paper': return { size: paperSize };
    case 'topMm':
    case 'bottomMm':
    case 'leftMm':
    case 'rightMm':
    case 'headerMm':
    case 'footerMm':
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

/** One page value: an invented set that says something other than the standard, and the gesture back to it. */
interface KeyCase { field: PageValueKey; setValue: PageValues[PageValueKey]; back(): void }

const change = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

// Every key of the page values, each set saying something other than the standard in that key. The way back to the
// standard is the one that control offers: a cleared number (its placeholder is the standard), the standard entry in
// a list, the standard tick in the box.
const KEYS: readonly KeyCase[] = [
  { field: 'paper', setValue: { size: 'legal' }, back: () => change('[pages_form.paper_size]', base.paperSize) },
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
  { field: 'alignment', setValue: 'left', back: () => change('[pages_form.alignment]', String(standardValues.alignment)) },
  { field: 'pageNumbers', setValue: false, back: () => { fireEvent.click(screen.getByLabelText('[pages_form.page_numbers]')); } },
  { field: 'pageNumberPlace', setValue: 'header_right',
    back: () => change('[pages_form.page_number_place]', String(standardValues.pageNumberPlace)) },
];

describe('DraftPagePanel', () => {
  it('with no settings says the draft uses the standard values, and chooses a set as a copy', () => {
    const onChange = vi.fn()
    render(<DraftPagePanel {...base} onChange={onChange} />)
    expect(screen.getByText('[pages_draft.using_standard]')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('[pages_draft.set]'), { target: { value: 'set-b' } })
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'arzi-draft-page', version: 1, setId: 'set-b',
      setName: 'Invented Authority', fromSet: { fontSizePt: 12 }, own: {} })
  })

  it('names the set in use and says that approved text does not change', () => {
    render(<DraftPagePanel {...base} settings={fromA} />)
    expect(screen.getByText('[pages_draft.using_set|Invented Bench]')).toBeInTheDocument()
    expect(screen.getByText('[pages_draft.text_unchanged]')).toBeInTheDocument()
  })

  it("offers the set's new values only when the set was edited, and keeps own changes", () => {
    const onChange = vi.fn()
    const edited = { ...lib, sets: [{ ...lib.sets[0]!, values: { topMm: 20 } }, lib.sets[1]!] }
    render(<DraftPagePanel {...base} settings={{ ...fromA, own: { leftMm: 35 } }} library={edited} onChange={onChange} />)
    expect(screen.getByText('[pages_draft.set_changed|Invented Bench]')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '[pages_draft.take_new]' }))
    expect(onChange).toHaveBeenLastCalledWith({ ...fromA, fromSet: { topMm: 20 }, own: { leftMm: 35 } })
  })

  it('keeps printing with its copy when the set is not on this device', () => {
    render(<DraftPagePanel {...base} settings={fromA} library={{ ...lib, sets: [lib.sets[1]!] }} />)
    expect(screen.getByText('[pages_draft.set_missing|Invented Bench]')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '[pages_draft.take_new]' })).toBeNull()
  })

  it('changes one value for this draft only and goes back to the set or the standard', () => {
    const onChange = vi.fn()
    const { rerender } = render(<DraftPagePanel {...base} settings={fromA} onChange={onChange} />)
    const top = screen.getByLabelText('[pages_form.top]') as HTMLInputElement
    expect(top.value).toBe('30')
    fireEvent.change(screen.getByLabelText('[pages_form.font_size]'), { target: { value: '13' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...fromA, own: { fontSizePt: 13 } })
    rerender(<DraftPagePanel {...base} settings={{ ...fromA, own: { fontSizePt: 13 } }} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: '[pages_draft.back_to_set]' }))
    expect(onChange).toHaveBeenLastCalledWith(fromA)
    fireEvent.click(screen.getByRole('button', { name: '[pages_form.reset]' }))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('names every page value once, so the loop below covers them all', () => {
    expect(KEYS.map((one) => one.field)).toEqual([...PAGE_VALUE_KEYS]);
  });

  it.each(KEYS)('puts $field back to the standard value when the copied set says otherwise', (one) => {
    const onChange = vi.fn();
    const fromSet = { [one.field]: one.setValue } as PageValues;
    const settings: DraftPageSettings = { kind: 'arzi-draft-page', version: 1, setId: `set-${one.field}`,
      setName: 'Invented Bench', fromSet, own: {} };
    const library: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, defaults: {},
      sets: [{ id: `set-${one.field}`, name: 'Invented Bench', values: fromSet, updatedAt: T1 }] };
    render(<DraftPagePanel {...base} settings={settings} library={library} onChange={onChange} />);

    one.back();

    const next = onChange.mock.calls.at(-1)?.[0] as DraftPageSettings | undefined;
    expect(next).toBeDefined();
    if (next === undefined) return;
    // The draft keeps the value the advocate chose, so it wins over the set's copy and the set's is not repeated.
    expect(Object.keys(next.own)).toEqual([one.field]);
    const applied = applyPageValues(standard, effectivePageValues(next), base.paperSize);
    expect(printedValue(applied.template, applied.paperSize, one.field)).toEqual(standardValues[one.field]);
  });

  it('keeps a number typed back to the standard value, because it differs from the copied set', () => {
    const onChange = vi.fn();
    render(<DraftPagePanel {...base} settings={fromA} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('[pages_form.top]'), { target: { value: String(standardValues.topMm) } });
    expect(onChange).toHaveBeenLastCalledWith({ ...fromA, own: { topMm: standardValues.topMm } });
  });

  it("keeps no own value that only repeats the set's copy", () => {
    const onChange = vi.fn();
    render(<DraftPagePanel {...base} settings={fromA} onChange={onChange} />);
    const top = screen.getByLabelText('[pages_form.top]');
    fireEvent.change(top, { target: { value: '31' } });
    fireEvent.change(top, { target: { value: String(fromA.fromSet.topMm) } });
    expect(onChange).toHaveBeenLastCalledWith(fromA);
  });

  it('with no set, keeps no own value that only repeats the standard', () => {
    const onChange = vi.fn();
    render(<DraftPagePanel {...base} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('[pages_form.top]'), { target: { value: String(standardValues.topMm) } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('says the standard values only while every shown value is the standard one, as the lawyer edits it', () => {
    // A stateful host: the panel's own changes come back in as its settings, as the export screen does.
    const Host = () => {
      const [draft, setDraft] = useState<DraftPageSettings | null>(null)
      return <DraftPagePanel {...base} settings={draft} onChange={setDraft} />
    }
    render(<Host />)
    expect(screen.getByText('[pages_draft.using_standard]')).toBeInTheDocument()
    change('[pages_form.top]', '30')
    expect(screen.queryByText('[pages_draft.using_standard]')).toBeNull()
    expect(screen.getByText('[pages_draft.own_values]')).toBeInTheDocument()
    change('[pages_form.top]', '')
    expect(screen.getByText('[pages_draft.using_standard]')).toBeInTheDocument()
  })

  it('says the standard values only when every shown value is the standard one', () => {
    // No set, but a stored value that is not the standard: the line must not say standard.
    const { unmount } = render(<DraftPagePanel {...base} settings={{ kind: 'arzi-draft-page', version: 1, setId: null,
      setName: null, fromSet: { topMm: 30 }, own: {} }} />)
    expect(screen.queryByText('[pages_draft.using_standard]')).toBeNull()
    expect(screen.getByText('[pages_draft.own_values]')).toBeInTheDocument()
    unmount()
    // A stored value that equals the standard one is still the standard.
    render(<DraftPagePanel {...base} settings={{ kind: 'arzi-draft-page', version: 1, setId: null, setName: null,
      fromSet: {}, own: { topMm: standardValues.topMm } }} />)
    expect(screen.getByText('[pages_draft.using_standard]')).toBeInTheDocument()
  })

  it.each(['80', '5'])('names a margin of %s mm outside 0.25 to 3 in beside the field and keeps the previous value',
    (typed) => {
      const onChange = vi.fn()
      render(
        <MarginRangeContext.Provider value>
          <DraftPagePanel {...base} settings={fromA} onChange={onChange} />
        </MarginRangeContext.Provider>,
      )
      const top = screen.getByLabelText('[pages_form.top]') as HTMLInputElement
      fireEvent.change(top, { target: { value: typed } })
      fireEvent.blur(top)
      expect(top.value).toBe('30')
      expect(screen.getByText('[export_panel.margin_range]')).toBeInTheDocument()
      expect(top).toHaveAttribute('aria-invalid', 'true')
      expect(onChange).not.toHaveBeenCalled()
    })

  it('reads in Hindi with no English left but the data', () => {
    const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params)
    const { container } = renderHindi(<DraftPagePanel {...base} t={hi} settings={fromA} />)
    expect(englishLeft(container, ['Invented Bench', 'Invented Authority', 'A4', 'Legal (F.S.)', 'mm', 'pt',
      'Times New Roman', 'Arial', 'Cambria', 'Georgia', 'Book Antiqua', 'Bookman Old Style'])).toEqual([])
  })
})
