// The web plumbing of one full final Word check: the two readings and the comparison, off the page's thread when a
// Worker can be made and in short slices of the page's own thread when it cannot (the test page, for one).
import { compareWord } from '@arzi/core/wordFull/compare';
import { readWordParts } from '@arzi/core/wordFull/reader';
import type { CompareWord, PackageParts } from '@arzi/core/wordFull/types';
import { TOO_LONG_BYTES } from './fullCheckTypes';
import type { FullCheckOutcome, FullCheckProgress, RunFullCheck } from './fullCheckTypes';

/** The sum of bytes of every part of one package. */
const packageBytes = (parts: PackageParts): number => {
  let total = 0;
  for (const bytes of parts.values()) if (bytes !== null) total += bytes.byteLength;
  return total;
};

/** True when both files together are past the measured limit for comparing them here. */
const tooLong = (draft: PackageParts, file: PackageParts): boolean =>
  packageBytes(draft) + packageBytes(file) > TOO_LONG_BYTES;

/** Lets the page draw and check the Stop button between the slices. */
const nextSlice = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

/**
 * The check run in the page in slices: one reading, then the other, then the comparison, with a task boundary
 * between them so the page stays alive. A comparison may be handed in for a test while the real one is not built.
 */
export const checkInPage = async (
  draft: PackageParts,
  file: PackageParts,
  compare: CompareWord = compareWord,
  options: { signal?: AbortSignal; onProgress?: (progress: FullCheckProgress) => void } = {},
): Promise<FullCheckOutcome> => {
  const stopped = (): boolean => options.signal?.aborted === true;
  try {
    if (tooLong(draft, file)) return { kind: 'too_long' };
    if (stopped()) return { kind: 'stopped' };

    options.onProgress?.({ step: 'reading_draft' });
    await nextSlice();
    if (stopped()) return { kind: 'stopped' };
    const draftRead = readWordParts(draft);
    if (!draftRead.ok) return { kind: 'could_not' };

    options.onProgress?.({ step: 'reading_file' });
    await nextSlice();
    if (stopped()) return { kind: 'stopped' };
    const fileRead = readWordParts(file);
    if (!fileRead.ok) return { kind: 'could_not' };

    options.onProgress?.({ step: 'comparing' });
    await nextSlice();
    if (stopped()) return { kind: 'stopped' };
    const started = performance.now();
    const result = compare(draftRead, fileRead);
    const ms = performance.now() - started;
    return { kind: 'result', result, ms };
  } catch {
    return { kind: 'could_not' };
  }
};

/** A worker message, narrowed by its type. */
interface WorkerMessage {
  type?: 'progress' | 'done';
  step?: FullCheckProgress['step'];
  outcome?: FullCheckOutcome;
}

/**
 * Runs the check off the page's own thread when a Worker can be made, and in slices of this thread otherwise.
 * Stop terminates the worker at once; an error anywhere answers that the check could not be done, never an empty
 * result.
 */
export const runFullCheck: RunFullCheck = async (draft, file, options) => {
  if (typeof Worker === 'undefined') return checkInPage(draft, file, compareWord, options);
  if (tooLong(draft, file)) return { kind: 'too_long' };
  if (options.signal.aborted) return { kind: 'stopped' };

  let worker: Worker;
  try {
    worker = new Worker(new URL('./fullCheck.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    // A page that cannot make a worker still checks, just in slices of its own thread.
    return checkInPage(draft, file, compareWord, options);
  }

  return await new Promise<FullCheckOutcome>((resolve) => {
    let settled = false;
    const finish = (outcome: FullCheckOutcome): void => {
      if (settled) return;
      settled = true;
      options.signal.removeEventListener('abort', onAbort);
      worker.terminate();
      resolve(outcome);
    };
    const onAbort = (): void => finish({ kind: 'stopped' });
    options.signal.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<unknown>) => {
      const data = (event.data ?? {}) as WorkerMessage;
      if (data.type === 'progress' && data.step !== undefined) {
        options.onProgress?.({ step: data.step });
        return;
      }
      if (data.type === 'done' && data.outcome !== undefined) finish(data.outcome);
    };
    worker.onerror = () => finish({ kind: 'could_not' });
    worker.onmessageerror = () => finish({ kind: 'could_not' });

    try {
      // Each part's buffer is handed over, not copied; the maps are not needed by this thread after posting.
      const transfer: Transferable[] = [];
      const seen = new Set<ArrayBuffer>();
      for (const map of [draft, file]) {
        for (const bytes of map.values()) {
          if (bytes === null) continue;
          const buffer = bytes.buffer;
          if (buffer instanceof ArrayBuffer && !seen.has(buffer)) {
            seen.add(buffer);
            transfer.push(buffer);
          }
        }
      }
      worker.postMessage({ draft, file }, transfer);
    } catch {
      finish({ kind: 'could_not' });
    }
  });
};
