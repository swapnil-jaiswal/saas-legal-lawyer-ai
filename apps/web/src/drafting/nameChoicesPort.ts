// What a paper needs of its case's saved name choices. The app gives it to the workspace; without it the paper
// behaves as one that has no choices.
import type { CaseNameChoices } from '@arzi/core/nameChoices';

export interface NameChoicesPort {
  /** False while the item is being read from this device: no request is sent until it is true. */
  ready: boolean;
  /** The case's item, or null when there is none (every single word is then asked about). */
  item: CaseNameChoices | null;
  /** True when this device refused storage: answers are kept in memory for this session only. */
  storageRefused?: boolean;
  /** False while Drive is asked for the first time: another device's answers may still come. Absent counts as true. */
  driveAsked?: boolean;
  /** Saves on this device first, then in Drive. Resolves once this device holds it; rejects when it does not. */
  save(change: (item: CaseNameChoices | null) => CaseNameChoices): Promise<void>;
}
