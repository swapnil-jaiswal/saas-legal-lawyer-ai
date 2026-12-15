// The dictation hook: one shared state for every text box. Recording, sending and the clock all come in as
// parameters, so tests use fakes and no microphone. Sound lives in memory only and is let go on success or discard.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DictationErrorKind, DictationClient, DictationPieceResult } from './dictationClient';
import type { AudioPiece, DictationRecorder, RecorderOptions, RecorderStopReason } from './recorder';

export type DictationState = 'idle' | 'asking' | 'recording' | 'finishing' | 'paused' | 'error';

export interface DictationHookTimers {
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export interface UseDictationDeps {
  /** Bound recorder factory (apps/web/src/features/dictation/recorder.ts, wired with the browser's media). */
  createRecorder(options: RecorderOptions): DictationRecorder;
  client: DictationClient;
  /** The allowance the screen last learned from /v1/me, in seconds. */
  secondsLeftToday: number;
  timers: DictationHookTimers;
}

export interface DictationApi {
  state: DictationState;
  /** Text from every finished piece, in order. */
  text: string;
  secondsLeft: number;
  failedCount: number;
  error: DictationErrorKind | null;
  start(): Promise<void>;
  stop(): Promise<void>;
  retryFailed(): Promise<void>;
  dropFailed(): void;
  /** Stops the microphone and drops parts not yet transcribed, keeping the text already received. */
  halt(): void;
  discard(): void;
}

interface Segment {
  id: number;
  piece: AudioPiece | null;
  state: 'sending' | 'done' | 'failed';
  text: string;
  removed: boolean;
  error?: DictationErrorKind;
}

const errorKindIsGone = (segments: readonly Segment[]): boolean =>
  !segments.some((segment) => !segment.removed && segment.state === 'failed');

const joinText = (segments: readonly Segment[]): string =>
  segments
    .filter((segment) => segment.state === 'done' && !segment.removed)
    .map((segment) => segment.text.trim())
    .filter((part) => part !== '')
    .join(' ');

export const useDictation = (deps: UseDictationDeps): DictationApi => {
  const [phase, setPhase] = useState<DictationState>('idle');
  const [text, setText] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(deps.secondsLeftToday);
  const [failedCount, setFailedCount] = useState(0);
  const [error, setError] = useState<DictationErrorKind | null>(null);

  const phaseRef = useRef<DictationState>('idle');
  const segmentsRef = useRef<Segment[]>([]);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const recorderRef = useRef<DictationRecorder | null>(null);
  const intervalRef = useRef<unknown>(null);
  const secondsRef = useRef(deps.secondsLeftToday);
  const generationRef = useRef(0);
  const nextIdRef = useRef(1);
  const forcedPausedRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const startPromiseRef = useRef<Promise<void> | null>(null);
  const finishingRef = useRef<Promise<void> | null>(null);
  const aliveRef = useRef(true);
  const timersRef = useRef(deps.timers);
  timersRef.current = deps.timers;

  const setPhaseSafe = useCallback((next: DictationState): void => {
    phaseRef.current = next;
    if (aliveRef.current) setPhase(next);
  }, []);

  const clearTimer = useCallback((): void => {
    if (intervalRef.current !== null) {
      deps.timers.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, [deps.timers]);

  const publishSegments = useCallback((): void => {
    const segments = segmentsRef.current;
    const nextText = joinText(segments);
    let failed = 0;
    let lastError: DictationErrorKind | null = null;
    for (const segment of segments) {
      if (segment.removed) continue;
      if (segment.state === 'failed') {
        failed += 1;
        lastError = errorKindOfSegment(segment);
      }
    }
    if (!aliveRef.current) return;
    setText(nextText);
    setFailedCount(failed);
    if (failed === 0) setError(null);
    else if (lastError !== null) setError((current) => current ?? lastError);
  }, []);

  const errorKindOfSegment = (segment: Segment): DictationErrorKind | null => {
    return segment.error ?? null;
  };

  const updateSeconds = useCallback((next: number): void => {
    const value = Math.max(0, Math.floor(next));
    secondsRef.current = value;
    if (aliveRef.current) setSecondsLeft(value);
  }, []);

  const settlePhase = useCallback((): void => {
    if (!aliveRef.current) return;
    if (forcedPausedRef.current) {
      setPhaseSafe('paused');
      return;
    }
    const hasFailed = segmentsRef.current.some((segment) => !segment.removed && segment.state === 'failed');
    setPhaseSafe(hasFailed ? 'error' : 'idle');
  }, [setPhaseSafe]);

  const sendSegment = useCallback(
    async (segment: Segment, generation: number): Promise<void> => {
      const piece = segment.piece;
      if (piece === null || segment.removed || generationRef.current !== generation) return;
      let result: DictationPieceResult;
      try {
        result = await deps.client.send(piece);
      } catch {
        result = { ok: false, error: 'failed' };
      }
      if (generationRef.current !== generation || segment.removed) return;
      if (result.ok) {
        segment.state = 'done';
        segment.text = result.text;
        segment.piece = null;
        piece.bytes.fill(0);
        segment.error = undefined;
        updateSeconds(result.secondsLeftToday);
        publishSegments();
        return;
      }
      segment.state = 'failed';
      segment.error = result.error;
      if (aliveRef.current) setError((current) => result.error === 'paused' ? 'paused' : (current ?? result.error));
      publishSegments();
      if (result.error === 'paused' || result.error === 'signed_out' || result.error === 'not_configured') {
        clearTimer();
        const recorder = recorderRef.current;
        recorderRef.current = null;
        if (recorder !== null) void recorder.stop().catch(() => undefined);
        if (result.error === 'paused') {
          forcedPausedRef.current = true;
          setPhaseSafe('paused');
        } else {
          // Sign-in or configuration is gone: stop sending what is still queued and let the microphone go.
          generationRef.current += 1;
          for (const pending of segmentsRef.current) {
            if (pending !== segment && pending.state === 'sending' && !pending.removed) {
              pending.removed = true;
              if (pending.piece !== null) pending.piece.bytes.fill(0);
              pending.piece = null;
            }
          }
          publishSegments();
          if (aliveRef.current) setError(result.error);
          setPhaseSafe('error');
        }
      }
    },
    [clearTimer, deps.client, publishSegments, setPhaseSafe, updateSeconds],
  );

  const enqueuePiece = useCallback(
    (piece: AudioPiece, generation: number): void => {
      if (generationRef.current !== generation || !aliveRef.current) return;
      const segment: Segment = { id: nextIdRef.current, piece, state: 'sending', text: '', removed: false };
      nextIdRef.current += 1;
      segmentsRef.current.push(segment);
      chainRef.current = chainRef.current
        .catch(() => undefined)
        .then(() => sendSegment(segment, generation));
    },
    [sendSegment],
  );

  const finishRecording = useCallback(async (): Promise<void> => {
    if (finishingRef.current !== null) return finishingRef.current;
    const task = (async () => {
      clearTimer();
      if (phaseRef.current === 'recording' || phaseRef.current === 'asking') setPhaseSafe('finishing');
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder !== null) {
        try {
          await recorder.stop();
        } catch {
          // The recorder cleans up its own media; a failure here does not hide the text already sent.
        }
      }
      await chainRef.current.catch(() => undefined);
      settlePhase();
    })();
    finishingRef.current = task;
    try {
      await task;
    } finally {
      finishingRef.current = null;
    }
  }, [clearTimer, setPhaseSafe, settlePhase]);

  const handleAutoStop = useCallback(
    (reason: RecorderStopReason): void => {
      if (reason === 'time_up') forcedPausedRef.current = true;
      if (aliveRef.current) void finishRecording();
    },
    [finishRecording],
  );

  const start = useCallback(async (): Promise<void> => {
    if (phaseRef.current === 'asking' || phaseRef.current === 'recording' || phaseRef.current === 'finishing') return;
    if (secondsRef.current <= 0) {
      setPhaseSafe('paused');
      return;
    }
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    for (const segment of segmentsRef.current) {
      if (segment.piece !== null) segment.piece.bytes.fill(0);
      segment.piece = null;
      segment.removed = true;
    }
    segmentsRef.current = [];
    chainRef.current = Promise.resolve();
    forcedPausedRef.current = false;
    stopRequestedRef.current = false;
    setText('');
    setFailedCount(0);
    setError(null);
    setPhaseSafe('asking');

    const task = (async () => {
      let recorder: DictationRecorder | null = null;
      recorder = deps.createRecorder({
        onPiece: (piece) => enqueuePiece(piece, generation),
        onStop: (reason) => {
          if (recorderRef.current === recorder) handleAutoStop(reason);
        },
        onError: (code) => {
          if (code !== 'failed' || phaseRef.current !== 'recording') return;
          if (aliveRef.current) setError('failed');
          void finishRecording().then(() => {
            if (!aliveRef.current) return;
            if (phaseRef.current === 'idle') {
              setError('failed');
              setPhaseSafe('error');
            }
          });
        },
        maxTotalMs: Math.max(1, secondsRef.current) * 1000,
      });
      recorderRef.current = recorder;
      try {
        await recorder.start();
      } catch {
        if (recorderRef.current === recorder) recorderRef.current = null;
        if (generationRef.current !== generation) return;
        if (aliveRef.current) setError('failed');
        setPhaseSafe('error');
        return;
      }
      if (generationRef.current !== generation) {
        void recorder.stop().catch(() => undefined);
        return;
      }
      if (stopRequestedRef.current) {
        stopRequestedRef.current = false;
        await finishRecording();
        return;
      }
      setPhaseSafe('recording');
      clearTimer();
      intervalRef.current = deps.timers.setInterval(() => {
        if (phaseRef.current !== 'recording') return;
        const next = secondsRef.current - 1;
        updateSeconds(next);
        if (next <= 0) {
          forcedPausedRef.current = true;
          void finishRecording();
        }
      }, 1000);
    })();
    startPromiseRef.current = task;
    try {
      await task;
    } finally {
      if (startPromiseRef.current === task) startPromiseRef.current = null;
    }
  }, [clearTimer, deps, enqueuePiece, finishRecording, handleAutoStop, setPhaseSafe, updateSeconds]);

  const stop = useCallback(async (): Promise<void> => {
    if (phaseRef.current === 'asking') {
      stopRequestedRef.current = true;
      const pending = startPromiseRef.current;
      if (pending !== null) await pending;
      return;
    }
    if (phaseRef.current !== 'recording') return;
    await finishRecording();
  }, [finishRecording]);

  const retryFailed = useCallback(async (): Promise<void> => {
    if (phaseRef.current === 'recording' || phaseRef.current === 'asking' || phaseRef.current === 'finishing') return;
    const failed = segmentsRef.current.filter((segment) => !segment.removed && segment.state === 'failed');
    if (failed.length === 0) return;
    const generation = generationRef.current;
    setPhaseSafe('finishing');
    for (const segment of failed) {
      segment.state = 'sending';
      segment.error = undefined;
      chainRef.current = chainRef.current
        .catch(() => undefined)
        .then(() => sendSegment(segment, generation));
    }
    try {
      await chainRef.current.catch(() => undefined);
    } finally {
      settlePhase();
    }
  }, [sendSegment, setPhaseSafe, settlePhase]);

  const dropFailed = useCallback((): void => {
    if (phaseRef.current === 'recording' || phaseRef.current === 'asking' || phaseRef.current === 'finishing') return;
    for (const segment of segmentsRef.current) {
      if (segment.state === 'failed' && !segment.removed) {
        segment.removed = true;
        if (segment.piece !== null) segment.piece.bytes.fill(0);
        segment.piece = null;
      }
    }
    segmentsRef.current = segmentsRef.current.filter((segment) => !segment.removed);
    publishSegments();
    if (errorKindIsGone(segmentsRef.current)) setError(null);
    if (phaseRef.current === 'error') setPhaseSafe('idle');
  }, [publishSegments, setPhaseSafe]);

  const halt = useCallback((): void => {
    clearTimer();
    generationRef.current += 1;
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder !== null) void recorder.stop().catch(() => undefined);
    let dropped = false;
    for (const segment of segmentsRef.current) {
      if (segment.state === 'sending' && !segment.removed) {
        segment.removed = true;
        if (segment.piece !== null) segment.piece.bytes.fill(0);
        segment.piece = null;
        dropped = true;
      }
    }
    if (dropped) publishSegments();
    if (phaseRef.current === 'recording' || phaseRef.current === 'asking' || phaseRef.current === 'finishing') {
      settlePhase();
    }
  }, [clearTimer, publishSegments, settlePhase]);

  const discard = useCallback((): void => {
    generationRef.current += 1;
    clearTimer();
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder !== null) void recorder.stop().catch(() => undefined);
    for (const segment of segmentsRef.current) {
      if (segment.piece !== null) segment.piece.bytes.fill(0);
      segment.piece = null;
      segment.removed = true;
    }
    segmentsRef.current = [];
    chainRef.current = Promise.resolve();
    forcedPausedRef.current = false;
    stopRequestedRef.current = false;
    if (aliveRef.current) {
      setText('');
      setFailedCount(0);
      setError(null);
    }
    setPhaseSafe('idle');
  }, [clearTimer, setPhaseSafe]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      generationRef.current += 1;
      if (intervalRef.current !== null) timersRef.current.clearInterval(intervalRef.current);
      intervalRef.current = null;
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder !== null) void recorder.stop().catch(() => undefined);
      for (const segment of segmentsRef.current) {
        if (segment.piece !== null) segment.piece.bytes.fill(0);
        segment.piece = null;
      }
      segmentsRef.current = [];
    };
  }, []);

  return { state: phase, text, secondsLeft, failedCount, error, start, stop, retryFailed, dropFailed, halt, discard };
};
