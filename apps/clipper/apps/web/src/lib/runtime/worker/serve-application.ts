import { jazzSessionConfiguration } from 'delightful-local-first/backend/jazz/account-store/binding'
import { sameWorkerAttachmentScope } from 'delightful-local-first/worker/scope'
import { workerOpenConfiguration } from 'delightful-local-first/worker/application-protocol'
import type { AccountCapabilities } from '../../contracts/account.js'
import { imageUrlSchema } from '../../images/schema.js'
import { bindWorkerConnectivity } from '../../offline/connectivity.js'
/// <reference lib="webworker" />
import { createActor } from 'xstate'

import {
	createSessionRuntimeMachine,
	createSessionRuntimeConnection
} from 'delightful-local-first/session/runtime'
import { accountInput } from '../../backend/jazz/account.js'
import { projectRuntime } from './views.js'
import { commandSchema } from './protocol.js'
import {
	replyWithRecoveryPhrase,
	workerRecoveryRead
} from 'delightful-local-first/recovery/worker-port'
import { machineDiagnostics } from '../../diagnostics/inspect.js'
import {
	workerHostMachine,
	selectWorkerRecoveryScope,
	selectWorkerRecoveryReader
} from './host-machine.js'
import type { WorkerHost } from './host-machine.js'
import { createClipperAccountStore } from './account-store.js'
import { brokerHostClient } from './broker-channel.js'

export function serveApplicationWorker(options: {
	account: typeof accountInput
	attach?: (host: WorkerHost) => { publish: () => void; close: () => void }
}) {
	let updateConnectivity: ((online: boolean) => void) | undefined
	const initialize = workerOpenConfiguration
	let host: WorkerHost | undefined
	let sentReader = ''

	self.onmessage = (event: MessageEvent<unknown>) => {
		const data = event.data
		const recovery = workerRecoveryRead.safeParse(data)
		if (recovery.success) {
			const port = event.ports[0]
			if (port && event.ports.length === 1)
				void replyWithRecoveryPhrase(
					port,
					host ? selectWorkerRecoveryReader(host, recovery.data.sessionRevision) : undefined
				)
			else for (const resource of event.ports) resource.close()
			return
		}
		if (host) {
			const decoded = commandSchema.safeParse(data)
			if (decoded.success) {
				const message = decoded.data
				if (message.type === 'CONNECTIVITY') updateConnectivity?.(message.online)
				else if (message.type === 'ATTACH') {
					if (
						!sameWorkerAttachmentScope(host.getSnapshot().context.scope, message.scope) ||
						!host.getSnapshot().matches({ running: 'accepting' })
					) {
						message.port.postMessage({ type: 'DISPOSE', id: crypto.randomUUID() })
						message.port.close()
						return
					}
					const event = {
						type: 'ATTACH_BOUND',
						scope: message.scope,
						port: message.port,
						fullscreen: message.fullscreen,
						documentId: message.documentId,
						...(message.book ? { book: message.book } : {}),
						sources: [
							...new Set(
								message.images.flatMap((value) => {
									try {
										const parsed = imageUrlSchema.safeParse(decodeURIComponent(value))
										return parsed.success ? [parsed.data] : []
									} catch {
										return []
									}
								})
							)
						]
					} satisfies Parameters<WorkerHost['send']>[0]
					host.send(event)
				} else {
					if (message.type === 'CLOSE') host.send({ type: 'SHUTDOWN' })
					else host.send(message)
					if (message.type === 'LIBRARY' || message.type === 'TAG_FORM')
						self.postMessage({
							type: 'RECEIVED',
							requestId: message.requestId,
							scope: message.scope
						})
				}
			}
			return
		}
		const decoded = initialize.safeParse(data)
		if (!decoded.success) return
		const { serverUrl, scope, environment, hostId } = decoded.data
		const [brokerPort, brokerControl] = event.ports
		if (!brokerPort || !brokerControl || event.ports.length !== 2) return
		updateConnectivity = bindWorkerConnectivity(decoded.data.online ?? navigator.onLine)
		const broker = brokerHostClient(brokerPort, brokerControl, hostId, {
			onOverdue: () => self.postMessage({ type: 'FAILED' }),
			onBlocked: () => self.postMessage({ type: 'FAILED' })
		})
		const accountStore = createClipperAccountStore({ serverUrl, scope, environment })
		const input = options.account({
			...jazzSessionConfiguration(decoded.data),
			onNewerBuild: () => host?.send({ type: 'NEWER_BUILD', build: self.location.href }),
			store: accountStore,
			runtimeSources: { browserWorkerHost: broker }
		})
		const runtime = createActor(createSessionRuntimeMachine<AccountCapabilities>(), {
			input: input.native,
			...machineDiagnostics
		})
		const actor = createActor(workerHostMachine, {
			input: {
				session: createSessionRuntimeConnection(runtime, input.native.binding),
				parsePhrase: input.parsePhrase,
				signOut: input.signOut,
				closeAccountStore: accountStore.close,
				closeBroker: broker.close,
				brokerIdentity: broker.host.identity,
				callbackAttempt: decoded.data.callbackAttempt,
				authReturned: () => self.postMessage({ type: 'AUTH_RETURNED' })
			},
			...machineDiagnostics
		})
		host = actor
		const attachment = options.attach?.(actor)
		const publish = () => {
			attachment?.publish()
			if (actor.getSnapshot().matches('failed') || actor.getSnapshot().context.closeIssue) {
				self.postMessage({ type: 'FAILED', issue: actor.getSnapshot().context.closeIssue })
				return
			}
			self.postMessage({
				type: 'RECOVERY_SCOPE',
				recovery: selectWorkerRecoveryScope(actor.getSnapshot())
			})
			const projection = projectRuntime(actor.getSnapshot())
			const revision = projection.library
				? JSON.stringify(projection.library.scope) + ':' + projection.library.readerRevision
				: ''
			if (projection.library && revision === sentReader) projection.library.reader = undefined
			sentReader = revision
			self.postMessage(projection)
		}
		actor.subscribe({
			next: publish,
			complete: () => {
				attachment?.close()
				const result = actor.getSnapshot().output
				if (!result) {
					self.postMessage({ type: 'FAILED', issue: { stage: 'realm', reason: 'custody' } })
					return
				}
				const url = result.redirect
				self.postMessage(
					result.reloadFrom
						? { type: 'RELOAD_PAGE', build: result.reloadFrom }
						: url
							? { type: 'NAVIGATE', url }
							: { type: 'CLOSED' }
				)
			},
			error: () => self.postMessage({ type: 'FAILED' })
		})
		actor.start()
		runtime.start()
	}
}
