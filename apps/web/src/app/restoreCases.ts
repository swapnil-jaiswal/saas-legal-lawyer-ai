// C2d-2: the cases of a backup, merged into the store. Contract: ../contractCaseRegister.ts.
import { mergeCaseRecords } from '@arzi/core/caseMerge';
import { readCaseRecord } from '@arzi/core/caseState';
import type { CaseRecord } from '@arzi/core/caseTypes';
import type { CaseRestoreOutcome, RestoreCases } from '../contractCaseRegister';

// What the store holds is what a JSON backup can hold: no key or item left as undefined, so a stored record deep-equals
// its own JSON round trip. A backup file is JSON already, so a sound record comes out byte for byte the same.
const asStored = (record: CaseRecord): CaseRecord => JSON.parse(JSON.stringify(record)) as CaseRecord;

export const restoreCases: RestoreCases = async (cases, store, isCurrent) => {
  const outcome: CaseRestoreOutcome = { restored: 0, deleted: 0, failed: 0 };
  const list: readonly unknown[] = Array.isArray(cases) ? cases : [];
  for (const value of list) {
    try {
      // A value that is not a case record at all is reported as failed and never merged or thrown on.
      const incoming = readCaseRecord(value);
      if (incoming === null) {
        outcome.failed += 1;
        continue;
      }
      if (!isCurrent()) {
        outcome.failed += 1;
        continue;
      }
      let skipped = false;
      const written = await store.update(incoming.id, (stored) => {
        // Checked again inside the transaction, so a sign-out or account switch cannot slip a write through.
        if (!isCurrent()) {
          skipped = true;
          return null;
        }
        if (stored === null) return asStored(incoming);
        const held = readCaseRecord(stored);
        // A stored record that cannot be read is never written over: keeping it loses nothing.
        if (held === null) {
          skipped = true;
          return null;
        }
        return asStored(mergeCaseRecords(held, incoming));
      });
      if (skipped) {
        outcome.failed += 1;
        continue;
      }
      // A case that is deleted after the merge stays deleted, so it is not counted as restored.
      if (written?.deleted) outcome.deleted += 1;
      else outcome.restored += 1;
    } catch {
      outcome.failed += 1;
    }
  }
  return outcome;
};
