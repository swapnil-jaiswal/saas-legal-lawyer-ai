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
    /** MediaRecorder.stop() delivers the data but never fires the stop event. */
    withholdStop?: boolean;
    /** MediaRecorder.stop() fires the stop event but delivers no chunk at all. */
    withholdData?: boolean;
    /** The delivered chunk is zero bytes long. */
    emptyChunk?: boolean;
    /** The delivered chunk's arrayBuffer() never resolves. */
    stallRead?: boolean;
    /** The second MediaRecorder's start() throws, returns a rejected promise, or returns one rejected later by the test. */
    refuseStart?: 'throw' | 'reject' | 'late';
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
  /** Rejects the second MediaRecorder's pending start() promise (refuseStart: 'late'). */
  let rejectLateStart: (() => void) | null = null;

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
    /** False until start() succeeds: stop() on an inactive recorder throws as it does in browsers. */
    started = false;

    constructor(_stream: RecorderStream, options?: { mimeType: string; audioBitsPerSecond?: number }) {
      nextId += 1;
      this.mimeType = options?.mimeType ?? '';
      instances.push(this);
      recorders.push({ id: this.id, mime: this.mimeType, stopped: false, audioBitsPerSecond: options?.audioBitsPerSecond });
    }

    start(): void {
      log.push(`start:${this.id}`);
      if (this.id === 2 && opts.refuseStart === 'throw') throw new Error('InvalidStateError');
      if (this.id === 2 && opts.refuseStart === 'reject') {
        return Promise.reject(new Error('NotSupportedError')) as unknown as void;
      }
      if (this.id === 2 && opts.refuseStart === 'late') {
        return new Promise<void>((_resolve, reject) => {
          rejectLateStart = () => reject(new Error('NotSupportedError'));
        }) as unknown as void;
      }
      this.started = true;
    }

    stop(): void {
      log.push(`stop:${this.id}`);
      if (!this.started) throw new Error('InvalidStateError');
      const record = recorders.find((entry) => entry.id === this.id);
      if (record !== undefined) record.stopped = true;
      const file = this.marker;
      if (opts.withholdData !== true) {
        this.ondataavailable?.({
          data: {
            arrayBuffer: opts.stallRead
              ? () => new Promise<ArrayBuffer>(() => undefined)
              : async () => (opts.emptyChunk === true ? new ArrayBuffer(0) : (file.buffer.slice(0) as ArrayBuffer)),
          },
        });
      }
      if (opts.withholdStop !== true) this.onstop?.();
    }
  }

  const close = vi.fn(async () => undefined);
  let contexts = 0;
  const analysers: { fill: number; fftSize: number }[] = [];
  /** The arrays the recorder handed to the analyser for each level check, in order. */
  const levelBuffers: Uint8Array[] = [];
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
          levelBuffers.push(data);
          // DEAD: an analyser that reads exactly zero (Firefox for Android), unlike SILENT's little room noise.
          for (let i = 0; i < data.length; i += 1) {
            data[i] = holder.fill === DEAD ? 128 : i % 2 === 0 ? holder.fill : 255 - holder.fill;
          }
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
    levelBuffers,
    rejectLateStart: () => {
      rejectLateStart?.();
    },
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
/** An analyser that reads exactly zero although the microphone records (Firefox for Android). */
const DEAD = -1;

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
    // With the hard cut at 12 seconds (DPLAN (c)) a 30 second recording has rotated twice.
    await h.clock.advance(30_000);
    expect(h.recorders).toHaveLength(3);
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

  it('reports a refused start of the next piece as the recorder error and lets the microphone go', async () => {
    // HR B41: when the browser refuses to start a later piece, the recorder reports it the way it reports its own
    // error, so the bar leaves Listening, and the piece already open is still handed over.
    for (const refuseStart of ['throw', 'reject'] as const) {
      const h = makeHarness({ levelByte: LOUD, refuseStart });
      const pieces: AudioPiece[] = [];
      const onError = vi.fn();
      const recorder = h.run({ onPiece: (piece) => pieces.push(piece), onError });
      await recorder.start();
      await h.clock.advance(12_000);
      await flush();
      expect(onError, refuseStart).toHaveBeenCalledWith('failed');
      expect(h.tracks[0]?.stop, refuseStart).toHaveBeenCalledTimes(1);
      expect(h.close, refuseStart).toHaveBeenCalledTimes(1);
      expect(pieces.map((piece) => piece.durationMs), refuseStart).toContain(12_000);
    }
  });

  it('drops a next piece whose start() rejects late, with no failed gap', async () => {
    // rv-s4041 LOW: a MediaRecorder.start() promise that rejects after the rotation has already made its session
    // active must drop that never-started session: the open piece is handed over once and no phantom failed gap
    // is reported for sound that was never recorded.
    const h = makeHarness({ levelByte: LOUD, refuseStart: 'late' });
    const pieces: AudioPiece[] = [];
    const onError = vi.fn();
    const onPieceFailed = vi.fn();
    const recorder = h.run({ onPiece: (piece) => pieces.push(piece), onError, onPieceFailed });
    await recorder.start();
    await h.clock.advance(12_000);
    await flush();
    expect(h.instances).toHaveLength(2);
    // The promise rejects 1000 ms after the rotation, with the never-started session still active.
    await h.clock.advance(1_000);
    h.rejectLateStart();
    await flush();
    expect(onError).toHaveBeenCalledWith('failed');
    expect(onPieceFailed).not.toHaveBeenCalled();
    expect(pieces.map((piece) => piece.durationMs)).toEqual([12_000]);
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(h.close).toHaveBeenCalledTimes(1);
  });

  it('drops a never-started session stopped while its start() is pending, with no failed gap', async () => {
    // rv-40c LOW A: a rotation creates a session whose start() promise is still pending; when Stop arrives before
    // it settles, the never-started session is dropped with no phantom failed gap and no stop() on it.
    const h = makeHarness({ levelByte: LOUD, refuseStart: 'late' });
    const pieces: AudioPiece[] = [];
    const onError = vi.fn();
    const onPieceFailed = vi.fn();
    const recorder = h.run({ onPiece: (piece) => pieces.push(piece), onError, onPieceFailed });
    await recorder.start();
    await h.clock.advance(12_000);
    await flush();
    expect(h.instances).toHaveLength(2);
    await h.clock.advance(1_000);
    await recorder.stop();
    await flush();
    h.rejectLateStart();
    await flush();
    expect(onPieceFailed).not.toHaveBeenCalled();
    expect(pieces.map((piece) => piece.durationMs)).toEqual([12_000]);
    expect(h.log).not.toContain('stop:2');
    expect(onError).not.toHaveBeenCalled();
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(h.close).toHaveBeenCalledTimes(1);
  });

  it('drops a never-started session replaced by the next rotation, with no failed gap', async () => {
    // rv-40c LOW B: the start() promise is still pending when the next rotation stops that session and opens a
    // new one; the never-started session is dropped with no phantom gap and no stop() on it.
    const h = makeHarness({ levelByte: LOUD, refuseStart: 'late' });
    const pieces: AudioPiece[] = [];
    const onError = vi.fn();
    const onPieceFailed = vi.fn();
    const recorder = h.run({ onPiece: (piece) => pieces.push(piece), onError, onPieceFailed });
    await recorder.start();
    await h.clock.advance(24_000);
    await flush();
    expect(h.instances).toHaveLength(3);
    h.rejectLateStart();
    await flush();
    expect(onPieceFailed).not.toHaveBeenCalled();
    expect(pieces.map((piece) => piece.durationMs)).toEqual([12_000]);
    expect(h.log).not.toContain('stop:2');
    expect(onError).not.toHaveBeenCalled();
    await recorder.stop();
    expect(h.log).toContain('stop:3');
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

    // A non-pausing reading: loud the whole way, so the hard cut falls at 12 seconds (DPLAN (c)).
    await h.clock.advance(12_000);
    expect(h.recorders).toHaveLength(2);
    expect(h.log.indexOf('start:2')).toBeGreaterThan(-1);
    expect(h.log.indexOf('start:2')).toBeLessThan(h.log.indexOf('stop:1'));
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(12_000);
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
    expect(pieces[0]?.durationMs).toBe(12_000);
  });

  it('cuts at the first quiet moment between 6 and 12 seconds, never before 6', async () => {
    // DPLAN (c): a piece may cut at a pause from 6 seconds on, so a quiet start is not cut before 6 seconds.
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();

    // Silence early: no cut before 6 seconds.
    h.setLevel(SILENT);
    await h.clock.advance(5_900);
    expect(h.recorders).toHaveLength(1);
    expect(pieces).toHaveLength(0);

    // Loud again, then a 400 ms pause from 7 seconds: the cut falls on the fourth quiet check at 7.4 seconds.
    h.setLevel(LOUD);
    await h.clock.advance(1_100);
    h.setLevel(SILENT);
    await h.clock.advance(400);
    expect(h.recorders).toHaveLength(2);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(7_400);
    expect(h.log.indexOf('start:2')).toBeLessThan(h.log.indexOf('stop:1'));

    await recorder.stop();
  });

  it('does not cut on a quiet gap shorter than 400 ms and resets the quiet run when sound returns', async () => {
    // DPLAN (c): pieces may cut from 6 seconds, so the checks run between 6 and 12 seconds (before the hard cut).
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(6_500);

    // Three quiet checks are 300 ms: too short for a pause between words.
    h.setLevel(SILENT);
    await h.clock.advance(300);
    expect(h.recorders).toHaveLength(1);
    expect(pieces).toHaveLength(0);

    // Sound returns and the run starts again; a 400 ms pause from 7 seconds cuts at 7.4 seconds.
    h.setLevel(LOUD);
    await h.clock.advance(200);
    h.setLevel(SILENT);
    await h.clock.advance(400);
    expect(h.recorders).toHaveLength(2);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(7_400);
    await recorder.stop();
  });

  it('treats a level below a fifth of the loudest in the piece as quiet', async () => {
    // DPLAN (c): the check runs at 6.5 seconds, inside the 6 to 12 second window for a pause cut.
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(6_500);

    // 0.17 is above 0.01 but below a fifth of the loudest level (about 1.0) of this piece: four quiet checks cut at 6.9 s.
    h.setLevel(150);
    await h.clock.advance(400);
    expect(h.recorders).toHaveLength(2);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(6_900);
    await recorder.stop();
  });

  it('cuts after 200 ms of quiet from 8 seconds on', async () => {
    // DPLAN (c): the shorter pause counts from 8 seconds, not from 24.
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(8_500);

    h.setLevel(150);
    await h.clock.advance(200);
    expect(h.recorders).toHaveLength(2);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(8_700);
    await recorder.stop();
  });

  it('cuts hard at 12 seconds when the reading never pauses', async () => {
    // DPLAN (c): the hard cut is 12 seconds, not 30.
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(11_800);
    expect(h.recorders).toHaveLength(1);
    await h.clock.advance(200);
    expect(h.recorders).toHaveLength(2);
    expect(pieces[0]?.durationMs).toBe(12_000);
    await recorder.stop();
  });

  it('drops a piece shorter than 500 ms, and a silent piece once the meter has heard sound', async () => {
    const short = makeHarness({ levelByte: LOUD });
    const a = collect();
    const first = short.run(a.options);
    await first.start();
    await short.clock.advance(300);
    await first.stop();
    expect(a.pieces).toHaveLength(0);
    expect(short.tracks[0]?.stop).toHaveBeenCalled();

    const quiet = makeHarness({ levelByte: LOUD });
    const b = collect();
    const second = quiet.run(b.options);
    await second.start();
    await quiet.clock.advance(1_000);
    quiet.setLevel(SILENT);
    // The loud second is followed by silence: the piece with speech cuts in the first pause after 6 s, then the
    // silent pieces cut at 6 seconds and again at 12 seconds (DPLAN (c): pause cuts from 6 s, hard cut at 12 s).
    await quiet.clock.advance(24_000);
    await second.stop();
    expect(b.pieces).toHaveLength(1);
    expect(quiet.tracks[0]?.stop).toHaveBeenCalled();
  });

  it('sends the pieces of a recording whose meter never heard a sound, in order, at stop (Firefox for Android)', async () => {
    const deaf = makeHarness({ levelByte: DEAD });
    const c = collect();
    const recorder = deaf.run(c.options);
    await recorder.start();
    await deaf.clock.advance(16_000);
    // Held, not sent and not dropped, while the recording runs.
    expect(c.pieces).toHaveLength(0);
    await recorder.stop();
    expect(deaf.recorders).toHaveLength(3);
    expect(c.pieces).toHaveLength(3);
    expect(c.pieces.reduce((sum, piece) => sum + piece.durationMs, 0)).toBeGreaterThanOrEqual(15_900);
    expect(c.pieces.every((piece) => piece.bytes.length > 0)).toBe(true);
  });

  it('drops a quiet room on a working microphone: a 60 second silent take sends nothing (HR H1)', async () => {
    const quiet = makeHarness({ levelByte: SILENT });
    const q = collect();
    const recorder = quiet.run(q.options);
    await recorder.start();
    await quiet.clock.advance(60_000);
    await recorder.stop();
    expect(q.pieces).toHaveLength(0);
  });

  it('keeps held pieces, in order, when a later piece is only unwatched (HR M1)', async () => {
    const h = makeHarness({ levelByte: DEAD });
    const m = collect();
    const recorder = h.run(m.options);
    await recorder.start();
    await h.clock.advance(7_000);
    h.clock.block(13_000);
    await h.clock.advance(100);
    await h.clock.advance(3_000);
    await recorder.stop();
    const total = m.pieces.reduce((sum, piece) => sum + piece.durationMs, 0);
    // Before the fix the first, held piece (about 6 s) was zeroed and dropped, leaving about 15 s.
    expect(total).toBeGreaterThanOrEqual(20_000);
    // The held piece (about 6 s) comes first.
    expect(m.pieces[0]?.durationMs ?? 0).toBeGreaterThanOrEqual(5_500);
    expect(m.pieces[0]?.durationMs ?? 0).toBeLessThanOrEqual(7_500);
    expect(m.pieces.every((piece) => piece.bytes.some((b) => b !== 0))).toBe(true);
  });

  it('drops the held silent pieces once a later piece hears sound', async () => {
    const h = makeHarness({ levelByte: DEAD });
    const d = collect();
    const recorder = h.run(d.options);
    await recorder.start();
    await h.clock.advance(7_000);
    h.setLevel(LOUD);
    await h.clock.advance(3_000);
    await recorder.stop();
    expect(d.pieces).toHaveLength(1);
  });

  it('sends the final piece of an 8 second recording on Stop when the meter heard nothing', async () => {
    const h = makeHarness({ levelByte: DEAD });
    const e = collect();
    const recorder = h.run(e.options);
    await recorder.start();
    await h.clock.advance(8_000);
    await recorder.stop();
    expect(e.pieces.length).toBeGreaterThanOrEqual(1);
    expect(e.pieces.reduce((sum, piece) => sum + piece.durationMs, 0)).toBeGreaterThanOrEqual(7_900);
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

  it('stops the microphone at once and settles with the collected bytes when MediaRecorder never fires stop', async () => {
    const h = makeHarness({ levelByte: LOUD, withholdStop: true });
    const { pieces, options } = collect();
    const onError = vi.fn();
    const recorder = h.run({ ...options, onError });
    await recorder.start();
    await h.clock.advance(2_000);
    let settled = false;
    const stopping = recorder.stop().then(() => {
      settled = true;
    });
    await flush();
    // The microphone is released without waiting for the recorder event.
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(h.close).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);
    // The wait is bounded: after the fallback the piece is built from the bytes already delivered.
    await h.clock.advance(2_999);
    await flush();
    expect(settled).toBe(false);
    await h.clock.advance(1);
    await stopping;
    expect(settled).toBe(true);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(2_000);
    expect(Array.from(pieces[0]?.bytes.slice(0, 4) ?? [])).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    expect(pieces[0]?.bytes.length).toBe(9);
    expect(onError).not.toHaveBeenCalled();
  });

  it('settles after the fallback and reports failed when a blob read never finishes', async () => {
    const h = makeHarness({ levelByte: LOUD, stallRead: true });
    const onError = vi.fn();
    const pieces: AudioPiece[] = [];
    const recorder = h.run({ onPiece: (piece) => pieces.push(piece), onError });
    await recorder.start();
    await h.clock.advance(2_000);
    let settled = false;
    const stopping = recorder.stop().then(() => {
      settled = true;
    });
    await flush();
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);
    await h.clock.advance(2_999);
    await flush();
    expect(settled).toBe(false);
    await h.clock.advance(1);
    await stopping;
    expect(settled).toBe(true);
    expect(onError).toHaveBeenCalledWith('failed');
    expect(pieces).toHaveLength(0);
  });

  it('reports a failed piece with its duration when a blob read never finishes', async () => {
    const h = makeHarness({ levelByte: LOUD, stallRead: true });
    const onPieceFailed = vi.fn();
    const onError = vi.fn();
    const pieces: AudioPiece[] = [];
    const recorder = h.run({ onPiece: (piece) => pieces.push(piece), onError, onPieceFailed });
    await recorder.start();
    await h.clock.advance(2_000);
    let settled = false;
    const stopping = recorder.stop().then(() => {
      settled = true;
    });
    await flush();
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
    await h.clock.advance(2_999);
    await flush();
    expect(settled).toBe(false);
    expect(onPieceFailed).not.toHaveBeenCalled();
    await h.clock.advance(1);
    await stopping;
    expect(settled).toBe(true);
    expect(onPieceFailed).toHaveBeenCalledWith(2_000);
    expect(onError).not.toHaveBeenCalled();
    expect(pieces).toHaveLength(0);
  });

  it('reports a failed piece when the final chunk is empty', async () => {
    const h = makeHarness({ levelByte: LOUD, emptyChunk: true });
    const onPieceFailed = vi.fn();
    const onError = vi.fn();
    const pieces: AudioPiece[] = [];
    const recorder = h.run({ onPiece: (piece) => pieces.push(piece), onError, onPieceFailed });
    await recorder.start();
    await h.clock.advance(2_000);
    await recorder.stop();
    expect(onPieceFailed).toHaveBeenCalledWith(2_000);
    expect(onError).not.toHaveBeenCalled();
    expect(pieces).toHaveLength(0);
  });

  it('reports a failed piece when MediaRecorder sends neither data nor the stop event', async () => {
    const h = makeHarness({ levelByte: LOUD, withholdData: true, withholdStop: true });
    const onPieceFailed = vi.fn();
    const onError = vi.fn();
    const pieces: AudioPiece[] = [];
    const recorder = h.run({ onPiece: (piece) => pieces.push(piece), onError, onPieceFailed });
    await recorder.start();
    await h.clock.advance(2_000);
    let settled = false;
    const stopping = recorder.stop().then(() => {
      settled = true;
    });
    await flush();
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
    await h.clock.advance(2_999);
    await flush();
    expect(settled).toBe(false);
    expect(onPieceFailed).not.toHaveBeenCalled();
    await h.clock.advance(1);
    await stopping;
    expect(settled).toBe(true);
    expect(onPieceFailed).toHaveBeenCalledWith(2_000);
    expect(onError).not.toHaveBeenCalled();
    expect(pieces).toHaveLength(0);
  });

  it('settles a stop within one 3 second bound across rotated sessions with stalled reads', async () => {
    const h = makeHarness({ levelByte: LOUD, stallRead: true });
    const onPieceFailed = vi.fn();
    const pieces: AudioPiece[] = [];
    const recorder = h.run({
      onPiece: (piece) => pieces.push(piece),
      onPieceFailed,
      minPieceMs: 1_000,
      maxPieceMs: 1_000,
    });
    await recorder.start();
    await h.clock.advance(2_500);
    expect(h.recorders.length).toBeGreaterThanOrEqual(3);
    let settled = false;
    const stopping = recorder.stop().then(() => {
      settled = true;
    });
    await flush();
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);
    await h.clock.advance(2_999);
    await flush();
    expect(settled).toBe(false);
    await h.clock.advance(1);
    await flush();
    expect(settled).toBe(true);
    await stopping;
    expect(onPieceFailed.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(pieces).toHaveLength(0);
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

    // Continuous speech with short pauses (DPLAN (c): cuts from 6 s, shorter pause from 8 s): the first three
    // pieces close in pauses at 8.0, 16.1 and 24.2 seconds.
    await playSpeech(h, 0, 24_200);
    expect(pieces.map((piece) => piece.durationMs)).toEqual([8_000, 8_100, 8_100]);

    // The page's main thread is blocked for 10 seconds while speech goes on: no level check runs.
    h.clock.block(10_000);
    // The page wakes in a pause: the piece that was recorded meanwhile must still be sent, not taken for silence.
    h.setLevel(SILENT);
    await h.clock.advance(300);

    await playSpeech(h, 34_500, 85_000);
    await recorder.stop();

    const spoken = pieces.filter((piece) => piece.bytes.length > 0);
    const total = spoken.reduce((sum, piece) => sum + piece.durationMs, 0);
    expect(total).toBe(85_000);
    // No gap of speech is left out: the pieces cover the whole recording end to end.
    expect(spoken.map((piece) => piece.durationMs)).toEqual([8_000, 8_100, 8_100, 10_000, ...spoken.slice(4).map((piece) => piece.durationMs)]);
    expect(spoken.length).toBeGreaterThanOrEqual(4);
  });

  it('sends the piece after a 12 second cut that starts quiet, once speech arrives', async () => {
    // DPLAN (c): the hard cut is at 12 seconds; the stall below stays inside the next piece.
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();

    // A long piece with no pause is cut at 12 seconds.
    await h.clock.advance(12_000);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(12_000);

    // The next piece starts quiet while the page is stalled and speech arrives in that quiet start.
    h.setLevel(SILENT);
    h.clock.block(10_000);
    await h.clock.advance(400);
    h.setLevel(LOUD);
    await h.clock.advance(10_000);
    await recorder.stop();

    const total = pieces.reduce((sum, piece) => sum + piece.durationMs, 0);
    expect(total).toBe(32_400);
    expect(pieces).toHaveLength(3);
    expect(pieces[1]?.durationMs).toBe(10_000);
    expect(pieces[2]?.durationMs).toBe(10_400);
  });

  it('rotates at the first tick after a long stall and never emits a piece past the relay maximum', async () => {
    const h = makeHarness({ levelByte: LOUD });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(8_000);
    expect(pieces).toHaveLength(0);

    // The main thread stalls past the piece limit (12 seconds, DPLAN (c)); the first tick afterwards cuts at once.
    h.clock.block(20_000);
    await h.clock.advance(100);
    expect(h.recorders).toHaveLength(2);
    expect(h.log.indexOf('start:2')).toBeLessThan(h.log.indexOf('stop:1'));
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.durationMs).toBe(12_000);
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

  it('starts recording when resume() never settles, as mobile browsers do once the tap is a few seconds old', async () => {
    const h = makeHarness({
      levelByte: SILENT,
      state: 'suspended',
      resume: () => new Promise<void>(() => undefined),
    });
    const { pieces, options } = collect();
    const recorder = h.run(options);
    let started = false;
    const starting = recorder.start().then(() => {
      started = true;
    });
    await h.clock.advance(100);
    expect(started).toBe(false);
    await h.clock.advance(1_000);
    await starting;
    expect(started).toBe(true);
    expect(h.recorders).toHaveLength(1);
    await h.clock.advance(5_000);
    await recorder.stop();
    // The context never ran, so the piece is kept rather than dropped as silent.
    expect(pieces).toHaveLength(1);
  });

  it('stops at once even when close() never settles, and Stop during a pending resume ends the start', async () => {
    const h = makeHarness({
      levelByte: SILENT,
      state: 'suspended',
      resume: () => new Promise<void>(() => undefined),
    });
    h.close.mockImplementation(() => new Promise<undefined>(() => undefined));
    const { options } = collect();
    const recorder = h.run(options);
    const starting = recorder.start();
    await h.clock.advance(100);
    let stopped = false;
    const stopping = recorder.stop().then(() => {
      stopped = true;
    });
    await h.clock.advance(1_000);
    await starting;
    await stopping;
    expect(stopped).toBe(true);
    // Stopped before the recorder opened: nothing was recorded and the microphone was handed back.
    expect(h.recorders).toHaveLength(0);
    expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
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
    // The context ran and its working meter heard only room noise: the silent pieces are dropped.
    expect(b.pieces).toHaveLength(0);

    const dead = makeHarness({ levelByte: DEAD, state: 'suspended' });
    const c = collect();
    const third = dead.run(c.options);
    await third.start();
    await dead.clock.advance(10_000);
    await third.stop();
    // A meter that reads exactly zero cannot judge: the pieces are sent rather than lost.
    expect(c.pieces.length).toBeGreaterThan(0);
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

  it('reports the sound level on every 100 ms poll for the sound bars, from 0 to 1', async () => {
    // DPLAN (c): onLevel drives the bars from the same poll that checks for a pause.
    const h = makeHarness({ levelByte: LOUD });
    const levels: number[] = [];
    const recorder = h.run({ onPiece: () => undefined, onLevel: (level) => levels.push(level) });
    await recorder.start();
    await h.clock.advance(500);
    expect(levels).toHaveLength(5);
    expect(levels.every((level) => level > 0.9 && level <= 1)).toBe(true);

    // The silent harness fills 128 and 127 alternately, a level of about 0.006: near 0, well under 0.01.
    h.setLevel(SILENT);
    await h.clock.advance(200);
    expect(levels.slice(5)).toHaveLength(2);
    expect(levels.slice(5).every((level) => level >= 0 && level < 0.01)).toBe(true);

    // Nothing is reported after stop.
    await recorder.stop();
    expect(levels).toHaveLength(7);

    // The poll that makes the 12 second hard cut reports a level too.
    const cut = makeHarness({ levelByte: LOUD });
    const cutLevels: number[] = [];
    const cutting = cut.run({ onPiece: () => undefined, onLevel: (level) => cutLevels.push(level) });
    await cutting.start();
    await cut.clock.advance(12_000);
    expect(cutLevels).toHaveLength(120);
    expect(cutLevels.every((level) => level > 0.9 && level <= 1)).toBe(true);
    await cutting.stop();
  });

  it('reports a level of 0 while the AudioContext is not running', async () => {
    // No sample can be taken without a running context, so the bars fall to 0 instead of holding an old value.
    const h = makeHarness({
      levelByte: LOUD,
      state: 'suspended',
      resume: () => {
        throw new Error('not allowed');
      },
    });
    const levels: number[] = [];
    const recorder = h.run({ onPiece: () => undefined, onLevel: (level) => levels.push(level) });
    await recorder.start();
    await h.clock.advance(300);
    expect(levels).toEqual([0, 0, 0]);
    await recorder.stop();
  });

  it('reuses one level buffer across polls and allocates a new one only when the window grows', async () => {
    // No allocation per poll: the same array is handed to the analyser until the window size changes.
    const h = makeHarness({ levelByte: LOUD, sampleRate: 48_000 });
    const { options } = collect();
    const recorder = h.run(options);
    await recorder.start();
    await h.clock.advance(1_000);
    expect(h.levelBuffers).toHaveLength(10);
    const first = h.levelBuffers[0];
    expect(h.levelBuffers.every((buffer) => buffer === first)).toBe(true);

    // A 500 ms stall: the window grows, so a larger buffer is allocated once and reused after that.
    h.clock.block(500);
    await h.clock.advance(300);
    const grown = h.levelBuffers[10];
    expect(grown).not.toBe(first);
    expect((grown?.length ?? 0) > (first?.length ?? 0)).toBe(true);
    expect(h.levelBuffers.slice(10).every((buffer) => buffer === grown)).toBe(true);
    await recorder.stop();
  });
});
