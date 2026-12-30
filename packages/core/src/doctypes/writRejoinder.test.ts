// The rejoinder affidavit in a writ petition: the petitioner's sworn reply to a counter affidavit. Invented words only.
import { describe, expect, it } from 'vitest'
import { buildRegistry } from '../doctypeRegistry'
import { translate } from '../i18n'
import { WRIT_REJOINDER_DEFINITIONS } from './writRejoinder'
import { ALL_DEFINITIONS } from './index'

const d = () => {
  const found = ALL_DEFINITIONS.find((one) => one.id === 'writ_rejoinder_affidavit')
  if (found === undefined) throw new Error('no definition')
  return found
}

describe('the rejoinder affidavit in a writ petition', () => {
  it('is one unconfirmed High Court pleading on trial, beside the rejoinder to a replication', () => {
    expect(WRIT_REJOINDER_DEFINITIONS.map((one) => [one.id, one.title, one.family, one.forum, one.confirmed, one.parent, one.trial, one.titleHeading]))
      .toEqual([['writ_rejoinder_affidavit', 'Rejoinder affidavit', 'pleading', 'high_court', false, null, true, true]])
    expect(ALL_DEFINITIONS.some((one) => one.id === 'rejoinder')).toBe(true)
    expect(buildRegistry(ALL_DEFINITIONS).rejected).toEqual([])
  })
  it('replies first to the preliminary submissions when there are any, then paragraph by paragraph, and is verified', () => {
    expect(d().sections.map((s) => [s.key, s.title, s.source, s.sworn, s.required, s.requiresFacts, s.contextFrom, s.printOnlyWithText, s.blocksWhenEmpty])).toEqual([
      ['rejoinder_preliminary', 'Reply to the preliminary submissions', 'model', false, false, true, [], true, undefined],
      ['rejoinder_para_wise', 'Para-wise reply to the counter affidavit', 'model', false, true, true, ['rejoinder_preliminary'], undefined, true],
      ['verification', 'Verification', 'model', true, true, false, ['rejoinder_preliminary', 'rejoinder_para_wise'], undefined, undefined],
    ])
    expect(d().layout).toEqual([
      { kind: 'part', part: 'cause_title', sectionId: null },
      { kind: 'answers_table' },
      { kind: 'model', section: 'rejoinder_preliminary' },
      { kind: 'model', section: 'rejoinder_para_wise' },
      { kind: 'part', part: 'verification_block', sectionId: 'verification' },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ])
    expect(d().answersTable?.rows.map((row) => (row.kind === 'answer' ? row.question : 'heading'))).toEqual([
      'reply_being_answered', 'deponent_authority', 'delay', 'new_facts',
    ])
    expect(d().numbering).toEqual({
      rejoinder_preliminary: { group: 'writ_rejoinder', style: 'arabic' },
      rejoinder_para_wise: { group: 'writ_rejoinder', style: 'arabic' },
      verification: { group: 'verification', style: 'arabic' },
    })
  })
  it('asks which counter affidavit it answers, who swears it and whether it brings new papers', () => {
    expect(d().parties).toEqual([{ role: 'petitioner', label: 'Petitioner' }, { role: 'respondent', label: 'Respondent' }])
    expect(d().questions.map((q) => [q.key, q.label, q.interviewKey, q.kind ?? 'text', q.required ?? false])).toEqual([
      ['reply_being_answered', 'Whose counter affidavit does this answer?', null, 'text', true],
      ['deponent_authority', 'Is the deponent the petitioner or a person authorised by the petitioner?', 'deponent_authority', 'text', false],
      ['delay', 'Is this reply being filed late? If so, why?', 'delay', 'text', false],
      ['new_facts', 'Does the counter affidavit raise any new fact that must be answered?', null, 'text', false],
    ])
    expect(d().dateFields).toEqual([
      { key: 'counter_received_date', label: 'Date the counter affidavit was received', required: false },
      { key: 'filing_date', label: 'Date of filing', required: true },
    ])
    expect(d().limitationCheck).toBe(false)
    expect(JSON.stringify(d())).not.toMatch(/\b(days?|weeks?|months?|years?)\b/i)
  })
  it('uses in its Hindi short title the same word as its title', () => {
    const title = translate('hi', 'doctype.title.writ_rejoinder_affidavit')
    const short = translate('hi', 'doctype.short.writ_rejoinder_affidavit')
    expect(title.startsWith('प्रत्युत्तर')).toBe(true)
    expect(short.startsWith('प्रत्युत्तर')).toBe(true)
    expect(short).not.toContain('जवाबी')
    expect(short).toContain('(Rejoinder)')
  })
  it('has every word of the screen in English and Hindi', () => {
    for (const key of ['doctype.title.writ_rejoinder_affidavit', 'doctype.short.writ_rejoinder_affidavit', 'doctype.date.counter_received_date']) {
      expect(translate('en', key), key).not.toBe(key)
      expect(translate('hi', key), key).toMatch(/[\u0900-\u097F]/)
    }
    for (const q of d().questions) {
      const own = `doctype.question.writ_rejoinder_affidavit.${q.key}`
      const key = translate('en', own) === own ? `doctype.question.${q.key}` : own
      expect(translate('en', key), key).toBe(q.label)
      expect(translate('hi', key), key).toMatch(/[\u0900-\u097F]/)
    }
  })
})
