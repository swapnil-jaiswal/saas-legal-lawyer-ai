// N5: every failed call on the model, reading and Indian Kanoon routes reads in plain words, in both languages.
import { describe, expect, it } from 'vitest'
import { UI_CATALOGUE, translate } from './i18n'
import { FAULT_CODES, RELAY_ROUTES, ROUTE_CLASSES, isRetryableFault, relayFault, routeOfPath } from './relayFaults'
import type { RelayFault } from './relayFaults'
import { UI_LANGS } from './signaturesNext'

const DEVANAGARI = /[\u0900-\u097F]/
const EVERY_FAULT: readonly RelayFault[] = RELAY_ROUTES.flatMap((route) =>
  FAULT_CODES.map((code) => relayFault(route, code)))

const everyKey = (fault: RelayFault): string[] => Object.values(fault.keys)

describe('relayFault', () => {
  it('maps every code on every route to words in English and Hindi, and never to a key of its own', () => {
    expect(EVERY_FAULT).toHaveLength(RELAY_ROUTES.length * FAULT_CODES.length)
    for (const fault of EVERY_FAULT) {
      const where = `${fault.route} ${fault.code}`
      for (const key of everyKey(fault)) {
        const entry = UI_CATALOGUE[key]
        expect(entry, `${where} ${key}`).toBeDefined()
        for (const lang of UI_LANGS) {
          expect(entry![lang].trim(), `${where} ${key}.${lang}`).not.toBe('')
          // The words are words, not the key read back to the advocate.
          expect(entry![lang], `${where} ${key}.${lang}`).not.toBe(key)
        }
        expect(entry!.hi, `${where} ${key}`).toMatch(DEVANAGARI)
        expect(entry!.en, `${where} ${key}`).not.toMatch(DEVANAGARI)
        expect(translate('hi', key), where).not.toBe(key)
      }
    }
  })

  it('carries the four things the advocate needs: what happened, the text safe, whether it counted, what now', () => {
    for (const fault of EVERY_FAULT) {
      const happened = translate('en', fault.keys.happened)
      const now = translate('en', fault.keys.now)
      expect(happened, fault.code).not.toBe(fault.keys.happened)
      expect(now, fault.code).not.toBe(fault.keys.now)
      expect(happened, fault.code).not.toBe(now)
      expect(translate('en', fault.keys.safe)).toBe('Your text is safe. Nothing you typed was changed or lost.')
    }
  })

  it('offers Try again only for a service that is busy, too slow or out of reach, and never repeats a paid call alone', () => {
    const retryable = EVERY_FAULT.filter((fault) => fault.retryable).map((fault) => fault.code)
    expect([...new Set(retryable)].sort()).toEqual(['internal', 'network', 'upstream_busy', 'upstream_timeout',
      'upstream_unavailable'])
    for (const fault of EVERY_FAULT) {
      expect(fault.automatic, fault.code).toBe(false)
      expect(isRetryableFault(fault.code)).toBe(fault.retryable)
    }
    // Every route offers the button for the same four codes, because the next step of those four is the same.
    for (const route of RELAY_ROUTES) {
      const offered = FAULT_CODES.filter((code) => relayFault(route, code).retryable)
      expect(offered, route).toEqual(['upstream_unavailable', 'upstream_busy', 'internal', 'upstream_timeout', 'network'])
    }
  })

  it('says a refused call did not count, and admits when the app cannot tell', () => {
    const counted = (code: string): string => relayFault('model', code).counted
    // Refused before any billable work: no allowance was used, and the words say so.
    for (const code of ['quota_exceeded', 'spend_ceiling_reached', 'not_configured', 'unauthenticated', 'not_allowed',
      'bad_request', 'payload_too_large', 'upstream_unavailable', 'unmasked_name', 'ik_cap_reached',
      'not_found', 'method_not_allowed', 'origin_not_allowed', 'service_paused']) {
      expect(counted(code), code).toBe('not_counted')
    }
    // These may have reached the paid service, so the app does not pretend. A dropped connection is one of them: the
    // request may already have been sent before the connection failed, so the app cannot tell whether it counted.
    for (const code of ['upstream_error', 'upstream_busy', 'upstream_timeout', 'internal', 'invalid_output', 'network']) {
      expect(counted(code), code).toBe('unknown')
    }
    // The dropped-connection words admit the app cannot tell, in English and Hindi, and point at the usage meter.
    for (const route of RELAY_ROUTES) {
      const fault = relayFault(route, 'network')
      expect(translate('en', fault.keys.counted), route).toContain('cannot tell')
      if (route !== 'ik') expect(translate('en', fault.keys.counted), route).toContain('usage meter')
      expect(translate('hi', fault.keys.counted), route).toMatch(DEVANAGARI)
      expect(translate('hi', fault.keys.counted), route).not.toContain('cannot tell')
    }
    // Each route counts in its own unit.
    expect(translate('en', relayFault('model', 'quota_exceeded').keys.counted)).toContain('drafts')
    expect(translate('en', relayFault('reading', 'quota_exceeded').keys.counted)).toContain('summaries')
    expect(translate('en', relayFault('ik', 'ik_cap_reached').keys.counted)).toContain('research searches')
    expect(translate('hi', relayFault('ik', 'ik_cap_reached').keys.counted)).toMatch(DEVANAGARI)
  })

  it('reads a busy answer that may have billed as busy, cannot tell, and worth another try', () => {
    for (const route of RELAY_ROUTES) {
      const fault = relayFault(route, 'upstream_busy')
      expect(fault.faultClass, route).toBe('busy')
      expect(fault.counted, route).toBe('unknown')
      expect(fault.retryable, route).toBe(true)
      expect(translate('en', fault.keys.happened), route).toContain('The service was busy')
      // Decision (bug 29): what happened says only that the call did not finish. Arzi has no "notice" unit, and the
      // counted line below says "cannot tell" in the route's own unit.
      expect(translate('en', fault.keys.happened), route).toBe('The service was busy and did not finish this call.')
      for (const lang of UI_LANGS) expect(translate(lang, fault.keys.happened), `${route} ${lang}`).not.toMatch(/notice/i)
      expect(translate('en', fault.keys.now), route).toContain('in a minute')
      expect(translate('hi', fault.keys.happened), route).toMatch(DEVANAGARI)
      expect(translate('hi', fault.keys.happened), route).toContain('सेवा व्यस्त थी')
    }
  })

  it('sends the advocate to the person who runs the app when the feature is not set up', () => {
    for (const route of RELAY_ROUTES) {
      const fault = relayFault(route, 'not_configured')
      expect(fault.keys.now).toContain('not_configured.now')
      expect(translate('en', fault.keys.now)).toContain('person who runs the app')
      expect(translate('hi', fault.keys.now)).toContain('ऐप चलाने वाले')
      // Not set up is not a connection problem, so the button is not offered.
      expect(fault.retryable).toBe(false)
    }
  })

  it('reads words and not the relay message, and says nothing the app cannot know', () => {
    // A message that speaks to the owner never reaches the advocate: the fault holds keys and no text.
    for (const fault of EVERY_FAULT) {
      for (const key of everyKey(fault)) expect(key).toMatch(/^relay_fault\.[a-z0-9_.]+$/)
    }
    // The same code reads in each route's own words, where the next step differs.
    expect(relayFault('model', 'quota_exceeded').keys.happened).not.toBe(relayFault('ik', 'ik_cap_reached').keys.happened)
    expect(relayFault('model', 'payload_too_large').keys.now).not.toBe(relayFault('ik', 'payload_too_large').keys.now)
  })

  it('reads the route of a path, and reads an unknown code as an error on the app side', () => {
    expect(routeOfPath('/v1/model')).toBe('model')
    expect(routeOfPath('/v1/reading')).toBe('reading')
    expect(routeOfPath('/v1/ik/search')).toBe('ik')
    expect(routeOfPath('/v1/me')).toBeNull()
    const unknown = relayFault('model', 'some_future_code')
    expect(unknown.code).toBe('internal')
    expect(unknown.faultClass).toBe('service')
    expect(unknown.retryable).toBe(true)
  })

  it('reads a paused service in the pause words on every route, in English and Hindi, and never as a fault', () => {
    for (const route of RELAY_ROUTES) {
      const fault = relayFault(route, 'service_paused')
      expect(fault.code, route).toBe('service_paused')
      expect(fault.faultClass, route).toBe('paused')
      // A paused service is a planned stop: pressing again cannot help, and nothing was counted.
      expect(fault.retryable, route).toBe(false)
      expect(fault.counted, route).toBe('not_counted')
      expect(translate('en', fault.keys.happened), route).toContain('paused for now by the person who runs the app')
      expect(translate('hi', fault.keys.happened), route).toContain('ऐप चलाने वाले ने यह सेवा अभी रोकी हुई है')
      expect(translate('en', fault.keys.now), route).toBe('Try again later, once it is running again.')
      expect(translate('hi', fault.keys.now), route).toContain('बाद में दोबारा कोशिश करें')
      // Not the app-side failure words, which used to be shown for a paused service.
      expect(fault.faultClass, route).not.toBe('service')
      expect(translate('en', fault.keys.happened), route).not.toContain('Something went wrong on the app side')
    }
  })

  it('declares the class of every route-specific word it uses', () => {
    for (const route of RELAY_ROUTES) {
      for (const code of FAULT_CODES) {
        const fault = relayFault(route, code)
        const shared = fault.keys.happened.startsWith('relay_fault.shared.')
        if (!shared) {
          // A code may read in its own declared word class (the facts cut-off keeps the cut_off class for its
          // button, with words of its own because no section is involved); the key names that class.
          const wordClass = fault.keys.happened.split('.')[2] ?? '';
          expect(ROUTE_CLASSES[route], `${route} ${code}`).toContain(fault.faultClass);
          expect(ROUTE_CLASSES[route], `${route} ${code}`).toContain(wordClass);
          expect(fault.keys.happened, `${route} ${code}`).toContain(`relay_fault.${route}.${wordClass}.`);
        }
      }
    }
  })

  it('reads a refused follow-up in the exact words when the app knows the month, and in words true for both when it does not', () => {
    const unknown = relayFault('reading', 'quota_exceeded', 'followup');
    const usedUp = relayFault('reading', 'quota_exceeded', 'followup', 'used_up');
    const left = relayFault('reading', 'quota_exceeded', 'followup', 'left');
    const month = relayFault('reading', 'quota_exceeded');
    const summary = relayFault('reading', 'quota_exceeded', 'summary');
    expect(unknown.code).toBe('quota_exceeded');
    expect(unknown.keys.happened).toBe('relay_fault.reading.follow_up_uncertain.happened');
    expect(unknown.keys.now).toBe('relay_fault.reading.follow_up_uncertain.now');
    expect(translate('en', unknown.keys.happened)).toBe('This follow-up question could not be asked: either this reading has used all its follow-up questions or the month\'s allowance is used up. The monthly allowance is shown on the first page.');
    expect(translate('en', unknown.keys.now)).toContain('new reading');
    expect(translate('en', unknown.keys.now)).toContain('wait for the month');
    expect(translate('hi', unknown.keys.happened)).toMatch(DEVANAGARI);
    expect(translate('hi', unknown.keys.now)).toMatch(DEVANAGARI);
    // The month the app counted itself decides the exact words: used up, or room left.
    expect(usedUp.keys.happened).toBe('relay_fault.reading.allowance.happened');
    expect(usedUp.keys.now).toBe('relay_fault.reading.allowance.now');
    expect(left.keys.happened).toBe('relay_fault.reading.follow_up.happened');
    expect(left.keys.now).toBe('relay_fault.reading.follow_up.now');
    expect(translate('en', left.keys.happened)).toContain('follow-up questions');
    expect(translate('en', left.keys.happened)).not.toContain('month');
    expect(translate('en', left.keys.now)).toContain('new reading');
    // The month's own allowance keeps its words on every other reading call.
    for (const other of [month, summary]) {
      expect(other.keys.happened).toBe('relay_fault.reading.allowance.happened');
      expect(other.keys.now).toBe('relay_fault.reading.allowance.now');
      expect(translate('en', other.keys.happened)).toContain('this month');
      expect(translate('en', other.keys.now)).toContain('Wait for the month');
    }
    expect(ROUTE_CLASSES.reading).toContain(unknown.keys.happened.split('.')[2]);
  })
})
