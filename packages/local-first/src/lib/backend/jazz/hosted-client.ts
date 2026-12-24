import type { BackendClientSession, Jazz } from 'jazz-tools/backend'

// Jazz owns these native clients and closes them on host shutdown. This cache
// shares one explicitly opened backend client across the host's server capabilities.
const clients = new WeakMap<Jazz, Promise<BackendClientSession>>()
export function getJazzBackendClient(jazz: Jazz): Promise<BackendClientSession> {
	const existing = clients.get(jazz)
	if (existing) return existing
	const opening = jazz.createClient()
	clients.set(jazz, opening)
	void opening.catch(() => {
		if (clients.get(jazz) === opening) clients.delete(jazz)
	})
	return opening
}

export type JazzRequestAuthority = Pick<Jazz, 'sessionFor'> &
	Pick<BackendClientSession, 'withAttribution'>
/** Bind native request verification and attributed views to the same SDK host. */
export function jazzRequestAuthority(jazz: Jazz): JazzRequestAuthority {
	return {
		sessionFor: (request, options) => jazz.sessionFor(request, options),
		withAttribution: async (session) => (await getJazzBackendClient(jazz)).withAttribution(session)
	}
}

/** One native backend database, owned and closed by its Jazz host. */
export async function getJazzBackendDb(jazz: Jazz) {
	return (await getJazzBackendClient(jazz)).db
}
