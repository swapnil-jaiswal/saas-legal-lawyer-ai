// A drafted section keeps the names it was written with. When a party is renamed or taken out of the register, a
// section whose text still holds that name is marked out of date, so it is not filed under another name unseen.
import type { MatterBodyV1, Party, SectionDraft } from '@arzi/core/matter';
import { revisionInForce } from '@arzi/core/sections';

/** SectionDraft.staleBecause of a section that still holds a name the register no longer carries. */
export const PARTY_NAME_REASON = 'a party named here was renamed or removed';

/** The name as whole words, in any script and either case; a space in it matches any run of spaces. */
const wholeName = (name: string): RegExp => {
  const words = name.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${words}(?![\\p{L}\\p{M}\\p{N}])`, 'iu');
};

export const withRenamedPartiesStale = (m: MatterBodyV1, before: readonly Party[], after: readonly Party[]):
  MatterBodyV1['sections'] => {
  const carried = after.flatMap((p) => [p.name, ...p.aliases]);
  // A name that is still a party's name or spelling, alone or inside a longer one, is not gone.
  const gone = before
    .filter((p) => p.name.trim().length >= 3 && after.find((q) => q.id === p.id)?.name.trim() !== p.name.trim())
    .map((p) => wholeName(p.name))
    .filter((name) => !carried.some((other) => name.test(other)));
  if (gone.length === 0) return m.sections;
  const sections: Record<string, SectionDraft> = {};
  for (const [key, section] of Object.entries(m.sections)) {
    if (section === undefined) continue;
    const held = section.status !== 'stale' && (revisionInForce(section)?.paragraphs ?? [])
      .some((paragraph) => gone.some((name) => name.test(paragraph.text)));
    sections[key] = held ? { ...section, status: 'stale', staleBecause: PARTY_NAME_REASON } : section;
  }
  return sections;
};
