// The dictation hook: one shared state for every text box. Recording, sending and the clock all come in as
// parameters, so tests use fakes and no microphone. Sound lives in memory only and is let go on success or discard.
import { useCallback, useEffect, useRef, useState } from 'react';
import { DICTATION_MIN_MS } from '@arzi/core/apiDictation';
import type { DictationErrorKind, DictationClient, DictationPieceResult } from './dictationClient';
import type { AudioPiece, DictationRecorder, RecorderOptions, RecorderStopReason } from './recorder';
import { renewPieceId } from './dictationClient';

export type DictationState = 'idle' | 'asking' | 'recording' | 'finishing' | 'paused' | 'error';

export interface DictationHookTimers {
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

/** A failed part whose sound is kept so it can be tried again later, even after the box unmounts. */
export interface RecoveredFailedPart {
  /** The part's id, so a failed-part marker already in kept text still points at the same part. */
  id?: number;
  error: DictationErrorKind;
  piece: AudioPiece;
  /** The part's place in its recording, in milliseconds from the start of that recording. */
  startMs?: number;
  endMs?: number;
}

export interface UseDictationDeps {
  /** Bound recorder factory (apps/web/src/features/dictation/recorder.ts, wired with the browser's media). */
  createRecorder(options: RecorderOptions): DictationRecorder;
  client: DictationClient;
  /** The allowance the screen last learned from /v1/me, in seconds. */
  secondsLeftToday: number;
  timers: DictationHookTimers;
  /** Called with every authoritative balance the relay states (success or refusal). */
  onSecondsLeft?(seconds: number): void;
  /** Called with the text after the button has unmounted, as late replies finish and are kept. */
  onText?(text: string, accountKey?: string): void;
  /** The signed-in account, captured when start() is called and passed with late text (OP L3). */
  accountKey?: string;
  /** Track the sound level on every poll; off by default so the live per-box path does not re-render (DS M2). */
  trackLevel?: boolean;
  /** Reset the gap timeline at each start(). Defaults to true (per-box path); false continues one session (DS L1). */
  resetTimeline?: boolean;
  /**
   * True while a piece is on its way or the recorder still owes its final piece after Stop or unmount, so the
   * draft's guard knows a detached drain is still in flight. False once every such reply has arrived or failed.
   */
  onDrainingChange?(draining: boolean): void;
  /** Failed parts with their sound, handed over as the hook unmounts (or a late piece fails) so Try again works later. */
  onFailedKept?(parts: RecoveredFailedPart[]): void;
  /** Failed parts with their sound handed back when the box mounts again. Taken into the hook once. */
  recoveredFailed?: readonly RecoveredFailedPart[];
  /** Called once the recovered parts have been taken into the hook, so the provider can let its copy go. */
  onRecoveredTaken?(): void;
  /** The clock in milliseconds, used only to measure how long a recording lasted; defaults to Date.now. */
  now?(): number;
}

/** Error kinds whose failed part is not retryable: its sound is never kept for a later Try again. */
const isRetryableError = (error: DictationErrorKind | undefined): boolean =>
  error !== 'piece_charged' && error !== 'part_too_long';

/** One part of the dictation in order: a done part's text, a failed part's place, or one still on its way. */
export interface DictationPart {
  id: number;
  state: 'sending' | 'done' | 'failed';
  text: string;
  error?: DictationErrorKind;
  /** The case register's own sentence when this part was held back before sending. */
  blockedMessage?: string;
  /** Time from the start of this recording, in milliseconds. */
  startMs: number;
  endMs: number;
}

export interface DictationApi {
  state: DictationState;
  /** Sound level for the bars, 0 (quiet) to 1 (full scale); 0 while not recording. */
  level: number;
  /** Text from every finished piece, in order. */
  text: string;
  /** Every part in order, so a failed part can be shown and left out on its own. */
  parts: readonly DictationPart[];
  secondsLeft: number;
  failedCount: number;
  error: DictationErrorKind | null;
  /**
   * True when the last recording (at least DICTATION_MIN_MS long) has ended and settled with no failed part and no
   * text other than spaces, including one whose recorder handed over no piece at all, so the advocate is told that
   * nothing was heard. Cleared on the next start, on Retry, on discard and on any new text.
   */
  noSpeech: boolean;
  /**
   * True when the last recording stopped because the microphone track ended or the device went away, so the bar
   * says so in plain words. The words already sent stay as they are, and Dictate clears this on the next start.
   */
  micLost: boolean;
  start(): Promise<void>;
  stop(): Promise<void>;
  /** Tries the failed part with this id, or every failed part when no id is given. */
  retryFailed(id?: number): Promise<void>;
  /** Leaves out the failed part with this id, or every failed part when no id is given. */
  dropFailed(id?: number): void;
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
  /** True once this part's text was handed on (shown in the preview, or delivered late after unmount). */
  handedOn: boolean;
  /** True once this part has actually been given to the client to send (it may then be charged). */
  dispatched: boolean;
  error?: DictationErrorKind;
  /** The case register's own sentence when this part was held back before sending. */
  blockedMessage?: string;
  /** Time from the start of this recording, in milliseconds. */
  startMs: number;
  endMs: number;
  /** The account that recorded this part, captured at start() (OP L3). */
  accountKey?: string;
  /** The recording (generation) this part came from; absent for parts recovered after a remount. */
  generation?: number;
}

/** What one recording has shown so far, to tell a recording that heard nothing from one that did. */
interface RecordingWatch {
  generation: number;
  /** When the microphone started recording, by deps.now; null until then. */
  startedAt: number | null;
  /** Seconds counted by the hook's own timer while recording. */
  ticks: number;
  /** Sound the recorder reported for this recording, kept or dropped, readable or not. */
  audioMs: number;
  /** True once the recorder reported an error during this recording. */
  recorderFailed: boolean;
}

const errorKindIsGone = (segments: readonly Segment[]): boolean =>
  !segments.some((segment) => !segment.removed && segment.state === 'failed');

const joinText = (segments: readonly Segment[]): string =>
  segments
    .filter((segment) => segment.state === 'done' && !segment.removed)
    .map((segment) => segment.text.trim())
    .filter((part) => part !== '')
    .join(' ');

/** Error kinds that mean no further piece can be sent now: the queue stops and the microphone lets go. */
const stopsTheQueue = (kind: DictationErrorKind): boolean =>
  kind === 'paused' || kind === 'signed_out' || kind === 'not_allowed' || kind === 'not_configured';

export const useDictation = (deps: UseDictationDeps): DictationApi => {
  const [phase, setPhase] = useState<DictationState>('idle');
  const [level, setLevel] = useState(0);
  const [text, setText] = useState('');
  const [parts, setParts] = useState<DictationPart[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(deps.secondsLeftToday);
  const [failedCount, setFailedCount] = useState(0);
  const [error, setError] = useState<DictationErrorKind | null>(null);
  const [noSpeech, setNoSpeech] = useState(false);
  const [micLost, setMicLost] = useState(false);
  const micLostRef = useRef(false);
  const recordingWatchRef = useRef<RecordingWatch | null>(null);
  const nowRef = useRef(deps.now);
  nowRef.current = deps.now;

  const phaseRef = useRef<DictationState>('idle');
  const segmentsRef = useRef<Segment[]>([]);
  /** Where the next piece of each recording sits on its own timeline, in milliseconds. */
  const timelineRef = useRef<Map<number, number>>(new Map());
  /** The account key captured at start() for each recording, passed with its late text (OP L3). */
  const accountByGenerationRef = useRef<Map<number, string | undefined>>(new Map());
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const recorderRef = useRef<DictationRecorder | null>(null);
  const intervalRef = useRef<unknown>(null);
  const secondsRef = useRef(deps.secondsLeftToday);
  /**
   * The last figure the relay answered. The countdown while recording is only a local estimate: when the
   * recording ends the shown time goes back to this figure, and Dictate is never refused on the estimate alone.
   */
  const relaySecondsRef = useRef(Math.max(0, Math.floor(deps.secondsLeftToday)));
  const generationRef = useRef(0);
  /** A generation stopped by a queue-stopping refusal, with the error its last pieces are kept as failed with. */
  const stoppedAsFailedRef = useRef<{ generation: number; kind: DictationErrorKind } | null>(null);
  const nextIdRef = useRef(1);
  const forcedPausedRef = useRef(false);
  const startPromiseRef = useRef<Promise<void> | null>(null);
  const finishingRef = useRef<Promise<void> | null>(null);
  /** Generation of a recorder already stopped by Stop whose final piece has not arrived yet. */
  const pendingTailRef = useRef<number | null>(null);
  /** True while an unmount stopped a recorder whose final piece has not been handed over yet. */
  const closingTailRef = useRef(false);
  const finishRecordingRef = useRef<(awaitTail?: boolean) => Promise<void>>(async () => undefined);
  const aliveRef = useRef(true);
  const closingRef = useRef(false);
  const drainingRef = useRef(false);
  const timersRef = useRef(deps.timers);
  timersRef.current = deps.timers;
  const onSecondsRef = useRef(deps.onSecondsLeft);
  onSecondsRef.current = deps.onSecondsLeft;
  const onTextRef = useRef(deps.onText);
  onTextRef.current = deps.onText;
  const onDrainingRef = useRef(deps.onDrainingChange);
  onDrainingRef.current = deps.onDrainingChange;
  const onFailedKeptRef = useRef(deps.onFailedKept);
  onFailedKeptRef.current = deps.onFailedKept;
  const onRecoveredTakenRef = useRef(deps.onRecoveredTaken);
  onRecoveredTakenRef.current = deps.onRecoveredTaken;

  /**
   * Tells the provider whether a piece is still on its way (or the recorder still owes its final piece), or a failed
   * part that can still be tried again holds its sound here. A failed part's preview is only its marker, so it is
   * not live text: without this the guard would let Close or another draft drop its sound while the box is mounted.
   */
  const syncDraining = useCallback((): void => {
    const owed =
      pendingTailRef.current !== null ||
      closingTailRef.current ||
      segmentsRef.current.some(
        (segment) =>
          !segment.removed &&
          (segment.state === 'sending' ||
            (segment.state === 'failed' && segment.piece !== null && isRetryableError(segment.error))),
      );
    if (owed === drainingRef.current) return;
    drainingRef.current = owed;
    onDrainingRef.current?.(owed);
  }, []);

  /** Hands every failed part that still has retryable sound to the provider; wipes the rest. */
  const handOverFailed = useCallback((): void => {
    const hand = onFailedKeptRef.current;
    const kept: RecoveredFailedPart[] = [];
    for (const segment of segmentsRef.current) {
      if (segment.state !== 'failed' || segment.removed || segment.piece === null) continue;
      const piece = segment.piece;
      segment.piece = null;
      if (hand !== undefined && isRetryableError(segment.error)) {
        const item: RecoveredFailedPart = {
          id: segment.id,
          error: segment.error ?? 'failed',
          piece,
          startMs: segment.startMs,
          endMs: segment.endMs,
        };
        kept.push(item);
      } else {
        piece.bytes.fill(0);
      }
    }
    if (kept.length > 0) hand?.(kept);
  }, []);

  const setPhaseSafe = useCallback((next: DictationState): void => {
    phaseRef.current = next;
    if (aliveRef.current) {
      setPhase(next);
      // The bars fall to 0 as soon as the microphone is no longer recording.
      if (next !== 'recording') setLevel(0);
    }
  }, []);

  const clearTimer = useCallback((): void => {
    if (intervalRef.current !== null) {
      timersRef.current.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  /** Adds a piece's length to the recording it came from, so a recording's length counts every piece reported. */
  const noteAudio = useCallback((generation: number, durationMs: number): void => {
    const watch = recordingWatchRef.current;
    if (watch !== null && watch.generation === generation && Number.isFinite(durationMs)) {
      watch.audioMs += Math.max(0, durationMs);
    }
  }, []);

  const errorKindOfSegment = useCallback((segment: Segment): DictationErrorKind | null => {
    return segment.error ?? null;
  }, []);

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
    if (!aliveRef.current) {
      // After unmount hand on each newly arrived part once, never the whole joined transcript again.
      for (const segment of segments) {
        if (segment.state === 'done' && !segment.removed && !segment.handedOn) {
          segment.handedOn = true;
          const lateText = segment.text.trim();
          if (segment.accountKey === undefined) onTextRef.current?.(lateText);
          else onTextRef.current?.(lateText, segment.accountKey);
        }
      }
      return;
    }
    setText(nextText);
    setParts(
      segments
        .filter((segment) => !segment.removed)
        .map((segment) => ({
          id: segment.id,
          state: segment.state,
          text: segment.state === 'done' ? segment.text : '',
          startMs: segment.startMs,
          endMs: segment.endMs,
          ...(segment.state === 'failed' && segment.error !== undefined ? { error: segment.error } : {}),
          ...(segment.state === 'failed' && segment.blockedMessage !== undefined
            ? { blockedMessage: segment.blockedMessage } : {}),
        })),
    );
    setFailedCount(failed);
    if (failed === 0) setError(null);
    else if (lastError !== null) setError((current) => current ?? lastError);
  }, [errorKindOfSegment]);

  const updateSeconds = useCallback((next: number, report = false): void => {
    const value = Math.max(0, Math.floor(next));
    secondsRef.current = value;
    if (aliveRef.current) setSecondsLeft(value);
    if (report) onSecondsRef.current?.(value);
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

  /**
   * Stops the microphone and drops everything still waiting to be sent. On signed_out or not_allowed the waiting
   * parts are kept as failed with their sound, so they can be tried again or left out after the advocate acts.
   */
  const stopQueuedSends = useCallback(
    (keep: Segment, keepAsFailed?: DictationErrorKind): void => {
      // The recorder's final piece still arrives on the generation being stopped. When the waiting parts are
      // kept as failed, that piece is kept as failed too, with its sound, and is never sent.
      stoppedAsFailedRef.current =
        keepAsFailed !== undefined ? { generation: generationRef.current, kind: keepAsFailed } : null;
      generationRef.current += 1;
      clearTimer();
      for (const pending of segmentsRef.current) {
        if (pending !== keep && pending.state === 'sending' && !pending.removed) {
          if (keepAsFailed !== undefined) {
            pending.state = 'failed';
            pending.error = keepAsFailed;
            continue;
          }
          pending.removed = true;
          if (pending.piece !== null) pending.piece.bytes.fill(0);
          pending.piece = null;
        }
      }
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder !== null) {
        // The marker stays until this recorder's stop() has settled: a rotated session and the active session
        // can both be reported on the stopped generation, readable or unreadable, in any order.
        const stopped = stoppedAsFailedRef.current;
        const release = (): void => {
          if (stopped !== null && stoppedAsFailedRef.current === stopped) stoppedAsFailedRef.current = null;
        };
        void recorder.stop().then(release, release);
      }
      syncDraining();
    },
    [clearTimer, syncDraining],
  );

  const sendSegment = useCallback(
    async (segment: Segment, generation: number): Promise<void> => {
      const piece = segment.piece;
      if (segment.removed || segment.state !== 'sending') {
        syncDraining();
        return;
      }
      if (piece === null) {
        // A failed part with no sound (its audio could not be read) cannot be sent again: it stays failed.
        segment.state = 'failed';
        segment.error = 'failed';
        publishSegments();
        syncDraining();
        return;
      }
      if (generationRef.current !== generation && !segment.dispatched) {
        // The switch-off (halt) stopped the queue before this piece reached the relay: its sound is kept as a
        // retryable gap, never sent after dictation was switched off (PR 48 b).
        segment.state = 'failed';
        segment.error = 'failed';
        publishSegments();
        syncDraining();
        return;
      }
      segment.dispatched = true;
      let result: DictationPieceResult;
      try {
        result = await deps.client.send(piece);
      } catch {
        result = { ok: false, error: 'failed' };
      }
      // A reply that lands after halt() is kept: its seconds may already be charged (PR 48 b). Only a removed
      // part (discard, or a queue stopped without keeping it) drops its reply.
      if (segment.removed || segment.state !== 'sending') {
        syncDraining();
        return;
      }
      if (result.ok) {
        segment.state = 'done';
        segment.text = result.text;
        segment.piece = null;
        piece.bytes.fill(0);
        segment.error = undefined;
        delete segment.blockedMessage;
        if (result.text.trim() !== '' && aliveRef.current) setNoSpeech(false);
        relaySecondsRef.current = Math.max(0, Math.floor(result.secondsLeftToday));
        updateSeconds(result.secondsLeftToday, true);
        publishSegments();
        if (
          result.secondsLeftToday <= 0 &&
          (phaseRef.current === 'recording' || phaseRef.current === 'asking' || phaseRef.current === 'finishing')
        ) {
          // The day is used up: stop at once. Pieces still on their way are kept as failed parts with their sound
          // (time used up), never silently discarded, so each can be left out on its own. A tail piece answered
          // while the phase is already 'finishing' pauses the day just the same (rv-s4041 MEDIUM).
          forcedPausedRef.current = true;
          stopQueuedSends(segment, 'paused');
          publishSegments();
          void finishRecordingRef.current();
        }
        if (!aliveRef.current) handOverFailed();
        syncDraining();
        return;
      }
      segment.state = 'failed';
      segment.error = result.error;
      if (result.blockedMessage !== undefined) segment.blockedMessage = result.blockedMessage;
      else delete segment.blockedMessage;
      if (result.secondsLeft !== undefined) {
        relaySecondsRef.current = Math.max(0, Math.floor(result.secondsLeft));
        updateSeconds(result.secondsLeft, true);
      }
      if (aliveRef.current) setError((current) => result.error === 'paused' ? 'paused' : (current ?? result.error));
      publishSegments();
      if (result.error === 'too_long') {
        // A piece longer than what is left does not mean the day is spent: the queue goes on.
        if (!aliveRef.current) handOverFailed();
        syncDraining();
        return;
      }
      if (stopsTheQueue(result.error)) {
        // Stop the queue and let the microphone go: no queued piece can succeed now. Waiting pieces stay as
        // failed parts with their sound, so the advocate can leave one out or try it again later.
        stopQueuedSends(segment, result.error);
        publishSegments();
        if (result.error === 'paused') {
          forcedPausedRef.current = true;
          setPhaseSafe('paused');
        } else {
          if (aliveRef.current) setError(result.error);
          setPhaseSafe('error');
        }
      }
      if (!aliveRef.current) handOverFailed();
      syncDraining();
    },
    [deps.client, publishSegments, setPhaseSafe, stopQueuedSends, syncDraining, updateSeconds, handOverFailed],
  );

  /** A recorded piece whose audio could not be read becomes a visible failed part, never a silent loss. */
  const addFailedPiece = useCallback(
    (generation: number, durationMs: number): void => {
      noteAudio(generation, durationMs);
      if (generationRef.current !== generation) {
        const stopped = stoppedAsFailedRef.current;
        if (stopped !== null && stopped.generation === generation) {
          // The marker stays until the stopped recorder's stop() settles, so every piece reported on this
          // generation becomes its own failed part, as it does for a readable tail in enqueuePiece.
          if (aliveRef.current || closingRef.current) {
            // An unreadable final piece of a recording stopped by a queue-stopping refusal becomes a failed
            // part, like a readable tail on the same path, never a silent loss.
            const stoppedStart = timelineRef.current.get(generation) ?? 0;
            const stoppedEnd = stoppedStart + Math.max(0, Math.round(durationMs));
            timelineRef.current.set(generation, stoppedEnd);
            const stoppedAccount = accountByGenerationRef.current.get(generation);
            segmentsRef.current.push({
              id: nextIdRef.current,
              piece: null,
              state: 'failed',
              text: '',
              removed: false,
              handedOn: false,
              dispatched: false,
              error: stopped.kind,
              startMs: stoppedStart,
              endMs: stoppedEnd,
              generation,
              ...(stoppedAccount === undefined ? {} : { accountKey: stoppedAccount }),
            });
            nextIdRef.current += 1;
            publishSegments();
          }
        }
        syncDraining();
        return;
      }
      if (!aliveRef.current && !closingRef.current) {
        syncDraining();
        return;
      }
      const startMs = timelineRef.current.get(generation) ?? 0;
      const endMs = startMs + Math.max(0, Math.round(durationMs));
      timelineRef.current.set(generation, endMs);
      const accountKey = accountByGenerationRef.current.get(generation);
      segmentsRef.current.push({
        id: nextIdRef.current,
        piece: null,
        state: 'failed',
        text: '',
        removed: false,
        handedOn: false,
        dispatched: false,
        error: 'failed',
        startMs,
        endMs,
        generation,
        ...(accountKey === undefined ? {} : { accountKey }),
      });
      nextIdRef.current += 1;
      publishSegments();
      syncDraining();
    },
    [noteAudio, publishSegments, syncDraining],
  );

  const enqueuePiece = useCallback(
    (piece: AudioPiece, generation: number): void => {
      noteAudio(generation, piece.durationMs);
      if (pendingTailRef.current === generation) pendingTailRef.current = null;
      if (closingTailRef.current) closingTailRef.current = false;
      if (generationRef.current !== generation) {
        const stopped = stoppedAsFailedRef.current;
        if (stopped !== null && stopped.generation === generation) {
          // The marker stays until the stopped recorder's stop() settles, so a later piece on this generation
          // (readable or unreadable) is kept as a failed part too, never silently dropped.
          if (aliveRef.current || closingRef.current) {
            // The final piece of a recording stopped by a queue-stopping refusal: kept as a failed part.
            const stoppedStart = timelineRef.current.get(generation) ?? 0;
            const stoppedEnd = stoppedStart + Math.max(0, piece.durationMs);
            timelineRef.current.set(generation, stoppedEnd);
            const stoppedAccount = accountByGenerationRef.current.get(generation);
            segmentsRef.current.push({
              id: nextIdRef.current,
              piece,
              state: 'failed',
              text: '',
              removed: false,
              handedOn: false,
              dispatched: false,
              error: stopped.kind,
              startMs: stoppedStart,
              endMs: stoppedEnd,
              generation,
              ...(stoppedAccount === undefined ? {} : { accountKey: stoppedAccount }),
            });
            nextIdRef.current += 1;
            publishSegments();
            syncDraining();
            return;
          }
        }
        // Discarded, halted or restarted: the sound is let go now, not left readable in memory (HR M2).
        piece.bytes.fill(0);
        syncDraining();
        return;
      }
      // A closing hook still accepts the recorder's final piece so its text can arrive as a late part.
      if (!aliveRef.current && !closingRef.current) {
        piece.bytes.fill(0);
        syncDraining();
        return;
      }
      // The restored rule (R1): a final tail is sent as its own piece when it is at least 500 ms and dropped
      // below that. No two recordings are ever joined byte to byte: their concatenation is not one valid audio
      // file, so the second part could be lost silently.
      if (piece.durationMs < DICTATION_MIN_MS) {
        // DS L1: a dropped piece still advances the timeline, so later gap times are not understated.
        const droppedAt = timelineRef.current.get(generation) ?? 0;
        timelineRef.current.set(generation, droppedAt + Math.max(0, piece.durationMs));
        piece.bytes.fill(0);
        syncDraining();
        return;
      }
      const startMs = timelineRef.current.get(generation) ?? 0;
      const endMs = startMs + Math.max(0, piece.durationMs);
      timelineRef.current.set(generation, endMs);
      const accountKey = accountByGenerationRef.current.get(generation);
      const segment: Segment = {
        id: nextIdRef.current,
        piece,
        state: 'sending',
        text: '',
        removed: false,
        handedOn: false,
        dispatched: false,
        startMs,
        endMs,
        generation,
        ...(accountKey === undefined ? {} : { accountKey }),
      };
      nextIdRef.current += 1;
      segmentsRef.current.push(segment);
      chainRef.current = chainRef.current
        .catch(() => undefined)
        .then(() => sendSegment(segment, generation));
      syncDraining();
    },
    [noteAudio, publishSegments, sendSegment, syncDraining],
  );

  /**
   * Once a recording has ended and every piece it produced has settled: a recording of at least DICTATION_MIN_MS
   * with no failed part and no text other than spaces is reported as noSpeech, never left without a word.
   */
  const reportNoSpeech = useCallback((generation: number, endedAt: number): void => {
    const watch = recordingWatchRef.current;
    if (watch === null || watch.generation !== generation) return;
    recordingWatchRef.current = null;
    // Discarded, halted, restarted or stopped by a refusal meanwhile: not a recording that simply heard nothing.
    if (!aliveRef.current || generationRef.current !== generation || watch.recorderFailed) return;
    // The microphone was lost: that is said in its own words, never as a recording that heard nothing.
    if (micLostRef.current) return;
    if (watch.startedAt === null) return;
    const lastedMs = Math.max(endedAt - watch.startedAt, watch.ticks * 1000, watch.audioMs);
    if (!(lastedMs >= DICTATION_MIN_MS)) return;
    // Words or a failed part from any recording still in review: the bar is not empty, so it does not say that
    // nothing was heard (HR M3).
    const live = segmentsRef.current.filter((segment) => !segment.removed);
    if (live.some((segment) => segment.state !== 'done' || segment.text.trim() !== '')) return;
    setNoSpeech(true);
  }, []);

  const finishRecording = useCallback(async (awaitTail = true): Promise<void> => {
    if (finishingRef.current !== null) return finishingRef.current;
    const own: { task?: Promise<void> } = {};
    const task = (async () => {
      const finishingGeneration = generationRef.current;
      const endedAt = (nowRef.current ?? Date.now)();
      clearTimer();
      if (phaseRef.current === 'recording' || phaseRef.current === 'asking') setPhaseSafe('finishing');
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder !== null) {
        const tailGeneration = generationRef.current;
        // Remember that this recorder still owes its final piece, so an unmount before it arrives waits for it.
        if (awaitTail) {
          pendingTailRef.current = tailGeneration;
          syncDraining();
        }
        try {
          await recorder.stop();
          // The recorder hands over every piece before stop resolves: no final piece is still to come.
          if (pendingTailRef.current === tailGeneration) pendingTailRef.current = null;
        } catch {
          // The recorder cleans up its own media; a failure here does not hide the text already sent.
          if (pendingTailRef.current === tailGeneration) pendingTailRef.current = null;
        }
        // A refusal during this stop (the recorder was already taken) kept its marker for the pieces this
        // recorder handed over: stop has settled now, so clear it like stopQueuedSends does.
        if (stoppedAsFailedRef.current?.generation === tailGeneration) stoppedAsFailedRef.current = null;
      }
      await chainRef.current.catch(() => undefined);
      // A newer recording has started meanwhile (Discard while writing, say): its microphone and screen are its
      // own, so this older ending must not settle them.
      if (finishingRef.current !== own.task) {
        syncDraining();
        return;
      }
      // The recording has ended: the local countdown was only an estimate, so go back to the relay's own figure.
      updateSeconds(relaySecondsRef.current);
      syncDraining();
      settlePhase();
      reportNoSpeech(finishingGeneration, endedAt);
    })();
    own.task = task;
    finishingRef.current = task;
    try {
      await task;
    } finally {
      if (finishingRef.current === task) finishingRef.current = null;
    }
  }, [clearTimer, reportNoSpeech, setPhaseSafe, settlePhase, syncDraining, updateSeconds]);
  finishRecordingRef.current = finishRecording;

  const handleAutoStop = useCallback(
    (reason: RecorderStopReason): void => {
      // The recorder's clock is a local estimate: only the relay's own figure can say that today's time is up.
      if (reason === 'time_up' && relaySecondsRef.current <= 0) forcedPausedRef.current = true;
      if (aliveRef.current) {
        // The microphone track ended or the device went away: the recording stops and the words already sent are
        // kept, and the bar says plainly that the microphone was lost.
        if (reason === 'microphone_lost') {
          micLostRef.current = true;
          setMicLost(true);
        }
        // The recorder hands over every piece before onStop, so no final piece is still on its way.
        void finishRecording(false);
      }
    },
    [finishRecording],
  );

  const start = useCallback(async (): Promise<void> => {
    if (phaseRef.current === 'asking' || phaseRef.current === 'recording' || phaseRef.current === 'finishing') return;
    // Never refuse Dictate on the local countdown alone: the relay's last answer decides.
    if (relaySecondsRef.current <= 0) {
      setPhaseSafe('paused');
      return;
    }
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    // An earlier recording still waiting for its words no longer answers for this one: Stop must end this one.
    finishingRef.current = null;
    // DS L1: the per-box path resets the timeline on each start; a session that keeps one timeline (bar)
    // continues from the end of the earlier recordings.
    if (deps.resetTimeline !== false) {
      timelineRef.current = new Map([[generation, 0]]);
    } else {
      let continued = 0;
      for (const end of timelineRef.current.values()) {
        if (end > continued) continued = end;
      }
      timelineRef.current.set(generation, continued);
    }
    // OP L3: the account key is captured now, so a late reply is keyed under the account that recorded it.
    accountByGenerationRef.current.set(generation, deps.accountKey);
    recordingWatchRef.current = { generation, startedAt: null, ticks: 0, audioMs: 0, recorderFailed: false };
    if (aliveRef.current) setNoSpeech(false);
    micLostRef.current = false;
    if (aliveRef.current) setMicLost(false);
    // A stopped recording's last piece may still arrive after this new start: keep its refusal marker until then.
    forcedPausedRef.current = false;
    // Whatever was already received stays: a new recording continues after it.
    if (errorKindIsGone(segmentsRef.current)) setError(null);
    setPhaseSafe('asking');

    const task = (async () => {
      let recorder: DictationRecorder | null = null;
      recorder = deps.createRecorder({
        onPiece: (piece) => enqueuePiece(piece, generation),
        onPieceFailed: (durationMs) => addFailedPiece(generation, durationMs),
        onStop: (reason) => {
          if (recorderRef.current === recorder) handleAutoStop(reason);
        },
        onError: (code) => {
          if (code !== 'failed' || phaseRef.current !== 'recording') return;
          const watch = recordingWatchRef.current;
          if (watch !== null && watch.generation === generation) watch.recorderFailed = true;
          if (aliveRef.current) setError('failed');
          void finishRecording().then(() => {
            if (!aliveRef.current) return;
            if (phaseRef.current === 'idle') {
              setError('failed');
              setPhaseSafe('error');
            }
          });
        },
        maxTotalMs: Math.max(1, relaySecondsRef.current) * 1000,
        onLevel: (value) => {
          if (!aliveRef.current || phaseRef.current !== 'recording') return;
          // DS M2: only a caller that shows the bars asks for levels; others do not re-render on each poll.
          if (deps.trackLevel !== true) return;
          setLevel(Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);
        },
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
      if (generationRef.current !== generation || forcedPausedRef.current) {
        // Stopped, halted, discarded or paused for the day while the microphone was being asked for: the recorder
        // is already stopped, and a late answer to the prompt does not bring it back.
        return;
      }
      setPhaseSafe('recording');
      const watching = recordingWatchRef.current;
      if (watching !== null && watching.generation === generation) watching.startedAt = (nowRef.current ?? Date.now)();
      clearTimer();
      intervalRef.current = deps.timers.setInterval(() => {
        if (phaseRef.current !== 'recording') return;
        const watch = recordingWatchRef.current;
        if (watch !== null && watch.generation === generation) watch.ticks += 1;
        const next = secondsRef.current - 1;
        updateSeconds(next);
        if (next <= 0) {
          // The local estimate running out ends the recording, but only the relay's own figure can mark the day
          // as used up; finishRecording puts the shown time back to that figure.
          if (relaySecondsRef.current <= 0) forcedPausedRef.current = true;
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
  }, [addFailedPiece, clearTimer, deps, enqueuePiece, finishRecording, handleAutoStop, setPhaseSafe, updateSeconds]);

  const stop = useCallback(async (): Promise<void> => {
    if (phaseRef.current === 'asking') {
      // Cancel the pending microphone request at once: the recorder stops without waiting for the prompt.
      generationRef.current += 1;
      clearTimer();
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder !== null) {
        try {
          await recorder.stop();
        } catch {
          // A recorder that could not start has nothing to release.
        }
      }
      settlePhase();
      return;
    }
    if (phaseRef.current !== 'recording') return;
    await finishRecording();
  }, [clearTimer, finishRecording, settlePhase]);

  const retryFailed = useCallback(
    async (id?: number): Promise<void> => {
      if (phaseRef.current === 'recording' || phaseRef.current === 'asking' || phaseRef.current === 'finishing') {
        // Refused while the microphone is still in use: say why through the hook's error.
        if (aliveRef.current) setError('still_recording');
        return;
      }
      const failed = segmentsRef.current.filter(
        (segment) =>
          !segment.removed &&
          segment.state === 'failed' &&
          segment.error !== 'piece_charged' &&
          segment.error !== 'part_too_long' &&
          (id === undefined || segment.id === id),
      );
      if (failed.length === 0) return;
      // The error line belongs to the last answer: these replies, and any part still failed, set it afresh.
      forcedPausedRef.current = false;
      if (aliveRef.current) {
        setNoSpeech(false);
        setError(null);
      }
      micLostRef.current = false;
      if (aliveRef.current) setMicLost(false);
      const generation = generationRef.current;
      setPhaseSafe('finishing');
      for (const segment of failed) {
        const previousError = segment.error;
        // The piece id is renewed ONLY when the previous failure is service_failed (the relay's upstream_error
        // or dictation_piece_failed): the relay told us the speech call failed and settled the piece with no
        // text, so no transcribed words exist to charge again and Retry sends a new piece (the Retry button
        // already says it uses seconds). Every other kind keeps the same id, because a part that may already
        // be transcribed must never be resent under a new id: a refusal before the claim stores no piece, so
        // the same id is accepted as new; a released claim deletes its piece; a leftover reservation answers
        // pending until the sweep; a signed_out/failed that followed a broken 200, a non-JSON 5xx, or a part
        // relabelled by stopQueuedSends/halt/sendSegment may already hold a charge, and a service_failed part
        // relabelled later gets dictation_piece_failed on its same-id retry and then renews.
        if (previousError === 'service_failed' && segment.piece !== null) {
          renewPieceId(segment.piece);
        }
        segment.state = 'sending';
        segment.dispatched = false;
        segment.error = undefined;
        delete segment.blockedMessage;
        chainRef.current = chainRef.current
          .catch(() => undefined)
          .then(() => sendSegment(segment, generation));
      }
      syncDraining();
      try {
        await chainRef.current.catch(() => undefined);
      } finally {
        syncDraining();
        // Discard or a new recording meanwhile has its own screen: an old retry must not settle it.
        if (generationRef.current === generation) settlePhase();
      }
    },
    [sendSegment, setPhaseSafe, settlePhase, syncDraining],
  );

  const dropFailed = useCallback(
    (id?: number): void => {
      if (phaseRef.current === 'recording' || phaseRef.current === 'asking' || phaseRef.current === 'finishing') {
        // Refused while the microphone is still in use: say why through the hook's error.
        if (aliveRef.current) setError('still_recording');
        return;
      }
      for (const segment of segmentsRef.current) {
        if (segment.state === 'failed' && !segment.removed && (id === undefined || segment.id === id)) {
          segment.removed = true;
          if (segment.piece !== null) segment.piece.bytes.fill(0);
          segment.piece = null;
        }
      }
      segmentsRef.current = segmentsRef.current.filter((segment) => !segment.removed);
      publishSegments();
      if (errorKindIsGone(segmentsRef.current)) setError(null);
      if (phaseRef.current === 'error') settlePhase();
      // Leaving out the last failed part with its sound ends what the draft's guard counted as owed.
      syncDraining();
    },
    [publishSegments, settlePhase, syncDraining],
  );

  const halt = useCallback((): void => {
    clearTimer();
    // A tail piece the recorder hands over after the switch-off takes no new sound (kept decision); only pieces
    // already queued are kept, as retryable gaps below (PR 48 b).
    stoppedAsFailedRef.current = null;
    pendingTailRef.current = null;
    closingTailRef.current = false;
    generationRef.current += 1;
    // A lost microphone is told once for the recording it happened to: switching dictation off clears it, so
    // switching it back on starts quiet.
    micLostRef.current = false;
    if (aliveRef.current) setMicLost(false);
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder !== null) void recorder.stop().catch(() => undefined);
    // Stop new dispatch: a piece that never reached the relay keeps its sound as a retryable gap. A piece
    // already on its way stays 'sending' and its reply is kept when it lands (sendSegment): its seconds may
    // already have been charged, so it is drained into the text instead of dropped (PR 48 b).
    let changed = false;
    for (const segment of segmentsRef.current) {
      if (segment.state === 'sending' && !segment.removed && !segment.dispatched) {
        segment.state = 'failed';
        segment.error = 'failed';
        changed = true;
      }
    }
    if (changed) publishSegments();
    syncDraining();
    if (phaseRef.current === 'recording' || phaseRef.current === 'asking' || phaseRef.current === 'finishing') {
      settlePhase();
    }
  }, [clearTimer, publishSegments, settlePhase, syncDraining]);

  const discard = useCallback((): void => {
    stoppedAsFailedRef.current = null;
    pendingTailRef.current = null;
    closingTailRef.current = false;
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
    timelineRef.current = new Map();
    accountByGenerationRef.current = new Map();
    forcedPausedRef.current = false;
    syncDraining();
    if (aliveRef.current) {
      setText('');
      setParts([]);
      setFailedCount(0);
      setError(null);
      setNoSpeech(false);
      setMicLost(false);
    }
    micLostRef.current = false;
    recordingWatchRef.current = null;
    setPhaseSafe('idle');
  }, [clearTimer, setPhaseSafe, syncDraining]);

  // A new balance from /v1/me or the shared provider is taken while no relay answer is on its way; at zero,
  // recording stops at once.
  useEffect(() => {
    const incoming = Math.max(0, Math.floor(deps.secondsLeftToday));
    relaySecondsRef.current = incoming;
    if (incoming !== secondsRef.current) updateSeconds(incoming);
    // The zero check does not depend on the shown figure changing: the countdown may already show 0 while the
    // phase is 'finishing', and a new balance of zero still pauses the day (rv-40c MEDIUM).
    if (
      incoming <= 0 &&
      (phaseRef.current === 'recording' || phaseRef.current === 'asking' || phaseRef.current === 'finishing')
    ) {
      forcedPausedRef.current = true;
      clearTimer();
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder !== null) void recorder.stop().catch(() => undefined);
      void finishRecordingRef.current();
    }
  }, [deps.secondsLeftToday, clearTimer, updateSeconds]);

  // Failed parts with their sound handed back by the provider when the box mounts again: taken in once, so
  // Try again works exactly as it did before the box left the screen.
  const recoveredTakenRef = useRef(false);
  useEffect(() => {
    if (recoveredTakenRef.current) return;
    recoveredTakenRef.current = true;
    const recovered = deps.recoveredFailed;
    if (recovered === undefined || recovered.length === 0) return;
    const used = new Set<number>();
    let maxId = 0;
    for (const item of recovered) {
      if (item.id !== undefined && item.id > 0 && item.id > maxId) maxId = item.id;
    }
    let next = Math.max(maxId + 1, nextIdRef.current);
    for (const item of recovered) {
      let id = item.id !== undefined && item.id > 0 && !used.has(item.id) ? item.id : next;
      while (used.has(id)) id += 1;
      used.add(id);
      if (id >= next) next = id + 1;
      const recoveredStart = item.startMs ?? 0;
      segmentsRef.current.push({
        id,
        piece: item.piece,
        state: 'failed',
        text: '',
        removed: false,
        handedOn: false,
        dispatched: false,
        error: item.error,
        startMs: recoveredStart,
        endMs: item.endMs ?? recoveredStart + Math.max(0, item.piece.durationMs),
      });
    }
    nextIdRef.current = next;
    publishSegments();
    // The provider drops its copy next, so the hook must report the sound it now holds.
    syncDraining();
    onRecoveredTakenRef.current?.();
  }, [deps.recoveredFailed, publishSegments, syncDraining]);

  useEffect(() => {
    aliveRef.current = true;
    closingRef.current = false;
    return () => {
      if (intervalRef.current !== null) timersRef.current.clearInterval(intervalRef.current);
      intervalRef.current = null;
      // Stop the recorder first and accept its final piece, so its text can arrive as a late part; only then
      // mark the hook unmounted. Parts already handed on while mounted are never handed on again.
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder !== null) {
        closingRef.current = true;
        closingTailRef.current = true;
        const release = (): void => {
          if (closingTailRef.current) closingTailRef.current = false;
          syncDraining();
        };
        void recorder.stop().then(release, release);
      } else if (pendingTailRef.current !== null && pendingTailRef.current === generationRef.current) {
        // Stop already took the recorder and its final piece has not arrived yet: accept it like an unmount stop,
        // so its text still arrives through onText.
        closingRef.current = true;
      }
      for (const segment of segmentsRef.current) {
        if (segment.state === 'done' && !segment.removed) segment.handedOn = true;
      }
      aliveRef.current = false;
      // Failed parts that can still be tried again keep their sound outside the hook; the rest let it go.
      handOverFailed();
      // A final piece still owed or a reply still on its way stays counted until it arrives or fails.
      syncDraining();
    };
  }, [handOverFailed, syncDraining]);

  return { state: phase, level, text, parts, secondsLeft, failedCount, error, noSpeech, micLost, start, stop, retryFailed, dropFailed, halt, discard };
};
