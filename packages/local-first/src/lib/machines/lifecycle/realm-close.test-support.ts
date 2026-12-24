import { createActor, SimulatedClock } from 'xstate'
import { vi } from 'vitest'
import { createSessionRuntimeConnection } from '../identity/session-runtime.js'
import { sessionRuntimeFixture } from '../identity/session-runtime.test-support.js'
import { realmCloseMachine } from './realm-close.js'

export function realmCloseFixture(
	acquisition?: Promise<void>,
	options?: {
		clock?: SimulatedClock
		closePolicy?: { acquisitionMs?: number; sessionCloseMs?: number }
	}
) {
	const native = sessionRuntimeFixture()
	if (acquisition)
		native.open.mockImplementation(async () => {
			await acquisition
			return native.resource
		})
	const closeStore = vi.fn(async () => {})
	const identity = { scope: 'broker', requestId: 'broker-proof' }
	const closeBroker = vi.fn(async () => identity)
	const realm = createActor(realmCloseMachine, {
		...(options?.clock ? { clock: options.clock } : {}),
		input: {
			session: createSessionRuntimeConnection(native.actor, native.input.binding),
			closeAccountStore: closeStore,
			broker: { identity, close: closeBroker },
			...(options?.closePolicy ? { closePolicy: options.closePolicy } : {})
		}
	})
	return {
		...native,
		owner: native.actor,
		actor: realm,
		closeStore,
		closeBroker,
		identity,
		start: () => {
			native.actor.start()
			realm.start()
		},
		stop: () => {
			realm.stop()
			native.actor.stop()
		}
	}
}
