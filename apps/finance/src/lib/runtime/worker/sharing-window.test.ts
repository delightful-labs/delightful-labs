import { afterEach, describe, expect, it, vi } from 'vitest'
import { writable } from 'svelte/store'
import { replyWithSharingClipboard } from './sharing-window.js'

const ports = new Set<MessagePort>()
afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	for (const port of ports) port.close()
	ports.clear()
})
function fixture() {
	const channel = new MessageChannel()
	ports.add(channel.port1)
	ports.add(channel.port2)
	const response = new Promise<unknown>((resolve) => {
		channel.port2.onmessage = (event: MessageEvent<unknown>) => resolve(event.data)
	})
	const write = vi.fn<(text: string) => Promise<void>>(async () => {})
	vi.stubGlobal('location', { origin: 'https://finance.example' })
	vi.stubGlobal('navigator', { clipboard: { writeText: write } })
	const request = {
		type: 'COPY_SHARING_LINK',
		invitationId: '11111111-1111-4111-8111-111111111111',
		code: 'a'.repeat(43)
	} satisfies Parameters<typeof replyWithSharingClipboard>[1]
	const expected = `https://finance.example/invitations/${request.invitationId}#${request.code}`
	const current = writable(true)
	const manual = vi.fn<(url: string) => void>()
	const failed = vi.fn()
	const close = vi.spyOn(channel.port1, 'close')
	return {
		write,
		current,
		manual,
		failed,
		close,
		response,
		expected,
		start: () => replyWithSharingClipboard(channel.port1, request, current, manual, failed)
	}
}

describe('Window sharing clipboard integration', () => {
	it('writes the private fragment URL and sends only an outcome over the real port', async () => {
		const f = fixture()
		f.start()
		expect(await f.response).toEqual({ outcome: 'completed' })
		expect(f.write).toHaveBeenCalledExactlyOnceWith(f.expected)
		expect(f.manual).not.toHaveBeenCalled()
		expect(f.failed).not.toHaveBeenCalled()
		expect(f.close).toHaveBeenCalledOnce()
	})
	it('delivers the same link manually when the browser refuses clipboard access', async () => {
		const f = fixture()
		f.write.mockRejectedValue(new Error('Not allowed'))
		f.start()
		expect(await f.response).toEqual({ outcome: 'manual' })
		expect(f.manual).toHaveBeenCalledExactlyOnceWith(f.expected)
		expect(f.close).toHaveBeenCalledOnce()
	})
	it('rejects a stale request without exposing its link', async () => {
		const f = fixture()
		f.current.set(false)
		f.start()
		expect(await f.response).toEqual({ outcome: 'failed' })
		expect(f.write).not.toHaveBeenCalled()
		expect(f.manual).not.toHaveBeenCalled()
		expect(f.close).toHaveBeenCalledOnce()
	})
	it('finishes the port and reports a failed manual delivery to the host', async () => {
		const f = fixture()
		f.write.mockRejectedValue(new Error('Not allowed'))
		f.manual.mockImplementation(() => {
			throw new Error('Delivery failed')
		})
		f.start()
		expect(await f.response).toEqual({ outcome: 'failed' })
		expect(f.failed).toHaveBeenCalledOnce()
		expect(f.close).toHaveBeenCalledOnce()
	})
})
