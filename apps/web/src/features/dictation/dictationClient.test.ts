import { describe, expect, it, vi } from 'vitest';
import { createDictationClient, encodeBase64, pieceIdOf, renewPieceId } from './dictationClient';
import type { AudioPiece } from './recorder';

const piece = (bytes: number[], durationMs = 1000, mime = 'audio/webm;codecs=opus'): AudioPiece => ({
  bytes: new Uint8Array(bytes),
  mime,
  durationMs,
});

const answer = (text: string, secondsLeftToday = 100) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  text: async () => JSON.stringify({ text, secondsLeftToday }),
});

const refusal = (status: number, code: string) => ({
  ok: false,
  status,
  statusText: 'refused',
  text: async () => JSON.stringify({ error: { code, message: 'invented' } }),
});

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const pieceIdIn = (fetchImpl: ReturnType<typeof vi.fn>, call: number): string => {
  const init = (fetchImpl.mock.calls[call] as unknown as [string, RequestInit])[1];
  return (JSON.parse(init.body as string) as { pieceId: string }).pieceId;
};

describe('dictation client', () => {
  it('makes base64 of raw bytes', () => {
    expect(encodeBase64(new Uint8Array([]))).toBe('');
    expect(encodeBase64(new Uint8Array([0, 1, 2]))).toBe('AAEC');
    expect(encodeBase64(new Uint8Array([253, 254, 255]))).toBe('/f7/');
    expect(encodeBase64(new Uint8Array([65]))).toBe('QQ==');
  });

  it('sends one complete file as base64 with the typed fields and the sign-in token', async () => {
    const fetchImpl = vi.fn(async () => answer('hello', 42));
    const client = createDictationClient({
      baseUrl: 'https://relay.example/',
      getIdToken: () => 'token-test',
      language: 'mix',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const result = await client.send(piece([1, 2, 3, 4], 23_000, 'audio/mp4'));
    expect(result).toEqual({ ok: true, text: 'hello', secondsLeftToday: 42 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://relay.example/v1/dictate');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer token-test');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual({
      audio: 'AQIDBA==',
      mime: 'audio/mp4',
      language: 'mix',
      durationMs: 23_000,
      pieceId: expect.any(String),
    });
    expect((JSON.parse(init.body as string) as { pieceId: string }).pieceId.length).toBeGreaterThan(0);
  });

  it('makes one piece id per piece and reuses it on automatic and manual retries', async () => {
    const fetchImpl = vi.fn(async () => refusal(500, 'internal'));
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const one = piece([1]);
    const two = piece([2]);
    await client.send(one);
    await client.send(one);
    await client.send(two);
    const ids = fetchImpl.mock.calls.map((call) => {
      const init = (call as unknown as [string, RequestInit])[1];
      return (JSON.parse(init.body as string) as { pieceId: string }).pieceId;
    });
    expect(ids).toHaveLength(3);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('needs a token and never calls fetch without one', async () => {
    const fetchImpl = vi.fn();
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => null,
      language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(await client.send(piece([1]))).toEqual({ ok: false, error: 'signed_out' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps each refusal to its typed error and retries only a failure that may pass', async () => {
    const make = (fetchImpl: ReturnType<typeof vi.fn>) =>
      createDictationClient({
        baseUrl: 'https://relay.example',
        getIdToken: () => 't',
        language: 'en',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

    const paused = vi.fn(async () => refusal(429, 'dictation_paused'));
    expect(await make(paused).send(piece([1]))).toEqual({ ok: false, error: 'paused' });
    expect(paused).toHaveBeenCalledTimes(1);

    const daily = vi.fn(async () => refusal(429, 'daily_limit'));
    expect(await make(daily).send(piece([1]))).toEqual({ ok: false, error: 'paused' });
    expect(daily).toHaveBeenCalledTimes(1);

    const off = vi.fn(async () => refusal(503, 'not_configured'));
    expect(await make(off).send(piece([1]))).toEqual({ ok: false, error: 'not_configured' });
    expect(off).toHaveBeenCalledTimes(1);

    const signedOut = vi.fn(async () => refusal(401, 'unauthenticated'));
    expect(await make(signedOut).send(piece([1]))).toEqual({ ok: false, error: 'signed_out' });
    expect(signedOut).toHaveBeenCalledTimes(1);

    const forbidden = vi.fn(async () => refusal(403, 'forbidden'));
    expect(await make(forbidden).send(piece([1]))).toEqual({ ok: false, error: 'not_allowed' });
    expect(forbidden).toHaveBeenCalledTimes(1);

    // A server error or a timeout is never sent again by itself: the first call may have been charged.
    const flaky = vi
      .fn()
      .mockResolvedValueOnce(refusal(500, 'internal'))
      .mockResolvedValueOnce(answer('second try'));
    expect(await make(flaky).send(piece([1]))).toEqual({ ok: false, error: 'failed' });
    expect(flaky).toHaveBeenCalledTimes(1);

    const broken = vi.fn(async () => refusal(500, 'internal'));
    expect(await make(broken).send(piece([1]))).toEqual({ ok: false, error: 'failed' });
    expect(broken).toHaveBeenCalledTimes(1);

    // A network error means the request never reached the relay: one automatic retry with the same pieceId.
    const offline = vi.fn().mockRejectedValueOnce(new Error('down')).mockRejectedValueOnce(new Error('down'));
    expect(await make(offline).send(piece([1]))).toEqual({ ok: false, error: 'offline' });
    expect(offline).toHaveBeenCalledTimes(2);

    const back = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(answer('back'));
    expect(await make(back).send(piece([1]))).toEqual({ ok: true, text: 'back', secondsLeftToday: 100 });

    // PR 48 a: a 200 body that cannot be read is retried once with the SAME piece id, so the relay's repeat
    // answer (its stored piece state) is used and the audio can never be charged a second time.
    const odd = vi.fn(async () => ({ ok: true, status: 200, statusText: 'OK', text: async () => '{}' }));
    expect(await make(odd).send(piece([1]))).toEqual({ ok: false, error: 'body_unreadable' });
    expect(odd).toHaveBeenCalledTimes(2);
    expect(pieceIdIn(odd, 0)).toBe(pieceIdIn(odd, 1));

    const cut = vi.fn(async () => ({ ok: true, status: 200, statusText: 'OK', text: async () => '{"text":"cut' }));
    expect(await make(cut).send(piece([1]))).toEqual({ ok: false, error: 'body_unreadable' });
    expect(cut).toHaveBeenCalledTimes(2);
    expect(pieceIdIn(cut, 0)).toBe(pieceIdIn(cut, 1));

    const thrown = vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => {
        throw new Error('stream broke');
      },
    }));
    expect(await make(thrown).send(piece([1]))).toEqual({ ok: false, error: 'body_unreadable' });
    expect(thrown).toHaveBeenCalledTimes(2);
    expect(pieceIdIn(thrown, 0)).toBe(pieceIdIn(thrown, 1));

    // A part the relay refuses as too long (400 bad_request) is not retryable in the same way.
    const badRequest = vi.fn(async () => refusal(400, 'bad_request'));
    expect(await make(badRequest).send(piece([1]))).toEqual({ ok: false, error: 'part_too_long' });
    expect(badRequest).toHaveBeenCalledTimes(1);

    // A failed speech call (upstream_error) is its own retryable kind: the relay settled the piece with no text,
    // so Retry sends it as a new piece, never as a second charge of transcribed words.
    const upstream = vi.fn(async () => refusal(502, 'upstream_error'));
    expect(await make(upstream).send(piece([1]))).toEqual({ ok: false, error: 'service_failed' });
    expect(upstream).toHaveBeenCalledTimes(1);

    // A repeat of a failed piece meets the same kind, so Retry then sends it as a new part.
    const pieceFailed = vi.fn(async () => refusal(409, 'dictation_piece_failed'));
    expect(await make(pieceFailed).send(piece([1]))).toEqual({ ok: false, error: 'service_failed' });
    expect(pieceFailed).toHaveBeenCalledTimes(1);

    // A refusal says how many seconds are left, and a piece longer than what is left is not a spent day.
    const tooLong = vi.fn(async () => ({
      ok: false,
      status: 429,
      statusText: 'refused',
      text: async () => JSON.stringify({ error: { code: 'dictation_too_long', message: 'invented' }, secondsLeft: 12 }),
    }));
    expect(await make(tooLong).send(piece([1]))).toEqual({ ok: false, error: 'too_long', secondsLeft: 12 });
    expect(tooLong).toHaveBeenCalledTimes(1);

    const spent = vi.fn(async () => ({
      ok: false,
      status: 429,
      statusText: 'refused',
      text: async () => JSON.stringify({ error: { code: 'daily_limit', message: 'invented' }, secondsLeft: 0 }),
    }));
    expect(await make(spent).send(piece([1]))).toEqual({ ok: false, error: 'paused', secondsLeft: 0 });
    expect(spent).toHaveBeenCalledTimes(1);
  });

  it('retries an unreachable request once with the same pieceId', async () => {
    const fetchImpl = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(answer('one'));
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(await client.send(piece([7]))).toEqual({ ok: true, text: 'one', secondsLeftToday: 100 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const ids = fetchImpl.mock.calls.map((call) => {
      const init = (call as unknown as [string, RequestInit])[1];
      return (JSON.parse(init.body as string) as { pieceId: string }).pieceId;
    });
    expect(ids[0]).toBe(ids[1]);
  });

  it('sends one at a time in order and a slow first piece never lets the second overtake it', async () => {
    const first = deferred<unknown>();
    const order: number[] = [];
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      const sent = JSON.parse(init.body as string) as { audio: string };
      order.push(sent.audio === 'AQ==' ? 1 : 2);
      if (sent.audio === 'AQ==') return first.promise;
      return answer('second');
    });
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const seen: [number, string][] = [];
    const all = client.sendAll([piece([1]), piece([2])], (index, result) => {
      seen.push([index, result.ok ? result.text : result.error]);
    });
    // Wait until the first request is in flight.
    for (let i = 0; i < 20 && fetchImpl.mock.calls.length === 0; i += 1) await Promise.resolve();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(order).toEqual([1]);

    // Even after the second is ready, it is not sent until the first has answered.
    first.resolve(answer('first'));
    const results = await all;
    expect(order).toEqual([1, 2]);
    expect(results).toEqual([
      { ok: true, text: 'first', secondsLeftToday: 100 },
      { ok: true, text: 'second', secondsLeftToday: 100 },
    ]);
    expect(seen).toEqual([
      [0, 'first'],
      [1, 'second'],
    ]);
  });

  it('reads the refusal balance from secondsLeftToday, keeping secondsLeft as a fallback, and maps piece_charged', async () => {
    const make = (fetchImpl: ReturnType<typeof vi.fn>) =>
      createDictationClient({
        baseUrl: 'https://relay.example',
        getIdToken: () => 't',
        language: 'en',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

    const today = vi.fn(async () => ({
      ok: false,
      status: 429,
      statusText: 'refused',
      text: async () =>
        JSON.stringify({ error: { code: 'dictation_too_long', message: 'invented' }, secondsLeftToday: 27 }),
    }));
    expect(await make(today).send(piece([1]))).toEqual({ ok: false, error: 'too_long', secondsLeft: 27 });

    const legacy = vi.fn(async () => ({
      ok: false,
      status: 429,
      statusText: 'refused',
      text: async () => JSON.stringify({ error: { code: 'dictation_too_long', message: 'invented' }, secondsLeft: 9 }),
    }));
    expect(await make(legacy).send(piece([1]))).toEqual({ ok: false, error: 'too_long', secondsLeft: 9 });

    const charged = vi.fn(async () => refusal(409, 'dictation_piece_charged'));
    expect(await make(charged).send(piece([1]))).toEqual({ ok: false, error: 'piece_charged' });
    expect(charged).toHaveBeenCalledTimes(1);

    // A busy speech service is its own retryable failure, never a spent day (paused) and never retried by itself.
    const busy = vi.fn(async () => refusal(503, 'dictation_service_busy'));
    expect(await make(busy).send(piece([1]))).toEqual({ ok: false, error: 'service_busy' });
    expect(busy).toHaveBeenCalledTimes(1);
  });

  it('uses the relay answer to a same-id repeat when a 200 body breaks after the relay settled the piece (PR 48 a)', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () => {
          throw new Error('stream broke');
        },
      })
      .mockResolvedValueOnce(answer('recovered words', 55));
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(await client.send(piece([9]))).toEqual({ ok: true, text: 'recovered words', secondsLeftToday: 55 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(pieceIdIn(fetchImpl, 0)).toBe(pieceIdIn(fetchImpl, 1));
  });

  it('reports an already charged piece from the repeat answer instead of starting a new paid piece', async () => {
    const brokenBody = {
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => {
        throw new Error('stream broke');
      },
    };
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(brokenBody)
      .mockResolvedValueOnce(refusal(409, 'dictation_piece_charged'));
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(await client.send(piece([9]))).toEqual({ ok: false, error: 'piece_charged' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(pieceIdIn(fetchImpl, 0)).toBe(pieceIdIn(fetchImpl, 1));
  });

  it('covers reading the 200 body with the same 75 s deadline and retries a stalled body with the same piece id', async () => {
    vi.useFakeTimers();
    try {
      let stall!: (value: string) => void;
      const stalledBody = new Promise<string>((resolve) => {
        stall = resolve;
      });
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, status: 200, statusText: 'OK', text: () => stalledBody })
        .mockResolvedValueOnce(answer('after stall', 44));
      const client = createDictationClient({
        baseUrl: 'https://relay.example',
        getIdToken: () => 't',
        language: 'en',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      const sent = client.send(piece([1]));
      let settled = false;
      void sent.then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(74_999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await sent).toEqual({ ok: true, text: 'after stall', secondsLeftToday: 44 });
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      expect(pieceIdIn(fetchImpl, 0)).toBe(pieceIdIn(fetchImpl, 1));
      stall('too late');
    } finally {
      vi.useRealTimers();
    }
  });

  it('times out a body that stalls after 200 twice as timed_out, keeping one piece id', async () => {
    vi.useFakeTimers();
    try {
      const never = () => new Promise<string>(() => undefined);
      const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, statusText: 'OK', text: never }));
      const client = createDictationClient({
        baseUrl: 'https://relay.example',
        getIdToken: () => 't',
        language: 'en',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      const sent = client.send(piece([1]));
      await vi.advanceTimersByTimeAsync(75_000);
      await vi.advanceTimersByTimeAsync(75_000);
      expect(await sent).toEqual({ ok: false, error: 'timed_out' });
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      expect(pieceIdIn(fetchImpl, 0)).toBe(pieceIdIn(fetchImpl, 1));
    } finally {
      vi.useRealTimers();
    }
  });

  it('renews the piece id only when asked, while an automatic network retry keeps it', () => {
    const one = piece([1]);
    const first = pieceIdOf(one);
    expect(renewPieceId(one)).not.toBe(first);
    expect(pieceIdOf(one)).not.toBe(first);
  });

  it('gives one result per piece in order whatever happened to each piece', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(answer('one'))
      .mockResolvedValueOnce(refusal(429, 'dictation_paused'))
      .mockResolvedValueOnce(answer('three'));
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'hi',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const results = await client.sendAll([piece([1]), piece([2]), piece([3])]);
    expect(results).toEqual([
      { ok: true, text: 'one', secondsLeftToday: 100 },
      { ok: false, error: 'paused' },
      { ok: true, text: 'three', secondsLeftToday: 100 },
    ]);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  // OP H1 and OP L2: one client timeout of 75 s for every piece (above the relay's 60 s speech timeout).
  // A timeout is its own kind, 'timed_out', never resent by itself; Retry keeps the same piece id.
  it('times out every piece, short or long, after 75 s as timed_out, without sending it again', async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = vi.fn(() => new Promise<Response>(() => undefined));
      const client = createDictationClient({
        baseUrl: 'https://relay.example',
        getIdToken: () => 't',
        language: 'en',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      const short = client.send(piece([1], 12_000));
      let shortSettled = false;
      void short.then(() => {
        shortSettled = true;
      });
      await vi.advanceTimersByTimeAsync(74_999);
      expect(shortSettled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await short).toEqual({ ok: false, error: 'timed_out' });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      const shortInit = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
      expect(shortInit.signal?.aborted).toBe(true);

      const longFetch = vi.fn(() => new Promise<Response>(() => undefined));
      const longClient = createDictationClient({
        baseUrl: 'https://relay.example',
        getIdToken: () => 't',
        language: 'en',
        fetchImpl: longFetch as unknown as typeof fetch,
      });
      const longer = longClient.send(piece([1], 12_001));
      let longSettled = false;
      void longer.then(() => {
        longSettled = true;
      });
      await vi.advanceTimersByTimeAsync(74_999);
      expect(longSettled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await longer).toEqual({ ok: false, error: 'timed_out' });
      expect(longFetch).toHaveBeenCalledTimes(1);
      const longInit = (longFetch.mock.calls[0] as unknown as [string, RequestInit])[1];
      expect(longInit.signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
