// The catalogue key for a group of citations the advocate confirmed while the app's support check did not pass.
// One key for one and many: Hindi needs a different word for each.
import type { SupportGapKind } from '@arzi/core/citations';

export const supportGapKey = (kind: SupportGapKind, count: number): string => {
  const base = kind === 'does_not_support' ? 'citations.gate_support_unsupported'
    : kind === 'unclear' ? 'citations.gate_support_unclear' : 'citations.gate_support_not_checked';
  return count === 1 ? `${base}_one` : `${base}_many`;
};

// The gaps grouped by kind, in the order the words name them: does not support, partly supports, could not check.

