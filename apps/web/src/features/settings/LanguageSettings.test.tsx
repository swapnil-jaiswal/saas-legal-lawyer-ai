// Piece N-11-web-settings. Fails today: LanguageSettings, DocTypePicker and the language store are stubs.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { LanguageSettings } from './LanguageSettings'
import { DocTypePicker } from '../doctype/DocTypePicker'
import { applyDocumentLang, createUiLanguageStore } from '../../lib/uiLanguage'
import { UI_LANG_STORAGE_KEY } from '../../contractNext'

const t = (key: string): string => `[${key}]`
const base = { t, uiLang: 'en' as const, onUiLang: () => undefined, draftLanguage: 'en' as const,
  onDraftLanguage: () => undefined, devanagariNumerals: false, onDevanagariNumerals: () => undefined }

describe('LanguageSettings', () => {
  it('switches the interface language through a labelled group of two radios', () => {
    const onUiLang = vi.fn()
    render(<LanguageSettings {...base} onUiLang={onUiLang} />)
    const group = screen.getByRole('radiogroup', { name: '[settings.ui_language]' })
    const radios = within(group).getAllByRole('radio')
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual(['en', 'hi'])
    expect(within(group).getByLabelText('[settings.lang.en]')).toBeChecked()
    fireEvent.click(within(group).getByLabelText('[settings.lang.hi]'))
    expect(onUiLang).toHaveBeenCalledWith('hi')
  })

  it('chooses the draft language separately from the interface language', () => {
    const onDraftLanguage = vi.fn()
    render(<LanguageSettings {...base} uiLang="hi" onDraftLanguage={onDraftLanguage} />)
    const group = screen.getByRole('radiogroup', { name: '[settings.draft_language]' })
    expect(within(group).getByLabelText('[settings.lang.en]')).toBeChecked()
    fireEvent.click(within(group).getByLabelText('[settings.lang.hi]'))
    expect(onDraftLanguage).toHaveBeenCalledWith('hi')
  })

  it('offers Devanagari numerals only for a Hindi draft', () => {
    const onDevanagariNumerals = vi.fn()
    const { rerender } = render(<LanguageSettings {...base} onDevanagariNumerals={onDevanagariNumerals} />)
    expect(screen.getByLabelText('[settings.devanagari_numerals]')).toBeDisabled()
    rerender(<LanguageSettings {...base} draftLanguage="hi" onDevanagariNumerals={onDevanagariNumerals} />)
    const box = screen.getByLabelText('[settings.devanagari_numerals]')
    expect(box).toBeEnabled()
    fireEvent.click(box)
    expect(onDevanagariNumerals).toHaveBeenCalledWith(true)
  })

  it('shows the legacy font as a disabled, unchecked setting with its warning tied to it', () => {
    render(<LanguageSettings {...base} draftLanguage="hi" />)
    const legacy = screen.getByLabelText('[settings.legacy_font]')
    expect(legacy).toBeDisabled()
    expect(legacy).not.toBeChecked()
    expect(legacy).toHaveAccessibleDescription('[settings.legacy_font_warning]')
  })

  it('keeps the legacy font collapsed under More typing options, with a plain grey warning', () => {
    render(<LanguageSettings {...base} draftLanguage="hi" />)
    const details = screen.getByText('[polish_q.more_typing_options]').closest('details')
    expect(details).not.toBeNull()
    expect(details).not.toHaveAttribute('open')
    const warning = screen.getByText('[settings.legacy_font_warning]')
    expect(warning.className).toContain('muted')
    expect(warning.className).not.toContain('callout--warn')
  })
})

describe('DocTypePicker', () => {
  const choices = [
    { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
    { id: 'condonation_application', title: 'Condonation of delay', confirmed: false, family: 'application' },
  ]

  it('lists the choices in the order given, in a select labelled through t', () => {
    render(<DocTypePicker t={t} choices={choices} value="petition" onChange={() => undefined} />)
    const select = screen.getByLabelText('[doctype.label]')
    expect(select).toHaveValue('petition')
    expect(within(select).getAllByRole('option').map((o) => (o as HTMLOptionElement).value)).toEqual(['petition', 'condonation_application'])
  })

  it('marks an unconfirmed type in its option text and beside the select when chosen', () => {
    const { rerender } = render(<DocTypePicker t={t} choices={choices} value="petition" onChange={() => undefined} />)
    expect(screen.getByRole('option', { name: 'Condonation of delay [doctype.unconfirmed]' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Writ petition' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
    rerender(<DocTypePicker t={t} choices={choices} value="condonation_application" onChange={() => undefined} />)
    expect(screen.getByRole('status')).toHaveTextContent('[doctype.unconfirmed]')
  })

  it('reports the chosen id', () => {
    const onChange = vi.fn()
    render(<DocTypePicker t={t} choices={choices} value="petition" onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('[doctype.label]'), { target: { value: 'condonation_application' } })
    expect(onChange).toHaveBeenCalledWith('condonation_application')
  })
})

describe('the interface language store', () => {
  const memory = (initial: Record<string, string> = {}) => {
    const data = { ...initial }
    return { data, getItem: vi.fn((k: string) => data[k] ?? null), setItem: vi.fn((k: string, v: string) => { data[k] = v }) }
  }

  it('starts in English, keeps a saved choice and refuses anything else', () => {
    expect(createUiLanguageStore(null).load()).toBe('en')
    expect(createUiLanguageStore(memory()).load()).toBe('en')
    expect(createUiLanguageStore(memory({ [UI_LANG_STORAGE_KEY]: 'hi' })).load()).toBe('hi')
    expect(createUiLanguageStore(memory({ [UI_LANG_STORAGE_KEY]: 'fr' })).load()).toBe('en')
    expect(createUiLanguageStore(memory({ [UI_LANG_STORAGE_KEY]: ' hi ' })).load()).toBe('en')
  })

  it('saves under arzi.uiLang and survives a storage that throws', () => {
    const store = memory()
    createUiLanguageStore(store).save('hi')
    expect(store.data).toEqual({ 'arzi.uiLang': 'hi' })
    const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('full') } }
    expect(createUiLanguageStore(broken).load()).toBe('en')
    expect(() => createUiLanguageStore(broken).save('hi')).not.toThrow()
    expect(() => createUiLanguageStore(null).save('hi')).not.toThrow()
  })

  it('sets the lang attribute of the page', () => {
    applyDocumentLang(document, 'hi')
    expect(document.documentElement.lang).toBe('hi')
    applyDocumentLang(document, 'en')
    expect(document.documentElement.lang).toBe('en')
  })
})
