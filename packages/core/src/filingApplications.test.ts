// Q15: the application a paper is filed with. The select lists the main petition and each application filed with
// the matter, and an old paper without the field still opens as the main petition (or as the application itself
// when the draft is an application).
import { describe, expect, it } from 'vitest'
import type { Annexure, MatterBodyV1 } from './matter'
import { MAIN_PART_KEY } from './pdfJoinFormat'
import { defaultFilingSettings, parseFilingSettings, planFiling, withFilingSettings } from './pdfJoinPlan'
import {
  applicationIdsFor, defaultApplicationFor, effectiveApplication, withAnnexureApplication,
} from './filingApplications'

const annexure = (application?: string): Annexure => ({
  id: 'a1', label: 'Annexure A-1', description: 'Notice', date: null, attached: true, scanned: false,
  ...(application === undefined ? {} : { application }),
})

describe('the applications offered for a matter', () => {
  it('lists the main petition first, then every application that can be filed with a petition', () => {
    const allApplications = [MAIN_PART_KEY, 'stay', 'misc_application', 'condonation_application',
      'early_hearing_application', 'amendment_application', 'substitution_application',
      'interim_relief_application', 'injunction_application']
    expect(applicationIdsFor('petition')).toEqual(allApplications)
    expect(applicationIdsFor(undefined)).toEqual(allApplications)
  })

  it('lists an application draft itself, and asks no other application of it', () => {
    expect(applicationIdsFor('stay')).toEqual([MAIN_PART_KEY, 'stay'])
    expect(applicationIdsFor('misc_application')).toEqual([MAIN_PART_KEY, 'misc_application'])
    expect(applicationIdsFor('condonation_application'))
      .toEqual([MAIN_PART_KEY, 'condonation_application'])
  })

  it('offers only the main petition for a notice that carries no application, and for an unknown type', () => {
    expect(applicationIdsFor('notice_tpa_106')).toEqual([MAIN_PART_KEY])
    expect(applicationIdsFor('future_type')).toEqual([MAIN_PART_KEY])
  })
})

describe('the default application', () => {
  it('is the main petition for a petition or an old draft with no type', () => {
    expect(defaultApplicationFor('petition')).toBe(MAIN_PART_KEY)
    expect(defaultApplicationFor(undefined)).toBe(MAIN_PART_KEY)
  })

  it('is the application itself for an application draft, so its own document and affidavit stay with it', () => {
    expect(defaultApplicationFor('stay')).toBe('stay')
    expect(defaultApplicationFor('substitution_application')).toBe('substitution_application')
  })

  it('reads an old annexure with no field as the default and keeps the stored object as it was', () => {
    const old = annexure()
    expect(effectiveApplication(old.application, 'petition')).toBe(MAIN_PART_KEY)
    expect(effectiveApplication(old.application, 'stay')).toBe('stay')
    expect(withAnnexureApplication(old, MAIN_PART_KEY, MAIN_PART_KEY)).toEqual(old)
    expect(Object.prototype.hasOwnProperty.call(withAnnexureApplication(old, MAIN_PART_KEY, MAIN_PART_KEY), 'application'))
      .toBe(false)
  })

  it('stores a named application, and removes the field when it goes back to the default', () => {
    const petition = withAnnexureApplication(annexure(), 'stay', MAIN_PART_KEY)
    expect(petition.application).toBe('stay')
    const back = withAnnexureApplication(petition, MAIN_PART_KEY, MAIN_PART_KEY)
    expect(Object.prototype.hasOwnProperty.call(back, 'application')).toBe(false)
    // A stay draft inherits stay; main petition is then an explicit choice.
    const explicitMain = withAnnexureApplication(annexure(), MAIN_PART_KEY, 'stay')
    expect(explicitMain.application).toBe(MAIN_PART_KEY)
    const backToDefault = withAnnexureApplication(explicitMain, 'stay', 'stay')
    expect(Object.prototype.hasOwnProperty.call(backToDefault, 'application')).toBe(false)
  })

  it('stores a petition annexure choice that differs from the shared default, so a reload reads it back', () => {
    // Decision: an annexure with no application belongs to the main petition, whichever export document is selected.
    const sharedDefault = defaultApplicationFor('petition')
    expect(sharedDefault).toBe(MAIN_PART_KEY)
    const chosen = withAnnexureApplication(annexure(), 'stay', sharedDefault)
    expect(chosen.application).toBe('stay')
    const reloaded = JSON.parse(JSON.stringify(chosen)) as Annexure
    expect(effectiveApplication(reloaded.application, 'petition')).toBe('stay')
    expect(withAnnexureApplication(annexure(), MAIN_PART_KEY, sharedDefault))
      .toEqual(annexure())
  })

  it('treats blank or damaged stored applications as absent', () => {
    expect(effectiveApplication('   ', 'petition')).toBe(MAIN_PART_KEY)
    expect(effectiveApplication(7, 'petition')).toBe(MAIN_PART_KEY)
    expect(effectiveApplication(' stay ', 'petition')).toBe('stay')
  })

  it('falls back to the draft default when a stored application is not offered for the draft type', () => {
    expect(effectiveApplication('future_type', 'petition')).toBe(MAIN_PART_KEY)
    expect(effectiveApplication('misc_application', 'stay')).toBe('stay')
    expect(effectiveApplication('misc_application', 'petition')).toBe('misc_application')
  })
})

describe('the main filing part keeps its application in the filing settings', () => {
  const defaults = defaultFilingSettings()

  it('stores the main part application only when it is not the draft default, and reads it back', () => {
    const body = { kind: 'arzi-matter', version: 1, annexures: [], sections: {} } as unknown as MatterBodyV1
    const written = withFilingSettings(body, { ...defaults, mainApplication: 'stay' })
    const record = (written as unknown as Record<string, unknown>)['pdf-filing'] as Record<string, unknown>
    expect(record.mainApplication).toBe('stay')
    expect(parseFilingSettings({ ...defaults, mainApplication: 'stay' }).settings.mainApplication).toBe('stay')
    const plain = withFilingSettings(body, defaults)
    const plainRecord = (plain as unknown as Record<string, unknown>)['pdf-filing'] as Record<string, unknown>
    expect(Object.prototype.hasOwnProperty.call(plainRecord, 'mainApplication')).toBe(false)
  })

  it('drops a damaged main part application and keeps the rest', () => {
    const parsed = parseFilingSettings({ ...defaults, mainApplication: 7, bookmarks: false })
    expect(parsed.settings.mainApplication).toBeUndefined()
    expect(parsed.settings.bookmarks).toBe(false)
    expect(parsed.dropped).toBe(1)
  })

  it('files an annexure without its own field in the main petition, never in the main part application', () => {
    const rows = [
      { key: 'main', kind: 'main' as const, label: null, title: 'Stay file', annexureId: null, application: 'stay',
        pages: 1, bytes: 10 },
      { key: 'a1', kind: 'annexure' as const, label: 'Annexure A-1', title: 'Notice', annexureId: 'a1',
        pages: 1, bytes: 10 },
    ]
    const plan = planFiling(rows, [annexure()], defaults)
    // Review deepseek M1: an annexure with no application of its own is the main petition, never the application
    // the main part is filed with (stay), so the select's default and the plan agree.
    expect(plan.rows.map((row) => [row.key, row.application])).toEqual([['main', 'stay'], ['a1', 'main']])
    expect(plan.unassigned).toEqual(['a1'])
  })
})
