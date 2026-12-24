import { createClipperAccountStore } from '../src/lib/runtime/worker/account-store.js'

/** Test-only Window SDK host sharing production account selection persistence. */
export function browserAccountStore(serverUrl: string) {
	const store = createClipperAccountStore({ serverUrl })
	return { store, close: store.close }
}

export function fixtureServerUrl() {
	const configured = import.meta.env.PUBLIC_JAZZ_SERVER_URL
	return new URL(configured === 'same-origin' ? '/jazz' : configured, location.origin).href
}
