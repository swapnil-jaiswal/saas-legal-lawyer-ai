// The case guard on the words sent beside the sound: a case name in the word list is hidden, null sends nothing, and
// the sound bytes and the request without a guard are today's. Invented names only.
import { describe, expect, it, vi } from 'vitest';
import { buildMaskMap } from '@arzi/core/masking';
import { isDictationWords } from '@arzi/core/apiDictation';
import type { MaskMap } from '@arzi/core/masking';
import { createDictationClient, encodeBase64 } from './dictationClient';
import type { AudioPiece } from './recorder';

const CASE_NAME = 'Mirel Tandakar';
const WORDS = `shop ${CASE_NAME} ledger`;

const hiddenMap = (): MaskMap => ({
  entries: buildMaskMap([CASE_NAME]).entries.map((entry) => ({ ...entry, hidden: true as const })) });

const piece = (bytes: number[], durationMs = 1000, mime = 'audio/webm;codecs=opus'): AudioPiece => ({
  bytes: new Uint8Array(bytes), mime, durationMs,
});

const answer = (text: string, secondsLeftToday = 100) => ({
  ok: true, status: 200, statusText: 'OK',
  text: async () => JSON.stringify({ text, secondsLeftToday }),
});

describe('dictation client: the case guard on the word list', () => {
  it('shows the word list to the guard and hides a case name in the posted words', async () => {
    const fetchImpl = vi.fn(async () => answer('hello', 42));
    const seen: string[][] = [];
    const guardTexts = (texts: readonly string[]): MaskMap | null => {
      seen.push([...texts]);
      return hiddenMap();
    };
    const client = createDictationClient({
      baseUrl: 'https://relay.example/', getIdToken: () => 'token-test', language: 'mix',
      fetchImpl: fetchImpl as unknown as typeof fetch, getWords: () => WORDS, guardTexts,
    });
    const result = await client.send(piece([1, 2, 3, 4], 1000));
    expect(result).toEqual({ ok: true, text: 'hello', secondsLeftToday: 42 });
    expect(seen.some((texts) => texts.some((text) => text.includes(CASE_NAME)))).toBe(true);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { words?: string; audio: string };
    // The hint is a plain word list, so the hidden name is left out and no token stands in it.
    expect(body.words).toBe('shop ledger');
    expect(isDictationWords(body.words)).toBe(true);
    // The sound itself is never searched or changed.
    expect(body.audio).toBe(encodeBase64(new Uint8Array([1, 2, 3, 4])));
  });

  it('refuses the piece and sends nothing when the guard says null', async () => {
    const fetchImpl = vi.fn(async () => answer('hello', 42));
    const client = createDictationClient({
      baseUrl: 'https://relay.example/', getIdToken: () => 'token-test', language: 'mix',
      fetchImpl: fetchImpl as unknown as typeof fetch, getWords: () => WORDS,
      guardTexts: () => null, caseBlockedMessage: 'The register is loading.',
    });
    const result = await client.send(piece([1, 2, 3, 4], 1000));
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: false, error: 'case_blocked', blockedMessage: 'The register is loading.' });
  });

  it('posts the same request as today when no guard is handed over', async () => {
    const bytes = [9, 8, 7, 6, 5];
    const plain = vi.fn(async () => answer('hello', 42));
    const guarded = vi.fn(async () => answer('hello', 42));
    const read = (fetchImpl: typeof plain) => createDictationClient({
      baseUrl: 'https://relay.example/', getIdToken: () => 'token-test', language: 'mix',
      fetchImpl: fetchImpl as unknown as typeof fetch, getWords: () => WORDS,
    }).send(piece(bytes, 1500));
    const a = await read(plain);
    const b = await read(guarded);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    const initA = (plain.mock.calls[0] as unknown as [string, RequestInit])[1];
    const initB = (guarded.mock.calls[0] as unknown as [string, RequestInit])[1];
    const bodyA = JSON.parse(initA.body as string) as Record<string, unknown>;
    const bodyB = JSON.parse(initB.body as string) as Record<string, unknown>;
    delete bodyA.pieceId;
    delete bodyB.pieceId;
    expect(bodyA).toEqual(bodyB);
    expect(bodyA.words).toBe(WORDS);
  });
});
