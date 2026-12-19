import { expect } from '@playwright/test'

/** Common native-browser contract. Callers bind actual persistent browser launches,
 * domain assertions and authoritative reads; no SDK/session double is supplied. */
export async function qualifyColdOfflineWrite(input: {
	close: () => Promise<void>
	reopenOffline: () => Promise<void>
	write: () => Promise<void>
	read: () => Promise<void>
	reconnect: () => Promise<void>
}) {
	await input.close()
	const wentOfflineAt = Date.now()
	await input.reopenOffline()
	await input.write()
	await input.close()
	await input.reopenOffline()
	await input.read()
	// Both disposable authorities issue five-second native sessions.
	await expect.poll(() => Date.now() - wentOfflineAt).toBeGreaterThan(5_000)
	await input.reconnect()
}
