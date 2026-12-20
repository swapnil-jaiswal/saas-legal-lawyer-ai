import { describe, expect, it } from 'vitest'
import { COURT_TEMPLATE_DATA, DEFECT_CHECKLIST_DATA, DEFAULT_COURT_TEMPLATE_ID } from './templateData'
import { COURT_TEMPLATE_KIND, COURT_TEMPLATE_VERSION, TEMPLATE_PLACEHOLDERS } from './courtFormat'
import type { CourtTemplateV1, DefectChecklistV1 } from './courtFormat'
import { PAPER_OPTIONS } from './template'
import * as courtTemplate from './courtTemplate'
import * as defects from './defects'
import * as exportGate from './exportGate'
import * as exportRefs from './exportRefs'
import * as parts from './parts'
import * as indexPlan from './indexPlan'
import * as buildDocument from './buildDocument'
import * as annexures from './annexures'
import * as importText from './importText'
import * as messages from './messages'

const t = COURT_TEMPLATE_DATA[0] as CourtTemplateV1
const modules: Record<string, Record<string, unknown>> = { courtTemplate, defects, exportGate, exportRefs, parts, indexPlan,
  buildDocument, annexures, importText, messages }

describe('stage 4 contract', () => {
  it('every stage-4 module exports its functions', () => {
    const names = Object.entries(modules).flatMap(([file, mod]) => Object.keys(mod).map((k) => `${file}.${k}`))
    expect(names.length).toBeGreaterThanOrEqual(17)
    for (const mod of Object.values(modules)) {
      expect(Object.values(mod).some((value) => typeof value === 'function')).toBe(true)
    }
  })

  it('the default template is versioned data with the default id', () => {
    expect(t.kind).toBe(COURT_TEMPLATE_KIND)
    expect(t.version).toBe(COURT_TEMPLATE_VERSION)
    expect(t.id).toBe(DEFAULT_COURT_TEMPLATE_ID)
    expect(t.paper.options.map((o) => o.size).sort()).toEqual(PAPER_OPTIONS.map((o) => o.value).sort())
  })

  it('bumps the template revision when template data changes', () => {
    expect(t.revision).toBe(3)
  })

  it('uses legal paper by default at the Lucknow Bench and keeps A4 available', () => {
    expect(t.paper.defaultSize).toBe('legal')
    expect(t.paper.options.map((o) => o.size)).toContain('A4')
    expect(t.provenance.paper).toMatchObject({
      origin: 'lawyer',
      source: 'Practising advocate at the Lucknow Bench, December 2026',
      checkedOn: '2026-12-20',
      confirmed: true,
    })
    expect(t.provenance.paper?.note).toBe(
      'Legal size used at the Lucknow Bench, per a practising advocate (Dec 2026); A4 remains selectable',
    )
  })

  it('every top-level group has provenance and only the paper is marked confirmed', () => {
    const groups = Object.keys(t).filter((k) => !['kind', 'version', 'id', 'name', 'revision', 'provenance'].includes(k))
    for (const g of groups) expect(Object.keys(t.provenance).some((p) => p === g || p.startsWith(`${g}.`))).toBe(true)
    expect(t.provenance.paper?.confirmed).toBe(true)
    for (const [key, p] of Object.entries(t.provenance)) {
      if (key !== 'paper') expect(p.confirmed, key).toBe(false)
    }
  })

  it('template lines use only the allowed placeholders', () => {
    const found = JSON.stringify(t).match(/\{\{[a-z_]+\}\}/g) ?? []
    for (const p of found) expect(TEMPLATE_PLACEHOLDERS).toContain(p)
  })

  it('the registry-defect checklist ships empty', () => {
    const d = DEFECT_CHECKLIST_DATA as DefectChecklistV1
    expect(d.kind).toBe('registry-defects')
    expect(d.checks).toEqual([])
  })
})
