// Prompt names for document types after version 1 (piece N-12-relay-doc-prompts).
import { V1_DOC_TYPES } from '@arzi/core/apiNext'
import type { DocDraftRequest, DocReviseRequest } from '@arzi/core/apiNext'
import type { DocPromptNameFn, IsDocRequestFn } from './signaturesNext'

/**
 * True only for a draft or a revision of a document type after version 1: a type that is present and is not one of
 * the two version 1 types. Every other request (the other tasks, no type, 'petition' or 'stay') keeps the version 1
 * name, so this is the one place the two naming rules are told apart.
 */
export const isDocRequest: IsDocRequestFn = (req): req is DocDraftRequest | DocReviseRequest => {
  if (req.task !== 'draft_section' && req.task !== 'revise_section') return false
  if (!('docType' in req)) return false
  return typeof req.docType === 'string' && !V1_DOC_TYPES.includes(req.docType)
}

/** A draft asks for `doc.<docType>.<sectionId>`; a revision keeps the one shared revise prompt. */
export const docPromptName: DocPromptNameFn = (req) =>
  req.task === 'draft_section' ? `doc.${req.docType}.${req.sectionId}`
    : req.reviseVersion === 2 ? 'revise.changes' : 'revise'
