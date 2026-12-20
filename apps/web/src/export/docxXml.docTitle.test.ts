// The Word file's title property follows the title variant a yes/no answer selects, and stays the definition's
// title when no answer selects one.
import { describe, expect, it } from 'vitest'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { CaseDocument } from '@arzi/core/document'
import { buildDocxParts } from './docxXml'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const doc = (over: Partial<CaseDocument> = {}): CaseDocument => ({
  kind: 'case-document', version: 1, document: 'substitution_application', title: 'Invented draft',
  templateId: template().id, templateRevision: template().revision, paperSize: 'A4', builtAt: '2026-01-02T03:04:05Z',
  warnings: [], bookmarks: [], sections: [], ...over,
})

describe('the document title property in Word', () => {
  it('uses the selected title variant', () => {
    const parts = buildDocxParts(doc({ documentTitle: 'Application for substitution and for setting aside abatement' }), template())
    expect(parts.get('docProps/core.xml')).toContain(
      '<dc:title>Application for substitution and for setting aside abatement</dc:title>')
  })

  it('keeps the definition title when no variant is selected', () => {
    const parts = buildDocxParts(doc(), template())
    expect(parts.get('docProps/core.xml')).toContain('<dc:title>Substitution application</dc:title>')
  })
})
