import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DictationClient, DictationPieceResult } from './dictationClient';
import { createDictationClient } from './dictationClient';
import type {
  AudioContextLike,
  AudioPiece,
  DictationRecorder,
  MediaRecorderConstructor,
  RecorderOptions,
  RecorderStartFailure,
  RecorderStopReason,
} from './recorder';
import { createRecorder } from './recorder';
import { useDictation, type UseDictationDeps } from './useDictation';

const piece = (marker: number, durationMs = 5_000): AudioPiece => ({
  bytes: new Uint8Array([marker, marker, marker, marker]),
  mime: 'audio/webm;codecs=opus',
  durationMs,
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve();
};

interface RecorderHost {
  createRecorder: (options: RecorderOptions) => DictationRecorder;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  emit: (audio: AudioPiece) => void;
  emitError: (code: RecorderStartFailure) => void;
  emitPieceFailed: (durationMs: number) => void;
  autoStop: (reason: RecorderStopReason) => void;
  setStart: (fn: () => Promise<void>) => void;
  options: () => RecorderOptions | null;
}

const makeRecorderHost = (): RecorderHost => {
  let options: RecorderOptions | null = null;
  let startImpl: () => Promise<void> = async () => undefined;
  const start = vi.fn(() => startImpl());
  const stop = vi.fn(async () => undefined);
  const createRecorder = (given: RecorderOptions): DictationRecorder => {
    options = given;
    return { mime: 'audio/webm;codecs=opus', start, stop };
  };
  return {
    createRecorder,
    start,
    stop,
    options: () => options,
    emit: (audio) => options?.onPiece(audio),
    emitError: (code) => options?.onError?.(code),
    emitPieceFailed: (durationMs) => options?.onPieceFailed?.(durationMs),
    autoStop: (reason) => options?.onStop?.(reason),
    setStart: (fn) => {
      startImpl = fn;
    },
  };
};

const makeTimers = () => {
  let callback: (() => void) | null = null;
  return {
    timers: {
      setInterval: vi.fn((fn: () => void) => {
        callback = fn;
        return 1;
      }),
      clearInterval: vi.fn(() => {
        callback = null;
      }),
    },
    tick: () => callback?.(),
    hasTimer: () => callback !== null,
  };
};

const ok = (text: string, secondsLeftToday = 60): DictationPieceResult => ({ ok: true, text, secondsLeftToday });

const setup = (
  send: (audio: AudioPiece) => Promise<DictationPieceResult>,
  secondsLeftToday = 120,
) => {
  const host = makeRecorderHost();
  const timers = makeTimers();
  const client: DictationClient = {
    send: vi.fn(async (audio: AudioPiece) => send(audio)),
    sendAll: vi.fn(async () => []),
  };
  const deps: UseDictationDeps = {
    createRecorder: host.createRecorder,
    client,
    secondsLeftToday,
    timers: timers.timers,
  };
  const hook = renderHook(() => useDictation(deps));
  return { host, timers, client, deps, hook };
};

describe('useDictation', () => {
  it('goes idle, asking, recording, finishing, idle and keeps the text so far', async () => {
    let releaseStart: (() => void) | null = null;
    const { host, hook } = setup(async (audio) => ok(`part${audio.bytes[0]}`, 55));
    host.setStart(
      () =>
        new Promise<void>((resolve) => {
          releaseStart = resolve;
        }),
    );
    expect(hook.result.current.state).toBe('idle');
    let starting: Promise<void> = Promise.resolve();
    act(() => {
      starting = hook.result.current.start();
    });
    expect(hook.result.current.state).toBe('asking');
    await act(async () => {
      releaseStart?.();
      await starting;
    });
    expect(hook.result.current.state).toBe('recording');
    expect(host.start).toHaveBeenCalledTimes(1);

    const first = piece(1);
    await act(async () => {
      host.emit(first);
      await flush();
    });
    expect(hook.result.current.text).toBe('part1');
    expect(hook.result.current.secondsLeft).toBe(55);
    // The sound of a piece that was transcribed has been let go.
    expect(Array.from(first.bytes)).toEqual([0, 0, 0, 0]);

    await act(async () => {
      host.emit(piece(2));
      const stopping = hook.result.current.stop();
      await stopping;
      await flush();
    });
    expect(hook.result.current.state).toBe('idle');
    expect(hook.result.current.text).toBe('part1 part2');
    expect(host.stop).toHaveBeenCalled();
  });

  it('shows finishing while the last piece is still on its way', async () => {
    let answer: ((value: DictationPieceResult) => void) | null = null;
    const { host, hook } = setup(
      () =>
        new Promise<DictationPieceResult>((resolve) => {
          answer = resolve;
        }),
    );
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    let stopping: Promise<void> = Promise.resolve();
    act(() => {
      stopping = hook.result.current.stop();
    });
    expect(hook.result.current.state).toBe('finishing');
    await act(async () => {
      answer?.(ok('late'));
      await stopping;
      await flush();
    });
    expect(hook.result.current.state).toBe('idle');
    expect(hook.result.current.text).toBe('late');
  });

  it('keeps a failed piece, gives text in order, and lets it be tried again in its place', async () => {
    let failMiddle = true;
    const { host, hook } = setup(async (audio) => {
      if (audio.bytes[0] === 2 && failMiddle) return { ok: false, error: 'failed' };
      return ok(`part${audio.bytes[0]}`, 30);
    });
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      host.emit(piece(2));
      host.emit(piece(3));
      await flush();
    });
    expect(hook.result.current.text).toBe('part1 part3');
    expect(hook.result.current.failedCount).toBe(1);
    await act(async () => {
      await hook.result.current.stop();
      await flush();
    });
    expect(hook.result.current.state).toBe('error');
    expect(hook.result.current.error).toBe('failed');

    failMiddle = false;
    await act(async () => {
      await hook.result.current.retryFailed();
      await flush();
    });
    expect(hook.result.current.text).toBe('part1 part2 part3');
    expect(hook.result.current.failedCount).toBe(0);
    expect(hook.result.current.state).toBe('idle');
    expect(hook.result.current.error).toBeNull();
  });

  it('lets a failed piece be dropped, keeping the rest and letting go of its sound', async () => {
    const { host, hook } = setup(async (audio) =>
      audio.bytes[0] === 2 ? { ok: false, error: 'failed' } : ok(`part${audio.bytes[0]}`, 30),
    );
    await act(async () => {
      await hook.result.current.start();
    });
    const bad = piece(2);
    await act(async () => {
      host.emit(piece(1));
      host.emit(bad);
      await flush();
    });
    await act(async () => {
      await hook.result.current.stop();
      await flush();
    });
    expect(hook.result.current.state).toBe('error');
    expect(hook.result.current.failedCount).toBe(1);
    act(() => {
      hook.result.current.dropFailed();
    });
    expect(hook.result.current.text).toBe('part1');
    expect(hook.result.current.failedCount).toBe(0);
    expect(hook.result.current.state).toBe('idle');
    expect(hook.result.current.error).toBeNull();
    expect(Array.from(bad.bytes)).toEqual([0, 0, 0, 0]);
  });

  it('pauses and stops recording when the relay says paused, without retrying', async () => {
    const send = vi.fn(async (): Promise<DictationPieceResult> => ({ ok: false, error: 'paused' }));
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: { send, sendAll: vi.fn(async () => []) },
      secondsLeftToday: 40,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(result.current.state).toBe('paused');
    expect(result.current.error).toBe('paused');
    expect(host.stop).toHaveBeenCalled();
    expect(timers.hasTimer()).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('stops the microphone and keeps the error when the relay says signed out or not configured', async () => {
    for (const kind of ['signed_out', 'not_configured'] as const) {
      const send = vi.fn(async (): Promise<DictationPieceResult> => ({ ok: false, error: kind }));
      const host = makeRecorderHost();
      const timers = makeTimers();
      const deps: UseDictationDeps = {
        createRecorder: host.createRecorder,
        client: { send, sendAll: vi.fn(async () => []) },
        secondsLeftToday: 40,
        timers: timers.timers,
      };
      const { result, unmount } = renderHook(() => useDictation(deps));
      await act(async () => {
        await result.current.start();
      });
      await act(async () => {
        host.emit(piece(1));
        host.emit(piece(2));
        await flush();
      });
      expect(result.current.state).toBe('error');
      expect(result.current.error).toBe(kind);
      expect(host.stop).toHaveBeenCalledTimes(1);
      expect(timers.hasTimer()).toBe(false);
      expect(send).toHaveBeenCalledTimes(1);
      await act(async () => {
        host.emit(piece(3));
        await flush();
      });
      expect(send).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it('keeps waiting parts as failed with their sound on signed_out and not_allowed', async () => {
    for (const kind of ['signed_out', 'not_allowed'] as const) {
      const send = vi.fn(async (): Promise<DictationPieceResult> => ({ ok: false, error: kind }));
      const host = makeRecorderHost();
      const timers = makeTimers();
      const deps: UseDictationDeps = {
        createRecorder: host.createRecorder,
        client: { send, sendAll: vi.fn(async () => []) },
        secondsLeftToday: 40,
        timers: timers.timers,
      };
      const { result, unmount } = renderHook(() => useDictation(deps));
      await act(async () => {
        await result.current.start();
      });
      const waiting = piece(2);
      await act(async () => {
        host.emit(piece(1));
        host.emit(waiting);
        await flush();
      });
      expect(result.current.failedCount).toBe(2);
      expect(result.current.parts.filter((part) => part.state === 'failed')).toHaveLength(2);
      expect(Array.from(waiting.bytes)).toEqual([2, 2, 2, 2]);
      expect(result.current.parts.every((part) => part.error === kind)).toBe(true);
      unmount();
    }
  });

  // Decision (retry keeps the same id): a 500 internal refusal before the claim stores no piece, so Retry keeps
  // the same id; only service_failed renews it. A network failure keeps the same id too.
  it('keeps the same piece id on retry after a 500 refusal and after a network failure', async () => {
    const idsOf = (fetchImpl: ReturnType<typeof vi.fn>): string[] =>
      fetchImpl.mock.calls.map((call) => {
        const init = (call as unknown as [string, RequestInit])[1];
        return (JSON.parse(init.body as string) as { pieceId: string }).pieceId;
      });

    const refused = { ok: false, status: 500, statusText: 'refused', text: async () => JSON.stringify({ error: { code: 'internal' } }) };
    const answered = vi
      .fn()
      .mockResolvedValueOnce(refused)
      .mockResolvedValueOnce({ ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify({ text: 'again', secondsLeftToday: 30 }) });
    const host = makeRecorderHost();
    const timers = makeTimers();
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: answered as unknown as typeof fetch,
    });
    const deps: UseDictationDeps = { createRecorder: host.createRecorder, client, secondsLeftToday: 60, timers: timers.timers };
    const first = renderHook(() => useDictation(deps));
    await act(async () => {
      await first.result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    await act(async () => {
      await first.result.current.stop();
      await first.result.current.retryFailed();
      await flush();
    });
    expect(first.result.current.text).toBe('again');
    const answeredIds = idsOf(answered);
    expect(answeredIds).toHaveLength(2);
    expect(answeredIds[1]).toBe(answeredIds[0]);
    first.unmount();

    const offlineFetch = vi.fn().mockRejectedValue(new Error('down'));
    const offlineHost = makeRecorderHost();
    const offlineClient = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: offlineFetch as unknown as typeof fetch,
    });
    const offlineDeps: UseDictationDeps = {
      createRecorder: offlineHost.createRecorder,
      client: offlineClient,
      secondsLeftToday: 60,
      timers: timers.timers,
    };
    const second = renderHook(() => useDictation(offlineDeps));
    await act(async () => {
      await second.result.current.start();
    });
    await act(async () => {
      offlineHost.emit(piece(1));
      await flush();
    });
    await act(async () => {
      await second.result.current.stop();
      await second.result.current.retryFailed();
      await flush();
    });
    expect(second.result.current.error).toBe('offline');
    const offlineIds = idsOf(offlineFetch);
    expect(offlineIds.length).toBe(4);
    expect(new Set(offlineIds).size).toBe(1);
    second.unmount();
  });

  it('lets a reply finish after unmount and hands its text on', async () => {
    let answer: ((value: DictationPieceResult) => void) | null = null;
    const onText = vi.fn();
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: {
        send: vi.fn(
          () =>
            new Promise<DictationPieceResult>((resolve) => {
              answer = resolve;
            }),
        ),
        sendAll: vi.fn(async () => []),
      },
      secondsLeftToday: 60,
      timers: timers.timers,
      onText,
    };
    const { result, unmount } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    const held = piece(1);
    await act(async () => {
      host.emit(held);
      await flush();
    });
    unmount();
    await act(async () => {
      answer?.(ok('late', 50));
      await flush();
    });
    expect(onText).toHaveBeenCalledWith('late');
    expect(Array.from(held.bytes)).toEqual([0, 0, 0, 0]);
  });

  // OP H1: a timeout keeps the piece id on Retry, so the relay answers piece_pending or the charged text,
  // never a second charge.
  it('keeps the same piece id when a timed-out piece is tried again', async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = vi.fn((_url: string, _init: RequestInit) => {
        if (fetchImpl.mock.calls.length === 1) return new Promise<Response>(() => undefined);
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: 'OK',
          text: async () => JSON.stringify({ text: 'recovered', secondsLeftToday: 30 }),
        });
      });
      const host = makeRecorderHost();
      const timers = makeTimers();
      const client = createDictationClient({
        baseUrl: 'https://relay.example',
        getIdToken: () => 't',
        language: 'en',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      const deps: UseDictationDeps = {
        createRecorder: host.createRecorder,
        client,
        secondsLeftToday: 60,
        timers: timers.timers,
      };
      const { result } = renderHook(() => useDictation(deps));
      await act(async () => {
        await result.current.start();
      });
      await act(async () => {
        host.emit(piece(1));
        await flush();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(75_000);
        await flush();
      });
      expect(result.current.error).toBe('timed_out');
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      await act(async () => {
        await result.current.stop();
        await result.current.retryFailed();
        await flush();
      });
      expect(result.current.text).toBe('recovered');
      const ids = fetchImpl.mock.calls.map((call) => {
        const init = (call as unknown as [string, RequestInit])[1];
        return (JSON.parse(init.body as string) as { pieceId: string }).pieceId;
      });
      expect(ids).toHaveLength(2);
      expect(ids[1]).toBe(ids[0]);
    } finally {
      vi.useRealTimers();
    }
  });
  it('keeps the same piece id when a busy piece is tried again (a live claim may hold that id)', async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = vi.fn((_url: string, _init: RequestInit) => {
        if (fetchImpl.mock.calls.length === 1) return Promise.resolve({ ok: false, status: 503, statusText: 'Busy', text: async () => JSON.stringify({ error: { code: 'dictation_service_busy', message: 'busy' } }) } as unknown as Response);
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: 'OK',
          text: async () => JSON.stringify({ text: 'recovered', secondsLeftToday: 30 }),
        });
      });
      const host = makeRecorderHost();
      const timers = makeTimers();
      const client = createDictationClient({
        baseUrl: 'https://relay.example',
        getIdToken: () => 't',
        language: 'en',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      const deps: UseDictationDeps = {
        createRecorder: host.createRecorder,
        client,
        secondsLeftToday: 60,
        timers: timers.timers,
      };
      const { result } = renderHook(() => useDictation(deps));
      await act(async () => {
        await result.current.start();
      });
      await act(async () => {
        host.emit(piece(1));
        await flush();
      });
      expect(result.current.error).toBe('service_busy');
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      await act(async () => {
        await result.current.stop();
        await result.current.retryFailed();
        await flush();
      });
      expect(result.current.text).toBe('recovered');
      const ids = fetchImpl.mock.calls.map((call) => {
        const init = (call as unknown as [string, RequestInit])[1];
        return (JSON.parse(init.body as string) as { pieceId: string }).pieceId;
      });
      expect(ids).toHaveLength(2);
      expect(ids[1]).toBe(ids[0]);
    } finally {
      vi.useRealTimers();
    }
  });

  // Decision (retry keeps the same id): only service_failed (the relay said the speech call failed and no text
  // exists) renews the pieceId; every other kind keeps it so a part that may already be transcribed is never
  // charged twice.
  const pieceIdsOf = (fetchImpl: ReturnType<typeof vi.fn>): string[] =>
    fetchImpl.mock.calls.map((call) => {
      const init = (call as unknown as [string, RequestInit])[1];
      return (JSON.parse(init.body as string) as { pieceId: string }).pieceId;
    });

  const jsonResponse = (status: number, body: unknown): Response =>
    ({
      ok: status >= 200 && status < 300,
      status,
      statusText: String(status),
      text: async () => JSON.stringify(body),
    }) as unknown as Response;

  const textResponse = (status: number, body: string): Response =>
    ({
      ok: status >= 200 && status < 300,
      status,
      statusText: String(status),
      text: async () => body,
    }) as unknown as Response;

  it('renews the piece id only after dictation_piece_failed: timed_out keeps it, then a new id is sent', async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = vi.fn((_url: string, _init: RequestInit) => {
        if (fetchImpl.mock.calls.length === 1) return new Promise<Response>(() => undefined);
        if (fetchImpl.mock.calls.length === 2) {
          return Promise.resolve(
            jsonResponse(409, {
              error: { code: 'dictation_piece_failed', message: 'failed' },
              secondsLeftToday: 55,
            }),
          );
        }
        return Promise.resolve(jsonResponse(200, { text: 'rescued', secondsLeftToday: 50 }));
      });
      const host = makeRecorderHost();
      const timers = makeTimers();
      const client = createDictationClient({
        baseUrl: 'https://relay.example',
        getIdToken: () => 't',
        language: 'en',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      const deps: UseDictationDeps = {
        createRecorder: host.createRecorder,
        client,
        secondsLeftToday: 60,
        timers: timers.timers,
      };
      const { result } = renderHook(() => useDictation(deps));
      await act(async () => {
        await result.current.start();
      });
      await act(async () => {
        host.emit(piece(1));
        await flush();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(75_000);
        await flush();
      });
      expect(result.current.error).toBe('timed_out');
      await act(async () => {
        await result.current.stop();
        await result.current.retryFailed();
        await flush();
      });
      expect(result.current.parts.find((part) => part.state === 'failed')?.error).toBe('service_failed');
      const firstIds = pieceIdsOf(fetchImpl);
      expect(firstIds).toHaveLength(2);
      expect(firstIds[1]).toBe(firstIds[0]);
      await act(async () => {
        await result.current.retryFailed();
        await flush();
      });
      expect(result.current.text).toBe('rescued');
      const ids = pieceIdsOf(fetchImpl);
      expect(ids).toHaveLength(3);
      expect(ids[1]).toBe(ids[0]);
      expect(ids[2]).not.toBe(ids[0]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the same piece id when a broken 200 automatic repeat gets 401 or a non-JSON 503', async () => {
    const variants = [
      {
        name: '401 signed_out',
        repeat: () =>
          jsonResponse(401, { error: { code: 'unauthenticated', message: 'sign in' } }),
        kind: 'signed_out',
      },
      {
        name: 'non-JSON 503',
        repeat: () => textResponse(503, '<html>edge gateway</html>'),
        kind: 'failed',
      },
    ];
    for (const variant of variants) {
      const fetchImpl = vi.fn((_url: string, _init: RequestInit) => {
        if (fetchImpl.mock.calls.length === 1) return Promise.resolve(textResponse(200, 'not json'));
        if (fetchImpl.mock.calls.length === 2) return Promise.resolve(variant.repeat());
        return Promise.resolve(jsonResponse(200, { text: 'kept', secondsLeftToday: 55 }));
      });
      const host = makeRecorderHost();
      const timers = makeTimers();
      const client = createDictationClient({
        baseUrl: 'https://relay.example',
        getIdToken: () => 't',
        language: 'en',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      const deps: UseDictationDeps = {
        createRecorder: host.createRecorder,
        client,
        secondsLeftToday: 60,
        timers: timers.timers,
      };
      const { result, unmount } = renderHook(() => useDictation(deps));
      await act(async () => {
        await result.current.start();
      });
      await act(async () => {
        host.emit(piece(1));
        await flush();
      });
      expect(result.current.error, variant.name).toBe(variant.kind);
      expect(fetchImpl.mock.calls.length, variant.name).toBe(2);
      await act(async () => {
        await result.current.stop();
        await result.current.retryFailed();
        await flush();
      });
      expect(result.current.text, variant.name).toBe('kept');
      const ids = pieceIdsOf(fetchImpl);
      expect(ids, variant.name).toHaveLength(3);
      expect(ids[1], variant.name).toBe(ids[0]);
      expect(ids[2], variant.name).toBe(ids[0]);
      unmount();
    }
  });

  it('keeps the same piece id on retry after a non-JSON 504 from the edge', async () => {
    const fetchImpl = vi.fn((_url: string, _init: RequestInit) => {
      if (fetchImpl.mock.calls.length === 1) return Promise.resolve(textResponse(504, '<html>timeout</html>'));
      return Promise.resolve(jsonResponse(200, { text: 'kept', secondsLeftToday: 55 }));
    });
    const host = makeRecorderHost();
    const timers = makeTimers();
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client,
      secondsLeftToday: 60,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(result.current.error).toBe('failed');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.stop();
      await result.current.retryFailed();
      await flush();
    });
    expect(result.current.text).toBe('kept');
    const ids = pieceIdsOf(fetchImpl);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  it('keeps the second uncertain part on its same id when the first gets signed_out and stops the queue', async () => {
    const fetchImpl = vi.fn((_url: string, _init: RequestInit) => {
      const n = fetchImpl.mock.calls.length;
      if (n <= 2) return Promise.resolve(jsonResponse(500, { error: { code: 'internal', message: 'oops' } }));
      if (n === 3) return Promise.resolve(jsonResponse(401, { error: { code: 'unauthenticated', message: 'sign in' } }));
      return Promise.resolve(jsonResponse(200, { text: 'second', secondsLeftToday: 55 }));
    });
    const host = makeRecorderHost();
    const timers = makeTimers();
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client,
      secondsLeftToday: 60,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      host.emit(piece(2));
      await flush();
    });
    expect(result.current.failedCount).toBe(2);
    const idsBefore = pieceIdsOf(fetchImpl);
    expect(idsBefore).toHaveLength(2);
    await act(async () => {
      await result.current.stop();
      await result.current.retryFailed();
      await flush();
    });
    expect(result.current.error).toBe('signed_out');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const secondId = result.current.parts[result.current.parts.length - 1]?.id;
    expect(secondId).toBeDefined();
    await act(async () => {
      await result.current.retryFailed(secondId);
      await flush();
    });
    expect(result.current.text).toBe('second');
    const ids = pieceIdsOf(fetchImpl);
    expect(ids).toHaveLength(4);
    // First part kept its own id on the stopped retry; second part kept its id on its later retry.
    expect(ids[2]).toBe(ids[0]);
    expect(ids[3]).toBe(ids[1]);
  });


  // OP L3: the account key is captured at start(); a late reply goes on with the account that recorded it.
  it('passes the account key captured at start with late text, even after the account changes', async () => {
    let answer: ((value: DictationPieceResult) => void) | null = null;
    const onText = vi.fn();
    const host = makeRecorderHost();
    const timers = makeTimers();
    const makeDeps = (accountKey: string): UseDictationDeps => ({
      createRecorder: host.createRecorder,
      client: {
        send: vi.fn(
          () =>
            new Promise<DictationPieceResult>((resolve) => {
              answer = resolve;
            }),
        ),
        sendAll: vi.fn(async () => []),
      },
      secondsLeftToday: 60,
      timers: timers.timers,
      onText,
      accountKey,
    });
    const depsOne = makeDeps('acct-1');
    const depsTwo = makeDeps('acct-2');
    const { result, unmount, rerender } = renderHook(({ deps }) => useDictation(deps), {
      initialProps: { deps: depsOne },
    });
    await act(async () => {
      await result.current.start();
    });
    const held = piece(1);
    await act(async () => {
      host.emit(held);
      await flush();
    });
    rerender({ deps: depsTwo });
    unmount();
    await act(async () => {
      answer?.(ok('late', 50));
      await flush();
    });
    expect(onText).toHaveBeenCalledWith('late', 'acct-1');
  });

  it('counts down only while recording and goes back to the relay figure when the estimate ends the recording', async () => {
    // HR B40: the countdown during a recording is only a local estimate. When it reaches zero the recording
    // stops, but the relay never said the day is over, so the shown time returns to the relay's own figure and a
    // new recording is allowed.
    const { host, hook, timers } = setup(async (audio) => ok(`part${audio.bytes[0]}`, 2), 2);
    await act(async () => {
      await hook.result.current.start();
    });
    expect(hook.result.current.secondsLeft).toBe(2);
    await act(async () => {
      timers.tick();
      await flush();
    });
    expect(hook.result.current.secondsLeft).toBe(1);
    expect(hook.result.current.state).toBe('recording');
    await act(async () => {
      timers.tick();
      await flush();
    });
    expect(host.stop).toHaveBeenCalled();
    expect(hook.result.current.secondsLeft).toBe(2);
    expect(hook.result.current.state).toBe('idle');
    await act(async () => {
      await hook.result.current.start();
    });
    expect(host.start).toHaveBeenCalledTimes(2);
  });

  it('pauses the day when the relay answers zero for the tail piece sent while finishing', async () => {
    // rv-s4041 MEDIUM: the last allowed seconds are used up by a tail piece answered while the phase is already
    // 'finishing'; a relay figure of zero still pauses the day and shows the time-is-up message.
    const host = makeRecorderHost();
    const timers = makeTimers();
    let answerTail: ((value: DictationPieceResult) => void) | null = null;
    const client: DictationClient = {
      send: vi.fn((audio: AudioPiece) =>
        audio.bytes[0] === 2
          ? new Promise<DictationPieceResult>((resolve) => {
              answerTail = resolve;
            })
          : Promise.resolve(ok(`part${audio.bytes[0]}`, 1)),
      ),
      sendAll: vi.fn(async () => []),
    };
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client,
      secondsLeftToday: 2,
      timers: timers.timers,
    };
    const hook = renderHook(() => useDictation(deps));
    await act(async () => {
      await hook.result.current.start();
    });
    // The real recorder hands over its tail piece before stop() resolves, as it does when the local countdown ends.
    host.stop.mockImplementation(async () => {
      host.emit(piece(2));
    });
    await act(async () => {
      timers.tick();
      await flush();
    });
    expect(hook.result.current.secondsLeft).toBe(1);
    await act(async () => {
      timers.tick();
      await flush();
    });
    expect(hook.result.current.state).toBe('finishing');
    expect(answerTail).not.toBeNull();
    await act(async () => {
      answerTail?.(ok('tail', 0));
      await flush();
    });
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.secondsLeft).toBe(0);
    expect(hook.result.current.text).toBe('tail');
  });

  it('pauses the day when a new relay balance of zero arrives while finishing', async () => {
    // rv-40c MEDIUM: the local countdown ends the recording and the phase becomes 'finishing'; a new relay
    // balance of zero arriving while the recorder is still stopping pauses the day with the time-is-up message.
    const host = makeRecorderHost();
    const timers = makeTimers();
    let resolveStop: (() => void) | null = null;
    host.stop.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveStop = resolve;
        }),
    );
    const makeDeps = (seconds: number): UseDictationDeps => ({
      createRecorder: host.createRecorder,
      client: { send: vi.fn(async () => ok('part', 1)), sendAll: vi.fn(async () => []) },
      secondsLeftToday: seconds,
      timers: timers.timers,
    });
    let seconds = 2;
    const hook = renderHook(({ value }) => useDictation(makeDeps(value)), {
      initialProps: { value: seconds },
    });
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      timers.tick();
      await flush();
    });
    expect(hook.result.current.secondsLeft).toBe(1);
    await act(async () => {
      timers.tick();
      await flush();
    });
    // The local countdown ended the recording: the phase is 'finishing' and recorder.stop() is still pending.
    expect(hook.result.current.state).toBe('finishing');
    // The relay's new balance is zero: another device spent the last seconds. No tail piece is handed over.
    seconds = 0;
    await act(async () => {
      hook.rerender({ value: seconds });
      await flush();
    });
    await act(async () => {
      resolveStop?.();
      await flush();
    });
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.secondsLeft).toBe(0);
    expect(hook.result.current.text).toBe('');
  });

  it('shows the relay figure after a silent recording, however long the silence, and Dictate is allowed', async () => {
    // HR B40: silence counts down the screen's estimate, not the relay's balance; Stop goes back to the last
    // figure the relay answered and never refuses Dictate on the estimate alone.
    const { host, hook, timers } = setup(async () => ok('kept', 18), 30);
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(hook.result.current.text).toBe('kept');
    expect(hook.result.current.secondsLeft).toBe(18);
    for (let i = 0; i < 5; i += 1) {
      await act(async () => {
        timers.tick();
        await flush();
      });
    }
    expect(hook.result.current.secondsLeft).toBe(13);
    expect(hook.result.current.state).toBe('recording');
    await act(async () => {
      await hook.result.current.stop();
      await flush();
    });
    expect(hook.result.current.secondsLeft).toBe(18);
    expect(hook.result.current.state).not.toBe('paused');
    expect(host.stop).toHaveBeenCalled();
    await act(async () => {
      await hook.result.current.start();
    });
    expect(host.start).toHaveBeenCalledTimes(2);
    expect(hook.result.current.state).toBe('recording');
  });

  it('starts no recording when no seconds are left', async () => {
    const { hook, host } = setup(async () => ok('x'), 0);
    await act(async () => {
      await hook.result.current.start();
    });
    expect(hook.result.current.state).toBe('paused');
    expect(host.start).not.toHaveBeenCalled();
  });

  it('finishes cleanly when the recorder stops itself (page hidden, time used up)', async () => {
    const { host, hook } = setup(async (audio) => ok(`part${audio.bytes[0]}`, 30));
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
      host.autoStop('hidden');
      await flush();
    });
    expect(hook.result.current.state).toBe('idle');
    expect(hook.result.current.text).toBe('part1');

    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(2));
      await flush();
      host.autoStop('time_up');
      await flush();
    });
    // HR B40: the recorder's clock is a local estimate. The relay's last answer was 30 seconds, so its time is
    // not up and the bar is not paused; only a relay figure of zero pauses the day.
    expect(hook.result.current.state).toBe('idle');
    expect(hook.result.current.secondsLeft).toBe(30);
  });

  it('discards text and sound and stops the recorder', async () => {
    let answer: ((value: DictationPieceResult) => void) | null = null;
    const { host, hook } = setup(
      () =>
        new Promise<DictationPieceResult>((resolve) => {
          answer = resolve;
        }),
    );
    await act(async () => {
      await hook.result.current.start();
    });
    const held = piece(1);
    await act(async () => {
      host.emit(held);
      await flush();
    });
    act(() => {
      hook.result.current.discard();
    });
    expect(hook.result.current.state).toBe('idle');
    expect(hook.result.current.text).toBe('');
    expect(hook.result.current.failedCount).toBe(0);
    expect(host.stop).toHaveBeenCalled();
    expect(Array.from(held.bytes)).toEqual([0, 0, 0, 0]);
    // A late answer after discard changes nothing.
    await act(async () => {
      answer?.(ok('late'));
      await flush();
    });
    expect(hook.result.current.text).toBe('');
  });

  it('finishes and shows a failure when the recorder reports an error while recording', async () => {
    const { host, hook, timers } = setup(async (audio) => ok(`part${audio.bytes[0]}`, 30));
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(hook.result.current.state).toBe('recording');
    await act(async () => {
      host.emitError('failed');
      await flush();
    });
    expect(host.stop).toHaveBeenCalledTimes(1);
    expect(hook.result.current.state).toBe('error');
    expect(hook.result.current.error).toBe('failed');
    expect(hook.result.current.text).toBe('part1');
    expect(timers.hasTimer()).toBe(false);
  });

  it('joins pieces with exactly one space, adds nothing for an empty answer and leaves the words alone', async () => {
    const answers: Record<number, string> = {
      1: '  first  part  ',
      2: '',
      3: '   ',
      4: 'न्यायालय,  नई दिल्ली',
      5: 'second part',
    };
    const { host, hook } = setup(async (audio) => ok(answers[audio.bytes[0] ?? 0] ?? '', 30));
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(hook.result.current.text).toBe('first  part');
    await act(async () => {
      host.emit(piece(2));
      await flush();
    });
    expect(hook.result.current.text).toBe('first  part');
    await act(async () => {
      host.emit(piece(3));
      await flush();
    });
    expect(hook.result.current.text).toBe('first  part');
    await act(async () => {
      host.emit(piece(4));
      host.emit(piece(5));
      await flush();
    });
    expect(hook.result.current.text).toBe('first  part न्यायालय,  नई दिल्ली second part');
    await act(async () => {
      await hook.result.current.stop();
      await flush();
    });
  });

  it('keeps the text already received and continues after it when a new recording starts', async () => {
    const { host, hook } = setup(async (audio) => ok(`part${audio.bytes[0]}`, 30));
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
      await hook.result.current.stop();
      await flush();
    });
    expect(hook.result.current.text).toBe('part1');
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(2));
      await flush();
      await hook.result.current.stop();
      await flush();
    });
    expect(hook.result.current.text).toBe('part1 part2');
    expect(hook.result.current.parts.map((part) => part.text).filter((t) => t !== '')).toEqual(['part1', 'part2']);
  });

  it('cancels the pending microphone request at once when stopped during the prompt', async () => {
    const { host, hook } = setup(async () => ok('x'));
    let resolveStart: () => void = () => undefined;
    host.setStart(
      () =>
        new Promise<void>((resolve) => {
          resolveStart = resolve;
        }),
    );
    let starting: Promise<void> = Promise.resolve();
    act(() => {
      starting = hook.result.current.start();
    });
    expect(hook.result.current.state).toBe('asking');
    await act(async () => {
      await hook.result.current.stop();
      await flush();
    });
    // The recorder is stopped before permission is ever answered.
    expect(host.stop).toHaveBeenCalledTimes(1);
    expect(hook.result.current.state).toBe('idle');
    await act(async () => {
      resolveStart();
      await starting;
      await flush();
    });
    expect(hook.result.current.state).toBe('idle');
  });

  it('tracks failed pieces separately so one can be retried or dropped alone', async () => {
    let failSecond = true;
    const { host, hook } = setup(async (audio) => {
      if (audio.bytes[0] === 2 && failSecond) return { ok: false, error: 'failed' };
      return ok(`part${audio.bytes[0]}`, 30);
    });
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      host.emit(piece(2));
      host.emit(piece(3));
      await flush();
    });
    await act(async () => {
      await hook.result.current.stop();
      await flush();
    });
    expect(hook.result.current.failedCount).toBe(1);
    const failedId = hook.result.current.parts.find((part) => part.state === 'failed')?.id;
    expect(failedId).toBeDefined();
    failSecond = false;
    await act(async () => {
      await hook.result.current.retryFailed(failedId);
      await flush();
    });
    expect(hook.result.current.text).toBe('part1 part2 part3');
    expect(hook.result.current.failedCount).toBe(0);
  });

  it('treats dictation_too_long as a failed piece of its own, not a spent day, and updates seconds left', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: 'too_long', secondsLeft: 9 } as DictationPieceResult)
      .mockResolvedValueOnce(ok('later', 7));
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: { send, sendAll: vi.fn(async () => []) },
      secondsLeftToday: 60,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      host.emit(piece(2));
      await flush();
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(result.current.secondsLeft).toBe(7);
    expect(result.current.text).toBe('later');
    expect(result.current.failedCount).toBe(1);
    expect(result.current.error).toBe('too_long');
    expect(result.current.state).toBe('recording');
    expect(host.stop).not.toHaveBeenCalled();
  });

  it('stops the queue and the microphone on daily_limit and on 403', async () => {
    for (const kind of ['paused', 'not_allowed'] as const) {
      const send = vi
        .fn()
        .mockResolvedValueOnce({ ok: false, error: kind, secondsLeft: kind === 'paused' ? 0 : 30 } as DictationPieceResult);
      const host = makeRecorderHost();
      const timers = makeTimers();
      const deps: UseDictationDeps = {
        createRecorder: host.createRecorder,
        client: { send, sendAll: vi.fn(async () => []) },
        secondsLeftToday: 60,
        timers: timers.timers,
      };
      const { result, unmount } = renderHook(() => useDictation(deps));
      await act(async () => {
        await result.current.start();
      });
      await act(async () => {
        host.emit(piece(1));
        host.emit(piece(2));
        await flush();
      });
      expect(send).toHaveBeenCalledTimes(1);
      expect(host.stop).toHaveBeenCalledTimes(1);
      expect(result.current.secondsLeft).toBe(kind === 'paused' ? 0 : 30);
      expect(result.current.state).toBe(kind === 'paused' ? 'paused' : 'error');
      unmount();
    }
  });

  it('takes a new shared balance while idle and stops at once when it reaches zero while recording', async () => {
    const onSecondsLeft = vi.fn();
    const host = makeRecorderHost();
    const timers = makeTimers();
    const makeDeps = (seconds: number): UseDictationDeps => ({
      createRecorder: host.createRecorder,
      client: { send: vi.fn(async () => ok('part', 50)), sendAll: vi.fn(async () => []) },
      secondsLeftToday: seconds,
      timers: timers.timers,
      onSecondsLeft,
    });
    let seconds = 120;
    const { result, rerender } = renderHook(({ value }) => useDictation(makeDeps(value)), {
      initialProps: { value: seconds },
    });
    expect(result.current.secondsLeft).toBe(120);
    seconds = 90;
    rerender({ value: seconds });
    expect(result.current.secondsLeft).toBe(90);
    await act(async () => {
      await result.current.start();
    });
    seconds = 0;
    rerender({ value: seconds });
    await act(async () => {
      await flush();
    });
    expect(result.current.secondsLeft).toBe(0);
    expect(result.current.state).toBe('paused');
    expect(host.stop).toHaveBeenCalled();
  });

  it('stays paused when a pending start answers after the balance has reached zero', async () => {
    const host = makeRecorderHost();
    const timers = makeTimers();
    const makeDeps = (seconds: number): UseDictationDeps => ({
      createRecorder: host.createRecorder,
      client: { send: vi.fn(async () => ok('part', 50)), sendAll: vi.fn(async () => []) },
      secondsLeftToday: seconds,
      timers: timers.timers,
    });
    let resolveStart: () => void = () => undefined;
    host.setStart(
      () =>
        new Promise<void>((resolve) => {
          resolveStart = resolve;
        }),
    );
    let seconds = 2;
    const { result, rerender } = renderHook(({ value }) => useDictation(makeDeps(value)), {
      initialProps: { value: seconds },
    });
    let starting: Promise<void> = Promise.resolve();
    act(() => {
      starting = result.current.start();
    });
    expect(result.current.state).toBe('asking');
    seconds = 0;
    rerender({ value: seconds });
    await act(async () => {
      await flush();
    });
    expect(result.current.state).toBe('paused');
    expect(result.current.secondsLeft).toBe(0);
    expect(host.stop).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveStart();
      await starting;
      await flush();
    });
    // The day stays paused: a late answer to the microphone prompt does not bring the recorder back.
    expect(result.current.state).toBe('paused');
    expect(result.current.secondsLeft).toBe(0);
  });

  it('reports every authoritative balance from a relay answer', async () => {
    const onSecondsLeft = vi.fn();
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: { send: vi.fn(async () => ok('part', 44)), sendAll: vi.fn(async () => []) },
      secondsLeftToday: 60,
      timers: timers.timers,
      onSecondsLeft,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(onSecondsLeft).toHaveBeenCalledWith(44);
  });

  it('shows an error when recording cannot start', async () => {
    const { host, hook } = setup(async () => ok('x'));
    host.setStart(async () => {
      throw new Error('denied');
    });
    await act(async () => {
      await hook.result.current.start();
    });
    expect(hook.result.current.state).toBe('error');
    expect(hook.result.current.error).toBe('failed');
  });

  it('hands on each late part once after unmount, never the same part twice or the whole joined text', async () => {
    const answers: ((value: DictationPieceResult) => void)[] = [];
    const onText = vi.fn();
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: {
        send: vi.fn(
          () =>
            new Promise<DictationPieceResult>((resolve) => {
              answers.push(resolve);
            }),
        ),
        sendAll: vi.fn(async () => []),
      },
      secondsLeftToday: 60,
      timers: timers.timers,
      onText,
    };
    const { result, unmount } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      host.emit(piece(2));
      await flush();
    });
    unmount();
    await act(async () => {
      answers[0]?.(ok('first late', 50));
      await flush();
    });
    expect(onText).toHaveBeenCalledTimes(1);
    expect(onText).toHaveBeenLastCalledWith('first late');
    await act(async () => {
      answers[1]?.(ok('second late', 45));
      await flush();
    });
    expect(onText).toHaveBeenCalledTimes(2);
    expect(onText).toHaveBeenLastCalledWith('second late');
    expect(onText).not.toHaveBeenCalledWith('first late second late');
  });

  it('does not hand on a part completed before unmount again as late text', async () => {
    let answerSecond: ((value: DictationPieceResult) => void) | null = null;
    const onText = vi.fn();
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: {
        send: vi.fn(async (audio: AudioPiece) => {
          if (audio.bytes[0] === 2) {
            return new Promise<DictationPieceResult>((resolve) => {
              answerSecond = resolve;
            });
          }
          return ok('already shown', 50);
        }),
        sendAll: vi.fn(async () => []),
      },
      secondsLeftToday: 60,
      timers: timers.timers,
      onText,
    };
    const { result, unmount } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(result.current.text).toBe('already shown');
    await act(async () => {
      host.emit(piece(2));
      await flush();
    });
    unmount();
    await act(async () => {
      answerSecond?.(ok('only new', 45));
      await flush();
    });
    expect(onText).toHaveBeenCalledTimes(1);
    expect(onText).toHaveBeenCalledWith('only new');
  });

  it('stops the recorder on unmount and sends its final piece, whose text arrives as a late part', async () => {
    let emitOnStop: (() => void) | null = null;
    let answer: ((value: DictationPieceResult) => void) | null = null;
    const onText = vi.fn();
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: (options) => {
        const inner = host.createRecorder(options);
        return {
          mime: inner.mime,
          start: inner.start,
          stop: vi.fn(async () => {
            emitOnStop = () => options.onPiece(piece(9));
            return undefined;
          }),
        };
      },
      client: {
        send: vi.fn(
          () =>
            new Promise<DictationPieceResult>((resolve) => {
              answer = resolve;
            }),
        ),
        sendAll: vi.fn(async () => []),
      },
      secondsLeftToday: 60,
      timers: timers.timers,
      onText,
    };
    const { result, unmount } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    unmount();
    // The recorder's final piece is emitted after the hook has marked itself unmounted.
    await act(async () => {
      emitOnStop?.();
      await flush();
    });
    expect((deps.client.send as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer?.(ok('final piece words', 40));
      await flush();
    });
    expect(onText).toHaveBeenCalledWith('final piece words');
  });

  it('keeps waiting pieces as failed with their sound on paused and not_configured', async () => {
    for (const kind of ['paused', 'not_configured'] as const) {
      const send = vi.fn(async (): Promise<DictationPieceResult> => ({
        ok: false,
        error: kind,
        ...(kind === 'paused' ? { secondsLeft: 0 } : {}),
      }));
      const host = makeRecorderHost();
      const timers = makeTimers();
      const deps: UseDictationDeps = {
        createRecorder: host.createRecorder,
        client: { send, sendAll: vi.fn(async () => []) },
        secondsLeftToday: 40,
        timers: timers.timers,
      };
      const { result, unmount } = renderHook(() => useDictation(deps));
      await act(async () => {
        await result.current.start();
      });
      const waiting = piece(2);
      const waitingAgain = piece(3);
      await act(async () => {
        host.emit(piece(1));
        host.emit(waiting);
        host.emit(waitingAgain);
        await flush();
      });
      expect(send).toHaveBeenCalledTimes(1);
      expect(result.current.failedCount).toBe(3);
      expect(result.current.parts.filter((part) => part.state === 'failed')).toHaveLength(3);
      expect(result.current.parts.every((part) => part.error === kind)).toBe(true);
      expect(Array.from(waiting.bytes)).toEqual([2, 2, 2, 2]);
      expect(Array.from(waitingAgain.bytes)).toEqual([3, 3, 3, 3]);
      unmount();
    }
  });

  it('marks an unreadable 200 answer as retryable and keeps its error kind', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: 'body_unreadable' } as DictationPieceResult)
      .mockResolvedValueOnce(ok('second go', 20));
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: { send, sendAll: vi.fn(async () => []) },
      secondsLeftToday: 60,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(result.current.failedCount).toBe(1);
    expect(result.current.error).toBe('body_unreadable');
    await act(async () => {
      await result.current.stop();
      await result.current.retryFailed();
      await flush();
    });
    expect(result.current.text).toBe('second go');
    expect(result.current.failedCount).toBe(0);
  });

  it('keeps the same piece id when a retry follows a 200 whose body broke (PR 48 a)', async () => {
    const broken = () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => {
        throw new Error('stream broke');
      },
    });
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(broken())
      .mockResolvedValueOnce(broken())
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () => JSON.stringify({ text: 'recovered', secondsLeftToday: 40 }),
      });
    const host = makeRecorderHost();
    const timers = makeTimers();
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client,
      secondsLeftToday: 60,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(result.current.error).toBe('body_unreadable');
    await act(async () => {
      await result.current.stop();
      await result.current.retryFailed();
      await flush();
    });
    expect(result.current.text).toBe('recovered');
    const ids = fetchImpl.mock.calls.map((call) => {
      const init = (call as unknown as [string, RequestInit])[1];
      return (JSON.parse(init.body as string) as { pieceId: string }).pieceId;
    });
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(1);
  });

  it('sends a part the speech service failed on as a new piece on Retry so the words are not lost', async () => {
    // Decision (dictation retry): upstream_error means the relay settled the piece with no text at all, so
    // Retry is an advertised new charge and must not be refused as already charged. A new pieceId is sent.
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        statusText: 'refused',
        text: async () => JSON.stringify({ error: { code: 'upstream_error', message: 'invented' } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () => JSON.stringify({ text: 'heard again', secondsLeftToday: 40 }),
      });
    const host = makeRecorderHost();
    const timers = makeTimers();
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client,
      secondsLeftToday: 60,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(result.current.failedCount).toBe(1);
    expect(result.current.error).toBe('service_failed');
    expect(result.current.parts[0]?.error).toBe('service_failed');
    await act(async () => {
      await result.current.stop();
      await result.current.retryFailed();
      await flush();
    });
    expect(result.current.text).toBe('heard again');
    expect(result.current.failedCount).toBe(0);
    const ids = fetchImpl.mock.calls.map((call) => {
      const init = (call as unknown as [string, RequestInit])[1];
      return (JSON.parse(init.body as string) as { pieceId: string }).pieceId;
    });
    expect(ids).toHaveLength(2);
    expect(ids[1]).not.toBe(ids[0]);
  });

  it('never retries or re-sends a part the relay answers as already charged', async () => {
    // Decision: dictation_piece_charged is final; Retry neither offers nor sends the part, with the same id or
    // a new one, so transcribed words are never charged twice.
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 409,
      statusText: 'refused',
      text: async () => JSON.stringify({ error: { code: 'dictation_piece_charged', message: 'charged' } }),
    }));
    const host = makeRecorderHost();
    const timers = makeTimers();
    const client = createDictationClient({
      baseUrl: 'https://relay.example',
      getIdToken: () => 't',
      language: 'en',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client,
      secondsLeftToday: 60,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(result.current.error).toBe('piece_charged');
    await act(async () => {
      await result.current.stop();
      await result.current.retryFailed();
      await flush();
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result.current.failedCount).toBe(1);
    expect(result.current.error).toBe('piece_charged');
  });

  it('does not retry a part the relay refused as too long', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: 'part_too_long' } as DictationPieceResult)
      .mockResolvedValueOnce(ok('never', 20));
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: { send, sendAll: vi.fn(async () => []) },
      secondsLeftToday: 60,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    await act(async () => {
      await result.current.stop();
      await result.current.retryFailed();
      await flush();
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.failedCount).toBe(1);
    expect(result.current.error).toBe('part_too_long');
  });

  it('keeps the piece being recorded as a failed part with its sound when an earlier piece answers signed_out', async () => {
    let answer: (text: string) => DictationPieceResult = () => ({ ok: false, error: 'signed_out' });
    const send = vi.fn(async (audio: AudioPiece) => answer(`part${audio.bytes[0]}`));
    const host = makeRecorderHost();
    const timers = makeTimers();
    const finalPiece = piece(2);
    const deps: UseDictationDeps = {
      createRecorder: (options) => {
        const inner = host.createRecorder(options);
        return {
          mime: inner.mime,
          start: inner.start,
          // The recorder stopped by the refusal still hands over the piece being recorded.
          stop: vi.fn(async () => {
            options.onPiece(finalPiece);
          }),
        };
      },
      client: { send, sendAll: vi.fn(async () => []) },
      secondsLeftToday: 40,
      timers: timers.timers,
    };
    const { result, unmount } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    expect(result.current.state).toBe('error');
    expect(result.current.error).toBe('signed_out');
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.failedCount).toBe(2);
    expect(result.current.parts.filter((part) => part.state === 'failed')).toHaveLength(2);
    expect(result.current.parts.every((part) => part.error === 'signed_out')).toBe(true);
    expect(Array.from(finalPiece.bytes)).toEqual([2, 2, 2, 2]);
    // Both parts can be tried again once the advocate is signed in.
    answer = (text) => ok(text, 30);
    await act(async () => {
      await result.current.retryFailed();
      await flush();
    });
    expect(send).toHaveBeenCalledTimes(3);
    expect(result.current.text).toBe('part1 part2');
    expect(result.current.failedCount).toBe(0);
    unmount();
  });

  it('keeps the recorder\'s last piece and hands on its text when the tab leaves after Stop', async () => {
    let oldOnPiece: ((audio: AudioPiece) => void) | null = null;
    let releaseStop: (() => void) | null = null;
    let answer: ((value: DictationPieceResult) => void) | null = null;
    const onText = vi.fn();
    const host = makeRecorderHost();
    const timers = makeTimers();
    const finalPiece = piece(7);
    const deps: UseDictationDeps = {
      createRecorder: (options) => {
        const inner = host.createRecorder(options);
        return {
          mime: inner.mime,
          start: inner.start,
          stop: vi.fn(
            () =>
              new Promise<void>((resolve) => {
                oldOnPiece = options.onPiece;
                releaseStop = resolve;
              }),
          ),
        };
      },
      client: {
        send: vi.fn(
          () =>
            new Promise<DictationPieceResult>((resolve) => {
              answer = resolve;
            }),
        ),
        sendAll: vi.fn(async () => []),
      },
      secondsLeftToday: 60,
      timers: timers.timers,
      onText,
    };
    const { result, unmount } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    let stopping: Promise<void> = Promise.resolve();
    act(() => {
      stopping = result.current.stop();
    });
    expect(result.current.state).toBe('finishing');
    unmount();
    // The recorder hands over its final piece after the hook has already unmounted.
    await act(async () => {
      oldOnPiece?.(finalPiece);
      releaseStop?.();
      await flush();
    });
    expect(deps.client.send).toHaveBeenCalledTimes(1);
    expect(Array.from(finalPiece.bytes)).toEqual([7, 7, 7, 7]);
    await act(async () => {
      answer?.(ok('last words', 40));
      await flush();
    });
    expect(onText).toHaveBeenCalledWith('last words');
    expect(Array.from(finalPiece.bytes)).toEqual([0, 0, 0, 0]);
    await act(async () => {
      await stopping;
      await flush();
    });
  });

  it('keeps pieces still waiting as failed with their sound when a successful reply uses up the day', async () => {
    const send = vi.fn(async () => ok('first', 0));
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: { send, sendAll: vi.fn(async () => []) },
      secondsLeftToday: 10,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    const waitingOne = piece(2);
    const waitingTwo = piece(3);
    await act(async () => {
      host.emit(piece(1));
      host.emit(waitingOne);
      host.emit(waitingTwo);
      await flush();
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('paused');
    expect(result.current.secondsLeft).toBe(0);
    expect(result.current.text).toBe('first');
    expect(result.current.failedCount).toBe(2);
    expect(result.current.parts.filter((part) => part.state === 'failed')).toHaveLength(2);
    expect(result.current.parts.filter((part) => part.state === 'failed').every((part) => part.error === 'paused')).toBe(
      true,
    );
    expect(Array.from(waitingOne.bytes)).toEqual([2, 2, 2, 2]);
    expect(Array.from(waitingTwo.bytes)).toEqual([3, 3, 3, 3]);
  });

  it('records a stopped recording\'s last piece as failed once when a new recording starts before it arrives', async () => {
    let oldOnPiece: ((audio: AudioPiece) => void) | null = null;
    let releaseStop: (() => void) | null = null;
    const send = vi.fn(async (audio: AudioPiece): Promise<DictationPieceResult> => {
      if (audio.bytes[0] === 5) return ok('fresh', 30);
      return { ok: false, error: 'signed_out' };
    });
    const host = makeRecorderHost();
    const timers = makeTimers();
    const finalPiece = piece(4);
    let stopCalls = 0;
    const deps: UseDictationDeps = {
      createRecorder: (options) => {
        const inner = host.createRecorder(options);
        return {
          mime: inner.mime,
          start: inner.start,
          stop: vi.fn(() => {
            stopCalls += 1;
            if (stopCalls > 1) return Promise.resolve();
            return new Promise<void>((resolve) => {
              oldOnPiece = options.onPiece;
              releaseStop = resolve;
            });
          }),
        };
      },
      client: { send, sendAll: vi.fn(async () => []) },
      secondsLeftToday: 40,
      timers: timers.timers,
    };
    const { result, unmount } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      host.emit(piece(2));
      await flush();
    });
    expect(result.current.state).toBe('error');
    expect(result.current.failedCount).toBe(2);
    // A new recording starts before the stopped recorder's stop() has settled and handed over its final piece.
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.state).toBe('recording');
    await act(async () => {
      oldOnPiece?.(finalPiece);
      await flush();
    });
    expect(result.current.failedCount).toBe(3);
    expect(result.current.parts.filter((part) => part.state === 'failed')).toHaveLength(3);
    expect(result.current.parts.every((part) => part.error === 'signed_out')).toBe(true);
    expect(Array.from(finalPiece.bytes)).toEqual([4, 4, 4, 4]);
    // Once that stop() has settled, a further report on the stopped generation is dropped, never recorded twice.
    await act(async () => {
      releaseStop?.();
      await flush();
    });
    await act(async () => {
      oldOnPiece?.(finalPiece);
      await flush();
    });
    expect(result.current.failedCount).toBe(3);
    expect(result.current.parts.filter((part) => part.state === 'failed')).toHaveLength(3);
    // The new recording goes on normally.
    await act(async () => {
      host.emit(piece(5));
      await flush();
      await result.current.stop();
      await flush();
    });
    expect(result.current.text).toBe('fresh');
    unmount();
  });

  // DS M2: the level is only tracked when the caller asks for it; the live per-box path leaves it off.
  it('does not track the sound level and does not re-render on level polls unless trackLevel is true', async () => {
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: { send: vi.fn(async () => ok('x', 30)), sendAll: vi.fn(async () => []) },
      secondsLeftToday: 30,
      timers: timers.timers,
    };
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useDictation(deps);
    });
    await act(async () => {
      await result.current.start();
    });
    const options = host.options();
    expect(options?.onLevel).toBeDefined();
    const before = renders;
    await act(async () => {
      options?.onLevel?.(0.4);
      options?.onLevel?.(0.9);
    });
    expect(result.current.level).toBe(0);
    expect(renders).toBe(before);
  });

  it('reports the sound level from the recorder while recording and 0 otherwise when trackLevel is true', async () => {
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: { send: vi.fn(async () => ok('x', 30)), sendAll: vi.fn(async () => []) },
      secondsLeftToday: 30,
      timers: timers.timers,
      trackLevel: true,
    };
    const { result } = renderHook(() => useDictation(deps));
    expect(result.current.level).toBe(0);
    await act(async () => {
      await result.current.start();
    });
    const options = host.options();
    expect(options?.onLevel).toBeDefined();
    await act(async () => {
      options?.onLevel?.(0.4);
    });
    expect(result.current.level).toBe(0.4);
    await act(async () => {
      options?.onLevel?.(3);
    });
    expect(result.current.level).toBe(1);
    await act(async () => {
      options?.onLevel?.(-2);
    });
    expect(result.current.level).toBe(0);
    await act(async () => {
      options?.onLevel?.(0.6);
    });
    expect(result.current.level).toBe(0.6);
    await act(async () => {
      await result.current.stop();
      await flush();
    });
    expect(result.current.level).toBe(0);
    // A late poll from a recorder that has stopped does not light the bars again.
    await act(async () => {
      options?.onLevel?.(0.7);
    });
    expect(result.current.level).toBe(0);
  });

  it('gives each part its span in the recording, counted from the start of that recording', async () => {
    const { host, hook } = setup(async (audio) => ok(`part${audio.bytes[0]}`, 30));
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(1, 6_000));
      host.emit(piece(2, 5_000));
      host.emit(piece(3, 8_000));
      await flush();
    });
    expect(hook.result.current.parts.map((part) => [part.startMs, part.endMs])).toEqual([
      [0, 6_000],
      [6_000, 11_000],
      [11_000, 19_000],
    ]);
    await act(async () => {
      await hook.result.current.stop();
      await flush();
    });
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(4, 6_000));
      await flush();
      await hook.result.current.stop();
      await flush();
    });
    expect(hook.result.current.parts.map((part) => [part.startMs, part.endMs])).toEqual([
      [0, 6_000],
      [6_000, 11_000],
      [11_000, 19_000],
      [0, 6_000],
    ]);
  });

  it('never folds a tail into a waiting piece: 400 ms is dropped, 500 ms is sent as its own file', async () => {
    let releaseFirst: ((value: DictationPieceResult) => void) | null = null;
    const sent: AudioPiece[] = [];
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: {
        send: vi.fn((audio: AudioPiece) => {
          sent.push({ bytes: audio.bytes.slice(), mime: audio.mime, durationMs: audio.durationMs });
          if (sent.length === 1) {
            return new Promise<DictationPieceResult>((resolve) => {
              releaseFirst = resolve;
            });
          }
          return Promise.resolve(ok(`part${audio.bytes[0]}`, 30));
        }),
        sendAll: vi.fn(async () => []),
      },
      secondsLeftToday: 120,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1, 6_000));
      await flush();
    });
    // The first piece is in flight; the queued piece has not been sent yet when the short tail arrives.
    const queued = piece(2, 6_000);
    const tooShort = piece(3, 400);
    await act(async () => {
      host.emit(queued);
      host.emit(tooShort);
      await flush();
    });
    expect(sent).toHaveLength(1);
    // Restored rule: the 400 ms tail is dropped on its own, never joined byte to byte onto the queued piece.
    expect(Array.from(tooShort.bytes)).toEqual([0, 0, 0, 0]);
    expect(Array.from(queued.bytes)).toEqual([2, 2, 2, 2]);
    const tail = piece(4, 500);
    await act(async () => {
      host.emit(tail);
      await flush();
    });
    expect(sent).toHaveLength(1);
    await act(async () => {
      releaseFirst?.(ok('first', 30));
      await flush();
    });
    expect(sent).toHaveLength(3);
    expect(sent[1]!.durationMs).toBe(6_000);
    expect(Array.from(sent[1]!.bytes)).toEqual([2, 2, 2, 2]);
    expect(sent[2]!.durationMs).toBe(500);
    expect(Array.from(sent[2]!.bytes)).toEqual([4, 4, 4, 4]);
    await act(async () => {
      await result.current.stop();
      await flush();
    });
    expect(result.current.text).toBe('first part2 part4');
    // DS L1: the dropped 400 ms tail still advances the timeline, so the 500 ms tail follows it.
    expect(result.current.parts.map((part) => [part.startMs, part.endMs])).toEqual([
      [0, 6_000],
      [6_000, 12_000],
      [12_400, 12_900],
    ]);
  });

  it('drops a tail under 500 ms and sends a tail from 500 ms as its own piece when the piece before has gone', async () => {
    const sent: AudioPiece[] = [];
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: {
        send: vi.fn(async (audio: AudioPiece) => {
          sent.push(audio);
          return ok(`part${audio.bytes[0]}`, 30);
        }),
        sendAll: vi.fn(async () => []),
      },
      secondsLeftToday: 120,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1, 6_000));
      await flush();
    });
    expect(sent).toHaveLength(1);
    const tooShort = piece(2, 499);
    await act(async () => {
      host.emit(tooShort);
      await flush();
    });
    expect(sent).toHaveLength(1);
    expect(Array.from(tooShort.bytes)).toEqual([0, 0, 0, 0]);
    const relayMin = piece(3, 500);
    await act(async () => {
      host.emit(relayMin);
      await flush();
    });
    expect(sent).toHaveLength(2);
    expect(sent[1]!.durationMs).toBe(500);
    const almostOneSecond = piece(4, 999);
    await act(async () => {
      host.emit(almostOneSecond);
      await flush();
    });
    expect(sent).toHaveLength(3);
    expect(sent[2]!.durationMs).toBe(999);
    await act(async () => {
      await result.current.stop();
      await flush();
    });
    // DS L1: the dropped 499 ms tail still advances the timeline, so the parts after it start at 6_499.
    expect(result.current.parts.map((part) => [part.startMs, part.endMs])).toEqual([
      [0, 6_000],
      [6_499, 6_999],
      [6_999, 7_998],
    ]);
  });

  // DS L1: with resetTimeline false the gap timings continue across recordings of one review session;
  // a dropped piece still advances the timeline.
  it('continues the gap timings across recordings when resetTimeline is false', async () => {
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: { send: vi.fn(async (audio: AudioPiece) => ok(`part${audio.bytes[0]}`, 30)), sendAll: vi.fn(async () => []) },
      secondsLeftToday: 120,
      timers: timers.timers,
      resetTimeline: false,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1, 6_000));
      host.emit(piece(2, 400));
      host.emit(piece(3, 500));
      await flush();
    });
    await act(async () => {
      await result.current.stop();
      await flush();
    });
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(4, 5_000));
      await flush();
      await result.current.stop();
      await flush();
    });
    expect(result.current.parts.map((part) => [part.startMs, part.endMs])).toEqual([
      [0, 6_000],
      [6_400, 6_900],
      [6_900, 11_900],
    ]);
  });

  it('refuses retry and drop while recording and says why through the error', async () => {
    const send = vi.fn(async (): Promise<DictationPieceResult> => ({ ok: false, error: 'failed' }));
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: { send, sendAll: vi.fn(async () => []) },
      secondsLeftToday: 60,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      host.emit(piece(1, 6_000));
      await flush();
    });
    expect(result.current.state).toBe('recording');
    expect(result.current.failedCount).toBe(1);
    const failedId = result.current.parts.find((part) => part.state === 'failed')?.id;
    await act(async () => {
      await result.current.retryFailed(failedId);
      await flush();
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBe('still_recording');
    await act(async () => {
      result.current.dropFailed(failedId);
      await flush();
    });
    expect(result.current.failedCount).toBe(1);
    expect(result.current.error).toBe('still_recording');
  });

  // SL-opus NEW MEDIUM 2: the recorder can report two pieces on the stopped generation (a rotated session whose
  // read stalled and the active session). Every one of them is kept as a failed part, in spoken order.
  const refusalPiecesCase = async (report: (host: RecorderHost) => void) => {
    const send = vi.fn(async (): Promise<DictationPieceResult> => ({ ok: false, error: 'paused', secondsLeft: 0 }));
    const host = makeRecorderHost();
    const timers = makeTimers();
    const deps: UseDictationDeps = {
      createRecorder: host.createRecorder,
      client: { send, sendAll: vi.fn(async () => []) },
      secondsLeftToday: 10,
      timers: timers.timers,
    };
    const { result } = renderHook(() => useDictation(deps));
    await act(async () => {
      await result.current.start();
    });
    host.stop.mockImplementation(async () => {
      report(host);
      return undefined;
    });
    await act(async () => {
      host.emit(piece(1, 5_000));
      await flush();
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('paused');
    const gaps = result.current.parts.filter((part) => part.state === 'failed');
    expect(gaps.length).toBe(result.current.failedCount);
    expect(gaps.every((part) => part.error === 'paused')).toBe(true);
    return { gaps, result };
  };

  it('keeps an unreadable then a readable piece reported after a refusal stops the queue as failed parts', async () => {
    const readable = piece(2, 3_000);
    const { gaps } = await refusalPiecesCase((host) => {
      host.emitPieceFailed(2_000);
      host.emit(readable);
    });
    expect(gaps.map((part) => [part.startMs, part.endMs])).toEqual([
      [0, 5_000],
      [5_000, 7_000],
      [7_000, 10_000],
    ]);
    expect(Array.from(readable.bytes)).toEqual([2, 2, 2, 2]);
  });

  it('keeps two readable pieces reported after a refusal stops the queue as failed parts in order', async () => {
    const first = piece(2, 3_000);
    const second = piece(3, 2_000);
    const { gaps } = await refusalPiecesCase((host) => {
      host.emit(first);
      host.emit(second);
    });
    expect(gaps.map((part) => [part.startMs, part.endMs])).toEqual([
      [0, 5_000],
      [5_000, 8_000],
      [8_000, 10_000],
    ]);
    expect(Array.from(first.bytes)).toEqual([2, 2, 2, 2]);
    expect(Array.from(second.bytes)).toEqual([3, 3, 3, 3]);
  });

  it('keeps a readable then an unreadable piece reported after a refusal stops the queue as failed parts', async () => {
    const readable = piece(2, 3_000);
    const { gaps } = await refusalPiecesCase((host) => {
      host.emit(readable);
      host.emitPieceFailed(2_000);
    });
    expect(gaps.map((part) => [part.startMs, part.endMs])).toEqual([
      [0, 5_000],
      [5_000, 8_000],
      [8_000, 10_000],
    ]);
    expect(Array.from(readable.bytes)).toEqual([2, 2, 2, 2]);
  });

  it('keeps two unreadable pieces reported after a refusal stops the queue as failed parts', async () => {
    const { gaps } = await refusalPiecesCase((host) => {
      host.emitPieceFailed(2_000);
      host.emitPieceFailed(3_000);
    });
    expect(gaps.map((part) => [part.startMs, part.endMs])).toEqual([
      [0, 5_000],
      [5_000, 7_000],
      [7_000, 10_000],
    ]);
  });

  it('wipes a late piece\'s bytes on the generation mismatch after discard or halt', async () => {
    for (const act_ of ['discard', 'halt'] as const) {
      const { host, hook } = setup(async () => ok('never', 30));
      await act(async () => {
        await hook.result.current.start();
      });
      act(() => {
        if (act_ === 'discard') hook.result.current.discard();
        else hook.result.current.halt();
      });
      const stale = piece(7);
      await act(async () => {
        host.emit(stale);
        await flush();
      });
      expect(Array.from(stale.bytes), act_).toEqual([0, 0, 0, 0]);
      expect(hook.result.current.text).toBe('');
      hook.unmount();
    }
  });

  it('wipes a piece handed to an unmounted hook that is no longer closing', async () => {
    const { host, hook } = setup(async () => ok('never', 30));
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      await hook.result.current.stop();
      await flush();
    });
    hook.unmount();
    const late = piece(8);
    await act(async () => {
      host.emit(late);
      await flush();
    });
    expect(Array.from(late.bytes)).toEqual([0, 0, 0, 0]);
  });

  it('drops an unreadable or readable final piece reported after the advocate discarded or the queue was halted', async () => {
    for (const act_ of ['discard', 'halt'] as const) {
      const send = vi.fn(async (): Promise<DictationPieceResult> => ({ ok: false, error: 'signed_out' }));
      const host = makeRecorderHost();
      const timers = makeTimers();
      const deps: UseDictationDeps = {
        createRecorder: host.createRecorder,
        client: { send, sendAll: vi.fn(async () => []) },
        secondsLeftToday: 30,
        timers: timers.timers,
      };
      const { result, unmount } = renderHook(() => useDictation(deps));
      await act(async () => {
        await result.current.start();
      });
      host.stop.mockImplementation(async () => undefined);
      await act(async () => {
        host.emit(piece(1, 5_000));
        await flush();
      });
      expect(result.current.failedCount).toBe(1);
      act(() => {
        if (act_ === 'discard') result.current.discard();
        else result.current.halt();
      });
      await act(async () => {
        host.emitPieceFailed(2_000);
        host.emit(piece(2, 3_000));
        await flush();
      });
      expect(result.current.failedCount).toBe(act_ === 'discard' ? 0 : 1);
      expect(result.current.parts).toHaveLength(act_ === 'discard' ? 0 : 1);
      unmount();
    }
  });

  it('keeps an unreadable final piece on Stop as a visible failed part that can be retried or dropped', async () => {
    const { host, hook } = setup(async (audio) => ok(`part${audio.bytes[0]}`, 30));
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      host.emit(piece(1));
      await flush();
    });
    // The recorder reports the final piece could not be read while the hook is finishing an explicit Stop.
    host.stop.mockImplementation(async () => {
      host.emitPieceFailed(2_000);
      return undefined;
    });
    let stopping: Promise<void> = Promise.resolve();
    act(() => {
      stopping = hook.result.current.stop();
    });
    expect(hook.result.current.state).toBe('finishing');
    await act(async () => {
      await stopping;
      await flush();
    });
    expect(hook.result.current.state).toBe('error');
    expect(hook.result.current.error).toBe('failed');
    expect(hook.result.current.failedCount).toBe(1);
    expect(hook.result.current.text).toBe('part1');
    const gap = hook.result.current.parts.find((part) => part.state === 'failed');
    expect(gap).toMatchObject({ startMs: 5_000, endMs: 7_000, error: 'failed' });
    // Trying a part with no sound keeps it failed and sends nothing; leaving it out settles the bar.
    await act(async () => {
      await hook.result.current.retryFailed(gap?.id);
      await flush();
    });
    expect(hook.result.current.state).toBe('error');
    expect(hook.result.current.failedCount).toBe(1);
    expect(hook.result.current.parts.find((part) => part.id === gap?.id)?.state).toBe('failed');
    act(() => {
      hook.result.current.dropFailed(gap?.id);
    });
    expect(hook.result.current.failedCount).toBe(0);
    expect(hook.result.current.state).toBe('idle');
    expect(hook.result.current.text).toBe('part1');
  });

  it('surfaces a stalled final read on an explicit Stop as a failed part the advocate can drop (real recorder)', async () => {
    vi.useFakeTimers();
    try {
      class StallingRecorder {
        static isTypeSupported(): boolean {
          return true;
        }
        ondataavailable: ((event: { data: { arrayBuffer(): Promise<ArrayBuffer> } }) => void) | null = null;
        onstop: (() => void) | null = null;
        onerror: ((event: unknown) => void) | null = null;
        start(): void {
          // Recording starts; nothing is delivered until stop().
        }
        stop(): void {
          // Delivered audio whose read never settles, and a stop event that does fire.
          this.ondataavailable?.({ data: { arrayBuffer: () => new Promise<ArrayBuffer>(() => undefined) } });
          this.onstop?.();
        }
      }
      const track = { stop: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() };
      const stream = { getTracks: () => [track] };
      class FakeAudio {
        readonly state = 'running';
        readonly sampleRate = 48_000;
        createMediaStreamSource() {
          return { connect: () => undefined };
        }
        createAnalyser() {
          return {
            fftSize: 1024,
            getByteTimeDomainData(data: Uint8Array) {
              for (let i = 0; i < data.length; i += 1) data[i] = i % 2 === 0 ? 255 : 0;
            },
          };
        }
        close = async (): Promise<void> => undefined;
      }
      const recorderDeps = {
        mediaDevices: { getUserMedia: vi.fn(async () => stream) },
        MediaRecorder: StallingRecorder as unknown as MediaRecorderConstructor,
        AudioContext: FakeAudio as unknown as new () => AudioContextLike,
        timers: {
          setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
          clearTimeout: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
        },
        now: () => Date.now(),
      };
      const sent = vi.fn(async () => ok('x', 30));
      const deps: UseDictationDeps = {
        createRecorder: (options) => createRecorder(recorderDeps, options),
        client: { send: sent, sendAll: vi.fn(async () => []) },
        secondsLeftToday: 60,
        timers: {
          setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
          clearInterval: (handle: unknown) => clearInterval(handle as ReturnType<typeof setInterval>),
        },
      };
      const { result } = renderHook(() => useDictation(deps));
      await act(async () => {
        await result.current.start();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_000);
      });
      expect(result.current.state).toBe('recording');
      let stopping: Promise<void> = Promise.resolve();
      act(() => {
        stopping = result.current.stop();
      });
      expect(result.current.state).toBe('finishing');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_999);
        await flush();
      });
      expect(result.current.state).toBe('finishing');
      expect(result.current.failedCount).toBe(0);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
        await stopping;
        await flush();
      });
      expect(result.current.state).toBe('error');
      expect(result.current.error).toBe('failed');
      expect(result.current.failedCount).toBe(1);
      const gap = result.current.parts.find((part) => part.state === 'failed');
      expect(gap).toMatchObject({ startMs: 0, endMs: 2_000, error: 'failed' });
      expect(sent).not.toHaveBeenCalled();
      act(() => {
        result.current.dropFailed(gap?.id);
      });
      expect(result.current.failedCount).toBe(0);
      expect(result.current.state).toBe('idle');
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves recording for the error state when the browser refuses the next piece and keeps the words taken (real recorder)', async () => {
    // HR B41: the second MediaRecorder refuses to start. The hook must not stay in "listening" with the
    // microphone off: it reports the recorder's error and keeps the piece already recorded.
    vi.useFakeTimers();
    try {
      let made = 0;
      class RefusingSecondRecorder {
        readonly id: number;
        ondataavailable: ((event: { data: { arrayBuffer(): Promise<ArrayBuffer> } }) => void) | null = null;
        onstop: (() => void) | null = null;
        onerror: ((event: unknown) => void) | null = null;
        constructor() {
          made += 1;
          this.id = made;
        }
        static isTypeSupported(): boolean {
          return true;
        }
        start(): void {
          if (this.id > 1) throw new Error('InvalidStateError');
        }
        stop(): void {
          const file = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, this.id]);
          this.ondataavailable?.({ data: { arrayBuffer: async () => file.buffer.slice(0) as ArrayBuffer } });
          this.onstop?.();
        }
      }
      const track = { stop: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() };
      const stream = { getTracks: () => [track] };
      class FakeAudio {
        readonly state = 'running';
        readonly sampleRate = 48_000;
        createMediaStreamSource() {
          return { connect: () => undefined };
        }
        createAnalyser() {
          return {
            fftSize: 1024,
            getByteTimeDomainData(data: Uint8Array) {
              for (let i = 0; i < data.length; i += 1) data[i] = i % 2 === 0 ? 255 : 0;
            },
          };
        }
        close = async (): Promise<void> => undefined;
      }
      const recorderDeps = {
        mediaDevices: { getUserMedia: vi.fn(async () => stream) },
        MediaRecorder: RefusingSecondRecorder as unknown as MediaRecorderConstructor,
        AudioContext: FakeAudio as unknown as new () => AudioContextLike,
        timers: {
          setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
          clearTimeout: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
        },
        now: () => Date.now(),
      };
      const sent = vi.fn(async () => ok('kept', 30));
      const deps: UseDictationDeps = {
        createRecorder: (options) => createRecorder(recorderDeps, options),
        client: { send: sent, sendAll: vi.fn(async () => []) },
        secondsLeftToday: 60,
        timers: {
          setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
          clearInterval: (handle: unknown) => clearInterval(handle as ReturnType<typeof setInterval>),
        },
      };
      const { result } = renderHook(() => useDictation(deps));
      await act(async () => {
        await result.current.start();
      });
      expect(result.current.state).toBe('recording');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(12_000);
        await flush();
      });
      expect(made).toBe(2);
      expect(result.current.state).toBe('error');
      expect(result.current.error).toBe('failed');
      expect(result.current.text).toBe('kept');
      expect(sent).toHaveBeenCalledTimes(1);
      expect(track.stop).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
