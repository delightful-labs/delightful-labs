import { createActor } from 'xstate'
import { vi } from 'vitest'
import { sessionRuntimeMachine } from './session-runtime.js'
import type {
	SessionRuntimeObservation,
	SessionRuntimeResource,
	SessionRuntimeInput
} from '../../contracts/session-runtime.js'

export function sessionRuntimeFixture() {
	let publish: (value: SessionRuntimeObservation) => void = () => {}
	let fail = () => {}
	const signedOut: Extract<SessionRuntimeObservation, { status: 'signed-out' }> = {
		status: 'signed-out',
		binding: {}
	}
	const unsubscribe = vi.fn(() => {})
	const close = vi.fn(async () => {})
	const changeIdentity = vi.fn<SessionRuntimeResource['changeIdentity']>(async () => 'completed')
	const observe = vi.fn<SessionRuntimeResource['observe']>((notify, failed) => {
		publish = notify
		fail = failed
		notify(signedOut)
		return unsubscribe
	})
	const resource: SessionRuntimeResource = { observe, close, changeIdentity }
	const open = vi.fn(async () => resource)
	const input: SessionRuntimeInput = { binding: {}, capability: { open } }
	const actor = createActor(sessionRuntimeMachine, { input })
	return {
		actor,
		signedOut,
		input,
		open,
		resource,
		observe,
		close,
		changeIdentity,
		unsubscribe,
		publish: (value: SessionRuntimeObservation) => publish(value),
		fail: () => fail()
	}
}
