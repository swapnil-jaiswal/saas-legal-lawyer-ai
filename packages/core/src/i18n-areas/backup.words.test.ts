// The cleared-date note reads for one draft or several, in English and in Hindi. Made-up titles only.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'

describe('backup.cleared_date_note wording', () => {
  it('fits one title and several titles in English', () => {
    const one = translate('en', 'backup.cleared_date_note', { titles: '"Invented one"' })
    const many = translate('en', 'backup.cleared_date_note', { titles: '"Invented one" and "Invented two"' })
    expect(one).toContain('A saved date for "Invented one" was not a real date')
    expect(many).toContain('A saved date for "Invented one" and "Invented two" was not a real date')
    expect(one).not.toContain('{titles}')
  })

  it('still reads in Hindi', () => {
    const hi = translate('hi', 'backup.cleared_date_note', { titles: '"Invented one"' })
    expect(hi).toMatch(/[\u0900-\u097F]/)
    expect(hi).not.toContain('{titles}')
  })

  it('the export note says the date was left out of the file and the draft is unchanged', () => {
    const en = translate('en', 'backup.export_date_left_out_note', { titles: '"Invented one"' })
    expect(en).toContain('A saved date for "Invented one" was not a real date')
    expect(en).toContain('left out of the backup file')
    expect(en).toContain('The draft on this device is unchanged')
    const hi = translate('hi', 'backup.export_date_left_out_note', { titles: '"Invented one"' })
    expect(hi).toMatch(/[\u0900-\u097F]/)
    expect(hi).not.toContain('{titles}')
  })
})
