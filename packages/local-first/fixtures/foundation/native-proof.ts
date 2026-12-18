import { expect, type Browser } from '@playwright/test'
import { z } from 'zod'

export const elapsed = 2 * 60 * 60 * 1000

/** Advance only this disposable browser's broker clock; keep the real OS clock untouched. */
export async function ageBroker(browser: Browser, origin: string) {
	const cdp = await browser.newBrowserCDPSession()
	try {
		const { targetInfos } = z
			.object({
				targetInfos: z.array(z.object({ targetId: z.string(), type: z.string(), url: z.string() }))
			})
			.parse(await cdp.send('Target.getTargets'))
		const brokers = targetInfos.filter(
			(target) =>
				target.type === 'shared_worker' &&
				target.url.startsWith(origin + '/') &&
				target.url.includes('jazz-broker-worker')
		)
		expect(brokers).toHaveLength(1)
		const target = brokers[0]
		if (!target) throw new Error('Expected the disposable broker')
		const { sessionId } = z
			.object({ sessionId: z.string() })
			.parse(await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: false }))
		const result = Promise.withResolvers<void>()
		const receive = (event: { sessionId: string; message: string }) => {
			if (event.sessionId !== sessionId) return
			const message = z
				.object({
					id: z.number().optional(),
					error: z.unknown().optional(),
					result: z.object({ exceptionDetails: z.unknown().optional() }).optional()
				})
				.parse(JSON.parse(event.message))
			if (message.id !== 1) return
			if (message.error || message.result?.exceptionDetails)
				result.reject(new Error('Broker test clock failed'))
			else result.resolve()
		}
		cdp.on('Target.receivedMessageFromTarget', receive)
		try {
			await cdp.send('Target.sendMessageToTarget', {
				sessionId,
				message: JSON.stringify({
					id: 1,
					method: 'Runtime.evaluate',
					params: {
						expression: `(() => { const now = Date.now.bind(Date); Date.now = () => now() + ${elapsed}; })()`
					}
				})
			})
			await result.promise
		} finally {
			cdp.off('Target.receivedMessageFromTarget', receive)
			await cdp.send('Target.detachFromTarget', { sessionId })
		}
	} finally {
		await cdp.detach()
	}
}

export async function expectUnansweredAuthority(proxy: {
	observed: { opened: number; clientBytes: number }
}) {
	await expect
		.poll(() => ({
			opened: proxy.observed.opened > 0,
			sent: proxy.observed.clientBytes > 0
		}))
		.toEqual({ opened: true, sent: true })
}
