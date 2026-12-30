// A backup imported over this device changes no draft when each draft is already here or older than the copy here.
// The note under "Imported 0 drafts." says that in neutral words, in English and Hindi, and never claims a newer
// draft when the drafts are the same. Invented data only.
import { describe, expect, it } from 'vitest'
import { UI_CATALOGUE } from './i18n'

describe('the note under Imported 0 drafts', () => {
  it('says each draft in the backup is already here or older, in English', () => {
    const en = UI_CATALOGUE['backup.nothing_changed']?.en ?? ''
    expect(en).toBe('Nothing on this device was changed: each draft in this backup is already here '
      + 'or older than the draft on this device.')
    expect(en).not.toMatch(/A newer draft here stays/)
  })

  it('says the same in Hindi', () => {
    const hi = UI_CATALOGUE['backup.nothing_changed']?.hi ?? ''
    expect(hi).toBe('इस डिवाइस पर कुछ नहीं बदला: इस बैकअप का हर मसौदा इस डिवाइस पर पहले से है '
      + 'या यहाँ के मसौदे से पुराना है।')
  })
})
