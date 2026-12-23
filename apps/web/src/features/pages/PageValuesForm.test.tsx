// Piece PG3-WEB-FORM. Fails today: PageValuesForm is a stub. Props: apps/web/src/contractPages.ts.
// The keys named here are fixed by this test; the piece writes their words in i18n-areas/pages_form.ts.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { loadCatalogue } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { translate } from '@arzi/core/i18n'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { SAFE_FONTS } from '@arzi/core/pageFormat'
import { PageValuesForm } from './PageValuesForm'

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1
const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params === undefined ? `[${key}]` : `[${key}|${Object.values(params).join(',')}]`
const base = { t, legend: 'Invented set', values: {}, standard, paperSize: 'A4' as const,
  onChange: () => undefined, onReset: () => undefined }

describe('PageValuesForm', () => {
  it('shows the standard value of every field that is not changed', () => {
    render(<PageValuesForm {...base} />)
    const top = screen.getByLabelText('[pages_form.top]') as HTMLInputElement
    expect(top.value).toBe('')
    expect(top.placeholder).toBe(String(standard.margins.topMm))
    expect((screen.getByLabelText('[pages_form.font_size]') as HTMLInputElement).placeholder)
      .toBe(String(standard.body.fontSizePt))
  })

  it('sends a usable value and keeps the others', () => {
    const onChange = vi.fn()
    render(<PageValuesForm {...base} values={{ leftMm: 30 }} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('[pages_form.top]'), { target: { value: '25' } })
    expect(onChange).toHaveBeenLastCalledWith({ leftMm: 30, topMm: 25 })
  })

  it('says why a value cannot be used, beside the field, and does not send it', () => {
    const onChange = vi.fn()
    render(<PageValuesForm {...base} onChange={onChange} />)
    const size = screen.getByLabelText('[pages_form.font_size]')
    fireEvent.change(size, { target: { value: '40' } })
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByText('[pages_check.too_large|8,24,pt]')).toBeInTheDocument()
    expect(size).toHaveAttribute('aria-invalid', 'true')
  })

  it('an emptied field goes back to the standard value', () => {
    const onChange = vi.fn()
    render(<PageValuesForm {...base} values={{ topMm: 25, leftMm: 30 }} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('[pages_form.top]'), { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith({ leftMm: 30 })
  })

  it('offers the safe fonts and any other name', () => {
    const onChange = vi.fn()
    render(<PageValuesForm {...base} onChange={onChange} />)
    const font = screen.getByLabelText('[pages_form.font]') as HTMLSelectElement
    for (const name of SAFE_FONTS) expect(within(font).getByRole('option', { name })).toBeInTheDocument()
    fireEvent.change(font, { target: { value: 'Georgia' } })
    expect(onChange).toHaveBeenLastCalledWith({ fontFamily: 'Georgia' })
    fireEvent.change(font, { target: { value: '' } })   // the empty value is "another font"
    fireEvent.change(screen.getByLabelText('[pages_form.font_other]'), { target: { value: 'Invented Serif' } })
    expect(onChange).toHaveBeenLastCalledWith({ fontFamily: 'Invented Serif' })
  })

  it('shows the other-font box after a safe font was chosen', () => {
    const onChange = vi.fn()
    render(<PageValuesForm {...base} values={{ fontFamily: 'Georgia' }} onChange={onChange} />)
    const font = screen.getByLabelText('[pages_form.font]') as HTMLSelectElement
    expect(font.value).toBe('Georgia')
    fireEvent.change(font, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith({})
    expect(screen.getByLabelText('[pages_form.font_other]')).toBeInTheDocument()
  })

  it('takes a custom paper in mm', () => {
    const onChange = vi.fn()
    render(<PageValuesForm {...base} onChange={onChange} />)
    fireEvent.click(screen.getByLabelText('[pages_form.paper_custom]'))
    fireEvent.change(screen.getByLabelText('[pages_form.paper_width]'), { target: { value: '203' } })
    fireEvent.change(screen.getByLabelText('[pages_form.paper_height]'), { target: { value: '330' } })
    expect(onChange).toHaveBeenLastCalledWith({ paper: { size: 'custom', widthMm: 203, heightMm: 330 } })
  })

  it('turns page numbers off and chooses their place', () => {
    const onChange = vi.fn()
    render(<PageValuesForm {...base} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('[pages_form.page_number_place]'), { target: { value: 'header_right' } })
    expect(onChange).toHaveBeenLastCalledWith({ pageNumberPlace: 'header_right' })
    fireEvent.click(screen.getByLabelText('[pages_form.page_numbers]'))
    expect(onChange).toHaveBeenLastCalledWith({ pageNumbers: !standard.pageNumbers.show })
  })

  it('always offers the way back to the standard values', () => {
    const onReset = vi.fn()
    render(<PageValuesForm {...base} values={{ topMm: 25 }} onReset={onReset} />)
    fireEvent.click(screen.getByRole('button', { name: '[pages_form.reset]' }))
    expect(onReset).toHaveBeenCalledTimes(1)
  })

  it('sends the value the advocate chose even when it equals the standard, when the screen asks for it', () => {
    const onChange = vi.fn();
    const values = { paper: { size: 'legal' as const }, fontFamily: 'Georgia', alignment: 'left' as const,
      pageNumbers: false, pageNumberPlace: 'header_right' as const };
    render(<PageValuesForm {...base} values={values} keepStandardValues onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('[pages_form.paper_size]'), { target: { value: 'A4' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...values, paper: { size: 'A4' } });
    fireEvent.change(screen.getByLabelText('[pages_form.font]'), { target: { value: String(standard.body.fontFamily) } });
    expect(onChange).toHaveBeenLastCalledWith({ ...values, fontFamily: standard.body.fontFamily });
    fireEvent.change(screen.getByLabelText('[pages_form.alignment]'), { target: { value: standard.body.alignment } });
    expect(onChange).toHaveBeenLastCalledWith({ ...values, alignment: standard.body.alignment });
    fireEvent.change(screen.getByLabelText('[pages_form.page_number_place]'),
      { target: { value: standard.pageNumbers.place } });
    expect(onChange).toHaveBeenLastCalledWith({ ...values, pageNumberPlace: standard.pageNumbers.place });
    fireEvent.click(screen.getByLabelText('[pages_form.page_numbers]'));
    expect(onChange).toHaveBeenLastCalledWith({ ...values, pageNumbers: standard.pageNumbers.show });
  });

  it('leaves out a value equal to the standard without that request, which is the rule of a set', () => {
    const onChange = vi.fn();
    const values = { paper: { size: 'legal' as const }, fontFamily: 'Georgia', alignment: 'left' as const,
      pageNumbers: false, pageNumberPlace: 'header_right' as const };
    render(<PageValuesForm {...base} values={values} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('[pages_form.paper_size]'), { target: { value: 'A4' } });
    const { paper: _paper, ...withoutPaper } = values;
    expect(onChange).toHaveBeenLastCalledWith(withoutPaper);
  });

  it('reads in Hindi with no English left but the data, including a problem message', () => {
    const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params)
    const { container } = renderHindi(<PageValuesForm {...base} t={hi} legend="Invented set" />)
    fireEvent.change(screen.getByLabelText(translate('hi', 'pages_form.font_size')), { target: { value: '40' } })
    expect(englishLeft(container, ['Invented set', 'A4', 'Legal (F.S.)', 'mm', 'pt', ...SAFE_FONTS])).toEqual([])
  })
})
