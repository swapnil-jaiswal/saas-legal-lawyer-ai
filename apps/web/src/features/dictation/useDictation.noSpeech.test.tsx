// A recording that heard nothing is reported, never dropped without a word (Firefox for Android: Dictate, 8-11 s of
// speech, Stop, and nothing at all happened). Fake recorder, fake client and a fake clock; invented words only.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DictationClient, DictationPieceResult } from './dictationClient';
import type { AudioPiece, DictationRecorder, RecorderOptions } from './recorder';
import { useDictation, type UseDictationDeps } from './useDictation';

const piece = (marker: number, durationMs = 4_000): AudioPiece => ({
  bytes: new Uint8Array([marker, marker, marker, marker]),
  mime: 'audio/webm;codecs=opus',
  durationMs,
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve();
};

const ok = (text: string): DictationPieceResult => ({ ok: true, text, secondsLeftToday: 100 });

const setup = (send: (audio: AudioPiece) => Promise<DictationPieceResult>) => {
  let options: RecorderOptions | null = null;
  const recorder: DictationRecorder = {
    mime: 'audio/webm;codecs=opus',
    start: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
  };
  const clock = { at: 1_000_000 };
  const client: DictationClient = {
    send: vi.fn(async (audio: AudioPiece) => send(audio)),
    sendAll: vi.fn(async () => []),
  };
  // Defined once, outside renderHook: a new deps object on every render would make the hook run again.
  const deps: UseDictationDeps = {
    createRecorder: (given) => {
      options = given;
      return recorder;
    },
    client,
    secondsLeftToday: 120,
    timers: { setInterval: vi.fn(() => 1), clearInterval: vi.fn() },
    now: () => clock.at,
  };
  const hook = renderHook(() => useDictation(deps));
  const emit = (audio: AudioPiece): void => options?.onPiece(audio);
  const emitFailed = (durationMs: number): void => options?.onPieceFailed?.(durationMs);
  const record = async (ms: number, during?: () => void): Promise<void> => {
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      clock.at += ms;
      during?.();
      await flush();
      await hook.result.current.stop();
      await flush();
    });
  };
  return { hook, record, emit, emitFailed, clock, recorder };
};

describe('useDictation: a recording that heard nothing', () => {
  it('reports noSpeech when the recorder handed over no piece at all in 9 seconds', async () => {
    const { hook, record } = setup(async () => ok('never sent'));
    expect(hook.result.current.noSpeech).toBe(false);
    await record(9_000);
    expect(hook.result.current.state).toBe('idle');
    expect(hook.result.current.text).toBe('');
    expect(hook.result.current.noSpeech).toBe(true);
  });

  it('reports noSpeech when every piece came back with empty text or only spaces', async () => {
    const answers = ['', '   '];
    const { hook, record, emit } = setup(async (audio) => ok(answers[(audio.bytes[0] ?? 1) - 1] ?? ''));
    await record(8_000, () => {
      emit(piece(1));
      emit(piece(2));
    });
    expect(hook.result.current.parts.map((part) => part.state)).toEqual(['done', 'done']);
    expect(hook.result.current.noSpeech).toBe(true);
  });

  it('says nothing when one piece came back with text', async () => {
    const answers = ['', 'the notice was served'];
    const { hook, record, emit } = setup(async (audio) => ok(answers[(audio.bytes[0] ?? 1) - 1] ?? ''));
    await record(8_000, () => {
      emit(piece(1));
      emit(piece(2));
    });
    expect(hook.result.current.text).toBe('the notice was served');
    expect(hook.result.current.noSpeech).toBe(false);
  });

  it('says nothing when a part failed (the failed part speaks for itself)', async () => {
    const { hook, record, emit } = setup(async () => ({ ok: false, error: 'offline' }));
    await record(8_000, () => {
      emit(piece(1));
    });
    expect(hook.result.current.failedCount).toBe(1);
    expect(hook.result.current.noSpeech).toBe(false);
  });

  it('says nothing when an unreadable piece became a failed part', async () => {
    const { hook, record, emitFailed } = setup(async () => ok(''));
    await record(8_000, () => {
      emitFailed(4_000);
    });
    expect(hook.result.current.failedCount).toBe(1);
    expect(hook.result.current.noSpeech).toBe(false);
  });

  it('says nothing for a recording shorter than DICTATION_MIN_MS', async () => {
    const { hook, record } = setup(async () => ok(''));
    await record(300);
    expect(hook.result.current.noSpeech).toBe(false);
  });

  it('clears noSpeech on the next start and on new text', async () => {
    const answers = ['', 'the hearing is fixed'];
    const { hook, record, emit } = setup(async (audio) => ok(answers[(audio.bytes[0] ?? 1) - 1] ?? ''));
    await record(9_000);
    expect(hook.result.current.noSpeech).toBe(true);
    await act(async () => {
      await hook.result.current.start();
    });
    expect(hook.result.current.state).toBe('recording');
    expect(hook.result.current.noSpeech).toBe(false);
    await act(async () => {
      emit(piece(1));
      await flush();
      await hook.result.current.stop();
      await flush();
    });
    // Empty text again on a new recording: reported again.
    expect(hook.result.current.noSpeech).toBe(true);
    await record(5_000, () => {
      emit(piece(2));
    });
    expect(hook.result.current.text).toBe('the hearing is fixed');
    expect(hook.result.current.noSpeech).toBe(false);
  });

  it('clears noSpeech on discard', async () => {
    const { hook, record } = setup(async () => ok(''));
    await record(9_000);
    expect(hook.result.current.noSpeech).toBe(true);
    act(() => {
      hook.result.current.discard();
    });
    expect(hook.result.current.noSpeech).toBe(false);
  });
});
