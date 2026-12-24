import { describe, expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import {
	createSharingClipboardReplyMachine,
	type SharingClipboardHost
} from './sharing-clipboard.js'

function pendingWrite() {
	let resolve: (() => void) | undefined
	let reject: (() => void) | undefined
	const promise = new Promise<void>((done, failed) => {
		resolve = done
		reject = () => failed(new Error('Clipboard unavailable'))
	})
	return { promise, resolve: () => resolve?.(), reject: () => reject?.() }
}
function fixture(current = true) {
	let observer: ((current: boolean) => void) | undefined
	const released = vi.fn()
	const host = {
		subscribe: vi.fn<SharingClipboardHost['subscribe']>((notify) => {
			observer = notify
			notify(current)
			return () => {
				observer = undefined
				released()
			}
		}),
		write: vi.fn<SharingClipboardHost['write']>(async () => {}),
		manual: vi.fn<SharingClipboardHost['manual']>(),
		reply: vi.fn<SharingClipboardHost['reply']>(),
		close: vi.fn<SharingClipboardHost['close']>()
	}
	const actor = createActor(createSharingClipboardReplyMachine(host))
	return { host, actor, released, observe: (value: boolean) => observer?.(value) }
}

describe('sharing clipboard reply', () => {
	it('acknowledges a native write once, then closes the port and scope observation', async () => {
		const f = fixture()
		f.actor.start()
		expect(await toPromise(f.actor)).toEqual({ outcome: 'completed', hostFailed: false })
		expect(f.host.write).toHaveBeenCalledOnce()
		expect(f.host.manual).not.toHaveBeenCalled()
		expect(f.host.reply).toHaveBeenCalledExactlyOnceWith('completed')
		expect(f.host.close).toHaveBeenCalledOnce()
		expect(f.released).toHaveBeenCalledOnce()
		expect(f.host.reply.mock.invocationCallOrder[0]).toBeLessThan(
			f.host.close.mock.invocationCallOrder[0] ?? 0
		)
	})
	it('rejects an unavailable scope before any clipboard or manual effect', async () => {
		const f = fixture(false)
		f.actor.start()
		expect(await toPromise(f.actor)).toEqual({ outcome: 'failed', hostFailed: false })
		expect(f.host.write).not.toHaveBeenCalled()
		expect(f.host.manual).not.toHaveBeenCalled()
		expect(f.host.reply).toHaveBeenCalledExactlyOnceWith('failed')
		expect(f.host.close).toHaveBeenCalledOnce()
	})
	it('offers manual copying when the native write fails in the same scope', async () => {
		const f = fixture()
		f.host.write.mockRejectedValue(new Error('Clipboard unavailable'))
		f.actor.start()
		expect(await toPromise(f.actor)).toEqual({ outcome: 'manual', hostFailed: false })
		expect(f.host.manual).toHaveBeenCalledOnce()
		expect(f.host.reply).toHaveBeenCalledExactlyOnceWith('manual')
		expect(f.host.close).toHaveBeenCalledOnce()
	})
	for (const returnsToScope of [false, true]) {
		it(`drains a pending write and rejects stale manual output (scope returns: ${returnsToScope})`, async () => {
			const f = fixture()
			const write = pendingWrite()
			f.host.write.mockReturnValue(write.promise)
			f.actor.start()
			f.observe(false)
			if (returnsToScope) f.observe(true)
			expect(f.actor.getSnapshot().status).toBe('active')
			expect(f.host.reply).not.toHaveBeenCalled()
			expect(f.host.close).not.toHaveBeenCalled()
			expect(f.released).not.toHaveBeenCalled()
			write.reject()
			expect(await toPromise(f.actor)).toEqual({ outcome: 'failed', hostFailed: false })
			expect(f.host.write).toHaveBeenCalledOnce()
			expect(f.host.manual).not.toHaveBeenCalled()
			expect(f.host.reply).toHaveBeenCalledExactlyOnceWith('failed')
			expect(f.host.close).toHaveBeenCalledOnce()
			expect(f.released).toHaveBeenCalledOnce()
		})
	}
	it('reports an issued successful write honestly after scope loss', async () => {
		const f = fixture()
		const write = pendingWrite()
		f.host.write.mockReturnValue(write.promise)
		f.actor.start()
		f.observe(false)
		write.resolve()
		expect(await toPromise(f.actor)).toEqual({ outcome: 'completed', hostFailed: false })
		expect(f.host.manual).not.toHaveBeenCalled()
		expect(f.host.reply).toHaveBeenCalledExactlyOnceWith('completed')
	})
	it('does not acknowledge manual output that lost its scope during delivery', async () => {
		const f = fixture()
		f.host.write.mockRejectedValue(new Error('Clipboard unavailable'))
		f.host.manual.mockImplementation(() => f.observe(false))
		f.actor.start()
		expect(await toPromise(f.actor)).toEqual({ outcome: 'failed', hostFailed: false })
		expect(f.host.reply).toHaveBeenCalledExactlyOnceWith('failed')
		expect(f.host.close).toHaveBeenCalledOnce()
	})
	for (const effect of [
		'subscribe',
		'manual',
		'reply',
		'close'
	] satisfies (keyof SharingClipboardHost)[]) {
		it(`closes and reports a host failure when ${effect} throws`, async () => {
			const f = fixture()
			f.host.write.mockRejectedValue(new Error('Clipboard unavailable'))
			f.host[effect].mockImplementation(() => {
				throw new Error('Private host failure')
			})
			f.actor.start()
			const result = await toPromise(f.actor)
			expect(result.hostFailed).toBe(true)
			expect(f.host.close).toHaveBeenCalledOnce()
			expect(JSON.stringify(result)).not.toContain('Private')
		})
	}
})
