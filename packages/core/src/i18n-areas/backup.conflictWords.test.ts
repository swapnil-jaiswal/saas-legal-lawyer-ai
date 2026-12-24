// The conflict-copy note reads for one copy and for several, in English and in Hindi.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'

describe('backup conflict copy wording', () => {
  it('says one copy was kept as a separate draft', () => {
    expect(translate('en', 'backup.conflict_one', { count: 1 }))
      .toBe('1 conflict copy was kept as a separate draft.')
  })

  it('says several copies were kept as separate drafts, in both languages', () => {
    expect(translate('en', 'backup.conflict_many', { count: 3 }))
      .toBe('3 conflict copies were kept as separate drafts.')
    expect(translate('hi', 'backup.conflict_many', { count: 3 }))
      .toBe('टकराव वाली 3 प्रतियाँ अलग मसौदों के रूप में रखी गईं।')
  })
})
