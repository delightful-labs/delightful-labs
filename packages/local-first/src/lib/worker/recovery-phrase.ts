import { workerSessionRevision } from './scope.js'
import { z } from 'zod'
import type {
	RecoveryPhraseCapability,
	RecoveryScope,
	RecoveryScopeSource,
	AvailableRecoveryScope
} from '../contracts/recovery-phrase.js'

export const workerRecoveryRead = z.strictObject({
	type: z.literal('READ_RECOVERY_PHRASE'),
	sessionRevision: workerSessionRevision
})
export type WorkerRecoveryScope = Pick<AvailableRecoveryScope, 'identityId' | 'generation'>

export const recoveryPhraseReply = z.discriminatedUnion('outcome', [
	z.strictObject({ outcome: z.literal('ready'), phrase: z.string().min(1).max(8192) }),
	z.strictObject({ outcome: z.literal('unavailable') })
])
/** UI-native private ports only. The shared interaction machine selects reads;
 * scope replacement or cancellation cannot deliver a late secret. */
export function createWorkerRecoveryBinding<View>(input: {
	observe: (publish: (view: View) => void) => () => void
	current: () => View
	select: (view: View) => { identityId: string; generation: number } | undefined
	send: (scope: AvailableRecoveryScope, port: MessagePort) => void
}) {
	const binding = Object.freeze({})
	function scope(view: View): RecoveryScope {
		const selected = input.select(view)
		return selected ? { kind: 'available', binding, ...selected } : { kind: 'unavailable' }
	}
	const source: RecoveryScopeSource = {
		subscribe: (publish) => input.observe((view) => publish(scope(view)))
	}
	const isCurrentScope: RecoveryPhraseCapability['isCurrentScope'] = (captured) => {
		const current = scope(input.current())
		return (
			current.kind === 'available' &&
			captured.binding === binding &&
			captured.identityId === current.identityId &&
			captured.generation === current.generation
		)
	}
	const capability: RecoveryPhraseCapability = {
		isCurrentScope,
		readPhrase: (captured, signal) => {
			if (!isCurrentScope(captured) || signal?.aborted)
				return Promise.reject(new Error('Recovery unavailable'))
			const channel = new MessageChannel()
			return new Promise<string>((resolve, reject) => {
				const release = () => {
					signal?.removeEventListener('abort', failed)
					channel.port1.close()
					channel.port2.close()
				}
				const failed = () => {
					release()
					reject(new Error('Recovery unavailable'))
				}
				channel.port1.onmessageerror = failed
				channel.port1.onmessage = (event) => {
					for (const port of event.ports) port.close()
					const result = recoveryPhraseReply.safeParse(event.data)
					release()
					if (
						!event.ports.length &&
						result.success &&
						result.data.outcome === 'ready' &&
						isCurrentScope(captured)
					)
						resolve(result.data.phrase)
					else reject(new Error('Recovery unavailable'))
				}
				signal?.addEventListener('abort', failed, { once: true })
				try {
					input.send(captured, channel.port2)
				} catch {
					failed()
				}
			})
		}
	}
	return { source, capability }
}
/** Worker-native read of the currently published opaque SDK scope, without
 * retaining it in actor history or placing a phrase in a generic render view. */
export function readRecoveryPhraseBinding(binding: {
	source: RecoveryScopeSource
	capability: RecoveryPhraseCapability
}) {
	let current: RecoveryScope = { kind: 'unavailable' }
	const unsubscribe = binding.source.subscribe((scope) => {
		current = scope
	})
	unsubscribe()
	function read(scope: RecoveryScope) {
		if (scope.kind !== 'available' || !binding.capability.isCurrentScope(scope))
			throw new Error('Recovery unavailable')
		return binding.capability.readPhrase(scope)
	}
	return read(current)
}
export async function replyWithRecoveryPhrase(
	port: MessagePort,
	read: (() => Promise<string>) | undefined
) {
	try {
		port.postMessage(
			read
				? recoveryPhraseReply.parse({ outcome: 'ready', phrase: await read() })
				: { outcome: 'unavailable' }
		)
	} catch {
		try {
			port.postMessage({ outcome: 'unavailable' })
		} catch {
			// A detached reply port has no remaining recipient.
		}
	} finally {
		port.close()
	}
}
