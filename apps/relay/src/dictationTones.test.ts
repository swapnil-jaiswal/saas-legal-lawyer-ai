// Real short sine tones recorded by Chromium and Firefox (made-up sound): every format our recorder can send is
// accepted and its length is within 300 ms of what the browser recorded.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { decodeBase64Audio, measureSoundMs } from './dictationSound'

const here = dirname(fileURLToPath(import.meta.url))
const baseMime = (value: string): string => (value.split(';')[0] ?? '').trim().toLowerCase()

interface Tone { mime: string; real: string; ms: number; b64: string }

const tones: { name: string; tone: Tone }[] = [
  'chromium-audio_mp4.json',
  'chromium-audio_webm_codecs_opus.json',
  'firefox-audio_ogg_codecs_opus.json',
  'firefox-audio_webm_codecs_opus.json',
].map((name) => ({ name, tone: JSON.parse(readFileSync(join(here, 'test', 'tones', name), 'utf8')) as Tone }))

describe('recorded browser tones', () => {
  it.each(tones)('$name is accepted within 300 ms of its recorded length', ({ tone }) => {
    const bytes = decodeBase64Audio(tone.b64)
    expect(bytes).not.toBeNull()
    const measured = measureSoundMs(baseMime(tone.mime), bytes as Uint8Array, 35_000)
    expect(measured).not.toBeNull()
    expect(Math.abs((measured as number) - tone.ms)).toBeLessThanOrEqual(300)
  })
})
