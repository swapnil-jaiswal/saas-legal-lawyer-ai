// Tests for reading the real length of the recorder's sound containers from their bytes. Invented sound only.
import { describe, expect, it } from 'vitest'
import { decodeBase64Audio, DICTATION_SOUND_MIMES, measureSoundMs } from './dictationSound'
import { buildHostileMp4, buildMp4, buildOgg, buildWebm } from './dictationTestAudio'

describe('measureSoundMs: WebM/Opus', () => {
  it('refuses a container Duration with no sound blocks', () => {
    const bytes = buildWebm({ durationMs: 1_000, containerDurationMs: 12_345, noClusters: true })
    expect(measureSoundMs('audio/webm', bytes)).toBeNull()
  })

  it('still reads a container Duration when sound blocks back it up', () => {
    const bytes = buildWebm({ durationMs: 1_000, containerDurationMs: 4_000, defaultDurationMs: 20 })
    expect(measureSoundMs('audio/webm', bytes)).toBeCloseTo(4_000, 0)
  })

  it('reads the length from the encoded packets when MediaRecorder leaves Duration out', () => {
    const bytes = buildWebm({ durationMs: 5_000, defaultDurationMs: 20 })
    expect(measureSoundMs('audio/webm', bytes)).toBeCloseTo(5_000, 0)
  })

  it('refuses a long recording over the limit and measures it under a larger limit', () => {
    const bytes = buildWebm({ durationMs: 235_000, defaultDurationMs: 20 })
    expect(measureSoundMs('audio/webm', bytes)).toBeNull()
    expect(measureSoundMs('audio/webm', bytes, 240_000)).toBeCloseTo(235_000, 0)
  })

  it('handles an unknown-size cluster', () => {
    const bytes = buildWebm({ durationMs: 4_000, defaultDurationMs: 20, unknownClusterSize: true })
    expect(measureSoundMs('audio/webm', bytes)).toBeCloseTo(4_000, 0)
  })

  it('takes the larger of a short container Duration and longer encoded packets', () => {
    const bytes = buildWebm({ durationMs: 20_000, containerDurationMs: 1_000, defaultDurationMs: 20 })
    expect(measureSoundMs('audio/webm', bytes)).toBeCloseTo(20_000, 0)
  })

  it('counts the packets when every block timecode says zero', () => {
    const bytes = buildWebm({ durationMs: 20_000, defaultDurationMs: 20, forgeTimecodes: true })
    expect(measureSoundMs('audio/webm', bytes)).toBeCloseTo(20_000, 0)
  })

  it.each([
    ['a document type other than webm', buildWebm({ durationMs: 1_000, docType: 'matroska' })],
    ['a non-Opus codec', buildWebm({ durationMs: 1_000, codec: 'A_VORBIS' })],
    ['a second sound track', buildWebm({ durationMs: 1_000, extraSoundTrack: true })],
    ['clusters before Tracks', buildWebm({ durationMs: 5_000, containerDurationMs: 1_000, defaultDurationMs: 20, clustersBeforeTracks: true })],
    ['a second Tracks element', buildWebm({ durationMs: 5_000, defaultDurationMs: 20, secondTracks: true })],
    ['an unreadable element at the end of a cluster', buildWebm({ durationMs: 5_000, defaultDurationMs: 20, brokenClusterTail: true })],
    ['laced blocks it does not read', buildWebm({ durationMs: 1_000, defaultDurationMs: 20, laced: true })],
    ['a body larger than the measured length could hold at 64 kbit/s', buildWebm({ durationMs: 1_000, defaultDurationMs: 20, paddingBytes: 12_000 })],
    ['truncated bytes', buildWebm({ durationMs: 1_000 }).subarray(0, 30)],
    ['random bytes', new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])],
  ])('refuses %s', (_name, bytes) => {
    expect(measureSoundMs('audio/webm', bytes)).toBeNull()
  })
})

