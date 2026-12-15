/** Imported external IDs encode [provider account identity, transaction identity]. */
export function importedProviderIdentity(
	externalId: string | null | undefined
): string | undefined {
	if (!externalId) return undefined
	try {
		const identity: unknown = JSON.parse(externalId)
		if (
			Array.isArray(identity) &&
			identity.length === 2 &&
			typeof identity[0] === 'string' &&
			typeof identity[1] === 'string'
		)
			return identity[0]
	} catch {
		// Malformed legacy provenance cannot establish a provider/account match.
	}
	return undefined
}
