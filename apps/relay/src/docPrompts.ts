// Prompt names for document types after version 1 (piece N-12-relay-doc-prompts).
import type { DocPromptNameFn, IsDocRequestFn } from './signaturesNext'

export const isDocRequest: IsDocRequestFn = (_req): _req is Parameters<DocPromptNameFn>[0] => {
  throw new Error('not built yet')
}
export const docPromptName: DocPromptNameFn = () => { throw new Error('not built yet') }
