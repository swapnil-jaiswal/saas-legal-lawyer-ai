// Records speech in pieces that are each a complete sound file. The browser, the clock and the timers all come in as
// parameters, so tests run without a microphone and without waiting real seconds.
import { DICTATION_MAX_MS, DICTATION_MIN_MS } from '@arzi/core/apiDictation';

export const PREFERRED_MIME_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'] as const;

/** One complete sound file. Kept in memory only, never stored or logged. */
export interface AudioPiece {
  bytes: Uint8Array;
  mime: string;
  durationMs: number;
}

export type RecorderStartFailure = 'mic_denied' | 'no_microphone' | 'unsupported' | 'failed';
export type RecorderStopReason = 'stopped' | 'hidden' | 'microphone_lost' | 'time_up';

/** Thrown by start() when recording cannot begin. */
export class RecorderStartError extends Error {
  readonly code: RecorderStartFailure;

  constructor(code: RecorderStartFailure, message: string) {
    super(message);
    this.name = 'RecorderStartError';
    this.code = code;
  }
}

export interface BlobLike {
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface RecorderTrack {
  stop(): void;
  addEventListener?(type: 'ended', listener: () => void): void;
  removeEventListener?(type: 'ended', listener: () => void): void;
}

export interface RecorderStream {
  getTracks(): RecorderTrack[];
}

export interface RecorderMediaRecorder {
  ondataavailable: ((event: { data: BlobLike }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((event: unknown) => void) | null;
  start(): void;
  stop(): void;
}

export interface MediaRecorderConstructor {
  new (stream: RecorderStream, options?: { mimeType: string; audioBitsPerSecond: number }): RecorderMediaRecorder;
  isTypeSupported?(mimeType: string): boolean;
}

export interface AnalyserLike {
  fftSize?: number;
  getByteTimeDomainData?(data: Uint8Array): void;
  getFloatTimeDomainData?(data: Float32Array): void;
}

export interface AudioContextLike {
  /** 'running' while the analyser is really sampling; Safari starts 'suspended' and must be resumed. */
  readonly state?: string;
  /** Sample rate used to size the analyser window so one check covers the interval since the last one. */
  readonly sampleRate?: number;
  resume?(): Promise<void> | void;
  createMediaStreamSource(stream: RecorderStream): { connect(node: unknown): void };
  createAnalyser(): AnalyserLike;
  close(): Promise<void> | void;
}

export interface RecorderTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface RecorderDeps {
  mediaDevices: { getUserMedia(constraints: { audio: true }): Promise<RecorderStream> };
  MediaRecorder: MediaRecorderConstructor;
  AudioContext: new () => AudioContextLike;
  timers: RecorderTimers;
  now(): number;
  /** True while the page is hidden (or the screen is locked). */
  isHidden?(): boolean;
}

export interface RecorderOptions {
  onPiece(piece: AudioPiece): void;
  /**
   * Called when a recorded piece could not be built: its audio could not be read, the final chunk was empty, or
   * nothing arrived at all. The duration lets the review show the gap so it can be retried or left out. When this
   * is not given, onError('failed') is called instead.
   */
  onPieceFailed?(durationMs: number): void;
  /** Called once after an automatic stop has finished and every piece has been handed over. */
  onStop?(reason: RecorderStopReason): void;
  onError?(code: RecorderStartFailure): void;
  /**
   * Sound level for the bars, 0 (quiet) to 1 (full scale), on each poll (every ~100 ms). A poll that could not take
   * a sample because the AudioContext was not running reports 0.
   */
  onLevel?(level: number): void;
  minPieceMs?: number;
  maxPieceMs?: number;
  minDurationMs?: number;
  maxTotalMs?: number;
  pollMs?: number;
  silenceThreshold?: number;
  analyserSize?: number;
}

export interface DictationRecorder {
  readonly mime: string | null;
  start(): Promise<void>;
  stop(): Promise<void>;
}

const DEFAULT_MIN_PIECE_MS = 6_000;
const DEFAULT_MAX_PIECE_MS = 12_000;
const DEFAULT_POLL_MS = 100;
const DEFAULT_SILENCE = 0.01;
const DEFAULT_ANALYSER_SIZE = 1024;
/** A cut is made only in a real pause: 400 ms of quiet in a row, or 200 ms from 8 seconds on. */
const PAUSE_MS = 400;
/** The longest start() waits for a suspended AudioContext to run before recording anyway. */
const RESUME_WAIT_MS = 800;
/**
 * The overall bound for the whole stop: the longest it waits for MediaRecorder's stop events and blob reads across
 * every session before finishing. A recorder that never fires the event (or a read that never settles) must not keep
 * Stop hanging or the microphone open, and rotated sessions share the one deadline instead of adding up; a piece
 * whose audio could not be read is reported as failed rather than dropped.
 */
const STOP_FALLBACK_MS = 3_000;
const LATE_PAUSE_MS = 200;
const LATE_FROM_MS = 8_000;
/** A level below a fifth of the loudest level of this piece also counts as quiet. */
const PEAK_FRACTION = 0.2;
/**
 * A piece is treated as silent only when the page watched it closely enough to know: a stalled main thread runs
 * no level checks, so a long hole between two checks could hide speech and the piece must be kept, not dropped.
 */
/**
 * Any level above this shows the meter works: a dead analyser reads exactly zero, a quiet room a little noise on both
 * the byte and the float reader (one 16-bit step is 3e-5 on the float reader, so the line is zero itself; HS M1).
 */
const METER_ALIVE = 0;
const MAX_UNWATCHED_MS = 2_000;
/** An AnalyserNode's fftSize is a power of two in this range. */
const MIN_ANALYSER_SIZE = 32;
const MAX_ANALYSER_SIZE = 32_768;
/** The recorder asks for 32 kbit per second, so the relay bills 4,000 bytes for each second of sound. */
export const AUDIO_BITS_PER_SECOND = 32_000;

const concat = (parts: readonly Uint8Array[]): Uint8Array => {
  let length = 0;
  for (const part of parts) length += part.length;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

const nextAnalyserSize = (samples: number): number => {
  let size = MIN_ANALYSER_SIZE;
  while (size < samples && size < MAX_ANALYSER_SIZE) size *= 2;
  return Math.min(MAX_ANALYSER_SIZE, size);
};

const classifyMicError = (error: unknown): RecorderStartFailure => {
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined;
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') return 'mic_denied';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'no_microphone';
  }
  return 'failed';
};

export const chooseMimeType = (Ctor: MediaRecorderConstructor): string | null => {
  const supported = Ctor.isTypeSupported;
  for (const mime of PREFERRED_MIME_TYPES) {
    if (typeof supported !== 'function' || supported.call(Ctor, mime)) return mime;
  }
  return null;
};

interface Session {
  recorder: RecorderMediaRecorder;
  chunks: BlobLike[];
  startedAt: number;
  endedAt: number;
  peak: number;
  /** Time of the last level check that heard sound (or the start of the piece): quiet is counted from here. */
  quietSince: number;
  /** Time of the last level check taken for this piece. */
  lastCheckAt: number;
  /** Longest stretch of this piece with no level check, in milliseconds. */
  maxGapMs: number;
  /** Number of level checks taken for this piece. */
  checks: number;
  /** True while the AudioContext was 'running' for the whole of this piece. */
  contextRunning: boolean;
  /** False until the recorder's start() has succeeded: a pending start is not yet a recording. */
  started: boolean;
  stopped: boolean;
  done: Promise<void>;
  resolveDone: () => void;
}

export const createRecorder = (deps: RecorderDeps, options: RecorderOptions): DictationRecorder => {
  const minPieceMs = options.minPieceMs ?? DEFAULT_MIN_PIECE_MS;
  // No piece may ever be longer than what the relay accepts.
  const maxPieceMs = Math.min(options.maxPieceMs ?? DEFAULT_MAX_PIECE_MS, DICTATION_MAX_MS);
  const minDurationMs = options.minDurationMs ?? DICTATION_MIN_MS;
  const maxTotalMs = options.maxTotalMs ?? Number.POSITIVE_INFINITY;
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  const silenceThreshold = options.silenceThreshold ?? DEFAULT_SILENCE;
  const analyserSize = options.analyserSize ?? DEFAULT_ANALYSER_SIZE;

  let mime: string | null = null;
  let stream: RecorderStream | null = null;
  let audioContext: AudioContextLike | null = null;
  let analyser: AnalyserLike | null = null;
  let active: Session | null = null;
  let pollHandle: unknown = null;
  let startedAt = 0;
  let stopping: Promise<void> | null = null;
  let finishChain: Promise<void> = Promise.resolve();
  /** The single deadline for the whole stop; every session it must finish waits no later than this. */
  let stopDeadline: number | null = null;
  let trackListeners: { track: RecorderTrack; listener: () => void }[] = [];
  /** Samples the analyser window that was last set; only grows, so every check covers at least the last gap. */
  let analyserWindow = analyserSize;
  /** One buffer per sample format, kept between polls so a check allocates only when the window grows. */
  let byteBuffer = new Uint8Array(0);
  let floatBuffer = new Float32Array(0);
  /**
   * True once a level check in this recording read anything above exact zero. Some browsers (Firefox for Android)
   * report a running AudioContext whose analyser reads exactly zero although the recorder captures speech; such a
   * meter cannot tell silence from speech, so no piece is dropped as silent until the meter is seen to work. A quiet
   * room on a working microphone still reads a little noise, so its silence is dropped as before (HR H1).
   */
  let meterWorks = false;
  /** Pieces called silent before the meter was seen to work: sent at stop if it never is, else dropped. */
  let heldSilent: AudioPiece[] = [];
  /**
   * Hands on the held pieces before a later piece or failure, so the hook's timeline keeps the spoken order: a
   * working meter called them silent, so they were, and are let go; a dead one could not judge, so they are sent.
   */
  const flushHeld = (): void => {
    if (heldSilent.length === 0) return;
    const held = heldSilent;
    heldSilent = [];
    if (meterWorks) for (const piece of held) piece.bytes.fill(0);
    else for (const piece of held) options.onPiece(piece);
  };

  const now = (): number => deps.now();

  const contextRunning = (): boolean => audioContext !== null && audioContext.state === 'running';

  /** Covers `ms` milliseconds of sound with the analyser's time-domain buffer where it can. */
  const windowForMs = (ms: number): number => {
    const rate = audioContext?.sampleRate;
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return analyserSize;
    const needed = Math.ceil((rate * Math.max(1, ms)) / 1000);
    return Math.max(analyserSize, nextAnalyserSize(needed));
  };

  const growAnalyserWindow = (ms: number): number => {
    const needed = windowForMs(ms);
    if (needed > analyserWindow) analyserWindow = needed;
    if (analyser !== null && analyser.fftSize !== undefined && analyser.fftSize !== analyserWindow) {
      analyser.fftSize = analyserWindow;
    }
    return typeof analyser?.fftSize === 'number' ? analyser.fftSize : analyserWindow;
  };

  /**
   * Safari starts an AudioContext suspended; ask it to run and let the state say whether it does. Mobile browsers
   * leave resume() pending for good when the tap that started dictation is a few seconds old (after a permission
   * prompt), so wait at most RESUME_WAIT_MS: MediaRecorder records the stream without the context, and a context
   * that is not running only means pieces are kept instead of dropped as silent.
   */
  const resumeContext = async (context: AudioContextLike): Promise<void> => {
    if (context.state === 'running' || typeof context.resume !== 'function') return;
    let handle: unknown = null;
    try {
      await Promise.race([
        Promise.resolve(context.resume()),
        new Promise<void>((resolve) => {
          handle = deps.timers.setTimeout(resolve, RESUME_WAIT_MS);
        }),
      ]);
    } catch {
      // A context that cannot run is not a reason to fail: every piece is kept instead of dropped as silent.
    } finally {
      if (handle !== null) deps.timers.clearTimeout(handle);
    }
  };

  const sampleLevel = (size: number): number => {
    const data = analyser;
    if (data === null) return 1;
    if (typeof data.getByteTimeDomainData === 'function') {
      if (byteBuffer.length !== size) byteBuffer = new Uint8Array(size);
      data.getByteTimeDomainData(byteBuffer);
      let sum = 0;
      for (let i = 0; i < byteBuffer.length; i += 1) {
        const value = ((byteBuffer[i] ?? 128) - 128) / 128;
        sum += value * value;
      }
      return Math.sqrt(sum / Math.max(1, byteBuffer.length));
    }
    if (typeof data.getFloatTimeDomainData === 'function') {
      if (floatBuffer.length !== size) floatBuffer = new Float32Array(size);
      data.getFloatTimeDomainData(floatBuffer);
      let sum = 0;
      for (let i = 0; i < floatBuffer.length; i += 1) {
        const value = floatBuffer[i] ?? 0;
        sum += value * value;
      }
      return Math.sqrt(sum / Math.max(1, floatBuffer.length));
    }
    return 1;
  };

  /** Hands the level to the bars, clamped to 0..1. */
  const reportLevel = (level: number): void => {
    if (options.onLevel === undefined) return;
    options.onLevel(level > 1 ? 1 : level < 0 ? 0 : level);
  };

  const releaseMedia = async (): Promise<void> => {
    for (const entry of trackListeners) entry.track.removeEventListener?.('ended', entry.listener);
    trackListeners = [];
    if (stream !== null) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // A track that has already gone is fine.
        }
      }
      stream = null;
    }
    const context = audioContext;
    audioContext = null;
    analyser = null;
    if (context !== null) {
      // Not awaited: a browser that keeps the context from running (Firefox for Android blocking sound) can leave
      // close() pending too, and Stop must never wait on it.
      try {
        void Promise.resolve(context.close()).catch(() => undefined);
      } catch {
        // Closing an already closed context is fine.
      }
    }
  };

