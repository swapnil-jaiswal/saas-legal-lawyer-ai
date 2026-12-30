// Piece N-9-i18n-catalogue. Fails today: the catalogue is empty and translate is a stub.
import { describe, expect, it } from 'vitest'
import { UI_LANGS } from './signaturesNext'
import type { MessageKey } from './signatures45'
import { UI_CATALOGUE, translate } from './i18n'
import { AREA_WORDS } from './i18n-areas/index'
import { hindiMessageFor } from './messagesHi'
import { messageFor } from './messages'

const DEVANAGARI = /[\u0900-\u097F]/
// Every key the new screens use. A piece that needs another key asks the wiring piece; it never invents one.
const REQUIRED_KEYS = [
  'tracker.filter.doc_type', 'tracker.filter.court', 'tracker.filter.status', 'tracker.filter.urgent_only',
  'tracker.filter.due_from', 'tracker.filter.due_to', 'tracker.filter.any', 'tracker.filter.clear',
  'tracker.col.title', 'tracker.col.doc_type', 'tracker.col.court', 'tracker.col.status', 'tracker.col.due',
  'tracker.col.next_date', 'tracker.col.order_note', 'tracker.urgent', 'tracker.overdue', 'tracker.no_drafts',
  'tracker.this_week', 'tracker.week_of', 'tracker.overdue_heading', 'tracker.nothing_this_day',
  'tracker.weekday.mon', 'tracker.weekday.tue', 'tracker.weekday.wed', 'tracker.weekday.thu', 'tracker.weekday.fri',
  'tracker.weekday.sat', 'tracker.weekday.sun',
  'status.in_progress', 'status.ready', 'status.filed', 'status.archived',
  'doctype.label', 'doctype.unconfirmed', 'doctype.limitation_notice',
  'date.not_a_date', 'date.after_today', 'date.required',
  'settings.ui_language', 'settings.lang.en', 'settings.lang.hi', 'settings.draft_language',
  'settings.devanagari_numerals', 'settings.legacy_font_warning',
  'nav.drafts', 'nav.entry', 'nav.sections', 'nav.authorities', 'nav.export', 'nav.settings',
] as const

// Every MessageKey messages.ts holds today. messagesHi.ts is keyed by the union, so a new key fails to compile there.
const MESSAGE_KEYS: MessageKey[] = [
  'bad_request', 'unauthenticated', 'not_allowed', 'origin_not_allowed', 'not_found', 'method_not_allowed',
  'quota_exceeded', 'spend_ceiling_reached', 'ik_cap_reached', 'upstream_unavailable', 'upstream_busy', 'internal',
  'payload_too_large', 'not_configured', 'upstream_error', 'upstream_timeout', 'network', 'unmasked_name',
  'invalid_output', 'template_unconfirmed', 'template_fallback', 'index_pages_by_field', 'annexure_gap',
  'ref_missing', 'placeholder_missing', 'section_missing', 'section_not_printed', 'annexures_not_listed', 'citations', 'sworn_basis',
  'dates_not_confirmed',
  'revision_missing', 'annexures', 'format_unconfirmed', 'import_pending', 'registry_defects', 'details_missing',
  'sections_missing', 'dates_unconfirmed', 'dates_not_printed', 'template_invalid', 'gate_blocked', 'imported',
  'pdf_attached_not_read', 'unreadable',
  'unsupported', 'empty', 'attached', 'not_attached', 'scanned_not_read', 'referenced_not_listed',
  'listed_not_referenced', 'write_failed', 'save_failed', 'dictation_paused', 'dictation_service_busy',
  'dictation_piece_failed', 'impugned_order_missing', 'impugned_decree_missing',
]