describe('measureSoundMs: Ogg/Opus', () => {
  it('reads the length from the Opus packets and matches the last granule', () => {
    const bytes = buildOgg({ durationMs: 3_500 })
    expect(measureSoundMs('audio/ogg', bytes)).toBeCloseTo(3_500, -1)
  })

  it('measures the report’s 235-second Ogg Opus file under a larger limit and refuses it at 35 s', () => {
    const bytes = buildOgg({ durationMs: 235_000 })
    expect(measureSoundMs('audio/ogg', bytes)).toBeNull()
    expect(measureSoundMs('audio/ogg', bytes, 240_000)).toBeCloseTo(235_000, -2)
  })

  it('does not let a low granule lower the length the packets hold', () => {
    const bytes = buildOgg({ durationMs: 20_000, forgeGranuleMs: 1_000 })
    expect(measureSoundMs('audio/ogg', bytes)).toBeCloseTo(20_000, -2)
  })

  it('refuses 235 seconds of forged Ogg packets over the 35 s limit', () => {
    const bytes = buildOgg({ durationMs: 235_000, forgeGranuleMs: 1_000 })
    expect(measureSoundMs('audio/ogg', bytes, 35_000)).toBeNull()
  })

  it.each([
    ['a Vorbis header', buildOgg({ durationMs: 1_000, magic: '\x01vorbis' })],
    ['a body larger than the measured length could hold at 64 kbit/s', buildOgg({ durationMs: 1_000, tagsPadding: 12_000 })],
    ['truncated bytes', buildOgg({ durationMs: 1_000 }).subarray(0, 40)],
    ['a WebM file', buildWebm({ durationMs: 1_000 })],
  ])('refuses %s', (_name, bytes) => {
    expect(measureSoundMs('audio/ogg', bytes)).toBeNull()
  })
})

