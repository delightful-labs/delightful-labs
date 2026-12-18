import { expect, it, vi } from 'vitest'
import { createWorkerRecoveryBinding, replyWithRecoveryPhrase } from './recovery-phrase.js'

function fixture() {
	let current = { identityId: 'A', generation: 1 }
	let reply: MessagePort | undefined
	const send = vi.fn((_scope, port: MessagePort) => {
		reply = port
	})
	const binding = createWorkerRecoveryBinding({
		observe: (publish) => {
			publish(current)
			return () => {}
		},
		current: () => current,
		select: (view) => view,
		send
	})
	let scope: import('../contracts/recovery-phrase.js').RecoveryScope = { kind: 'unavailable' }
	binding.source.subscribe((value) => {
		scope = value
	})()
	function captured(value: typeof scope) {
		if (value.kind !== 'available') throw new Error('Missing test scope')
		return value
	}
	return {
		...binding,
		scope: captured(scope),
		send,
		replace: () => {
			current = { identityId: 'A', generation: 3 }
		},
		reply: () => {
			if (!reply) throw new Error('Missing test port')
			return reply
		}
	}
}
it('uses a private native port and the bounded shared reply for a current scope', async () => {
	const f = fixture()
	const phrase = f.capability.readPhrase(f.scope)
	await replyWithRecoveryPhrase(f.reply(), async () => 'synthetic private phrase')
	await expect(phrase).resolves.toBe('synthetic private phrase')
	expect(f.send).toHaveBeenCalledOnce()
})
it('rejects late A → B → A replies without reissuing a read', async () => {
	const f = fixture()
	const phrase = f.capability.readPhrase(f.scope)
	f.replace()
	await replyWithRecoveryPhrase(f.reply(), async () => 'private old phrase')
	await expect(phrase).rejects.toThrow('Recovery unavailable')
	expect(f.send).toHaveBeenCalledOnce()
})
it('closes private read ports on interaction cancellation', async () => {
	const f = fixture(),
		controller = new AbortController()
	const phrase = f.capability.readPhrase(f.scope, controller.signal)
	controller.abort()
	await expect(phrase).rejects.toThrow('Recovery unavailable')
	await replyWithRecoveryPhrase(f.reply(), async () => 'late private phrase')
	expect(f.send).toHaveBeenCalledOnce()
})
it.each(['', 'x'.repeat(8193)])(
	'refuses malformed worker secrets without exposing their value',
	async (value) => {
		const f = fixture(),
			phrase = f.capability.readPhrase(f.scope)
		await replyWithRecoveryPhrase(f.reply(), async () => value)
		await expect(phrase).rejects.toThrow(new Error('Recovery unavailable'))
	}
)
