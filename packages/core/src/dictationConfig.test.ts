import { describe, expect, it } from 'vitest'
import { parseDictationConfig, parseDictationLimits } from './dictationConfig'
import { parseLimits } from './quota'
import { ERROR_STATUS } from './api'
import { messageFor } from './messages'

const VALID_CONFIG = {
  enabled: true,
  model: 'test/speech-model',
  maxChunkMs: 30000,
  maxAudioBase64Chars: 1000000,
  allowedMime: ['audio/webm', 'audio/mp4'],
  timeoutMs: 20000,
}

const VALID_LIMITS = {
  dictationSecondsPerDayPerAccount: 1800,
  dictationSecondsPerDayTotal: 12000,
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 150,
  followUpsPerDocument: 15,
  followUpWarnRemaining: 3,
  modelSpendCeilingMicroUsd: 20000000,
  ikSpendCapMicroUsdPerAccount: 200000,
  ikSpendCapMicroUsdTotal: 500000,
}

const BASE_LIMITS = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 150,
  followUpsPerDocument: 15,
  followUpWarnRemaining: 3,
  modelSpendCeilingMicroUsd: 20000000,
  ikSpendCapMicroUsdPerAccount: 200000,
}

describe('parseDictationConfig', () => {
  it('reads a complete config', () => {
    expect(parseDictationConfig(JSON.stringify(VALID_CONFIG))).toEqual(VALID_CONFIG)
  })

  it('keeps enabled false as a valid, switched-off config', () => {
    expect(parseDictationConfig(JSON.stringify({ ...VALID_CONFIG, enabled: false })))
      .toEqual({ ...VALID_CONFIG, enabled: false })
  })

  it('is null when the config is absent', () => {
    expect(parseDictationConfig(undefined)).toBeNull()
  })

  it.each(['', ' ', '{not json', '{"enabled":true', 'null', '[]', '"text"', '42', 'true'])(
    'is null for unusable JSON %j',
    (raw) => {
      expect(parseDictationConfig(raw)).toBeNull()
    },
  )

  it('is null when any field is missing', () => {
    for (const field of Object.keys(VALID_CONFIG)) {
      const rest: Record<string, unknown> = { ...VALID_CONFIG }
      delete rest[field]
      expect(parseDictationConfig(JSON.stringify(rest)), field).toBeNull()
    }
  })

  it('is null when a field has the wrong type or shape', () => {
    const bad: [string, unknown][] = [
      ['enabled', 'true'],
      ['enabled', 1],
      ['enabled', null],
      ['model', ''],
      ['model', '   '],
      ['model', 5],
      ['model', null],
      ['maxChunkMs', '30000'],
      ['maxChunkMs', 30000.5],
      ['maxChunkMs', null],
      ['maxAudioBase64Chars', '1000000'],
      ['maxAudioBase64Chars', 1.5],
      ['maxAudioBase64Chars', null],
      ['allowedMime', 'audio/webm'],
      ['allowedMime', []],
      ['allowedMime', [1]],
      ['allowedMime', ['audio/webm', '']],
      ['allowedMime', ['audio/webm', null]],
      ['timeoutMs', '20000'],
      ['timeoutMs', 20000.5],
      ['timeoutMs', null],
    ]
    for (const [field, value] of bad) {
      expect(parseDictationConfig(JSON.stringify({ ...VALID_CONFIG, [field]: value })), `${field}=${String(value)}`).toBeNull()
    }
  })

  it('is null when a number is zero or below', () => {
    for (const field of ['maxChunkMs', 'maxAudioBase64Chars', 'timeoutMs']) {
      expect(parseDictationConfig(JSON.stringify({ ...VALID_CONFIG, [field]: 0 })), `${field}=0`).toBeNull()
      expect(parseDictationConfig(JSON.stringify({ ...VALID_CONFIG, [field]: -1 })), `${field}=-1`).toBeNull()
    }
  })

  it('is null when a number is past the safe whole-number range or the chunk ceiling', () => {
    expect(parseDictationConfig(JSON.stringify({ ...VALID_CONFIG, maxAudioBase64Chars: 2 ** 53 }))).toBeNull()
    expect(parseDictationConfig(JSON.stringify({ ...VALID_CONFIG, timeoutMs: 2 ** 53 }))).toBeNull()
    expect(parseDictationConfig(JSON.stringify({ ...VALID_CONFIG, maxChunkMs: 35001 }))).toBeNull()
  })

  it('ignores an unknown extra field and returns only the contract fields', () => {
    const parsed = parseDictationConfig(JSON.stringify({ ...VALID_CONFIG, extra: 'ignored', nested: { a: 1 } }))
    expect(parsed).toEqual(VALID_CONFIG)
    expect(Object.keys(parsed ?? {}).sort()).toEqual(Object.keys(VALID_CONFIG).sort())
  })
})

