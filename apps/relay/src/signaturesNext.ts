// Contract: relay prompts for document types after version 1. Planner-owned: no piece edits this file.
// The text of every prompt lives only in the private ARZI_PROMPTS store under `prompt:<name>`; this repository holds
// names and, in tests, short placeholder text. A draft_section request for a document type that is not v1 asks for
// `doc.<docType>.<sectionId>`; revise_section keeps the one shared 'revise' prompt; extract and support_check do not
// change. When the selected doc prompt is missing (or system.common is), the route answers 503 not_configured with
// NO_DOC_PROMPT_MESSAGE and claims nothing. A v1 request keeps its v1 name and its v1 message.
import type { AnyModelRequest, DocDraftRequest, DocReviseRequest } from '@arzi/core/apiNext'
import type { PromptName } from './signatures'

export const NO_DOC_PROMPT_MESSAGE = 'No drafting prompt is set up for this document type yet.' as const
// True for a draft or revise request whose docType is present and not in V1_DOC_TYPES.
export type IsDocRequestFn = (req: AnyModelRequest) => req is DocDraftRequest | DocReviseRequest
// draft_section: `doc.${docType}.${sectionId}`; revise_section: 'revise'.
export type DocPromptNameFn = (req: DocDraftRequest | DocReviseRequest) => PromptName
