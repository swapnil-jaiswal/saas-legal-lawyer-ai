import { describe, expect, it, vi } from 'vitest';
import { DICTATION_MAX_MS } from '@arzi/core/apiDictation';
import {
  chooseMimeType,
  createRecorder,
  PREFERRED_MIME_TYPES,
  RecorderStartError,
  type AudioContextLike,
  type AudioPiece,
  type BlobLike,
  type MediaRecorderConstructor,
  type RecorderMediaRecorder,
  type RecorderStream,
  type RecorderTimers,
} from './recorder';

class Clock {
  time = 0;
  private next = 1;
  private tasks = new Map<number, { at: number; fn: () => void }>();

  now = (): number => this.time;

  timers: RecorderTimers = {
    setTimeout: (fn, ms) => {
      const id = this.next;
      this.next += 1;
      this.tasks.set(id, { at: this.time + ms, fn });
      return id;
    },
    clearTimeout: (handle) => {
      this.tasks.delete(handle as number);
    },
  };

  /** The page's main thread is busy for a while: no timer runs until the block ends. */
  block(ms: number): void {
    this.time += ms;
  }

  async advance(ms: number): Promise<void> {
    const target = this.time + ms;
    for (;;) {
      let earliest: [number, { at: number; fn: () => void }] | null = null;
      for (const entry of this.tasks) {
        if (entry[1].at <= target && (earliest === null || entry[1].at < earliest[1].at)) earliest = entry;
      }
      if (earliest === null) break;
      this.tasks.delete(earliest[0]);
      this.time = Math.max(this.time, earliest[1].at);
      earliest[1].fn();
      await flush();
    }
    this.time = target;
    await flush();
  }
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve();
};

const makeTrack = () => {
  const listeners: (() => void)[] = [];
  const stop = vi.fn(() => undefined);
  const track = {
    stop,
    addEventListener: (_type: 'ended', listener: () => void) => {
      listeners.push(listener);
    },
    removeEventListener: (_type: 'ended', listener: () => void) => {
      const at = listeners.indexOf(listener);
      if (at >= 0) listeners.splice(at, 1);
    },
    end: () => {
      for (const listener of [...listeners]) listener();
    },
  };
  return track;
};

const makeHarness = (
  opts: {
    supported?: string[];
    levelByte?: number;
    hidden?: () => boolean;
    state?: string;
    resume?: (setState: (state: string) => void) => Promise<void> | void;
    sampleRate?: number;
  } = {},
) => {
  const clock = new Clock();
  const tracks = [makeTrack()];
  const stream: RecorderStream = { getTracks: () => tracks };
  const supported = new Set(opts.supported ?? [...PREFERRED_MIME_TYPES]);
  const log: string[] = [];
  const recorders: { id: number; mime: string; stopped: boolean; audioBitsPerSecond: number | undefined }[] = [];
  const instances: FakeRecorder[] = [];
  let nextId = 1;
  let level = opts.levelByte ?? 255;

  class FakeRecorder implements RecorderMediaRecorder {
    static isTypeSupported(mime: string): boolean {
      return supported.has(mime);
    }

    readonly id = nextId;
    readonly mimeType: string;
    readonly marker = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, this.id]);
    ondataavailable: ((event: { data: BlobLike }) => void) | null = null;
    onstop: (() => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;

    constructor(_stream: RecorderStream, options?: { mimeType: string; audioBitsPerSecond?: number }) {
      nextId += 1;
      this.mimeType = options?.mimeType ?? '';
      instances.push(this);
      recorders.push({ id: this.id, mime: this.mimeType, stopped: false, audioBitsPerSecond: options?.audioBitsPerSecond });
    }

    start(): void {
      log.push(`start:${this.id}`);
    }

    stop(): void {
      log.push(`stop:${this.id}`);
      const record = recorders.find((entry) => entry.id === this.id);
      if (record !== undefined) record.stopped = true;
      const file = this.marker;
      this.ondataavailable?.({
        data: { arrayBuffer: async () => file.buffer.slice(0) as ArrayBuffer },
      });
      this.onstop?.();
    }
  }

  const close = vi.fn(async () => undefined);
  let contexts = 0;
  const analysers: { fill: number; fftSize: number }[] = [];
  let contextState = opts.state ?? 'running';
  const setContextState = (state: string): void => {
    contextState = state;
  };
  const resume = vi.fn(async () => {
    if (opts.resume !== undefined) await opts.resume(setContextState);
    else setContextState('running');
  });

  class FakeAudioContext implements AudioContextLike {
    readonly sampleRate = opts.sampleRate;

    constructor() {
      contexts += 1;
    }

    get state(): string {
      return contextState;
    }

    resume = resume;

    createMediaStreamSource() {
      return { connect: () => undefined };
    }

    createAnalyser() {
      const holder = { fill: level, fftSize: 1024 };
      analysers.push(holder);
      return {
        get fftSize(): number {
          return holder.fftSize;
        },
        set fftSize(value: number) {
          holder.fftSize = value;
        },
        getByteTimeDomainData: (data: Uint8Array) => {
          for (let i = 0; i < data.length; i += 1) data[i] = i % 2 === 0 ? holder.fill : 255 - holder.fill;
        },
      };
    }

    close = close;
  }

  const getUserMedia = vi.fn(async () => stream);
  const deps = {
    mediaDevices: { getUserMedia },
    MediaRecorder: FakeRecorder as unknown as MediaRecorderConstructor,
    AudioContext: FakeAudioContext,
    timers: clock.timers,
    now: clock.now,
    isHidden: opts.hidden,
  };
  const setLevel = (byte: number): void => {
    level = byte;
    for (const holder of analysers) holder.fill = byte;
  };
  if (opts.levelByte !== undefined) {
    // The first analyser copies the initial level when it is created.
  }

  return {
    clock,
    deps,
    stream,
    tracks,
    recorders,
    instances,
    log,
    close,
    getUserMedia,
    resume,
    setLevel,
    setContextState,
    analysers,
    get level() {
      return level;
    },
    contexts: () => contexts,
    run: (options: Parameters<typeof createRecorder>[1]) => createRecorder(deps, options),
  };
};

