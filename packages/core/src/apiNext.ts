// Contract: model requests for a document type other than version 1. Planner-owned: no piece edits this file.
// A request with no docType, or docType 'petition' or 'stay', is a version 1 request and keeps every v1 rule
// (sectionId is a ModelSectionId). Any other docType makes it a document type request: sectionId is then the
// definition's SectionKey and both must match DOC_KEY_PATTERN, or the relay answers 400 bad_request.
import type { DraftSectionRequest, ModelRequest, ReviseSectionRequest } from './api'
import type { PromptSection } from './matter'
import type { DocTypeId, SectionKey } from './doctype'

export const V1_DOC_TYPES: readonly DocTypeId[] = ['petition', 'stay']
type DocSection = { sectionId: SectionKey; paragraphs: PromptSection['paragraphs'] }
export type DocDraftRequest = Omit<DraftSectionRequest, 'sectionId' | 'context'> & { docType: DocTypeId; sectionId: SectionKey;
  context: DocSection[] }
export type DocReviseRequest = Omit<ReviseSectionRequest, 'sectionId' | 'context' | 'current'> & { docType: DocTypeId;
  sectionId: SectionKey; context: DocSection[]; current: DocSection }
export type AnyModelRequest = ModelRequest | DocDraftRequest | DocReviseRequest
