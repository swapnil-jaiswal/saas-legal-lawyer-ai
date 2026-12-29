// The paragraph labels of one document, in one place: the screen, the export gate and the file read the same ones.
// Version 1 documents read the numbering rule of the court template alone, as they always did. Another document type
// falls back on the default rule of its definition where the template has no rule for a section.
import type { DocumentId, MatterBodyV1 } from './matter'
import type { CourtTemplate } from './template'
import { numberGroups, type NumberingGroup } from './numbering'
import { numberingInput, revisionInForce } from './sections'
import { definitionFor } from './buildDocument'
import { scrubExportText } from './exportRefs'
import { hasVisibleText } from './visibleText'

// A paragraph shows text on paper only if something is left once the export sweeps its leftover placeholder marks: a
// paragraph of only "}}" or "[[]]" prints nothing, so like a paragraph with no text it takes no number and no gap.
const showsText = (text: string): boolean => hasVisibleText(scrubExportText(text).text)

export const paragraphLabels = (m: MatterBodyV1, document: DocumentId,
  numbering: Partial<CourtTemplate['numbering']> | null | undefined): ReadonlyMap<string, string> => {
  const rules = numbering ?? {}
  if (document === 'petition' || document === 'stay') {
    // A paragraph the builder does not print takes no label or number, so the labels the screen, the gate and the
    // file read are exactly the ones the printed paragraphs carry.
    const visible: MatterBodyV1 = { ...m, sections: Object.fromEntries(Object.entries(m.sections).map(([key, draft]) =>
      draft === undefined ? [key, draft] : [key, { ...draft, revisions: draft.revisions.map((revision) => ({
        ...revision, paragraphs: revision.paragraphs.filter((p) => showsText(p.text)),
      })) }])) }
    const groups = numberingInput(visible, document, { numbering: rules } as CourtTemplate)
    return new Map(numberGroups(groups).map((entry) => [entry.id, entry.label]))
  }
  const definition = definitionFor(document)
  const byGroup = new Map<string, NumberingGroup>()
  for (const section of definition?.sections ?? []) {
    const rule = rules[section.key as keyof typeof rules] ?? definition?.numbering[section.key]
    const revision = revisionInForce(m.sections[section.key])
    const paragraphs = revision === null ? [] : revision.paragraphs.filter((p) => showsText(p.text))
    if (rule === undefined || paragraphs.length === 0) continue
    const entry = { sectionId: section.key, paragraphs: paragraphs.map((p) => ({ id: p.id, text: p.text })) }
    const group = byGroup.get(rule.group)
    if (group === undefined) byGroup.set(rule.group, { groupId: rule.group, style: rule.style, sections: [entry] })
    else group.sections.push(entry)
  }
  return new Map(numberGroups([...byGroup.values()]).map((entry) => [entry.id, entry.label]))
}
