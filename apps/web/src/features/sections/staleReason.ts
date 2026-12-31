// The reasons the app itself writes on an out-of-date section are stored in English and read here in the interface
// language. Any other stored reason is shown as it is.
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';
import { BASIS_STALE_REASON, PARTY_NAME_REASON, reasonsOf } from '@arzi/core/staleReasons';
import { VERIFICATION_SOURCE_CHANGED_REASON } from '@arzi/core/buildDocument';
import type { T } from '../../contractNext';

/** SectionDraft.staleBecause of a section whose sources changed while its answer was on the way. */
export const DRAFTED_MEANWHILE_REASON = 'what this section was drafted from changed while it was drafted';

const oneReason = (reason: string, t: T): string =>
  reason === 'a fact changed' ? t('sections.stale_fact')
    : reason === 'an answer changed' ? t('sections.stale_answer')
      : reason === BASIS_STALE_REASON ? t('sections.stale_basis')
        : reason === CASE_STALE_REASON ? t('sections.stale_words_changed')
          : reason === DRAFTED_MEANWHILE_REASON ? t('sections.stale_while_drafted')
            : reason === PARTY_NAME_REASON ? t('sections.stale_party')
              : reason === VERIFICATION_SOURCE_CHANGED_REASON ? t('sections.stale_verification_source')
                : reason;

/** Every reason in the stored string. An answered question's reason holds an internal id, which is never shown. */
export const staleWords = (reason: string | null, t: T): string | null => reasonsOf(reason)
  .filter((one) => !one.startsWith('answered question ')).map((one) => oneReason(one, t)).join('; ') || null;
