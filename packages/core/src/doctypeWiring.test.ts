// Piece N-13-wiring. Green only after the definition pieces have merged AND the wiring piece has changed
// buildDocument.ts, exportGate.ts, sections.ts and messages.ts. Version 1 output must not change: the release check
// (npm run release-check) is the byte-for-byte proof and must pass unchanged.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { buildRegistry, catalogueOf, requiredSectionsOf, resolveSlots, swornSectionsOf } from './doctypeRegistry'
import { SECTION_CATALOGUE } from './sections'
import * as buildDocument from './buildDocument'
import * as messages from './messages'
import type { MessageKey } from './signatures45'

const def = (id: string) => {
  const d = ALL_DEFINITIONS.find((x) => x.id === id)
  if (!d) throw new Error(`no definition ${id}`)
  return d
}

describe('the shipped definitions', () => {
  it('all load, twenty-three of them, with unique ids', () => {
    const r = buildRegistry(ALL_DEFINITIONS)
    expect(r.rejected).toEqual([])
    // Base definitions plus counter_affidavit (q1), interim_relief_application (q2), injunction_application and the
    // two case applications (other_party_application, interim_order_application) and the writ rejoinder affidavit,
    // and the bail application (criminal_application).
    expect(r.definitions).toHaveLength(23)
  })

  it('give back the v1 catalogue and the v1 required sections', () => {
    expect(catalogueOf(ALL_DEFINITIONS.filter((d) => d.id === 'petition' || d.id === 'stay')))
      .toEqual(SECTION_CATALOGUE.map((s) => ({ ...s, contextFrom: [...s.contextFrom] })))
    expect(requiredSectionsOf(def('petition'))).toEqual(buildDocument.requiredSectionsFor('petition'))
    expect(requiredSectionsOf(def('stay'))).toEqual(buildDocument.requiredSectionsFor('stay'))
    expect(swornSectionsOf([def('petition'), def('stay')])).toEqual(['affidavit', 'verification', 'stay_affidavit'])
    expect(resolveSlots(def('stay')).find((slot) => slot.kind === 'model')).toEqual({ kind: 'model', section: 'stay_application', required: true })
  })
})

describe('wiring', () => {
  it('requiredSectionsFor reads any definition, not only petition and stay', () => {
    const requiredFor = buildDocument.requiredSectionsFor as (id: string) => string[]
    for (const id of ['misc_application', 'notice_ni_138', 'second_appeal']) {
      expect(requiredFor(id)).toEqual(requiredSectionsOf(def(id)))
    }
  })

  it('messages.ts offers messageIn(lang, key): English as today, Hindi from messagesHi', () => {
    const messageIn = (messages as Record<string, unknown>).messageIn as ((lang: 'en' | 'hi', key: MessageKey) => string) | undefined
    expect(typeof messageIn).toBe('function')
    expect(messageIn!('en', 'network')).toBe(messages.messageFor('network'))
    expect(messageIn!('hi', 'network')).toMatch(/[\u0900-\u097F]/)
  })
})