describe('measureSoundMs: MP4', () => {
  it('reads the audio track length', () => {
    const bytes = buildMp4({ durationMs: 4_200 })
    expect(measureSoundMs('audio/mp4', bytes)).toBeCloseTo(4_200, -1)
  })

  it('reads a fragmented MP4 (Safari MediaRecorder) from its moof sample durations', () => {
    const bytes = buildMp4({ durationMs: 2_500, fragmented: true })
    expect(measureSoundMs('audio/mp4', bytes)).toBeCloseTo(2_500, -1)
  })

  it('reads fragmented sample defaults from trex when tfhd names none', () => {
    const bytes = buildMp4({ durationMs: 2_500, fragmented: true, trexOnly: true })
    expect(measureSoundMs('audio/mp4', bytes)).toBeCloseTo(2_500, -1)
  })

  it('counts Opus samples in a fragmented MP4 by their TOC byte', () => {
    const bytes = buildMp4({ durationMs: 3_000, fragmented: true, format: 'Opus' })
    expect(measureSoundMs('audio/mp4', bytes)).toBeCloseTo(3_000, -1)
  })

  it('counts Opus packets in a fragmented MP4 whose defaults live only in trex', () => {
    const bytes = buildMp4({ durationMs: 3_000, fragmented: true, format: 'Opus', trexOnly: true })
    expect(measureSoundMs('audio/mp4', bytes)).toBeCloseTo(3_000, -1)
  })

  it('does not let low header durations lower the length the AAC samples hold', () => {
    const bytes = buildMp4({ durationMs: 30_000, forgeHeaderMs: 1_000 })
    expect(measureSoundMs('audio/mp4', bytes)).toBeCloseTo(30_000, -2)
  })

  it('does not let low trun and container durations lower the Opus packets hold', () => {
    const bytes = buildMp4({ durationMs: 20_000, fragmented: true, format: 'Opus', forgeHeaderMs: 1_000 })
    expect(measureSoundMs('audio/mp4', bytes)).toBeCloseTo(20_000, -2)
  })

  it('refuses a long file over the limit even when the header understates it', () => {
    const bytes = buildMp4({ durationMs: 40_000, forgeHeaderMs: 1_000 })
    expect(measureSoundMs('audio/mp4', bytes, 35_000)).toBeNull()
  })

  it('accepts an audio/mp4 piece up to 128 kbit/s (16 bytes per ms plus 2 KB) and refuses one byte over', () => {
    const base = buildMp4({ durationMs: 1_000 })
    const measured = measureSoundMs('audio/mp4', base)
    if (measured === null) throw new Error('expected a measured length')
    // 12,000 bytes of padding is under the 128 kbit/s ceiling for mp4, unlike webm and ogg.
    expect(measureSoundMs('audio/mp4', buildMp4({ durationMs: 1_000, paddingBytes: 12_000 }))).toBeCloseTo(1_000, -1)
    const ceiling = Math.floor(measured * 16 + 2048)
    const atCeiling = buildMp4({ durationMs: 1_000, paddingBytes: ceiling - base.length - 8 })
    expect(atCeiling.length).toBe(ceiling)
    expect(measureSoundMs('audio/mp4', atCeiling)).toBeCloseTo(1_000, -1)
    const overCeiling = buildMp4({ durationMs: 1_000, paddingBytes: ceiling + 1 - base.length - 8 })
    expect(overCeiling.length).toBe(ceiling + 1)
    expect(measureSoundMs('audio/mp4', overCeiling)).toBeNull()
  })

  it('refuses a tiny trun that names 50 million samples, without looping', () => {
    const bytes = buildHostileMp4({ sampleCount: 50_000_000 })
    const started = Date.now()
    expect(measureSoundMs('audio/mp4', bytes)).toBeNull()
    expect(Date.now() - started).toBeLessThan(500)
  })

  it('refuses the largest trun count, and ten trafs of 20 million, at once', () => {
    expect(measureSoundMs('audio/mp4', buildHostileMp4({ sampleCount: 0xffffffff }))).toBeNull()
    const started = Date.now()
    expect(measureSoundMs('audio/mp4', buildHostileMp4({ sampleCount: 20_000_000, extraTrafs: 10 }))).toBeNull()
    expect(Date.now() - started).toBeLessThan(500)
  })

  it('accepts an AAC sample entry at 44100 Hz that agrees with its codec config', () => {
    const bytes = buildMp4({ durationMs: 4_200, sampleRate: 44_100 })
    expect(measureSoundMs('audio/mp4', bytes)).toBeCloseTo(4_200, -1)
  })

  it.each([
    ['a second moov', buildMp4({ durationMs: 4_000, secondMoov: true })],
    ['a fragmented file with a traf for an unknown track id', buildMp4({ durationMs: 2_500, fragmented: true, extraUnknownTraf: true })],
    ['a fragmented file with sample-table entries alongside its moof', buildMp4({ durationMs: 2_500, fragmented: true, fragmentedStszCount: 500 })],
    ['sample sizes that do not fit the mdat bytes', buildMp4({ durationMs: 4_000, mdatShortfall: 1 })],
    ['fragmented AAC sample sizes that do not fit the mdat bytes', buildMp4({ durationMs: 2_500, fragmented: true, mdatShortfall: 1 })],
    ['fragmented Opus sample sizes that do not fit the mdat bytes', buildMp4({ durationMs: 3_000, fragmented: true, format: 'Opus', mdatShortfall: 1 })],
    ['an AAC rate other than 44100 or 48000', buildMp4({ durationMs: 4_000, sampleRate: 32_000 })],
    ['a sample entry that disagrees with its esds codec config', buildMp4({ durationMs: 4_000, sampleRate: 48_000, esds: 'mismatch' })],
    ['an AAC sample entry without a codec config', buildMp4({ durationMs: 4_000, esds: 'missing' })],
    ['a body larger than the measured length could hold at 128 kbit/s', buildMp4({ durationMs: 1_000, paddingBytes: 20_000 })],
    ['a video-only track', buildMp4({ durationMs: 1_000, handler: 'vide' })],
    ['two sound tracks', buildMp4({ durationMs: 1_000, extraSoundTrack: true })],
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
