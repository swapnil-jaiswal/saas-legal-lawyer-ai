// Sends speech pieces to the relay as base64 of one complete sound file each, one at a time and in order.
// Nothing is logged; the request body carries audio and is never kept or written down.
import type { DictationAnswer, DictationLanguage, DictationRequest } from '@arzi/core/apiDictation';
import { DICTATE_PATH } from '@arzi/core/apiDictation';
import type { AudioPiece } from './recorder';
import { storedWordsForRequest } from './personalWords';

export type DictationErrorKind = 'paused' | 'not_configured' | 'signed_out' | 'failed' | 'offline';

export interface DictationPieceResultSuccess {
  ok: true;
  text: string;
  secondsLeftToday: number;
}

export interface DictationPieceResultFailure {
  ok: false;
  error: DictationErrorKind;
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
  /** One piece, with one retry on a transport or server failure. Never rejects. */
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

/** Maps the relay's refusal to the four typed failures. A dictation allowance refusal is paused, never retried. */
const kindForFailure = (status: number, body: unknown): DictationErrorKind => {
  const error = isRecord(body) && isRecord(body['error']) ? body['error'] : null;
  const code = error !== null && typeof error['code'] === 'string' ? error['code'] : '';
  if (code === 'dictation_paused') return 'paused';
  if (code === 'not_configured') return 'not_configured';
  if (code === 'unauthenticated' || status === 401) return 'signed_out';
  return 'failed';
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

    const body: DictationRequest = {
      audio: encodeBase64(piece.bytes),
      mime: piece.mime,
      language: deps.language,
      durationMs: Math.max(0, Math.round(piece.durationMs)),
      ...(words === '' ? {} : { words }),
    };

    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      // The thrown error may quote the request, so it is not passed on.
      return { ok: false, error: 'offline' };
    }

    const parsed = await readJson(response);
    if (response.ok) {
      if (!isAnswer(parsed)) return { ok: false, error: 'failed' };
      return { ok: true, text: parsed.text, secondsLeftToday: parsed.secondsLeftToday };
    }
    return { ok: false, error: kindForFailure(response.status, parsed) };
  };

  const send = async (piece: AudioPiece): Promise<DictationPieceResult> => {
    let result: DictationPieceResult;
    try {
      result = await attempt(piece);
    } catch {
      result = { ok: false, error: 'failed' };
    }
    if (result.ok || result.error === 'paused' || result.error === 'not_configured' || result.error === 'signed_out') {
      return result;
    }
    // Offline or a server failure: one retry only.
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
