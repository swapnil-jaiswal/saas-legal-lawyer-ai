// Tests for reading the real length of the recorder's sound containers from their bytes. Invented sound only.
import { describe, expect, it } from 'vitest'
import { decodeBase64Audio, DICTATION_SOUND_MIMES, measureSoundMs } from './dictationSound'
import { buildMp4, buildOgg, buildWebm } from './dictationTestAudio'

describe('measureSoundMs: WebM/Opus', () => {
  it('reads the container Duration when Info carries it', () => {
    const bytes = buildWebm({ durationMs: 1_000, containerDurationMs: 12_345, noClusters: true })
    expect(measureSoundMs('audio/webm', bytes)).toBeCloseTo(12_345, 0)
  })

  it('reads the length from the encoded packets when MediaRecorder leaves Duration out', () => {
    const bytes = buildWebm({ durationMs: 5_000, defaultDurationMs: 20 })
    expect(measureSoundMs('audio/webm', bytes)).toBeCloseTo(5_000, 0)
  })

  it('clamps a long multi-cluster recording to its real length', () => {
    const bytes = buildWebm({ durationMs: 235_000, defaultDurationMs: 20 })
    expect(measureSoundMs('audio/webm', bytes)).toBeCloseTo(235_000, 0)
  })

  it('handles an unknown-size cluster', () => {
    const bytes = buildWebm({ durationMs: 4_000, defaultDurationMs: 20, unknownClusterSize: true })
    expect(measureSoundMs('audio/webm', bytes)).toBeCloseTo(4_000, 0)
  })

  it('takes the larger of a short container Duration and longer encoded packets', () => {
    const bytes = buildWebm({ durationMs: 20_000, containerDurationMs: 1_000, defaultDurationMs: 20 })
    expect(measureSoundMs('audio/webm', bytes)).toBeCloseTo(20_000, 0)
  })

  it.each([
    ['a document type other than webm', buildWebm({ durationMs: 1_000, docType: 'matroska' })],
    ['a non-Opus codec', buildWebm({ durationMs: 1_000, codec: 'A_VORBIS' })],
    ['truncated bytes', buildWebm({ durationMs: 1_000 }).subarray(0, 30)],
    ['random bytes', new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])],
  ])('refuses %s', (_name, bytes) => {
    expect(measureSoundMs('audio/webm', bytes)).toBeNull()
  })
})

describe('measureSoundMs: Ogg/Opus', () => {
  it('reads the length from the last granule position less the pre-skip', () => {
    const bytes = buildOgg({ durationMs: 3_500 })
    expect(measureSoundMs('audio/ogg', bytes)).toBeCloseTo(3_500, -1)
  })

  it('measures the report’s 235-second Ogg Opus file, which needs no 32 kbit/s assumption', () => {
    const bytes = buildOgg({ durationMs: 235_000 })
    expect(measureSoundMs('audio/ogg', bytes)).toBeCloseTo(235_000, -1)
  })

  it.each([
    ['a Vorbis header', buildOgg({ durationMs: 1_000, magic: '\x01vorbis' })],
    ['truncated bytes', buildOgg({ durationMs: 1_000 }).subarray(0, 40)],
    ['a WebM file', buildWebm({ durationMs: 1_000 })],
  ])('refuses %s', (_name, bytes) => {
    expect(measureSoundMs('audio/ogg', bytes)).toBeNull()
  })
})

describe('measureSoundMs: MP4', () => {
  it('reads the audio track length', () => {
    const bytes = buildMp4({ durationMs: 4_200 })
    expect(measureSoundMs('audio/mp4', bytes)).toBeCloseTo(4_200, 0)
  })

  it('reads a fragmented MP4 (Safari MediaRecorder) from its moof sample durations', () => {
    const bytes = buildMp4({ durationMs: 2_500, fragmented: true })
    expect(measureSoundMs('audio/mp4', bytes)).toBeCloseTo(2_500, 0)
  })

  it.each([
    ['a video-only track', buildMp4({ durationMs: 1_000, handler: 'vide' })],
    ['an unsupported sample format', buildMp4({ durationMs: 1_000, format: 'alac' })],
    ['an unknown brand', buildMp4({ durationMs: 1_000, brand: 'qt  ' })],
    ['an Ogg file', buildOgg({ durationMs: 1_000 })],
    ['truncated bytes', buildMp4({ durationMs: 1_000 }).subarray(0, 20)],
  ])('refuses %s', (_name, bytes) => {
    expect(measureSoundMs('audio/mp4', bytes)).toBeNull()
  })
})

describe('sound format and base64 checks', () => {
  it('accepts only the three recorder containers', () => {
    expect(DICTATION_SOUND_MIMES).toEqual(['audio/webm', 'audio/mp4', 'audio/ogg'])
  })

  it('refuses a format the recorder never sends, even with valid Ogg bytes', () => {
    expect(measureSoundMs('audio/wav', buildOgg({ durationMs: 1_000 }))).toBeNull()
  })

  it('refuses bytes whose container does not match the stated mime', () => {
    expect(measureSoundMs('audio/webm', buildOgg({ durationMs: 1_000 }))).toBeNull()
    expect(measureSoundMs('audio/ogg', buildWebm({ durationMs: 1_000 }))).toBeNull()
  })

  it('decodes padded base64 and refuses malformed base64', () => {
    expect(decodeBase64Audio('AQID')).toEqual(new Uint8Array([1, 2, 3]))
    expect(decodeBase64Audio('AQ==')).toEqual(new Uint8Array([1]))
    expect(decodeBase64Audio('AQ')).toBeNull()
    expect(decodeBase64Audio('A=== ')).toBeNull()
    expect(decodeBase64Audio('!!!!')).toBeNull()
  })
})