describe('UI_CATALOGUE', () => {
  it('holds every required key, in English and Hindi, neither blank', () => {
    for (const key of REQUIRED_KEYS) {
      const entry = UI_CATALOGUE[key]
      expect(entry, key).toBeDefined()
      for (const lang of UI_LANGS) expect(entry![lang].trim(), `${key}.${lang}`).not.toBe('')
    }
  })

  it('writes Hindi in Unicode Devanagari and English without it', () => {
    // The two language names are each written in their own script in both languages (checked below).
    for (const [key, entry] of Object.entries(UI_CATALOGUE).filter(([k]) => !k.startsWith('settings.lang.'))) {
      expect(entry.hi, key).toMatch(DEVANAGARI)
      expect(entry.en, key).not.toMatch(DEVANAGARI)
      expect(entry.hi, key).not.toBe(entry.en)
    }
  })

  it('uses dotted lower_snake keys and the same {params} in both languages', () => {
    for (const [key, entry] of Object.entries(UI_CATALOGUE)) {
      expect(key).toMatch(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/)
      const params = (text: string): string[] => [...text.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]!).sort()
      expect(params(entry.hi), key).toEqual(params(entry.en))
    }
  })

  it('names the language choices in their own script, the same in both interface languages', () => {
    expect(translate('en', 'settings.lang.en')).toBe('English')
    expect(translate('hi', 'settings.lang.en')).toBe('English')
    expect(translate('en', 'settings.lang.hi')).toBe('हिन्दी')
    expect(translate('hi', 'settings.lang.hi')).toBe('हिन्दी')
  })

  it('says plainly that the app does not work out limitation, in both languages', () => {
    expect(translate('en', 'doctype.limitation_notice'))
      .toBe('The app does not work out limitation. Check the limitation period and any delay yourself before you file.')
    expect(translate('hi', 'doctype.limitation_notice')).toMatch(DEVANAGARI)
    expect(translate('en', 'settings.legacy_font_warning'))
      .toBe('Legacy fonts such as Shusha are not supported. Drafts are written in Unicode, which Word and the e-filing portal read.')
  })

  it('no longer offers the legacy font option', () => {
    // The dead "Legacy font (Shusha)" checkbox is gone, so its label is no longer a catalogue word.
    expect('settings.legacy_font' in UI_CATALOGUE).toBe(false)
    expect(translate('en', 'settings.legacy_font')).toBe('settings.legacy_font')
  })
})

describe('translate', () => {
  it('fills {params} once, leaves an unfilled one as written, and never expands an inserted value', () => {
    expect(translate('en', 'tracker.week_of', { monday: '2026-12-14', sunday: '2026-12-20' }))
      .toBe('Week of 2026-12-14 to 2026-12-20')
    expect(translate('en', 'tracker.week_of', { monday: '{sunday}', sunday: 'X' })).toBe('Week of {sunday} to X')
    expect(translate('en', 'tracker.week_of')).toBe('Week of {monday} to {sunday}')
    expect(translate('hi', 'tracker.week_of', { monday: '1', sunday: '2' })).toMatch(/1[\s\S]*2|2[\s\S]*1/)
  })

  it('answers an unknown key with the key itself, never an empty string and never a throw', () => {
    expect(translate('en', 'no.such_key')).toBe('no.such_key')
    expect(translate('hi', 'no.such_key')).toBe('no.such_key')
  })

  it('does not read keys from the object prototype', () => {
    expect(translate('en', 'constructor')).toBe('constructor')
    expect(translate('en', '__proto__')).toBe('__proto__')
  })
})

describe('hindiMessageFor', () => {
  it('has Hindi for every message key, differing from the English text', () => {
    expect(MESSAGE_KEYS.length).toBeGreaterThan(40)
    for (const key of MESSAGE_KEYS) {
      const hi = hindiMessageFor(key)
      expect(hi, key).toMatch(DEVANAGARI)
      expect(hi, key).not.toBe(messageFor(key))
    }
  })

  it('answers an unknown key with a general Hindi message, never the key', () => {
    const text = hindiMessageFor('no_such_key' as MessageKey)
    expect(text).toMatch(DEVANAGARI)
    expect(text).not.toContain('no_such_key')
  })

  it('uses the screen word बोलकर लिखना for dictation in Hindi, never डिक्टेशन', () => {
    const text = hindiMessageFor('dictation_paused')
    expect(text).toContain('बोलकर लिखने')
    expect(text).not.toContain('डिक्टेशन')
    expect(text).not.toContain('.')
  })
})

describe('the words of each area', () => {
  it('start with the name of their area, so no area can replace the words of another', () => {
    for (const [area, words] of Object.entries(AREA_WORDS)) {
      for (const key of Object.keys(words)) expect(key.startsWith(`${area}.`), key).toBe(true)
    }
  })
})
