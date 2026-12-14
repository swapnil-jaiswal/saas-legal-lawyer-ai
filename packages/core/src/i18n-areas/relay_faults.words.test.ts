// The words asked for by FX7: plain English and Hindi for a bad answer, and two Hindi corrections.
import { describe, expect, it } from 'vitest'
import { UI_CATALOGUE, translate } from '../i18n'
import { relayFault } from '../relayFaults'

describe('relay fault words', () => {
  it('writes Press Try again after an answer that could not be used, without telling facts reading to shorten a section', () => {
    for (const route of ['model', 'reading', 'ik'] as const) {
      const now = translate('en', relayFault(route, 'invalid_output').keys.now)
      expect(now, route).toContain('Press Try again')
      expect(now, route).not.toMatch(/section shorter/i)
    }
    expect(translate('hi', relayFault('model', 'invalid_output').keys.now)).toContain('"फिर कोशिश करें"')
  })

  it('asks for the shorter section only when it is the section text that is too long', () => {
    const tooLong = translate('en', relayFault('model', 'payload_too_large').keys.now)
    expect(tooLong).not.toMatch(/section shorter/i)
    expect(translate('en', relayFault('model', 'payload_too_large').keys.now)).toContain('Try again')
  })

  it('corrects the Hindi of the connection fault and the order under challenge', () => {
    expect(translate('hi', relayFault('model', 'network').keys.now))
      .toBe('कनेक्शन जाँचें, उसके बाद "फिर कोशिश करें" दबाएँ।')
    expect(UI_CATALOGUE['notes_before_download.impugned_order']?.hi)
      .toBe('जिस आदेश को चुनौती दी गई है')
  })
})
