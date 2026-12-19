// The text helpers and device keys the single Dictate bar still shares, after the per-box Dictate button was
// removed. The marker format here must stay in step with partMarker, which the bar's provider tests use.
import { describe, expect, it } from 'vitest'
import {
  DICTATION_LANGUAGE_KEY,
  DICTATION_NOTICE_KEY,
  FAILED_PART_MARKER,
  partMarker,
  spanWithSpace,
  stripFailedMarkers,
} from './dictationText'

const marker = (id: number, label = 'not transcribed'): string => `\uE000${label} #${id}\uE001`

describe('dictationText', () => {
  it('keeps the device keys and marker words that stored notice and language choices rely on', () => {
    expect(DICTATION_NOTICE_KEY).toBe('arzi.dictation.notice')
    expect(DICTATION_LANGUAGE_KEY).toBe('arzi.dictation.language')
    expect(FAILED_PART_MARKER).toBe('[not transcribed]')
  })

  it('wraps a failed part marker in private-use characters with its label and id', () => {
    expect(partMarker(3, 'not transcribed')).toBe('\uE000not transcribed #3\uE001')
    expect(partMarker(12, 'पाठ नहीं बना')).toBe('\uE000पाठ नहीं बना #12\uE001')
    expect(partMarker(7, 'not transcribed')).toBe(marker(7))
  })

  it('strips only private-use failed markers, never the advocate\'s own bracketed text', () => {
    expect(stripFailedMarkers(`a ${marker(3)} b`)).toBe('a b')
    expect(stripFailedMarkers('a [Exhibit #4] b')).toBe('a [Exhibit #4] b')
    expect(stripFailedMarkers(`[Exhibit #4] ${marker(2, 'पाठ नहीं बना')} seen`)).toBe('[Exhibit #4] seen')
    expect(stripFailedMarkers('😀 [Exhibit #4]')).toBe('😀 [Exhibit #4]')
    expect(stripFailedMarkers('first line\nsecond [Exhibit #4]\nthird')).toBe('first line\nsecond [Exhibit #4]\nthird')
  })

  it('removes markers it wrote itself, leaving no leading or trailing space', () => {
    expect(stripFailedMarkers(partMarker(1, FAILED_PART_MARKER))).toBe('')
    expect(stripFailedMarkers(`start ${partMarker(1, 'not transcribed')} end`)).toBe('start end')
    expect(stripFailedMarkers(`${marker(1)}${marker(2)}`)).toBe('')
  })

  it('leaves an unclosed private-use character in place and steps past an emoji without looping', () => {
    expect(stripFailedMarkers('\uE000😀 tail')).toBe('\uE000😀 tail')
    expect(stripFailedMarkers('ok \uE000 then 😀')).toBe('ok \uE000 then 😀')
  })

  it('widens a removed span over one neighbouring space only, never across a line break', () => {
    expect(spanWithSpace('a b', 0, 1)).toEqual({ start: 0, end: 2 })
    expect(spanWithSpace('a b', 2, 3)).toEqual({ start: 1, end: 3 })
    expect(spanWithSpace('a\nb', 2, 3)).toEqual({ start: 2, end: 3 })
  })
})
