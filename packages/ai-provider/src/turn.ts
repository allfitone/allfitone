/**
 * What a model's calls amount to: something to read, the final answer, or neither.
 *
 * It belongs to no vendor, so every adapter reads a turn the same way. The final answer is
 * a call to `answer`; one that comes beside other calls ends the conversation all the same.
 */

import { z } from 'zod'

import {
  ModelError,
  type ToolCall,
  type TurnAnswer,
  type TurnRequest,
  type TurnUsage,
} from './port.js'
import { shapeReason } from './reason.js'

export const ANSWER = 'answer'

/** A tool may not take the name the final answer goes by, nor share one with another. */
export function checkTools(request: Pick<TurnRequest<unknown>, 'tools'>): void {
  const names = [ANSWER, ...request.tools.map((tool) => tool.name)]
  if (new Set(names).size !== names.length) {
    throw new ModelError('rejected', 'two tools share a name, or one is called answer')
  }
}

export function readCalls<T>(
  request: TurnRequest<T>,
  calls: readonly ToolCall[],
  usage: TurnUsage | null,
): TurnAnswer<T> {
  if (calls.length === 0) throw new ModelError('invalid-answer', 'the model called nothing', usage)
  const final = calls.find((call) => call.name === ANSWER)
  if (final) {
    const checked = request.schema.safeParse(final.input)
    return checked.success
      ? { kind: 'final', value: checked.data, calls, usage }
      : { kind: 'malformed', reason: shapeReason(checked.error), calls, usage }
  }
  if (request.mustAnswer) {
    return { kind: 'malformed', reason: 'the model had to answer and did not', calls, usage }
  }
  for (const call of calls) {
    const reason = wrongCall(request, call)
    if (reason) return { kind: 'malformed', reason, calls, usage }
  }
  return { kind: 'calls', calls, usage }
}

/** The name a model made up is not repeated: it is text of its own. */
function wrongCall(request: TurnRequest<unknown>, call: ToolCall): string | null {
  const tool = request.tools.find((one) => one.name === call.name)
  if (!tool) return 'the model called a tool it was not offered'
  const checked: z.ZodSafeParseResult<unknown> = tool.input.safeParse(call.input)
  return checked.success ? null : `${tool.name}: ${shapeReason(checked.error)}`
}
