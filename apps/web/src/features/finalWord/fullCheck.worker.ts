// The worker of the full final Word check: both readings and the comparison, away from the page's own thread.
// Every failure leaves as an outcome of "could_not"; nothing is thrown out of the worker.
import { compareWord } from '@arzi/core/wordFull/compare';
import { readWordParts } from '@arzi/core/wordFull/reader';
import type { PackageParts } from '@arzi/core/wordFull/types';
import type { FullCheckOutcome, FullCheckProgress } from './fullCheckTypes';

interface CheckMessage {
  draft: PackageParts;
  file: PackageParts;
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<CheckMessage>) => void) | null;
  postMessage(message: unknown): void;
}

const scope = self as unknown as WorkerScope;

type Sent =
  | { type: 'progress'; step: FullCheckProgress['step'] }
  | { type: 'done'; outcome: FullCheckOutcome };

const send = (message: Sent): void => scope.postMessage(message);

scope.onmessage = (event) => {
  void (async () => {
    try {
      const { draft, file } = event.data;
      send({ type: 'progress', step: 'reading_draft' });
      const draftRead = readWordParts(draft);
      if (!draftRead.ok) return send({ type: 'done', outcome: { kind: 'could_not' } });

      send({ type: 'progress', step: 'reading_file' });
      const fileRead = readWordParts(file);
      if (!fileRead.ok) return send({ type: 'done', outcome: { kind: 'could_not' } });

      send({ type: 'progress', step: 'comparing' });
      const started = performance.now();
      const result = compareWord(draftRead, fileRead);
      const ms = performance.now() - started;
      send({ type: 'done', outcome: { kind: 'result', result, ms } });
    } catch {
      send({ type: 'done', outcome: { kind: 'could_not' } });
    }
  })();
};
