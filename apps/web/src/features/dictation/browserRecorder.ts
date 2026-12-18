// The real browser, handed to recorder.ts through the thin adapters it asks for: the microphone, MediaRecorder,
// AudioContext, the clock, the timers and the page's visibility. Nothing here keeps sound, writes it down or logs it.
import { createRecorder } from './recorder'
import type {
  AudioContextLike,
  DictationRecorder,
  MediaRecorderConstructor,
  RecorderDeps,
  RecorderOptions,
  RecorderStream,
} from './recorder'

interface BrowserScope {
  MediaRecorder?: unknown
  AudioContext?: unknown
  webkitAudioContext?: unknown
  navigator?: { mediaDevices?: { getUserMedia?: (constraints: { audio: true }) => Promise<unknown> } }
  document?: { visibilityState?: string }
}

// A stand-in that claims no sound format: chooseMimeType then finds nothing and start() fails as unsupported.
const UnsupportedRecorder = class {
  static isTypeSupported(): boolean {
    return false
  }
} as unknown as MediaRecorderConstructor

const UnsupportedAudioContext = class {} as unknown as new () => AudioContextLike

/** The browser's own objects, or stand-ins that make start() fail with a plain reason. */
export const browserRecorderDeps = (): RecorderDeps => {
  const scope = globalThis as unknown as BrowserScope
  const RecorderCtor = scope.MediaRecorder as MediaRecorderConstructor | undefined
  const AudioCtor = (scope.AudioContext ?? scope.webkitAudioContext) as (new () => AudioContextLike) | undefined
  const mediaDevices = scope.navigator?.mediaDevices
  const usable =
    RecorderCtor !== undefined &&
    AudioCtor !== undefined &&
    mediaDevices !== undefined &&
    typeof mediaDevices.getUserMedia === 'function'

  return {
    mediaDevices: usable
      ? {
          getUserMedia: (constraints) => mediaDevices.getUserMedia!(constraints) as Promise<RecorderStream>,
        }
      : { getUserMedia: () => Promise.reject(new Error('No microphone')) },
    MediaRecorder: usable ? RecorderCtor : UnsupportedRecorder,
    AudioContext: usable ? AudioCtor : UnsupportedAudioContext,
    timers: {
      setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
      clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
    },
    now: () =>
      typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now(),
    isHidden: () => scope.document?.visibilityState === 'hidden',
  }
}

/** One recorder wired to this page's microphone and timers. Sound stays in memory until it is let go. */
export const createBrowserRecorder = (options: RecorderOptions): DictationRecorder =>
  createRecorder(browserRecorderDeps(), options)
