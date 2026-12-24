// Sends speech pieces to the relay as base64 of one complete sound file each, one at a time and in order.
// Nothing is logged; the request body carries audio and is never kept or written down.
import type { DictationAnswer, DictationLanguage, DictationRequest } from '@arzi/core/apiDictation';
import { DICTATE_PATH } from '@arzi/core/apiDictation';
import type { AudioPiece } from './recorder';
import { storedWordsForRequest } from './personalWords';
import { findUnmasked, mask } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';

export type DictationErrorKind =
  | 'paused'
  | 'not_configured'
  | 'signed_out'
  | 'not_allowed'
  | 'too_long'
  | 'piece_charged'
  | 'service_failed'
  | 'body_unreadable'
  | 'part_too_long'
  | 'service_busy'
  | 'failed'
  | 'offline'
  | 'timed_out'
  | 'still_recording'
  | 'case_blocked';

/**
 * One client timeout for every piece, 75 s: above the relay's 60 s speech timeout, so a slow relay answer can
 * arrive and be shown before the client gives up. OP H1 and OP L2.
 */
export const PIECE_TIMEOUT_MS = 75_000;

export interface DictationPieceResultSuccess {
  ok: true;
  text: string;
  secondsLeftToday: number;
}

export interface DictationPieceResultFailure {
  ok: false;
  error: DictationErrorKind;
  /** Seconds left from a refusal, when the relay states them. */
  secondsLeft?: number;
  /** The case register's own sentence when the request was held back before sending. */
  blockedMessage?: string;
}

export type DictationPieceResult = DictationPieceResultSuccess | DictationPieceResultFailure;

export interface DictationClientDeps {
  baseUrl: string;
  getIdToken(): string | null;
  language: DictationLanguage;
  fetchImpl?: typeof fetch;
  /** Personal words kept on this device; defaults to the saved settings box. Never logged. */
  getWords?: () => string;
  /** Guards the text sent beside the sound (the word list) with the case register names: the map to hide them with,
   *  or null when nothing may be sent. The sound itself is never searched. Absent: today's request. */
  guardTexts?: (texts: readonly string[]) => MaskMap | null;
  /** Plain sentence shown while the linked case record cannot be read or is loading. */
  caseBlockedMessage?: string | null;
}

