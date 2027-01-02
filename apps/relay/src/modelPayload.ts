// K1b: the three texts of one model call (system, user, tool), built in one place. The route sends exactly these, and a
// comparison of two models builds its requests with the same function, so both always send the same bytes. Pure.
import type { AnthropicCall, ModelRouteDeps, PromptRecord } from './signatures'
import type { AnyModelRequest } from '@arzi/core/apiNext'

/**
 * The user message is the data of the request and nothing more: the instructions are the prompt records in KV.
 * It carries the already masked text exactly as the browser sent it, with no field dropped and no field added.
 */
const userText = (request: AnyModelRequest): string => {
  // Today's date in India goes as its own field whenever the client sent it; an older client's body is unchanged.
  const date = (request as { today?: string }).today
  switch (request.task) {
    case 'extract':
      return date === undefined ? request.maskedText : JSON.stringify({ today: date, maskedText: request.maskedText })
    case 'draft_section':
      return JSON.stringify({ matter: request.matter, context: request.context, authorities: request.authorities,
        ...(date === undefined ? {} : { today: date }) })
    case 'revise_section':
      return JSON.stringify({ matter: request.matter, context: request.context, authorities: request.authorities,
        current: request.current, instruction: request.instruction, ...(date === undefined ? {} : { today: date }) })
    case 'support_check':
      return JSON.stringify({ proposition: request.proposition, passage: request.passage })
  }
}

/** The prompt records of this request: common, the task's own, and the language record when one was asked for. */
export interface PayloadPrompts { common: PromptRecord; task: PromptRecord; language: PromptRecord | null }

export const modelPayload = (request: AnyModelRequest, prompts: PayloadPrompts, toolFor: ModelRouteDeps['toolFor']):
Pick<AnthropicCall, 'system' | 'user' | 'tool'> => ({
  // The records in order, joined by a blank line: common, task, and the language record when one was asked for.
  system: [prompts.common.text, prompts.task.text, ...(prompts.language === null ? [] : [prompts.language.text])].join('\n\n'),
  user: userText(request),
  tool: request.task === 'revise_section' && request.reviseVersion === 2
    ? toolFor(request.task, prompts.task.toolDescription, 2)
    : toolFor(request.task, prompts.task.toolDescription),
})
