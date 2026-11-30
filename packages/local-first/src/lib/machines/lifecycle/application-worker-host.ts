import { createCallbackLogic, setup, types } from 'xstate'
import type {
	ApplicationHostCustody,
	ApplicationHostPostReceipt,
	ApplicationHostFailure,
	ApplicationHostWorker,
	ApplicationWorkerHostInput
} from '../../contracts/application-worker-host.js'

/** Native transport lifetime only; it never owns or replays domain operations. */
export function createApplicationWorkerHost<Request, Reply>() {
	type Input = ApplicationWorkerHostInput<Request, Reply>
	type Command =
		| { type: 'OPEN' | 'INITIALIZE' | 'CLOSE' }
		| { type: 'RELEASE'; reason: 'closed' | 'unavailable' }
		| {
				type: 'POST'
				message: Request
				transfers?: Transferable[]
				settle?: (receipt: ApplicationHostPostReceipt) => void
		  }
		| { type: 'DELIVER' | 'DISCARD'; token: object }
	const native = createCallbackLogic<Command, Input>(({ input, receive, sendBack }) => {
		// Only exact native handles and receipts live in this private closure.
		let worker: ApplicationHostWorker | undefined
		let adapterRelease: (() => void) | undefined
		let initialization: { message: unknown; transfers?: Transferable[] } | undefined
		const releases: (() => void)[] = [],
			errors: unknown[] = []
		const pending = new Map<object, MessageEvent<Reply>>(),
			ports = new Set<MessagePort>()
		let released = false,
			handedOff = false
		const fail = (reason: ApplicationHostFailure) => sendBack({ type: 'FAULT', reason })
		const own = (release: () => void) => releases.push(release)
		const registerPort = (port: MessagePort) => {
			if (!ports.has(port)) {
				ports.add(port)
				own(() => {
					port.close()
					ports.delete(port)
				})
			}
			return port
		}

		function discard(event: MessageEvent<Reply>) {
			for (const port of event.ports) {
				try {
					port.close()
					ports.delete(port)
				} catch (error) {
					errors.push(error)
				}
			}
		}
		function handoff() {
			if (released || handedOff) return
			handedOff = true
			const receipt: ApplicationHostCustody = {
				worker,
				ports: [...ports],
				errors: [...errors],
				disposeAfterClosure: () => release('closed')
			}
			input.retainDetached(receipt)
		}
		function release(reason: 'closed' | 'unavailable') {
			if (released) return true
			for (const event of pending.values()) discard(event)
			pending.clear()
			for (const dispose of releases.splice(0).reverse()) {
				try {
					dispose()
				} catch (error) {
					errors.push(error)
				}
			}
			try {
				worker?.terminate()
			} catch (error) {
				errors.push(error)
			}
			if (reason === 'closed' && errors.length === 0) {
				try {
					adapterRelease?.()
				} catch (error) {
					errors.push(error)
				}
			}

			if (errors.length) {
				handoff()
				return false
			}
			released = true
			return true
		}
		const message = (event: MessageEvent<Reply>) => {
			if (released || handedOff) {
				discard(event)
				return
			}
			for (const port of event.ports) ports.add(port)
			try {
				const classification = input.classify(event)
				const accepted =
					classification.kind === 'message' || classification.kind === 'control'
						? (classification.acceptedPorts ?? [])
						: []
				if (
					event.ports.some((port) => !accepted.includes(port)) ||
					accepted.some((port) => !event.ports.includes(port))
				) {
					discard(event)
					fail('protocol')
					return
				}
				if (classification.kind === 'closed') sendBack({ type: 'HOST_CLOSED' })
				else if (classification.kind === 'failed') fail('worker')
				else {
					const token = {}
					pending.set(
						token,
						classification.data === undefined
							? event
							: new MessageEvent('message', { data: classification.data, ports: [...event.ports] })
					)
					sendBack({ type: classification.kind === 'control' ? 'CONTROL' : 'DATA', token })
				}
			} catch {
				discard(event)
				fail('protocol')
			}
		}
		receive((command) => {
			if (command.type === 'OPEN') {
				try {
					const register = <Value extends ApplicationHostWorker>(candidate: Value): Value => {
						if (worker && worker !== candidate) {
							own(() => candidate.terminate())
							throw new Error('Application host acquired more than one primary Worker')
						}
						worker = candidate
						return candidate
					}
					const opened = input.open({ worker: register, port: registerPort, own })
					const bound = register(opened.worker)
					adapterRelease = opened.release
					own(() => {
						opened.worker.onmessage = null
						opened.worker.onerror = null
						opened.worker.onmessageerror = null
					})
					bound.onmessage = message
					bound.onerror = () => fail('worker')
					bound.onmessageerror = () => fail('message')
					initialization = input.configure({
						worker: bound,
						post: (message) => sendBack({ type: 'SEND', message }),
						own,
						channel: () => {
							const channel = new MessageChannel()
							registerPort(channel.port1)
							registerPort(channel.port2)
							return channel
						}
					})
					sendBack({ type: 'BOUND' })
				} catch {
					sendBack({ type: 'ACQUISITION_FAILED' })
				}
				return
			}
			if (command.type === 'RELEASE') {
				sendBack({ type: release(command.reason) ? 'RELEASED' : 'RELEASE_FAILED' })
				return
			}
			if (command.type === 'DELIVER' || command.type === 'DISCARD') {
				const event = pending.get(command.token)
				if (!event) return
				pending.delete(command.token)
				if (command.type === 'DISCARD') discard(event)
				else {
					try {
						const delivered = input.message(event)
						for (const port of event.ports) ports.delete(port)
						if (delivered?.kind === 'closed') sendBack({ type: 'HOST_CLOSED' })
					} catch {
						discard(event)
						fail('delivery')
					}
				}
				return
			}
			try {
				if (!worker) throw new Error('Missing application Worker')
				if (command.type === 'INITIALIZE') {
					if (!initialization) throw new Error('Missing application initialization')
					worker.postMessage(initialization.message, initialization.transfers ?? [])
					initialization = undefined
					sendBack({ type: 'INITIALIZED' })
				} else if (command.type === 'CLOSE') input.postClose(worker)
				else if (command.type === 'POST') {
					worker.postMessage(command.message, command.transfers ?? [])
					command.settle?.({ kind: 'posted' })
				}
			} catch {
				if (command.type === 'POST') command.settle?.({ kind: 'unknown' })
				fail(command.type === 'INITIALIZE' ? 'initialization' : 'post')
			}
		})
		return handoff
	})
	return setup({
		schemas: {
			input: types<Input>(),
			context: types<{ input: Input }>(),
			output: types<{ outcome: 'closed' | 'unavailable' }>(),
			tags: types<'accepts-posts'>(),
			events: {
				SEND: types<{
					message: Request
					transfers?: Transferable[]
					settle?: (receipt: ApplicationHostPostReceipt) => void
				}>(),
				DETACH: types(),
				SHUTDOWN: types(),
				FAULT: types<{ reason: ApplicationHostFailure }>(),
				BOUND: types(),
				ACQUISITION_FAILED: types(),
				INITIALIZED: types(),
				HOST_CLOSED: types(),
				DATA: types<{ token: object }>(),
				CONTROL: types<{ token: object }>(),
				RELEASED: types(),
				RELEASE_FAILED: types()
			},
			children: { native: types<import('xstate').ActorRefFrom<typeof native>>() }
		},
		actors: { native }
	}).createMachine({
		context: ({ input }) => ({ input }),
		initial: 'owning',
		output: ({ event }) => event.output,
		states: {
			owning: {
				invoke: { id: 'native', src: 'native', input: ({ context }) => context.input },
				initial: 'acquiring',
				on: {
					DETACH: {},
					SEND: ({ event }, enq) => enq(() => event.settle?.({ kind: 'refused' })),
					CONTROL: ({ event }, enq) =>
						enq.sendTo('native', { type: 'DELIVER', token: event.token }),
					DATA: ({ event }, enq) => enq.sendTo('native', { type: 'DISCARD', token: event.token }),
					HOST_CLOSED: { target: '.releasing' },
					FAULT: ({ context, event }, enq) => {
						enq(() => context.input.failed(event.reason))
						return { target: '.faulted' }
					}
				},
				states: {
					acquiring: {
						entry: (_, enq) => enq.sendTo('native', { type: 'OPEN' }),
						on: {
							BOUND: { target: 'initializing' },
							ACQUISITION_FAILED: ({ context }, enq) => {
								enq(() => context.input.failed('acquisition'))
								return { target: 'releasingPartial' }
							}
						}
					},
					initializing: {
						entry: (_, enq) => enq.sendTo('native', { type: 'INITIALIZE' }),
						on: { INITIALIZED: { target: 'attached' } }
					},
					attached: {
						tags: ['accepts-posts'],
						on: {
							SEND: ({ event }, enq) => enq.sendTo('native', { ...event, type: 'POST' }),
							DATA: ({ event }, enq) =>
								enq.sendTo('native', { type: 'DELIVER', token: event.token }),
							DETACH: { target: 'detached' },
							SHUTDOWN: { target: 'draining' }
						}
					},
					detached: { on: { SHUTDOWN: { target: 'draining' } } },
					faulted: { on: { SHUTDOWN: { target: 'draining' }, FAULT: {} } },
					draining: {
						entry: (_, enq) => enq.sendTo('native', { type: 'CLOSE' }),
						on: {
							SHUTDOWN: {},
							DETACH: {},
							FAULT: ({ context, event }, enq) => {
								enq(() => context.input.failed(event.reason))
								return { target: 'drainFailed' }
							}
						}
					},
					drainFailed: { on: { SHUTDOWN: {}, DETACH: {}, FAULT: {} } },
					releasing: {
						entry: (_, enq) => enq.sendTo('native', { type: 'RELEASE', reason: 'closed' }),
						on: {
							RELEASED: { target: '#application-host-closed' },
							RELEASE_FAILED: { target: 'blocked' },
							HOST_CLOSED: {},
							FAULT: {}
						}
					},
					releasingPartial: {
						entry: (_, enq) => enq.sendTo('native', { type: 'RELEASE', reason: 'unavailable' }),
						on: {
							RELEASED: { target: '#application-host-unavailable' },
							RELEASE_FAILED: { target: 'blocked' },
							HOST_CLOSED: {},
							FAULT: {}
						}
					},
					blocked: {
						entry: ({ context }, enq) => enq(() => context.input.failed('release')),
						on: { HOST_CLOSED: {}, FAULT: {} }
					}
				}
			},
			closed: {
				id: 'application-host-closed',
				type: 'final',
				output: () => ({ outcome: 'closed' }),
				entry: ({ context }, enq) => enq(context.input.closed)
			},
			unavailable: {
				id: 'application-host-unavailable',
				type: 'final',
				output: () => ({ outcome: 'unavailable' })
			}
		}
	})
}
