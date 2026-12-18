import type { Db } from 'jazz-tools'
import type { Jazz } from 'jazz-tools/backend'
import { getJazzBackendClient } from 'delightful-local-first/backend/jazz/hosted-client'

export type PublicationBackend = {
	db: Db
	accountFor: (request: Request) => Promise<string | null>
}
/** Native backend database and canonical request identity for publication actors. */
export async function publicationBackend(jazz: Jazz): Promise<PublicationBackend> {
	const client = await getJazzBackendClient(jazz)
	return {
		db: client.db,
		accountFor: async (request) => (await jazz.sessionFor(request))?.user ?? null
	}
}