  /**
   * Waits for `work` until `deadline` (milliseconds on deps.now()). Resolves with its value, or `ok: false` when the
   * deadline passes first, so a recorder event or blob read that never settles cannot hold stop() open. A work
   * promise that is already resolved wins even at the deadline, as no timer has to fire for it.
   */
  const waitUntil = async <T>(
    work: Promise<T>,
    deadline: number,
  ): Promise<{ ok: true; value: T } | { ok: false }> => {
    let handle: unknown = null;
    let expired = false;
    const remaining = Math.max(0, deadline - now());
    try {
      return await Promise.race([
        work.then((value) => ({ ok: true as const, value })),
        new Promise<{ ok: false }>((resolve) => {
          handle = deps.timers.setTimeout(() => {
            expired = true;
            resolve({ ok: false });
          }, remaining);
        }),
      ]);
    } finally {
      if (handle !== null && !expired) deps.timers.clearTimeout(handle);
    }
  };

  /**
   * A piece that could not be built is reported so the review shows it as a failed part the advocate can retry or
   * leave out, never a silent loss. Pieces below the minimum length are still dropped, as before.
   */
  const reportFailedPiece = (durationMs: number): void => {
    if (durationMs < minDurationMs) return;
    if (options.onPieceFailed !== undefined) {
      options.onPieceFailed(durationMs);
      return;
    }
    options.onError?.('failed');
  };

