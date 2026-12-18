import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserRecorderDeps, createBrowserRecorder } from './browserRecorder'

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve()
}

afterEach(() => {
  vi.unstubAllGlobals()
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
})

describe('browser recorder adapters', () => {
  it('reads the page visibility from the document', () => {
    const deps = browserRecorderDeps()
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    expect(deps.isHidden?.()).toBe(true)
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    expect(deps.isHidden?.()).toBe(false)
  })

  it('fails start as unsupported when the browser has no MediaRecorder', async () => {
    vi.stubGlobal('MediaRecorder', undefined)
    const onError = vi.fn()
    const recorder = createBrowserRecorder({ onPiece: vi.fn(), onError })
    await expect(recorder.start()).rejects.toMatchObject({ code: 'unsupported' })
    expect(onError).not.toHaveBeenCalled()
  })

  it('asks for the microphone and lets it go on stop', async () => {
    const track = { stop: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [track] }))
    class FakeMediaRecorder {
      static isTypeSupported = (): boolean => true
      ondataavailable: ((event: { data: { arrayBuffer(): Promise<ArrayBuffer> } }) => void) | null = null
      onstop: (() => void) | null = null
      onerror: ((event: unknown) => void) | null = null
      start(): void {}
      stop(): void {
        this.onstop?.()
      }
    }
    class FakeAudioContext {
      state = 'running'
      resume = vi.fn(async () => {
        this.state = 'running'
      })
      createMediaStreamSource(): { connect(node: unknown): void } {
        return { connect: () => undefined }
      }
      createAnalyser(): { fftSize: number; getByteTimeDomainData(data: Uint8Array): void } {
        return { fftSize: 0, getByteTimeDomainData: (data) => data.fill(128) }
      }
      close(): void {}
    }
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
    vi.stubGlobal('AudioContext', FakeAudioContext)
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })

    const recorder = createBrowserRecorder({ onPiece: vi.fn(), pollMs: 5 })
    await recorder.start()
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true })
    await flush()
    await recorder.stop()
    expect(track.stop).toHaveBeenCalled()
    expect(track.removeEventListener).toHaveBeenCalled()
  })

  it('resumes a suspended AudioContext on start', async () => {
    const track = { stop: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [track] }))
    class FakeMediaRecorder {
      static isTypeSupported = (): boolean => true
      ondataavailable: ((event: { data: { arrayBuffer(): Promise<ArrayBuffer> } }) => void) | null = null
      onstop: (() => void) | null = null
      onerror: ((event: unknown) => void) | null = null
      start(): void {}
      stop(): void {
        this.onstop?.()
      }
    }
    let state = 'suspended'
    const resume = vi.fn(async () => {
      state = 'running'
    })
    class FakeAudioContext {
      get state(): string {
        return state
      }
      resume = resume
      createMediaStreamSource(): { connect(node: unknown): void } {
        return { connect: () => undefined }
      }
      createAnalyser(): { fftSize: number; getByteTimeDomainData(data: Uint8Array): void } {
        return { fftSize: 0, getByteTimeDomainData: (data) => data.fill(128) }
      }
      close(): void {}
    }
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
    vi.stubGlobal('AudioContext', FakeAudioContext)
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })

    const recorder = createBrowserRecorder({ onPiece: vi.fn(), pollMs: 5 })
    await recorder.start()
    expect(resume).toHaveBeenCalledTimes(1)
    await recorder.stop()
    expect(track.stop).toHaveBeenCalled()
  })

  it('passes the sound level from the browser analyser to onLevel on each poll', async () => {
    const track = { stop: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [track] }))
    class FakeMediaRecorder {
      static isTypeSupported = (): boolean => true
      ondataavailable: ((event: { data: { arrayBuffer(): Promise<ArrayBuffer> } }) => void) | null = null
      onstop: (() => void) | null = null
      onerror: ((event: unknown) => void) | null = null
      start(): void {}
      stop(): void {
        this.onstop?.()
      }
    }
    class FakeAudioContext {
      state = 'running'
      createMediaStreamSource(): { connect(node: unknown): void } {
        return { connect: () => undefined }
      }
      createAnalyser(): { fftSize: number; getByteTimeDomainData(data: Uint8Array): void } {
        return { fftSize: 0, getByteTimeDomainData: (data) => data.fill(255) }
      }
      close(): void {}
    }
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
    vi.stubGlobal('AudioContext', FakeAudioContext)
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })

    const levels: number[] = []
    const recorder = createBrowserRecorder({ onPiece: vi.fn(), onLevel: (level) => levels.push(level), pollMs: 5 })
    await recorder.start()
    await new Promise((resolve) => setTimeout(resolve, 40))
    await recorder.stop()
    expect(levels.length).toBeGreaterThanOrEqual(2)
    expect(levels.every((level) => level > 0.9 && level <= 1)).toBe(true)
  })
})
