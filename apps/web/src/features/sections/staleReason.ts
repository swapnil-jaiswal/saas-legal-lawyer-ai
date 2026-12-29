// The reasons the app itself writes on an out-of-date section are stored in English and read here in the interface
// language. Any other stored reason is shown as it is.
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';
import { PARTY_NAME_REASON } from '@arzi/core/exportGate';
import type { T } from '../../contractNext';

/** SectionDraft.staleBecause of a section whose sources changed while its answer was on the way. */
export const DRAFTED_MEANWHILE_REASON = 'what this section was drafted from changed while it was drafted';

export const staleWords = (reason: string | null, t: T): string | null =>
  reason === 'a fact changed' ? t('sections.stale_fact')
    : reason === CASE_STALE_REASON ? t('sections.stale_words_changed')
      : reason === DRAFTED_MEANWHILE_REASON ? t('sections.stale_while_drafted')
        : reason === PARTY_NAME_REASON ? t('sections.stale_party')
          : reason;
