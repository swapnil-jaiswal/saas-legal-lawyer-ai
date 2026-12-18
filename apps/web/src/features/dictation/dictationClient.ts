// Sends speech pieces to the relay as base64 of one complete sound file each, one at a time and in order.
// Nothing is logged; the request body carries audio and is never kept or written down.
import type { DictationAnswer, DictationLanguage, DictationRequest } from '@arzi/core/apiDictation';
import { DICTATE_PATH } from '@arzi/core/apiDictation';
import type { AudioPiece } from './recorder';
import { storedWordsForRequest } from './personalWords';

export type DictationErrorKind =
  | 'paused'
  | 'not_configured'
  | 'signed_out'
  | 'not_allowed'
  | 'too_long'
  | 'piece_charged'
  | 'body_unreadable'
  | 'part_too_long'
  | 'service_busy'
  | 'failed'
  | 'offline'
  | 'still_recording';

/** A piece of up to 12 s of audio waits 20 s for its text; a longer piece waits 60 s. */
export const SHORT_PIECE_MAX_MS = 12_000;
export const SHORT_PIECE_TIMEOUT_MS = 20_000;
export const PIECE_TIMEOUT_MS = 60_000;

export const pieceTimeoutMs = (durationMs: number): number =>
  durationMs <= SHORT_PIECE_MAX_MS ? SHORT_PIECE_TIMEOUT_MS : PIECE_TIMEOUT_MS;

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
}

export type DictationPieceResult = DictationPieceResultSuccess | DictationPieceResultFailure;

export interface DictationClientDeps {
  baseUrl: string;
  getIdToken(): string | null;
  language: DictationLanguage;
  fetchImpl?: typeof fetch;
  /** Personal words kept on this device; defaults to the saved settings box. Never logged. */
  getWords?: () => string;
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
  // The relay reached the speech call and it failed: the part may already be charged and no text arrived, so it
  // is shown with the same "Try again uses more seconds" words as an unreadable 200 answer.
  if (code === 'upstream_error') return 'body_unreadable';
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

export const createDictationClient = (deps: DictationClientDeps): DictationClient => {
  const root = deps.baseUrl.replace(/\/+$/, '');
  const url = `${root}${DICTATE_PATH}`;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const getWords = deps.getWords ?? storedWordsForRequest;

  const attempt = async (piece: AudioPiece): Promise<DictationPieceResult> => {
    let token: string | null;
    try {
      token = deps.getIdToken();
    } catch {
      return { ok: false, error: 'signed_out' };
    }
    if (token === null || token === '') return { ok: false, error: 'signed_out' };

    let words: string;
    try {
      words = getWords();
    } catch {
      // The saved words are a hint only: a failure to read them never stops a piece.
      words = '';
    }

    // The relay adds pieceId; the shared request type in this tree does not carry it yet.
    const body: DictationRequest & { pieceId: string } = {
      audio: encodeBase64(piece.bytes),
      mime: piece.mime,
      language: deps.language,
      durationMs: Math.max(0, Math.round(piece.durationMs)),
      pieceId: pieceIdOf(piece),
      ...(words === '' ? {} : { words }),
    };

    // A short piece waits less than a long one so one slow piece holds the rest of the queue less. A timed-out
    // request may already have reached the relay and been counted, so it is a plain failure, never retried by itself.
    let response: Response;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let timedOut = false;
    try {
      const request = fetchImpl(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        ...(controller === null ? {} : { signal: controller.signal }),
      });
      const expired = new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          controller?.abort();
          resolve('timeout');
        }, pieceTimeoutMs(piece.durationMs));
      });
      const outcome = await Promise.race([
        request.then((value) => ({ kind: 'response' as const, value })),
        expired.then(() => ({ kind: 'timeout' as const })),
      ]);
      if (outcome.kind === 'timeout') return { ok: false, error: 'failed' };
      response = outcome.value;
    } catch {
      // A request aborted at its timeout keeps the plain failure; otherwise the network threw.
      // The thrown error may quote the request, so it is not passed on.
      return { ok: false, error: timedOut ? 'failed' : 'offline' };
    } finally {
      if (timer !== null) clearTimeout(timer);
    }

    const parsed = await readJson(response);
    if (response.ok) {
      // The relay answered 200: it may already have counted this part, but its text did not arrive.
      if (!isAnswer(parsed)) return { ok: false, error: 'body_unreadable' };
      return { ok: true, text: parsed.text, secondsLeftToday: parsed.secondsLeftToday };
    }
    const secondsLeft = refusalSeconds(parsed);
    const error = kindForFailure(response.status, parsed);
    return secondsLeft === undefined ? { ok: false, error } : { ok: false, error, secondsLeft };
  };

  const send = async (piece: AudioPiece): Promise<DictationPieceResult> => {
    let result: DictationPieceResult;
    try {
      result = await attempt(piece);
    } catch {
      result = { ok: false, error: 'failed' };
    }
    if (result.ok || result.error !== 'offline') return result;
    // Only a request that surely never reached the relay (the network threw) goes again by itself. The same
    // pieceId goes with it, so the relay can answer a repeat without charging twice.
    try {
      return await attempt(piece);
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