describe('parseDictationLimits', () => {
  it('reads the two dictation fields from a full limits JSON and ignores the other limits', () => {
    expect(parseDictationLimits(JSON.stringify(VALID_LIMITS))).toEqual({
      secondsPerDayPerAccount: 1800,
      secondsPerDayTotal: 12000,
    })
  })

  it('ignores an unknown extra field beside the two fields', () => {
    expect(parseDictationLimits(JSON.stringify({
      dictationSecondsPerDayPerAccount: 1,
      dictationSecondsPerDayTotal: 2,
      somethingElse: true,
    }))).toEqual({ secondsPerDayPerAccount: 1, secondsPerDayTotal: 2 })
  })

  it('is null when the limits are absent', () => {
    expect(parseDictationLimits(undefined)).toBeNull()
  })

  it.each(['', ' ', '{not json', 'null', '[]', '"text"', '42'])(
    'is null for unusable JSON %j',
    (raw) => {
      expect(parseDictationLimits(raw)).toBeNull()
    },
  )

  it.each(['dictationSecondsPerDayPerAccount', 'dictationSecondsPerDayTotal'])(
    'is null when %s is missing',
    (field) => {
      const rest: Record<string, unknown> = { ...VALID_LIMITS }
      delete rest[field]
      expect(parseDictationLimits(JSON.stringify(rest))).toBeNull()
    },
  )

  it('is null when either field has the wrong type or a non-whole value', () => {
    const bad: unknown[] = ['1800', true, null, 1.5, -1, 2 ** 53, {}, []]
    for (const value of bad) {
      for (const field of ['dictationSecondsPerDayPerAccount', 'dictationSecondsPerDayTotal']) {
        expect(parseDictationLimits(JSON.stringify({ ...VALID_LIMITS, [field]: value })), `${field}=${String(value)}`)
          .toBeNull()
      }
    }
  })

  it('is null when either field is zero', () => {
    for (const field of ['dictationSecondsPerDayPerAccount', 'dictationSecondsPerDayTotal']) {
      expect(parseDictationLimits(JSON.stringify({ ...VALID_LIMITS, [field]: 0 })), field).toBeNull()
    }
  })

  it('carries a configured dictationSecondsPerDayTotalMax, also above one day', () => {
    expect(parseDictationLimits(JSON.stringify({ ...VALID_LIMITS, dictationSecondsPerDayTotalMax: 200000 }))).toEqual({
      secondsPerDayPerAccount: 1800, secondsPerDayTotal: 12000, secondsPerDayTotalMax: 200000,
    })
  })

  it('carries overrideMaxFactor when the limits JSON sets it, and keeps the default for a damaged one', () => {
    expect(parseDictationLimits(JSON.stringify({ ...VALID_LIMITS, overrideMaxFactor: 6 }))).toEqual({
      secondsPerDayPerAccount: 1800, secondsPerDayTotal: 12000, overrideMaxFactor: 6,
    })
    // AG LOW 5: a bad factor is left out (the default 4 applies) instead of turning dictation off.
    const plain = { secondsPerDayPerAccount: 1800, secondsPerDayTotal: 12000 };
    for (const bad of [0, 21, -1, 1.5, '6', null]) {
      expect(parseDictationLimits(JSON.stringify({ ...VALID_LIMITS, overrideMaxFactor: bad })), String(bad)).toEqual(plain);
    }
    expect(parseDictationLimits(JSON.stringify(VALID_LIMITS))).toEqual(plain);
  })
})

describe('parseLimits accepts the limits JSON with and without the dictation fields', () => {
  it('accepts limits written before the dictation fields existed', () => {
    expect(parseLimits(JSON.stringify(BASE_LIMITS))).toMatchObject(BASE_LIMITS)
  })

  it('accepts limits that carry the two dictation fields', () => {
    const parsed = parseLimits(JSON.stringify(VALID_LIMITS))
    expect(parsed).toMatchObject(BASE_LIMITS)
    expect(parsed.ikSpendCapMicroUsdTotal).toBe(500000)
  })

  it('does not fail the other limits when a dictation field is bad', () => {
    expect(() => parseLimits(JSON.stringify({ ...BASE_LIMITS, dictationSecondsPerDayPerAccount: 0 }))).not.toThrow()
    expect(() => parseLimits(JSON.stringify({ ...BASE_LIMITS, dictationSecondsPerDayTotal: 'many' }))).not.toThrow()
  })
})

describe('dictation_paused error and message', () => {
  it('has status 429', () => {
    expect(ERROR_STATUS.dictation_paused).toBe(429)
  })

  it('carries the fixed English message', () => {
    expect(messageFor('dictation_paused')).toBe("Today's dictation time is used up. It starts again tomorrow.")
  })
})
