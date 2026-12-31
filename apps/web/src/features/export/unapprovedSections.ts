// The sections a document type drafts with the model and the advocate has not approved yet, read from the app's own
// state: a draft in force whose status is not 'approved' (a section changed after approval lapses back to 'drafted'
// or 'stale'). Parts the app fills itself (source 'code') and parts with no draft at all are not counted here.
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { revisionInForce } from '@arzi/core/sections';

export const draftedNotApproved = (definition: DocTypeDefinition | null, sections: MatterBodyV1['sections']): string[] =>
  definition === null ? [] : definition.sections
    .filter((section) => section.source === 'model')
    .filter((section) => {
      const draft = sections[section.key];
      return draft !== undefined && revisionInForce(draft) !== null && draft.status !== 'approved';
    })
    .map((section) => section.key);
