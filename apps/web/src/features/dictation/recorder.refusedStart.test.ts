// A next piece whose start() is refused is dropped for good: its recorder's late events act on nothing, and the open
// piece is still handed over with no phantom gap. The set-up is copied from recorder.test.ts.
import { expect, it, vi } from 'vitest';
import {
  createRecorder,
  PREFERRED_MIME_TYPES,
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


const LOUD = 255;
/** An analyser that reads exactly zero although the microphone records (Firefox for Android). */
const DEAD = -1;

it('a refused start of the next piece leaves no late recorder event that can act', async () => {
  const h = makeHarness({ levelByte: LOUD, refuseStart: 'throw' });
  const pieces: AudioPiece[] = [];
  const onError = vi.fn();
  const onPieceFailed = vi.fn();
  const recorder = h.run({ onPiece: (piece) => pieces.push(piece), onError, onPieceFailed });
  await recorder.start();
  await h.clock.advance(12_000);
  await flush();
  expect(onError).toHaveBeenCalledTimes(1);
  const refused = h.instances[1]!;
  refused.onerror?.({});
  refused.onstop?.();
  await flush();
  expect(onError).toHaveBeenCalledTimes(1);
  expect(onPieceFailed).not.toHaveBeenCalled();
  expect(pieces.map((piece) => piece.durationMs)).toEqual([12_000]);
  expect(h.tracks[0]?.stop).toHaveBeenCalledTimes(1);
  expect(h.close).toHaveBeenCalledTimes(1);
});

it.each(['reject', 'late'] as const)('a next piece whose start is refused (%s) reports once and its late events act on nothing', async (refuseStart) => {
  const h = makeHarness({ levelByte: LOUD, refuseStart });
  const onError = vi.fn();
  const pieces: AudioPiece[] = [];
  const recorder = h.run({ onPiece: (piece) => pieces.push(piece), onError });
  await recorder.start();
  await h.clock.advance(12_000);
  h.rejectLateStart();
  await flush();
  h.instances[1]!.onerror?.({});
  await flush();
  expect(onError).toHaveBeenCalledTimes(1);
  expect(pieces).toHaveLength(1);
});

it('a next piece that Stop dropped before its start settled reports nothing when that start is then refused', async () => {
  const h = makeHarness({ levelByte: LOUD, refuseStart: 'late' });
  const onError = vi.fn();
  const onPieceFailed = vi.fn();
  const pieces: AudioPiece[] = [];
  const recorder = h.run({ onPiece: (piece) => pieces.push(piece), onError, onPieceFailed });
  await recorder.start();
  await h.clock.advance(12_000);
  await recorder.stop();
  h.rejectLateStart();
  h.instances[1]!.onerror?.({});
  h.instances[1]!.onstop?.();
  await flush();
  expect(onError).not.toHaveBeenCalled();
  expect(onPieceFailed).not.toHaveBeenCalled();
  expect(pieces).toHaveLength(1);
});
