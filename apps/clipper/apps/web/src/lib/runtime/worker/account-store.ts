import { CLIPPER_ENVIRONMENT } from '../../contracts/account.js'
import { accountRegistryUrl } from 'jazz-tools'
import { z } from 'zod'
import { createIndexedDbAccountStore } from 'delightful-local-first/backend/jazz/account-store/indexeddb'

const configuration = z.strictObject({
	serverUrl: z.url().max(8192),
	environment: z.string().max(8192).optional()
})
export type ClipperAccountStoreConfiguration = z.infer<typeof configuration>

/** Match the SDK's endpoint scope in every web, popup, and offscreen realm.
 * Origin isolation is native IndexedDB behavior; deployment/env isolation is the key. */
export function clipperAccountStoreBinding(input: ClipperAccountStoreConfiguration) {
	const parsed = configuration.safeParse(input)
	if (!parsed.success) throw new Error('Invalid Clipper account storage binding')
	let registry: string
	try {
		const endpoint = new URL(parsed.data.serverUrl)
		if (endpoint.protocol === 'ws:') endpoint.protocol = 'http:'
		if (endpoint.protocol === 'wss:') endpoint.protocol = 'https:'
		const scope = `${endpoint.origin}${endpoint.pathname.replace(/\/+$/, '')}`
		registry = accountRegistryUrl(endpoint.href, scope)
	} catch {
		throw new Error('Invalid Clipper account storage binding')
	}
	return {
		databaseName: 'delightful-clipper-account-selection',
		key: JSON.stringify([registry, parsed.data.environment ?? CLIPPER_ENVIRONMENT])
	}
}

/** DLF owns native transactions, bounded admission, settlement, and close.
 * Hosts close their actual SDK session before awaiting this store's receipt. */
export function createClipperAccountStore(
	input: ClipperAccountStoreConfiguration,
	factory?: IDBFactory
) {
	return createIndexedDbAccountStore({
		...clipperAccountStoreBinding(input),
		...(factory === undefined ? {} : { factory })
	})
}
