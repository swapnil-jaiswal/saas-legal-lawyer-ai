// Which model sections of one document a Draft all run takes, and in what order: the sections still without words,
// each after the sections its definition reads as context.
import type { MatterBodyV1, ModelSectionId } from '@arzi/core/matter';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { revisionInForce } from '@arzi/core/sections';

const hasWords = (m: MatterBodyV1, key: string): boolean => {
  const draft = m.sections[key as keyof MatterBodyV1['sections']];
  return revisionInForce(draft) !== null;
};

/**
 * The model sections to draft: those with no saved words, not approved and not stale. Each stands after every model
 * section of the same definition that it names in contextFrom. Among the sections ready at the same time, the one
 * with the fewer context sections comes first, then the one earlier in the definition's own list.
 */
export const draftAllOrder = (definition: DocTypeDefinition, matter: MatterBodyV1): ModelSectionId[] => {
  const model = definition.sections.filter((section) => section.source === 'model');
  const wanted = model.filter((section) => {
    const draft = matter.sections[section.key as ModelSectionId];
    if (draft === undefined) return true;
    if (draft.status === 'approved' || draft.status === 'stale') return false;
    return !hasWords(matter, section.key);
  });
  const keys = new Set(wanted.map((section) => section.key));
  const remaining = wanted.map((section) => ({
    key: section.key,
    index: model.indexOf(section),
    deps: section.contextFrom.filter((dep) => keys.has(dep) && dep !== section.key),
    weight: section.contextFrom.length,
  }));
  const out: string[] = [];
  while (remaining.length > 0) {
    const ready = remaining.filter((section) => section.deps.every((dep) => out.includes(dep)));
    if (ready.length === 0) break;
    ready.sort((a, b) => a.weight - b.weight || a.index - b.index);
    const next = ready[0]!;
    out.push(next.key);
    remaining.splice(remaining.indexOf(next), 1);
  }
  // A cycle, if a definition ever held one, keeps the definition order of what is left.
  for (const section of remaining) out.push(section.key);
  return out as ModelSectionId[];
};
