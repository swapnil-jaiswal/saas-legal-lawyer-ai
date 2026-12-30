// The paragraph labels of one document, in one place: the screen, the export gate and the file read the same ones.
// Version 1 documents read the numbering rule of the court template alone, as they always did. Another document type
// falls back on the default rule of its definition where the template has no rule for a section.
import type { DocumentId, MatterBodyV1 } from './matter'
import type { CourtTemplate } from './template'
import { numberGroups, type NumberingGroup } from './numbering'
import { numberingInput, revisionInForce } from './sections'
import { definitionFor, templateSectionKey } from './buildDocument'
import { paragraphPrints } from './paragraphPrints'

export const paragraphLabels = (m: MatterBodyV1, document: DocumentId,
  numbering: Partial<CourtTemplate['numbering']> | null | undefined): ReadonlyMap<string, string> => {
  const rules = numbering ?? {}
  if (document === 'petition' || document === 'stay') {
    // A paragraph the builder does not print takes no label or number, so the labels the screen, the gate and the
    // file read are exactly the ones the printed paragraphs carry.
    const visible: MatterBodyV1 = { ...m, sections: Object.fromEntries(Object.entries(m.sections).map(([key, draft]) =>
      draft === undefined ? [key, draft] : [key, { ...draft, revisions: draft.revisions.map((revision) => ({
        ...revision, paragraphs: revision.paragraphs.filter(paragraphPrints),
      })) }])) }
    const groups = numberingInput(visible, document, { numbering: rules } as CourtTemplate)
    return new Map(numberGroups(groups).map((entry) => [entry.id, entry.label]))
  }
  const definition = definitionFor(document)
  const byGroup = new Map<string, NumberingGroup>()
  for (const section of definition?.sections ?? []) {
    const templateKey = definition === null ? section.key : templateSectionKey(definition, section.key)
    const rule = rules[templateKey as keyof typeof rules] ?? definition?.numbering[section.key]
    const revision = revisionInForce(m.sections[section.key])
    const paragraphs = revision === null ? [] : revision.paragraphs.filter(paragraphPrints)
    if (rule === undefined || paragraphs.length === 0) continue
    const entry = { sectionId: section.key, paragraphs: paragraphs.map((p) => ({ id: p.id, text: p.text })) }
    const group = byGroup.get(rule.group)
    if (group === undefined) byGroup.set(rule.group, { groupId: rule.group, style: rule.style, sections: [entry] })
    else group.sections.push(entry)
  }
  return new Map(numberGroups([...byGroup.values()]).map((entry) => [entry.id, entry.label]))
}
