/// <reference lib="webworker" />
import { createActor } from 'xstate'
import { epubPreparationMachine, limitsSchema, type EpubFailureCode } from 'delightful-epub'
import {
	epubParserCancelSchema,
	epubParserReplySchema,
	epubParserRequestSchema
} from '../../epub/contracts.js'

declare const self: DedicatedWorkerGlobalScope

/** One ephemeral parser per admitted import. No account/session/storage is opened. */
self.addEventListener(
	'message',
	(event: MessageEvent<unknown>) => {
		const admitted = epubParserRequestSchema.safeParse(event.data)
		if (!admitted.success) {
			self.postMessage({ type: 'ERROR', code: 'invalidRequest' })
			return
		}
		const request = admitted.data
		const actor = createActor(epubPreparationMachine, {
			input: { file: request.file, limits: limitsSchema.parse(request.limits ?? {}) }
		})
		const failed = (code: EpubFailureCode) =>
			self.postMessage({
				type: 'RESULT',
				operationId: request.operationId,
				generation: request.generation,
				outcome: { kind: 'failed', code }
			})
		self.addEventListener('message', (command: MessageEvent<unknown>) => {
			const cancel = epubParserCancelSchema.safeParse(command.data)
			if (
				cancel.success &&
				cancel.data.operationId === request.operationId &&
				cancel.data.generation === request.generation
			)
				actor.send({ type: 'CANCEL' })
		})
		self.addEventListener('unhandledrejection', (error) => {
			error.preventDefault()
			actor.send({ type: 'FAIL', code: 'parserFailed' })
		})
		actor.subscribe({
			next(snapshot) {
				if (snapshot.status !== 'done' || !snapshot.output) return
				const reply = epubParserReplySchema.parse({
					type: 'RESULT',
					operationId: request.operationId,
					generation: request.generation,
					outcome: snapshot.output
				})
				const transfer =
					reply.outcome.kind === 'prepared'
						? reply.outcome.book.resources
								.map((resource) => resource.bytes.buffer)
								.filter((buffer) => buffer instanceof ArrayBuffer)
						: []
				self.postMessage(reply, transfer)
			},
			error: () => failed('parserFailed')
		})
		actor.start()
	},
	{ once: true }
)