  const finalizeSession = (session: Session): void => {
    finishChain = finishChain.then(async () => {
      // One bound per session for its stop event and blob read together, and never past the whole stop's deadline.
      const ownDeadline = now() + STOP_FALLBACK_MS;
      const deadline = stopDeadline !== null && stopDeadline < ownDeadline ? stopDeadline : ownDeadline;
      const durationMs = Math.max(0, Math.round(session.endedAt - session.startedAt));
      // Bounded: a recorder that never fires stop finishes with the chunks already collected.
      await waitUntil(session.done.then(() => true), deadline);
      const chunks = session.chunks;
      session.chunks = [];
      const watched = session.contextRunning && session.checks > 0 && session.maxGapMs <= MAX_UNWATCHED_MS;
      const silent = session.peak <= silenceThreshold && watched;
      if (silent && meterWorks) return;
      if (durationMs < minDurationMs) return;
      if (chunks.length === 0) {
        flushHeld();
        reportFailedPiece(durationMs);
        return;
      }
      try {
        // Bounded: a blob read that never finishes is reported as a failed piece instead of hanging stop().
        const read = await waitUntil(Promise.all(chunks.map((chunk) => chunk.arrayBuffer())), deadline);
        if (!read.ok) {
          flushHeld();
        reportFailedPiece(durationMs);
          return;
        }
        const parts = read.value.map((buffer) => new Uint8Array(buffer));
        const bytes = concat(parts);
        if (bytes.length === 0) {
          flushHeld();
        reportFailedPiece(durationMs);
          return;
        }
        if (silent && !meterWorks) {
          heldSilent.push({ bytes, mime: mime ?? '', durationMs });
          return;
        }
        // A piece that is "not silent" only because it was not watched proves nothing about the meter: the held
        // pieces go first, in order (HR M1).
        flushHeld();
        options.onPiece({ bytes, mime: mime ?? '', durationMs });
      } catch {
        flushHeld();
        reportFailedPiece(durationMs);
      }
    });
  };

