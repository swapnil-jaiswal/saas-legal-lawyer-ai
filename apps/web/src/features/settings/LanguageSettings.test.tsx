// Piece N-11-web-settings. Fails today: LanguageSettings, DocTypePicker and the language store are stubs.
import { describe, expect, it, vi } from 'vitest'
import { useEffect } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { LanguageSettings } from './LanguageSettings'
import { DocTypePicker } from '../doctype/DocTypePicker'
import { applyDocumentLang, createUiLanguageStore } from '../../lib/uiLanguage'
import { UI_LANG_STORAGE_KEY } from '../../contractNext'
import { translate } from '@arzi/core/i18n'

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

  it('leaves out the legacy font option and its words in Hindi, keeping the working typing options', () => {
    const th = (key: string): string => translate('hi', key)
    render(
      <LanguageSettings {...base} t={th} draftLanguage="hi" onHindiSound={() => undefined} />,
    )
    expect(screen.queryByRole('checkbox', { name: /Legacy font|Shusha|पुराना फ़ॉन्ट/ })).toBeNull()
    expect(screen.queryByText(/Shusha|पुराना फ़ॉन्ट/)).toBeNull()
    expect(screen.queryByText('टाइपिंग के और विकल्प')).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'अंक देवनागरी में लिखें' })).toBeEnabled()
    expect(screen.getByRole('checkbox', { name: 'अंग्रेज़ी अक्षरों से हिन्दी लिखें' })).toBeInTheDocument()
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

  it('no longer offers the legacy font option, and keeps the working numerals box', () => {
    render(<LanguageSettings {...base} draftLanguage="hi" />)
    expect(screen.queryByRole('checkbox', { name: '[settings.legacy_font]' })).toBeNull()
    expect(screen.queryByText('[settings.legacy_font]')).toBeNull()
    expect(screen.queryByText('[settings.legacy_font_warning]')).toBeNull()
    expect(screen.getByRole('checkbox', { name: '[settings.devanagari_numerals]' })).toBeEnabled()
  })

  it('has no More typing options fold of its own and draws the working options in sight', () => {
    const { container } = render(<LanguageSettings {...base} draftLanguage="hi" />)
    expect(screen.queryByText('[polish_q.more_typing_options]')).toBeNull()
    expect(container.querySelector('details')).toBeNull()
    expect(screen.getByLabelText('[settings.devanagari_numerals]')).toBeVisible()
    // The Hindi by sound switch and its own Typing options fold are not part of the language settings card here.
    expect(screen.getByRole('radiogroup', { name: '[settings.ui_language]' })).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: '[settings.draft_language]' })).toBeInTheDocument()
  })

  // Final design check, item 9: LanguageSettings is mounted only on the Settings screen. While it is mounted the
  // page body is marked, so the phone rule can hide the top bar's Sign out there (Sign out stays under Account).
  it('marks the page body as the Settings screen while mounted and clears the mark on leaving', () => {
    document.body.removeAttribute('data-screen')
    const { unmount } = render(<LanguageSettings {...base} />)
    expect(document.body.getAttribute('data-screen')).toBe('settings')
    unmount()
    expect(document.body.hasAttribute('data-screen')).toBe(false)
  })

  // Review 28, n5: the mark goes on in a layout effect, before any passive effect runs and so before the first paint
  // the top bar could be drawn in. A component whose passive effect runs earlier in the same tree sees the mark.
  it('sets the mark before any passive effect runs, so the top bar Sign out cannot flash for a frame', () => {
    const seen: { value: string | null } = { value: null };
    function Probe() {
      useEffect(() => {
        seen.value = document.body.getAttribute('data-screen');
      }, []);
      return null;
    }
    document.body.removeAttribute('data-screen');
    const { unmount } = render(<><Probe /><LanguageSettings {...base} /></>);
    expect(seen.value).toBe('settings');
    unmount();
    expect(document.body.hasAttribute('data-screen')).toBe(false);
  });

  it('keeps a mark another owner set on the body when it leaves', () => {
    document.body.setAttribute('data-screen', 'other')
    const { unmount } = render(<LanguageSettings {...base} />)
    expect(document.body.getAttribute('data-screen')).toBe('settings')
    unmount()
    expect(document.body.getAttribute('data-screen')).toBe('other')
    document.body.removeAttribute('data-screen')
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

  it('marks an unconfirmed type once for the list even while a confirmed type is chosen, not on every option', () => {
    const { rerender } = render(<DocTypePicker t={t} choices={choices} value="petition" onChange={() => undefined} />)
    expect(screen.getByRole('option', { name: 'Condonation of delay' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Writ petition' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('[doctype.unconfirmed]')
    expect(screen.getAllByText('[doctype.unconfirmed]')).toHaveLength(1)
    rerender(<DocTypePicker t={t} choices={choices} value="condonation_application" onChange={() => undefined} />)
    expect(screen.getByRole('status')).toHaveTextContent('[doctype.unconfirmed]')
    expect(screen.getAllByText('[doctype.unconfirmed]')).toHaveLength(1)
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
