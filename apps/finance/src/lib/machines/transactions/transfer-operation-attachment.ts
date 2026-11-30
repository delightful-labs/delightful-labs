import { setup, types, matchesState } from 'xstate'
import { createTransferMutationRequestMachine } from '../transfers/internal-transfer-mutation-request.js'
import type {
	TransferMutationGateway,
	TransferMutationRequestInput
} from '../transfers/internal-transfer-mutation-request.js'
import type { TransferMutationResult } from '../transfers/internal-transfer-mutation-owner.js'
export type TransferAttachmentInput = Exclude<TransferMutationRequestInput, { operation: 'create' }>
export type TransferAttachmentResult = {
	intent: 'current' | 'replaced' | 'closed'
	result: TransferMutationResult
}
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing transfer attachment result')
	return value
}
function failed(input: TransferAttachmentInput, error: unknown): TransferMutationResult {
	if (input.operation === 'link')
		return {
			operation: 'link',
			result: { outcome: 'unavailable', settlement: 'unresolved', error }
		}
	if (input.operation === 'unlink')
		return {
			operation: 'unlink',
			result: { outcome: 'unavailable', settlement: 'unresolved', error }
		}
	return {
		operation: 'delete',
		result: { outcome: 'unavailable', settlement: 'unresolved', error }
	}
}
/** Presentation attachment only: native financial work remains owned by the workspace. */
export function createTransferOperationAttachment(gateway: TransferMutationGateway) {
	const request = createTransferMutationRequestMachine(gateway)
	return setup({
		schemas: {
			input: types<TransferAttachmentInput>(),
			context: types<{
				input: TransferAttachmentInput
				result: TransferMutationResult | undefined
			}>(),
			output: types<TransferAttachmentResult>(),
			events: { SCOPE_CHANGED: types(), SHUTDOWN: types() },
			children: { request: types<import('xstate').ActorRefFrom<typeof request>>() }
		},
		actors: { request }
	}).createMachine({
		context: ({ input }) => ({ input, result: undefined }),
		initial: 'running',
		output: ({ event }) => event.output,
		states: {
			running: {
				initial: 'active',
				invoke: {
					id: 'request',
					src: 'request',
					input: ({ context }) => context.input,
					onDone: ({ event, value }) => ({
						target: matchesState({ running: 'closing' }, value)
							? 'closed'
							: matchesState({ running: 'replacing' }, value)
								? 'replaced'
								: 'current',
						context: { result: event.output }
					}),
					onError: ({ event, context, value }) => ({
						target: matchesState({ running: 'closing' }, value)
							? 'closed'
							: matchesState({ running: 'replacing' }, value)
								? 'replaced'
								: 'current',
						context: { result: failed(context.input, event.error) }
					})
				},
				states: {
					active: {
						on: {
							SCOPE_CHANGED: (_, enq) => {
								enq.sendTo('request', { type: 'SHUTDOWN' })
								return { target: 'replacing' }
							},
							SHUTDOWN: (_, enq) => {
								enq.sendTo('request', { type: 'SHUTDOWN' })
								return { target: 'closing' }
							}
						}
					},
					replacing: { on: { SCOPE_CHANGED: {}, SHUTDOWN: { target: 'closing' } } },
					closing: { on: { SCOPE_CHANGED: {}, SHUTDOWN: {} } }
				}
			},
			current: {
				type: 'final',
				output: ({ context }) => ({ intent: 'current', result: required(context.result) })
			},
			replaced: {
				type: 'final',
				output: ({ context }) => ({ intent: 'replaced', result: required(context.result) })
			},
			closed: {
				type: 'final',
				output: ({ context }) => ({ intent: 'closed', result: required(context.result) })
			}
		}
	})
}
