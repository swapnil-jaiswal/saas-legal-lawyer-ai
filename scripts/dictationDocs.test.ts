// The features page and the setup notes must describe the code as it stands: where the button sits, how often the
// sound level is read, what "Mixed" sends, and what a missing ledger binding really answers.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const flat = (text: string): string => text.replace(/\s+/g, ' ')
const dictation = readFileSync('docs/DICTATION.md', 'utf8')
const setup = readFileSync('docs/SETUP_RELAY.md', 'utf8')
const section14 = setup.slice(setup.indexOf('## 14. Dictation'))

describe('docs/DICTATION.md', () => {
  it('says where the button sits now, not that it sits beside no text box', () => {
    expect(dictation).not.toContain('sits beside no text box yet')
    const text = flat(dictation)
    for (const place of ['section instruction', 'paragraph editor', 'each fact', 'chronology', 'bare facts',
      'interview', 'question', 'diary']) {
      expect(text, `${place} is missing`).toContain(place)
    }
  })

  it('says the sound level is checked every 100 milliseconds', () => {
    expect(dictation).not.toContain('200 milliseconds')
    expect(dictation).toContain('100 milliseconds')
  })

  it('says Mixed is sent as Hindi, so English words may come back in Devanagari letters', () => {
    expect(dictation).toContain('Mixed speech is sent to the speech model as Hindi')
    expect(dictation).toContain('English words may come back in Devanagari letters')
  })

  it('says a failed part still uses seconds', () => {
    expect(dictation).toContain('its seconds still count')
  })

  it('quotes the first-use notice as the app now shows it', () => {
    expect(flat(dictation)).toContain(
      'Your speech is sent in short parts through Arzi\'s server to Cloudflare\'s speech service to be turned into text. '
      + 'Arzi does not store the sound. Names you speak are not masked in the sound. '
      + 'Arzi\'s server counts the seconds used each day. Cloudflare handles the sound under its own terms for that service. '
      + 'Please check the text.',
    )
  })
})

describe('docs/SETUP_RELAY.md, section 14', () => {
  it('says a missing USAGE_LEDGER binding answers 503 upstream_unavailable on /v1/me too', () => {
    const text = flat(section14)
    expect(text).toContain('no `USAGE_LEDGER` binding: `/v1/me` answers `503 upstream_unavailable` and `/v1/dictate` answers `503 upstream_unavailable`.')
    // The old wording said /v1/me still answered with a disabled block, which the router's sign-in check prevents.
    expect(text).not.toContain('`/v1/me` reports `enabled: false`; `/v1/dictate` answers `503 upstream_unavailable`')
  })
})
