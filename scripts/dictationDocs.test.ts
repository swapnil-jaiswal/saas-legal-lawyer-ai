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

  it('lists exactly the boxes that have Dictate in the single bar, and nothing else', () => {
    const text = flat(dictation)
    // The bar has no per-box strips; the document lists each box the one header button works for, as the app does.
    expect(text).toContain(
      'Dictation goes into these boxes: the section instruction, the paragraph editor, each fact, each chronology event, each question answer, the bare facts, each interview answer, the interim relief, and the diary\'s order note and to-do.',
    )
    expect(text).toContain('No box carries its own Dictate strip.')
    expect(text).not.toContain('impugned order')
    expect(text).not.toContain('court or judge')
  })

  it('says one language choice sits in the review bar and names it Hindi (beta)', () => {
    const text = flat(dictation)
    // Decision: the single bar moves the one language choice from the workspace header to the review bar.
    expect(text).toContain('One language choice sits in the review bar')
    expect(text).not.toContain('One language choice sits in the workspace header')
    expect(text).toContain('"English", "Hindi (beta)" or "Mixed"')
  })

  it('says the relay takes the four required fields plus optional pieceId and words', () => {
    const text = flat(dictation)
    expect(text).toContain(
      'The relay accepts the four required fields `audio`, `mime`, `language` and `durationMs`, plus the optional `pieceId` and `words`',
    )
  })

  it('says old days are removed by the daily alarm and a claim loads only the open index', () => {
    const text = flat(dictation)
    expect(text).toContain('removed by the ledger\'s daily alarm')
    expect(text).not.toContain('removed when a claim is written')
    expect(text).toContain('a claim loads only the open index')
    expect(text).not.toContain('load every claim record of the day')
  })

  it('says the bar shows the first-use notice before the first start on a device, and quotes it', () => {
    const text = flat(dictation)
    // The single bar and the old strip show the same first-use notice before the microphone starts.
    expect(text).toContain('shows the first-use notice before the microphone starts')
    expect(text).not.toContain('starts recording directly')
    expect(text).not.toContain('asks no first-use notice')
    expect(text).toContain(
      'Your speech is sent in short parts through Arzi\'s server to Cloudflare\'s speech service to be turned into text. '
      + 'Arzi does not store the sound. Names you speak are not masked in the sound. '
      + 'Personal words you save for dictation are kept in this browser for this account and sent with each dictated piece to help the speech service in English and Hindi. '
      + 'Arzi\'s server counts the seconds used each day. Cloudflare handles the sound under its own terms for that service. '
      + 'Please check the text.',
    )
  })

  it('says only an unsettled claim that was never dispatched is given back after two minutes', () => {
    const text = flat(dictation)
    expect(text).toContain(
      'An unsettled claim that was never dispatched is given back after two minutes when the ledger next looks; a claim that was dispatched stays counted, however long the call runs.',
    )
    expect(text).not.toContain('A live claim left unsettled is given back after two minutes')
  })
})

describe('apps/web/public/privacy.html', () => {
  it('says personal dictation words are kept in this browser and sent with each dictated piece', () => {
    const privacy = flat(readFileSync('apps/web/public/privacy.html', 'utf8').replace(/<[^>]+>/g, ' '))
    expect(privacy).toContain(
      'Personal words you save for dictation are kept in this browser and sent with each dictated piece to help the speech service.',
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

  it('describes the body cap as dictate.ts enforces it: 35 seconds maximum, 16 bytes per ms for audio/mp4, 8 for webm and ogg', () => {
    const text = flat(section14)
    expect(text).not.toContain('60 seconds of the recorder\'s 32 kbit per second sound')
    expect(text).toContain('35 seconds')
    expect(text).toContain('16 bytes per millisecond for `audio/mp4`')
    expect(text).toContain('8 bytes per millisecond for `audio/webm` and `audio/ogg`')
  })
})