const collect = (): { pieces: AudioPiece[]; options: Parameters<typeof createRecorder>[1] } => {
  const pieces: AudioPiece[] = [];
  return { pieces, options: { onPiece: (piece) => pieces.push(piece) } };
};

const LOUD = 255;
const SILENT = 128;

describe('recorder', () => {
  it('chooses opus webm, then mp4, then ogg by what the browser supports', () => {
    const make = (types: string[]) =>
      ({
        isTypeSupported: (mime: string) => types.includes(mime),
      }) as unknown as MediaRecorderConstructor;
    expect(chooseMimeType(make([...PREFERRED_MIME_TYPES]))).toBe('audio/webm;codecs=opus');
    expect(chooseMimeType(make(['audio/mp4', 'audio/ogg;codecs=opus']))).toBe('audio/mp4');
    expect(chooseMimeType(make(['audio/ogg;codecs=opus']))).toBe('audio/ogg;codecs=opus');
    expect(chooseMimeType(make([]))).toBeNull();
  });

  it('asks every MediaRecorder it starts for 32 kbit per second', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    expect(h.recorders[0]?.audioBitsPerSecond).toBe(32_000);
    await h.clock.advance(30_000);
    expect(h.recorders).toHaveLength(2);
    expect(h.recorders.every((entry) => entry.audioBitsPerSecond === 32_000)).toBe(true);
    await recorder.stop();
  });

  it('reports a MediaRecorder error while recording as failed and lets the microphone go', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const onError = vi.fn();
    const recorder = h.run({ onPiece: () => undefined, onError });
    await recorder.start();
    await h.clock.advance(1_000);
    h.instances[0]?.onerror?.({});
    await flush();
    expect(onError).toHaveBeenCalledWith('failed');
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(h.close).toHaveBeenCalledTimes(1);
  });

  it('refuses to start when no type is supported and asks for no microphone', async () => {
    const h = makeHarness({ supported: [] });
    const { options } = collect();
    const recorder = h.run(options);
    await expect(recorder.start()).rejects.toMatchObject({ code: 'unsupported' });
    expect(h.getUserMedia).not.toHaveBeenCalled();
  });

  it('starts a second recorder on the same stream before the first stops, and each piece is a complete file', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    expect(recorder.mime).toBe('audio/webm;codecs=opus');
    expect(h.log).toEqual(['start:1']);

    // A non-pausing reading: loud the whole way, so the cut falls at 30 seconds.
    await h.clock.advance(30_000);
    expect(h.recorders).toHaveLength(2);
    expect(h.log.indexOf('start:2')).toBeGreaterThan(-1);
    expect(h.log.indexOf('start:2')).toBeLessThan(h.log.indexOf('stop:1'));
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(30_000);
    expect(pieces[0]?.mime).toBe('audio/webm;codecs=opus');
    expect(Array.from(pieces[0]?.bytes.slice(0, 4) ?? [])).toEqual([0x1a, 0x45, 0xdf, 0xa3]);

    await h.clock.advance(5_000);
    await recorder.stop();
    expect(pieces).toHaveLength(2);
    // Each recorder's bytes are its own complete file, starting with the file header.
    expect(Array.from(pieces[1]?.bytes.slice(0, 4) ?? [])).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    expect(pieces[0]?.bytes).not.toEqual(pieces[1]?.bytes);
    expect(pieces[1]?.durationMs).toBe(5_000);
    // Nothing is lost at the cut: the first file ends where the second begins and both were delivered.
    expect(pieces[0]?.durationMs).toBe(30_000);
  });

  it('cuts at the first quiet moment between 15 and 30 seconds, never before 15', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();

    // Silence early: no cut before 15 seconds.
    h.setLevel(SILENT);
    await h.clock.advance(14_000);
    expect(h.recorders).toHaveLength(1);
    expect(pieces).toHaveLength(0);

    // Loud again, then quiet at 16 seconds: the cut falls on the next check after 16 seconds.
    h.setLevel(LOUD);
    await h.clock.advance(2_000);
    h.setLevel(SILENT);
    await h.clock.advance(400);
    expect(h.recorders).toHaveLength(2);
    expect(pieces).toHaveLength(1);
    const duration = pieces[0]?.durationMs ?? 0;
    expect(duration).toBeGreaterThanOrEqual(15_000);
    expect(duration).toBeLessThan(17_000);
    expect(h.log.indexOf('start:2')).toBeLessThan(h.log.indexOf('stop:1'));

    await recorder.stop();
  });

  it('does not cut on a quiet gap shorter than 400 ms and resets the quiet run when sound returns', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(16_000);

    // Three quiet checks are 300 ms: too short for a pause between words.
    h.setLevel(SILENT);
    await h.clock.advance(300);
    expect(h.recorders).toHaveLength(1);
    expect(pieces).toHaveLength(0);

    // Sound returns and the run starts again.
    h.setLevel(LOUD);
    await h.clock.advance(200);
    h.setLevel(SILENT);
    await h.clock.advance(400);
    expect(h.recorders).toHaveLength(2);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBeGreaterThanOrEqual(15_000);
    expect(pieces[0]?.durationMs).toBeLessThan(17_500);
    await recorder.stop();
  });

  it('treats a level below a fifth of the loudest in the piece as quiet', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(16_000);

    // 0.17 is above 0.01 but below a fifth of the loudest level (about 1.0) of this piece.
    h.setLevel(150);
    await h.clock.advance(400);
    expect(h.recorders).toHaveLength(2);
    expect(pieces).toHaveLength(1);
    await recorder.stop();
  });

  it('cuts after 200 ms of quiet from 24 seconds on', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(24_500);

    h.setLevel(150);
    await h.clock.advance(200);
    expect(h.recorders).toHaveLength(2);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBeGreaterThanOrEqual(24_000);
    expect(pieces[0]?.durationMs).toBeLessThan(25_000);
    await recorder.stop();
  });

  it('cuts at 30 seconds when the reading never pauses', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(29_800);
    expect(h.recorders).toHaveLength(1);
    await h.clock.advance(200);
    expect(h.recorders).toHaveLength(2);
    expect(pieces[0]?.durationMs).toBe(30_000);
    await recorder.stop();
  });

  it('drops a piece shorter than 500 ms and a silent piece', async () => {
    const short = makeHarness({ levelByte: LOUD });
    const a = collect();
    const first = short.run(a.options);
    await first.start();
    await short.clock.advance(300);
    await first.stop();
    expect(a.pieces).toHaveLength(0);
    expect(short.tracks[0]?.stop).toHaveBeenCalled();

    const quiet = makeHarness({ levelByte: SILENT });
    const b = collect();
    const second = quiet.run(b.options);
    await second.start();
    await quiet.clock.advance(16_000);
    expect(quiet.recorders).toHaveLength(2);
    expect(b.pieces).toHaveLength(0);
    await second.stop();
    expect(quiet.tracks[0]?.stop).toHaveBeenCalled();
  });

  it('stops cleanly when the page is hidden, the microphone goes or the time is used up', async () => {
    // Hidden page.
    const hidden = makeHarness({ levelByte: LOUD, hidden: () => true });
    const hiddenStop = vi.fn();
    const h1 = hidden.run({ onPiece: () => undefined, onStop: hiddenStop });
    await h1.start();
    await hidden.clock.advance(200);
    await flush();
    expect(hiddenStop).toHaveBeenCalledWith('hidden');
    expect(hidden.tracks[0]?.stop).toHaveBeenCalled();
    expect(hidden.close).toHaveBeenCalledTimes(1);

    // Microphone removed.
    const mic = makeHarness({ levelByte: LOUD });
    const micStop = vi.fn();
    const h2 = mic.run({ onPiece: () => undefined, onStop: micStop });
    await h2.start();
    mic.tracks[0]?.end();
    await flush();
    expect(micStop).toHaveBeenCalledWith('microphone_lost');
    expect(mic.tracks[0]?.stop).toHaveBeenCalled();
    expect(mic.close).toHaveBeenCalledTimes(1);

    // Allowance used up (max total time).
    const time = makeHarness({ levelByte: LOUD });
    const timeStop = vi.fn();
    const pieces: AudioPiece[] = [];
    const h3 = time.run({ onPiece: (piece) => pieces.push(piece), onStop: timeStop, maxTotalMs: 1_000 });
    await h3.start();
    await time.clock.advance(1_200);
    await flush();
    expect(timeStop).toHaveBeenCalledWith('time_up');
    expect(time.tracks[0]?.stop).toHaveBeenCalled();
    expect(time.close).toHaveBeenCalledTimes(1);
    expect(pieces).toHaveLength(1);
  });

  it('stops every track and closes the AudioContext on an ordinary stop', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    expect(h.contexts()).toBe(1);
    await h.clock.advance(2_000);
    await recorder.stop();
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(h.close).toHaveBeenCalledTimes(1);
    // Stopping twice changes nothing.
    await recorder.stop();
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(h.close).toHaveBeenCalledTimes(1);
  });

  it('releases a stream that arrives after stop at once and records nothing', async () => {
    const h = makeHarness({ levelByte: LOUD });
    let resolveMedia: (stream: RecorderStream) => void = () => undefined;
    const pending = new Promise<RecorderStream>((resolve) => {
      resolveMedia = resolve;
    });
    h.deps.mediaDevices.getUserMedia = vi.fn(() => pending);
    const { pieces, options } = collect();
    const recorder = h.run(options);
    const started = recorder.start();
    await Promise.resolve();
    const stopped = recorder.stop();
    resolveMedia(h.stream);
    await stopped;
    await started;
    await flush();
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(h.contexts()).toBe(0);
    expect(h.log).toEqual([]);
    expect(pieces).toHaveLength(0);
  });

  it('reports a refused microphone and a missing microphone without a stream', async () => {
    const denied = makeHarness();
    denied.deps.mediaDevices.getUserMedia = vi.fn(async () => {
      const error = new Error('no');
      error.name = 'NotAllowedError';
      throw error;
    });
    const deniedError = vi.fn();
    await expect(denied.run({ onPiece: () => undefined, onError: deniedError }).start()).rejects.toBeInstanceOf(
      RecorderStartError,
    );
    expect(deniedError).toHaveBeenCalledWith('mic_denied');

    const missing = makeHarness();
    missing.deps.mediaDevices.getUserMedia = vi.fn(async () => {
      const error = new Error('no');
      error.name = 'NotFoundError';
      throw error;
    });
    const missingError = vi.fn();
    await expect(missing.run({ onPiece: () => undefined, onError: missingError }).start()).rejects.toMatchObject({
      code: 'no_microphone',
    });
    expect(missingError).toHaveBeenCalledWith('no_microphone');
  });

  /** Plays speech (2.4 s) and a short pause (300 ms) in a loop from `from` to `to`, advancing the clock. */
  const playSpeech = async (h: ReturnType<typeof makeHarness>, from: number, to: number): Promise<void> => {
    let at = from;
    while (at < to) {
      const inCycle = at % 2700;
      if (inCycle < 2400) {
        const until = Math.min(to, at + (2400 - inCycle));
        h.setLevel(LOUD);
        await h.clock.advance(until - at);
        at = until;
      } else {
        const until = Math.min(to, at + (2700 - inCycle));
        h.setLevel(SILENT);
        await h.clock.advance(until - at);
        at = until;
      }
    }
  };

  it('keeps every piece of an 85 s recording when the page stalls and the checks do not run', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();

    // Continuous speech with short pauses: the first piece closes at 24.2 seconds, in a pause.
    await playSpeech(h, 0, 24_200);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(24_200);

    // The page's main thread is blocked for 15 seconds while speech goes on: no level check runs.
    h.clock.block(15_000);
    // The page wakes in a pause: the piece that was recorded meanwhile must still be sent, not taken for silence.
    h.setLevel(SILENT);
    await h.clock.advance(300);

    await playSpeech(h, 39_500, 85_000);
    await recorder.stop();

    const spoken = pieces.filter((piece) => piece.bytes.length > 0);
    const total = spoken.reduce((sum, piece) => sum + piece.durationMs, 0);
    expect(Math.abs(total - 85_000)).toBeLessThanOrEqual(300);
    // No gap of speech is left out: the pieces cover the whole recording end to end.
    expect(spoken.map((piece) => piece.durationMs)).toEqual([24_200, 15_000, ...spoken.slice(2).map((piece) => piece.durationMs)]);
    expect(spoken.length).toBeGreaterThanOrEqual(3);
  });

  it('sends the piece after a 30 second cut that starts quiet, once speech arrives', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();

    // A long piece with no pause is cut at 30 seconds.
    await h.clock.advance(30_000);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(30_000);

    // The next piece starts quiet while the page is stalled and speech arrives in that quiet start.
    h.setLevel(SILENT);
    h.clock.block(15_000);
    await h.clock.advance(400);
    h.setLevel(LOUD);
    await h.clock.advance(10_000);
    await recorder.stop();

    const total = pieces.reduce((sum, piece) => sum + piece.durationMs, 0);
    expect(Math.abs(total - 55_400)).toBeLessThanOrEqual(300);
    expect(pieces).toHaveLength(3);
    expect(pieces[1]?.durationMs).toBeGreaterThanOrEqual(15_000);
  });

  it('rotates at the first tick after a long stall and never emits a piece past the relay maximum', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(20_000);
    expect(pieces).toHaveLength(0);

    // The main thread stalls past the piece limit; the first tick afterwards cuts at once.
    h.clock.block(20_000);
    await h.clock.advance(100);
    expect(h.recorders).toHaveLength(2);
    expect(h.log.indexOf('start:2')).toBeLessThan(h.log.indexOf('stop:1'));
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(30_000);
    expect(pieces[0]?.durationMs).toBeLessThanOrEqual(DICTATION_MAX_MS);

    await recorder.stop();
  });

  it('never lets a configured piece length exceed the relay maximum', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run({ ...options, maxPieceMs: 90_000 });
    await recorder.start();
    await h.clock.advance(36_000);
    expect(h.recorders.length).toBeGreaterThanOrEqual(2);
    expect(pieces[0]?.durationMs).toBeLessThanOrEqual(DICTATION_MAX_MS);
    await recorder.stop();
  });

  it('keeps a silent piece when the AudioContext never runs', async () => {
    const h = makeHarness({
      levelByte: SILENT,
      state: 'suspended',
      resume: () => {
        throw new Error('not allowed');
      },
    });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    expect(h.resume).toHaveBeenCalledTimes(1);
    await h.clock.advance(10_000);
    await recorder.stop();
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(10_000);
  });

  it('keeps a piece when the AudioContext stops running in the middle of it', async () => {
    const h = makeHarness({ levelByte: SILENT, state: 'running' });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(2_000);
    h.setContextState('suspended');
    await h.clock.advance(8_000);
    await recorder.stop();
    expect(pieces).toHaveLength(1);
  });

  it('resumes a suspended AudioContext on start, and drops a silent piece only after it runs', async () => {
    const running = makeHarness({ levelByte: LOUD, state: 'suspended' });
    const a = collect();
    const first = running.run(a.options);
    await first.start();
    expect(running.resume).toHaveBeenCalledTimes(1);
    await running.clock.advance(2_000);
    await first.stop();
    expect(a.pieces).toHaveLength(1);

    const silent = makeHarness({ levelByte: SILENT, state: 'suspended' });
    const b = collect();
    const second = silent.run(b.options);
    await second.start();
    expect(silent.resume).toHaveBeenCalledTimes(1);
    await silent.clock.advance(10_000);
    await second.stop();
    expect(b.pieces).toHaveLength(0);
  });

  it('sizes the analyser buffer to cover the interval since the last level check where it can', async () => {
    const h = makeHarness({ levelByte: LOUD, sampleRate: 48_000 });
    const { options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    // One poll (100 ms) at 48 kHz is 4,800 samples; the smallest power of two above it is 8,192.
    expect(h.analysers[0]?.fftSize).toBeGreaterThanOrEqual(4_800);

    // A 500 ms stall: the next check's buffer covers that gap (32,768 samples at 48 kHz).
    h.clock.block(500);
    await h.clock.advance(100);
    expect(h.analysers[0]?.fftSize).toBeGreaterThanOrEqual(24_000);
    await recorder.stop();
  });
});
