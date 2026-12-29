// The words asked for by FX7: plain English and Hindi for a bad answer, and two Hindi corrections.
import { describe, expect, it } from 'vitest'
import { UI_CATALOGUE, translate } from '../i18n'
import { relayFault } from '../relayFaults'
import { messageFor, messageIn } from '../messages'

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
    // This notice draws no Try again button, so its words must not name one.
    expect(tooLong).toContain('send it again')
    expect(tooLong).not.toContain('Try again')
  })

  it('says in both languages that a dropped connection may have counted, and a call refused before sending did not', () => {
    for (const route of ['model', 'reading', 'ik'] as const) {
      const dropped = relayFault(route, 'network')
      const refusedBefore = relayFault(route, 'unauthenticated')
      expect(dropped.counted, route).toBe('unknown')
      expect(refusedBefore.counted, route).toBe('not_counted')
      expect(translate('en', dropped.keys.counted), route).toContain('cannot tell')
      // Model and reading already point at the usage meter; the IK route's own sentence is reused without new words.
      if (route !== 'ik') {
        expect(translate('en', dropped.keys.counted), route).toContain('usage meter')
        expect(translate('hi', dropped.keys.counted), route).toContain('उपयोग मीटर')
      }
      expect(translate('hi', dropped.keys.counted), route).toContain('नहीं बता सकता')
      expect(translate('en', refusedBefore.keys.counted), route).toContain('did not use')
      expect(translate('hi', refusedBefore.keys.counted), route).toContain('नहीं')
    }
  })

  it('corrects the Hindi of the connection fault and the order under challenge', () => {
    expect(translate('hi', relayFault('model', 'network').keys.now))
      .toBe('कनेक्शन जाँचें, उसके बाद "फिर कोशिश करें" दबाएँ।')
    expect(UI_CATALOGUE['notes_before_download.impugned_order']?.hi)
      .toBe('जिस आदेश को चुनौती दी गई है')
  })

  it('shows the facts cut-off its own words in English and Hindi, with no section advice, and a section its section words', () => {
    // M4: facts reading has no section; the cut-off says what to do with the order itself.
    const facts = relayFault('model', 'extract_cut_off')
    expect(translate('en', facts.keys.happened))
      .toBe('The answer was cut off before it finished, so no facts or dates were read.')
    expect(translate('en', facts.keys.now)).toBe('Press Try again, or paste a shorter order.')
    expect(translate('hi', facts.keys.happened))
      .toBe('जवाब पूरा होने से पहले काट दिया गया, इसलिए कोई तथ्य या तारीखें नहीं पढ़ी गईं।')
    expect(translate('hi', facts.keys.now)).toBe('"फिर कोशिश करें" दबाएँ, या छोटा आदेश चिपकाएँ।')
    for (const key of [facts.keys.happened, facts.keys.now]) {
      expect(translate('en', key)).not.toMatch(/section/i)
      expect(translate('hi', key)).not.toContain('भाग')
    }
    // A section cut-off still gives the section advice in both languages.
    const section = relayFault('model', 'truncated')
    expect(translate('en', section.keys.now)).toBe('Press Try again and send a shorter section.')
    expect(translate('hi', section.keys.happened)).toContain('छोटा भाग माँगें')
    expect(translate('hi', section.keys.now)).toBe('"फिर कोशिश करें" दबाएँ और छोटा भाग भेजें।')
  })

  it('the ik cap message says the month, the same words as the ik cap fault in both languages', () => {
    expect(messageFor('ik_cap_reached')).toBe(translate('en', 'relay_fault.ik.cap.happened'))
    expect(messageIn('hi', 'ik_cap_reached')).toBe(translate('hi', 'relay_fault.ik.cap.happened'))
    expect(messageFor('ik_cap_reached')).not.toMatch(/today|tomorrow/i)
    expect(messageIn('hi', 'ik_cap_reached')).not.toMatch(/आज|कल/)
  })
})
