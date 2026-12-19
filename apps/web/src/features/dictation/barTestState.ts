// The fake microphone and fake relay client of the bar tests, kept in a module that imports no app code so the
// vi.mock factories of the test files can use it without a circular import.
import { vi } from 'vitest'
import type { AudioPiece, RecorderOptions } from './recorder'
import type { DictationPieceResult } from './dictationClient'

export interface KitSend {
  piece: AudioPiece
  resolve(result: DictationPieceResult): void
}

export const speech = {
  options: null as RecorderOptions | null,
  startCount: 0,
  stopCount: 0,
  startImpl: null as (() => Promise<void>) | null,
  stopImpl: null as (() => Promise<void>) | null,
  sends: [] as KitSend[],
  /** When set, every send resolves at once with this text (secondsLeftToday 290). */
  autoText: null as string | null,
  clientLanguage: '',
}

export const resetSpeech = (): void => {
  speech.options = null
  speech.startCount = 0
  speech.stopCount = 0
  speech.startImpl = null
  speech.stopImpl = null
  speech.sends = []
  speech.autoText = null
  speech.clientLanguage = ''
}

export const ok = (text: string, secondsLeftToday = 290): DictationPieceResult => ({ ok: true, text, secondsLeftToday })

/** `vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())` */
export const browserRecorderModule = () => ({
  createBrowserRecorder: (options: RecorderOptions) => {
    speech.options = options
    return {
      mime: 'audio/webm;codecs=opus',
      start: async (): Promise<void> => {
        speech.startCount += 1
        if (speech.startImpl !== null) await speech.startImpl()
      },
      stop: async (): Promise<void> => {
        speech.stopCount += 1
        if (speech.stopImpl !== null) await speech.stopImpl()
      },
    }
  },
})

/** `vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())` */
export const dictationClientModule = async (): Promise<Record<string, unknown>> => {
  const actual = await vi.importActual<typeof import('./dictationClient')>('./dictationClient')
  return {
    ...actual,
    createDictationClient: (deps: { language: string }) => {
      speech.clientLanguage = deps.language
      return {
        send: (piece: AudioPiece) =>
          speech.autoText !== null
            ? Promise.resolve(ok(speech.autoText))
            : new Promise<DictationPieceResult>((resolve) => {
                speech.sends.push({ piece, resolve })
              }),
        sendAll: async (): Promise<DictationPieceResult[]> => [],
      }
    },
  }
}
