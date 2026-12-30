import { createInternalTransferEditMachine } from './internal-transfer-edit.js'
import { setup, types } from 'xstate'
import { createInternalTransferCreateMachine } from './internal-transfer-create.js'
import {
	internalTransferLinkMachine,
	internalTransferUnlinkMachine,
	internalTransferDeleteMachine
} from './internal-transfer.js'
import type {
	TransferMutationRequest,
	TransferMutationResponse,
	TransferMutationResult
} from './internal-transfer-mutation-owner.js'
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing transfer execution result')
	return value
}
function createRequest(
	request: TransferMutationRequest | undefined
): Extract<TransferMutationRequest, { operation: 'create' }> {
	const value = required(request)
	if (value.operation !== 'create') throw new Error('Unexpected transfer mutation request')
	return value
}

function linkRequest(
	request: TransferMutationRequest | undefined
): Extract<TransferMutationRequest, { operation: 'link' }> {
	const value = required(request)
	if (value.operation !== 'link') throw new Error('Unexpected transfer mutation request')
	return value
}

function unlinkRequest(
	request: TransferMutationRequest | undefined
): Extract<TransferMutationRequest, { operation: 'unlink' }> {
	const value = required(request)
	if (value.operation !== 'unlink') throw new Error('Unexpected transfer mutation request')
	return value
}

function deleteRequest(
	request: TransferMutationRequest | undefined
): Extract<TransferMutationRequest, { operation: 'delete' }> {
	const value = required(request)
	if (value.operation !== 'delete') throw new Error('Unexpected transfer deletion request')
	return value
}

/** One finite execution; its parent owns queue, scope, recipient and drain policy. */
export function createTransferMutationExecution() {
	const actors = {
		create: createInternalTransferCreateMachine(),
		edit: createInternalTransferEditMachine(),
		link: internalTransferLinkMachine,
		unlink: internalTransferUnlinkMachine,
		delete: internalTransferDeleteMachine
	}
	return setup({
		schemas: {
			input: types<TransferMutationRequest>(),
			context: types<{
				request: TransferMutationRequest
				result: TransferMutationResult | undefined
			}>(),
			output: types<TransferMutationResponse>(),
			events: { SHUTDOWN: types() },
			children: {
				edit: types<import('xstate').ActorRefFrom<typeof actors.edit>>(),
				create: types<import('xstate').ActorRefFrom<typeof actors.create>>(),
				link: types<import('xstate').ActorRefFrom<typeof actors.link>>(),
				unlink: types<import('xstate').ActorRefFrom<typeof actors.unlink>>(),
				delete: types<import('xstate').ActorRefFrom<typeof actors.delete>>()
			}
		},
		actors
	}).createMachine({
		context: ({ input }) => ({ request: input, result: undefined }),
		output: ({ context }) => ({
			type: 'TRANSFER_MUTATION_RESULT',
			requestId: context.request.requestId,
			result: required(context.result)
		}),
		initial: 'running',
		states: {
			running: {
				initial: 'selecting',
				on: {
					SHUTDOWN: ({ children }, enq) => {
						for (const child of [
							children.edit,
							children.create,
							children.link,
							children.unlink,
							children.delete
						])
							if (child?.getSnapshot().status === 'active') enq.sendTo(child, { type: 'SHUTDOWN' })
					}
				},
				states: {
					selecting: {
						always: ({ context }) => {
							if (context.request.operation === 'edit') return { target: 'editing' }
							if (context.request.operation === 'create') return { target: 'creating' }
							if (context.request.operation === 'link') return { target: 'linking' }
							if (context.request.operation === 'unlink') return { target: 'unlinking' }
							return { target: 'deleting' }
						}
					},
					editing: {
						invoke: {
							id: 'edit',
							src: 'edit',
							input: ({ context }) => {
								if (context.request.operation !== 'edit')
									throw new Error('Unexpected transfer edit request')
								return context.request.input
							},
							onDone: ({ event }) => ({
								target: '#transfer-execution-done',
								context: { result: { operation: 'edit', result: event.output } }
							})
						}
					},
					creating: {
						invoke: {
							id: 'create',
							src: 'create',
							input: ({ context }) => createRequest(context.request).input,
							onDone: ({ event }) => ({
								target: '#transfer-execution-done',
								context: { result: { operation: 'create', result: event.output } }
							})
						}
					},
					linking: {
						invoke: {
							id: 'link',
							src: 'link',
							input: ({ context }) => linkRequest(context.request).input,
							onDone: ({ event }) => ({
								target: '#transfer-execution-done',
								context: { result: { operation: 'link', result: event.output } }
							})
						}
					},
					unlinking: {
						invoke: {
							id: 'unlink',
							src: 'unlink',
							input: ({ context }) => unlinkRequest(context.request).input,
							onDone: ({ event }) => ({
								target: '#transfer-execution-done',
								context: { result: { operation: 'unlink', result: event.output } }
							})
						}
					},
					deleting: {
						invoke: {
							id: 'delete',
							src: 'delete',
							input: ({ context }) => deleteRequest(context.request).input,
							onDone: ({ event }) => ({
								target: '#transfer-execution-done',
								context: { result: { operation: 'delete', result: event.output } }
							})
						}
					}
				}
			},
			done: { id: 'transfer-execution-done', type: 'final' }
		}
	})
}