  const openSession = (): Session => {
    if (stream === null || mime === null) throw new RecorderStartError('failed', 'Recording has not started');
    const recorder = new deps.MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: AUDIO_BITS_PER_SECOND });
    let resolveDone: () => void = () => undefined;
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });
    const session: Session = {
      recorder,
      chunks: [],
      startedAt: now(),
      endedAt: now(),
      peak: 0,
      quietSince: now(),
      lastCheckAt: now(),
      maxGapMs: 0,
      checks: 0,
      contextRunning: contextRunning(),
      started: false,
      stopped: false,
      done,
      resolveDone,
    };
    recorder.ondataavailable = (event) => {
      if (event.data !== undefined && event.data !== null) session.chunks.push(event.data);
    };
    recorder.onerror = () => {
      // Only the recorder that is running may end the recording: a late error from a piece already cut, or from one
      // already stopped, acts on nothing (rvrel4 item 4). A piece already finished is still delivered once.
      if (session.stopped || active !== session) return;
      options.onError?.('failed');
      void stopInternal('stopped');
    };
    recorder.onstop = () => {
      if (!session.stopped) session.endedAt = now();
      session.resolveDone();
    };
    return session;
  };

  const stopSession = (session: Session, endedAt?: number): void => {
    if (session.stopped) return;
    session.stopped = true;
    // A session whose start() never succeeded recorded no sound: dropping it reports no phantom gap and never
    // calls stop() on a recorder that never started (rv-40c LOW).
    // Its late events are cut off too: a start refused after a clean stop is no failure the lawyer has to hear about.
    if (!session.started) {
      session.recorder.ondataavailable = null;
      session.recorder.onerror = null;
      session.recorder.onstop = null;
      session.resolveDone();
      return;
    }
    session.endedAt = endedAt ?? now();
    if (!contextRunning()) session.contextRunning = false;
    const tailGap = session.endedAt - session.lastCheckAt;
    if (tailGap > session.maxGapMs) session.maxGapMs = tailGap;
    finalizeSession(session);
    try {
      session.recorder.stop();
    } catch {
      session.resolveDone();
    }
  };

  /** Starts the replacement on the same stream BEFORE stopping the current one, so no sound is lost at a cut. */
  const rotate = (endedAt?: number): void => {
    if (stream === null || active === null) return;
    const previous = active;
    // A refused next piece is reported exactly as the recorder's own error: the hook leaves "Listening", shows its
    // error words and keeps the words already taken; the microphone is let go and the open piece is still built.
    const refuseNextPiece = (): void => {
      options.onError?.('failed');
      void stopInternal('stopped');
    };
    // A piece that never started is marked stopped and its recorder let go first, so none of its late events can act.
    // It is dropped without a stop() call, so no phantom gap is reported for sound that was never recorded.
    const dropNext = (): void => stopSession(next);
    let next: Session;
    try {
      next = openSession();
    } catch {
      refuseNextPiece();
      return;
    }
    try {
      const started = next.recorder.start() as unknown;
      if (started !== null && typeof started === 'object' && typeof (started as PromiseLike<unknown>).then === 'function') {
        Promise.resolve(started).then(
          () => {
            if (!next.stopped) next.started = true;
          },
          () => {
            // The never-started session is dropped before the refusal stops the recorder, so it is never finalized
            // as a phantom failed gap for sound that was never recorded (rv-s4041 LOW). A session the stop or a
            // later rotation already dropped is gone silently (rv-40c LOW).
            if (next.stopped) return;
            if (active === next) active = null;
            dropNext();
            if (stopping === null) refuseNextPiece();
          },
        );
      } else {
        next.started = true;
      }
    } catch {
      dropNext();
      refuseNextPiece();
      return;
    }
    active = next;
    stopSession(previous, endedAt);
  };

  const tick = (): void => {
    if (stopping !== null || stoppedCleanly) return;
    pollHandle = null;
    if (active === null) return;
    const at = now();
    if (at - startedAt >= maxTotalMs) {
      void stopInternal('time_up');
      return;
    }
    if (deps.isHidden?.() === true) {
      void stopInternal('hidden');
      return;
    }
    const session = active;
    const elapsed = at - session.startedAt;
    const gap = at - session.lastCheckAt;
    if (gap > session.maxGapMs) session.maxGapMs = gap;
    session.lastCheckAt = at;
    if (!contextRunning()) session.contextRunning = false;
    // Sampled first so the bars get a level on every poll, including the poll that cuts at the piece limit.
    let level = 0;
    const measured = session.contextRunning;
    if (measured) {
      session.checks += 1;
      level = sampleLevel(growAnalyserWindow(Math.max(pollMs, gap)));
    }
    // No sample can be taken while the context is not running: the bars fall to 0 instead of holding an old value.
    reportLevel(measured ? level : 0);
    // Checked on every tick and on the first tick after a stall: a long piece is cut at once, never grown further.
    if (elapsed >= maxPieceMs) {
      rotate(session.startedAt + maxPieceMs);
      if (stopping === null && !stoppedCleanly) pollHandle = deps.timers.setTimeout(tick, pollMs);
      return;
    }
    let quietEnough = false;
    if (measured) {
      if (level > session.peak) session.peak = level;
      if (level > METER_ALIVE) meterWorks = true;
      const quietBelow = Math.max(silenceThreshold, session.peak * PEAK_FRACTION);
      if (level >= quietBelow) session.quietSince = at;
      const pauseMs = elapsed >= LATE_FROM_MS ? LATE_PAUSE_MS : PAUSE_MS;
      quietEnough = at - session.quietSince >= pauseMs;
    }
    if (elapsed >= minPieceMs && quietEnough) {
      rotate();
    }
    if (stopping === null && !stoppedCleanly) pollHandle = deps.timers.setTimeout(tick, pollMs);
  };

  let stoppedCleanly = false;

  const stopInternal = (reason: RecorderStopReason): Promise<void> => {
    if (stopping !== null) return stopping;
    stopping = (async () => {
      // One overall bound for the whole stop: sessions still to be finalized wait no later than this deadline, so
      // several rotated sessions with stalled reads cannot add up past STOP_FALLBACK_MS.
      const deadline = now() + STOP_FALLBACK_MS;
      stopDeadline = stopDeadline === null || deadline < stopDeadline ? deadline : stopDeadline;
      if (pollHandle !== null) {
        deps.timers.clearTimeout(pollHandle);
        pollHandle = null;
      }
      if (active !== null) {
        const last = active;
        active = null;
        stopSession(last);
      }
      // Release the microphone first: the tracks are stopped and the audio graph closed before any wait on
      // MediaRecorder's stop event or blob reads, which finalizeSession bounds with STOP_FALLBACK_MS.
      await releaseMedia();
      // Wait for every piece to be built and handed over.
      await finishChain.catch(() => undefined);
      // The meter never heard a sound in the whole recording: it cannot be trusted, so the held pieces go to the
      // speech service in order instead of being lost without a word.
      const held = heldSilent;
      heldSilent = [];
      if (meterWorks) for (const piece of held) piece.bytes.fill(0);
      else for (const piece of held) options.onPiece(piece);
      stoppedCleanly = true;
      // An automatic stop tells the hook it must finish the session; an explicit stop() resolves instead.
      if (reason !== 'stopped') options.onStop?.(reason);
    })();
    return stopping;
  };

  const startInternal = async (): Promise<void> => {
    const chosen = chooseMimeType(deps.MediaRecorder);
    if (chosen === null) throw new RecorderStartError('unsupported', 'This browser cannot record in a supported format');
    mime = chosen;
    let media: RecorderStream;
    try {
      media = await deps.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      if (stopping !== null || stoppedCleanly) return;
      const code = classifyMicError(error);
      options.onError?.(code);
      throw new RecorderStartError(code, code === 'mic_denied' ? 'The microphone is not allowed' : 'No microphone was found');
    }
    stream = media;
    if (stopping !== null || stoppedCleanly) {
      // The user stopped while the permission prompt was open: give the stream straight back.
      await releaseMedia();
      return;
    }
    try {
      audioContext = new deps.AudioContext();
      await resumeContext(audioContext);
      if (stopping !== null || stoppedCleanly) return;
      const source = audioContext.createMediaStreamSource(media);
      analyser = audioContext.createAnalyser();
      analyserWindow = windowForMs(pollMs);
      if (analyser.fftSize !== undefined) analyser.fftSize = analyserWindow;
      source.connect(analyser);
      for (const track of media.getTracks()) {
        const listener = (): void => {
          void stopInternal('microphone_lost');
        };
        track.addEventListener?.('ended', listener);
        trackListeners.push({ track, listener });
      }
      const first = openSession();
      first.recorder.start();
      first.started = true;
      active = first;
      startedAt = now();
      pollHandle = deps.timers.setTimeout(tick, pollMs);
    } catch (error) {
      await releaseMedia();
      analyser = null;
      const code = error instanceof RecorderStartError ? error.code : 'failed';
      options.onError?.(code);
      throw error instanceof RecorderStartError ? error : new RecorderStartError(code, 'Recording could not start');
    }
  };

  return {
    get mime(): string | null {
      return mime;
    },
    start: async (): Promise<void> => {
      return startInternal();
    },
    stop: async (): Promise<void> => {
      return stopInternal('stopped');
    },
  };
};
