import { createJazzClient } from 'jazz-tools/client'
import { createClipperAccountStore } from '../../src/lib/runtime/worker/account-store.js'
import { fixtureServerUrl } from '../browser-account-store.js'

// Credentials stay in this disposable browser realm, never assertions or logs.
let original:
	| { accountId: string; selections: Map<string, string>; getItem: Storage['getItem'] }
	| undefined
let legacyReads = 0
export async function seedLegacySelection() {
	const serverUrl = fixtureServerUrl()
	const session = await createJazzClient({
		serverUrl,
		env: 'clipper',
		initial: 'device',
		client: () => import('jazz-tools/local-first'),
		localFirst: 'now',
		driver: { type: 'memory' }
	})
	try {
		const accountId = session.getSnapshot().user?.accountId
		const key = Object.keys(localStorage).find((key) =>
			key.startsWith('jazz-account-selection-v1:')
		)
		const selection = key ? localStorage.getItem(key) : undefined
		if (!accountId || !key || !selection) throw new Error('Legacy fixture unavailable')
		const webKey = `jazz-account-selection-v2:${encodeURIComponent(serverUrl)}:clipper`
		localStorage.setItem(webKey, selection)
		original = {
			accountId,
			selections: new Map([
				[key, selection],
				[webKey, selection]
			]),
			getItem: Storage.prototype.getItem
		}
	} finally {
		await session.close()
	}
	const getItem = Storage.prototype.getItem
	Storage.prototype.getItem = function (key) {
		if (key.startsWith('jazz-account-selection-')) {
			legacyReads++
			throw new Error('Legacy selection reads are excluded from the new store')
		}
		return getItem.call(this, key)
	}
}

export async function inspectCutover() {
	if (!original) throw new Error('Legacy fixture unavailable')
	Storage.prototype.getItem = original.getItem
	const store = createClipperAccountStore({ serverUrl: fixtureServerUrl() })
	const session = await createJazzClient({
		serverUrl: fixtureServerUrl(),
		env: 'clipper',
		store,
		client: () => import('jazz-tools/local-first'),
		localFirst: 'now',
		driver: { type: 'memory' }
	})
	try {
		const accountId = session.getSnapshot().user?.accountId
		return {
			freshIdentity: accountId !== undefined && accountId !== original.accountId,
			legacyReads,
			legacyUntouched: [...original.selections].every(
				([key, value]) => localStorage.getItem(key) === value
			)
		}
	} finally {
		await session.close()
		await store.close()
	}
}
