import { accountRegistryUrl } from 'jazz-tools'
import { z } from 'zod'

const configuration = z.strictObject({
	serverUrl: z.url().max(8192),
	environment: z.string().max(8192).optional()
})
const explicit = configuration.extend({ scope: z.string().trim().min(1).max(8192) })
export type JazzAccountStoreConfiguration = z.infer<typeof configuration>
export type ScopedJazzAccountStoreConfiguration = z.infer<typeof explicit>

/** Namespace values preserve each consumer's existing account selection keys.
 * Only endpoint-derived scopes normalize WS schemes; explicit scopes use Jazz's
 * own canonicalization, preserving even repeated endpoint separators. */
function resolveAccountConfiguration(
	input: JazzAccountStoreConfiguration | ScopedJazzAccountStoreConfiguration,
	namespace: {
		environment: string
		scope: 'explicit' | 'endpoint'
		error: string
	}
) {
	try {
		const parsed = (namespace.scope === 'explicit' ? explicit : configuration).parse(input)
		const endpoint = new URL(parsed.serverUrl)
		if (namespace.scope === 'endpoint') {
			if (endpoint.protocol === 'ws:') endpoint.protocol = 'http:'
			if (endpoint.protocol === 'wss:') endpoint.protocol = 'https:'
		}
		const scope =
			'scope' in parsed && typeof parsed.scope === 'string'
				? parsed.scope
				: `${endpoint.origin}${endpoint.pathname.replace(/\/+$/, '')}`
		const registry = accountRegistryUrl(endpoint.href, scope)
		return {
			registry,
			serverUrl: endpoint.href,
			scope,
			environment: parsed.environment ?? namespace.environment
		}
	} catch {
		throw new Error(namespace.error)
	}
}

type Namespace = Parameters<typeof resolveAccountConfiguration>[1]
export function jazzAccountConfiguration(
	input: JazzAccountStoreConfiguration | ScopedJazzAccountStoreConfiguration,
	namespace: Namespace
) {
	const { registry: _registry, ...configuration } = resolveAccountConfiguration(input, namespace)
	return configuration
}
export function jazzAccountStoreBinding(
	input: JazzAccountStoreConfiguration | ScopedJazzAccountStoreConfiguration,
	namespace: Namespace & { databaseName: string }
) {
	const configuration = resolveAccountConfiguration(input, namespace)
	return {
		databaseName: namespace.databaseName,
		key: JSON.stringify([configuration.registry, configuration.environment])
	}
}

/** A derived storage scope is not a legacy SDK override: an endpoint client must
 * let Jazz discover/locate account founding, including restored identities. */
export function jazzSessionConfiguration(input: {
	serverUrl: string
	environment: string
	legacyAccountScope?: string | undefined
}) {
	return {
		serverUrl: input.serverUrl,
		env: input.environment,
		...(input.legacyAccountScope ? { scope: input.legacyAccountScope } : {})
	}
}