export interface DictationClient {
  /** One piece, retried once only when the network never let the request reach the relay. Never rejects. */
  send(piece: AudioPiece): Promise<DictationPieceResult>;
  /** Pieces one at a time, in order. Every result is in the same order, whatever happened to its piece. */
  sendAll(
    pieces: readonly AudioPiece[],
    onResult?: (index: number, result: DictationPieceResult) => void,
  ): Promise<DictationPieceResult[]>;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 of raw bytes, without a data URL prefix. */
export const encodeBase64 = (bytes: Uint8Array): string => {
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out.push(ALPHABET.charAt(b0 >> 2));
    out.push(ALPHABET.charAt(((b0 & 0x03) << 4) | ((b1 ?? 0) >> 4)));
    out.push(b1 === undefined ? '=' : ALPHABET.charAt(((b1 & 0x0f) << 2) | ((b2 ?? 0) >> 6)));
    out.push(b2 === undefined ? '=' : ALPHABET.charAt(b2 & 0x3f));
  }
  return out.join('');
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readJson = async (response: Response): Promise<unknown> => {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return undefined;
  }
  if (text.trim() === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

const isAnswer = (value: unknown): value is DictationAnswer => {
  if (!isRecord(value)) return false;
  return (
    typeof value['text'] === 'string' &&
    typeof value['secondsLeftToday'] === 'number' &&
    Number.isFinite(value['secondsLeftToday'])
  );
};

/** The seconds left the relay states on a refusal, if any: secondsLeftToday first, the older field after. */
const refusalSeconds = (body: unknown): number | undefined => {
  if (!isRecord(body)) return undefined;
  for (const key of ['secondsLeftToday', 'secondsLeft']) {
    const value = body[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return undefined;
};

/**
 * Maps the relay's refusal to its typed failure. A used-up day (daily_limit or the older dictation_paused) is
 * paused; a piece longer than what is left is too_long and is not a spent day; 401 and 403 stop the queue.
 */
const kindForFailure = (status: number, body: unknown): DictationErrorKind => {
  const error = isRecord(body) && isRecord(body['error']) ? body['error'] : null;
  const code = error !== null && typeof error['code'] === 'string' ? error['code'] : '';
  if (code === 'dictation_paused' || code === 'daily_limit') return 'paused';
  if (code === 'dictation_too_long') return 'too_long';
  if (code === 'dictation_piece_charged') return 'piece_charged';
  // The speech service could not be given a slot: busy is its own retryable failure, never a spent day.
  if (code === 'dictation_service_busy') return 'service_busy';
  // The relay reached the speech call and it failed: it settled the piece with no text, so nothing was
  // transcribed. It is the ONLY kind on which Retry renews the piece id: the relay told us no text exists, so
  // the "uses more seconds" retry is an advertised new charge, never a second charge of words. A repeat of such
  // a piece answers dictation_piece_failed and maps to the same kind, so any other kind (a timeout, a broken
  // 200 body, a network failure, signed_out/failed after a broken 200 or a relabelled part, a busy answer) keeps
  // its id: a part that may already be transcribed is never resent under a new id. A part relabelled later from
  // service_failed gets dictation_piece_failed on its same-id retry and only then renews.
  if (code === 'upstream_error' || code === 'dictation_piece_failed') return 'service_failed';
  if (status === 400 && code === 'bad_request') return 'part_too_long';
  if (code === 'not_configured') return 'not_configured';
  if (code === 'unauthenticated' || status === 401) return 'signed_out';
  if (code === 'not_allowed' || status === 403) return 'not_allowed';
  return 'failed';
};

// One random id per piece, made once and kept for every retry of that piece, so a retried piece is never charged
// twice by the relay. Kept by the piece object itself, across client instances, so a language change cannot lose it.
const pieceIds = new WeakMap<AudioPiece, string>();

const randomPieceId = (): string => {
  const scope = globalThis as { crypto?: { randomUUID?: () => string } };
  if (typeof scope.crypto?.randomUUID === 'function') return scope.crypto.randomUUID();
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
};

/** The id of this piece: made once on its first send and reused on its retry. */
export const pieceIdOf = (piece: AudioPiece): string => {
  let id = pieceIds.get(piece);
  if (id === undefined) {
    id = randomPieceId();
    pieceIds.set(piece, id);
  }
  return id;
};

/** A fresh id for a deliberate new attempt after the relay answered; an automatic network retry keeps the old one. */
export const renewPieceId = (piece: AudioPiece): string => {
  const id = randomPieceId();
  pieceIds.set(piece, id);
  return id;
};

/**
 * The words hint without the hidden names of the case. The hint is a plain word list, so a hidden name is left out
 * rather than replaced by a token the relay would refuse. When anything of a name is still found, no words go at all.
 */
const wordsWithoutHidden = (words: string, map: MaskMap): string => {
  const hidden: MaskMap = { ...map, entries: map.entries.filter((entry) => entry.hidden === true) };
  if (hidden.entries.length === 0) return words;
  const kept = mask(words, hidden).replace(/\[\[[^\]]*\]\]/gu, ' ').split(/\s+/u)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).join(' ');
  return findUnmasked(kept, hidden).length > 0 ? '' : kept;
};

export const createDictationClient = (deps: DictationClientDeps): DictationClient => {
  const root = deps.baseUrl.replace(/\/+$/, '');
  const url = `${root}${DICTATE_PATH}`;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const getWords = deps.getWords ?? storedWordsForRequest;

  interface AttemptOutcome {
    result: DictationPieceResult;
    /**
     * True when the relay answered 200 but its body could not be read in time or at all: the piece may already
     * be charged, so it is tried once more with the SAME pieceId and the relay's repeat answer is used (PR 48 a).
     */
    repeatSamePiece?: boolean;
  }

  const attempt = async (piece: AudioPiece): Promise<AttemptOutcome> => {
    let token: string | null;
    try {
      token = deps.getIdToken();
    } catch {
      return { result: { ok: false, error: 'signed_out' } };
    }
    if (token === null || token === '') return { result: { ok: false, error: 'signed_out' } };

    let words: string;
    try {
      words = getWords();
    } catch {
      // The saved words are a hint only: a failure to read them never stops a piece.
      words = '';
    }

    // The relay adds pieceId; the shared request type in this tree does not carry it yet.
    // Only the words sent beside the sound are text; the sound itself is never searched. null: nothing is sent.
    let sentWords = words;
    if (deps.guardTexts !== undefined) {
      let wordsMap: MaskMap | null;
      try {
        wordsMap = deps.guardTexts(words === '' ? [] : [words]);
      } catch {
        wordsMap = null;
      }
      if (wordsMap === null) {
        return {
          result: { ok: false, error: 'case_blocked',
            ...(typeof deps.caseBlockedMessage === 'string' && deps.caseBlockedMessage !== ''
              ? { blockedMessage: deps.caseBlockedMessage } : {}) },
        };
      }
      if (words !== '') sentWords = wordsWithoutHidden(words, wordsMap);
    }
    const body: DictationRequest & { pieceId: string } = {
      audio: encodeBase64(piece.bytes),
      mime: piece.mime,
      language: deps.language,
      durationMs: Math.max(0, Math.round(piece.durationMs)),
      pieceId: pieceIdOf(piece),
      ...(sentWords === '' ? {} : { words: sentWords }),
    };

    // A timed-out request may already have reached the relay and been counted, so it is its own kind,
    // 'timed_out', never sent again by itself; Retry keeps the same pieceId, so the relay answers
    // piece_pending or the charged text, never a second charge (OP H1).
    // One deadline covers both the answer headers and its body: a stalled body after a 200 is just as much a
    // timed-out piece, and since the relay already settled it, it is retried once with the same pieceId.
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timedOut = false;
    let expire!: () => void;
    const expired = new Promise<'timeout'>((resolve) => {
      expire = () => resolve('timeout');
    });
    const timer = setTimeout(() => {
      timedOut = true;
      controller?.abort();
      expire();
    }, PIECE_TIMEOUT_MS);
    try {
      let response: Response;
      try {
        const request = fetchImpl(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(body),
          ...(controller === null ? {} : { signal: controller.signal }),
        });
        const outcome = await Promise.race([
          request.then((value) => ({ kind: 'response' as const, value })),
          expired.then(() => ({ kind: 'timeout' as const })),
        ]);
        if (outcome.kind === 'timeout') return { result: { ok: false, error: 'timed_out' } };
        response = outcome.value;
      } catch {
        // A request aborted at its timeout is timed_out; otherwise the network threw and never reached the relay.
        // The thrown error may quote the request, so it is not passed on.
        return { result: { ok: false, error: timedOut ? 'timed_out' : 'offline' } };
      }

      let parsed: unknown;
      try {
        const bodyOutcome = await Promise.race([
          readJson(response).then((value) => ({ kind: 'json' as const, value })),
          expired.then(() => ({ kind: 'timeout' as const })),
        ]);
        if (bodyOutcome.kind === 'timeout') {
          // The relay answered 200, so the piece may be charged: repeat with the same id only.
          return { result: { ok: false, error: 'timed_out' }, repeatSamePiece: true };
        }
        parsed = bodyOutcome.value;
      } catch {
        return { result: { ok: false, error: 'body_unreadable' }, repeatSamePiece: response.ok };
      }
      if (response.ok) {
        // The relay answered 200: it may already have counted this part, but its text did not arrive.
        if (!isAnswer(parsed)) return { result: { ok: false, error: 'body_unreadable' }, repeatSamePiece: true };
        return { result: { ok: true, text: parsed.text, secondsLeftToday: parsed.secondsLeftToday } };
      }
      const secondsLeft = refusalSeconds(parsed);
      const error = kindForFailure(response.status, parsed);
      return { result: secondsLeft === undefined ? { ok: false, error } : { ok: false, error, secondsLeft } };
    } finally {
      clearTimeout(timer);
    }
  };

  const send = async (piece: AudioPiece): Promise<DictationPieceResult> => {
    let outcome: AttemptOutcome;
    try {
      outcome = await attempt(piece);
    } catch {
      outcome = { result: { ok: false, error: 'failed' } };
    }
    const result = outcome.result;
    if (result.ok) return result;
    // A request that surely never reached the relay (the network threw) goes again by itself. A 200 whose body
    // broke or stalled after the relay settled the piece also goes again once, with the SAME pieceId, so the
    // relay's repeat answer decides: its text, or piece_charged when the transcript cannot be recovered
    // (PR 48 a). No new piece id is ever made here, so the same audio cannot be charged twice.
    if (result.error !== 'offline' && outcome.repeatSamePiece !== true) return result;
    try {
      return (await attempt(piece)).result;
    } catch {
      return { ok: false, error: 'failed' };
    }
  };

  return {
    send,
    sendAll: async (pieces, onResult) => {
      const results: DictationPieceResult[] = [];
      for (let index = 0; index < pieces.length; index += 1) {
        const piece = pieces[index];
        if (piece === undefined) continue;
        const result = await send(piece);
        results.push(result);
        onResult?.(index, result);
      }
      return results;
    },
  };
};
