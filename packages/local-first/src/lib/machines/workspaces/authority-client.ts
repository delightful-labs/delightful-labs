import { readAuthorityJson } from './authority-json.js'
export { createAuthorityClientOperation } from './authority-client-operation.js'
export type {
	AuthorityClientCompletion,
	AuthorityClientResult,
	AuthorityClientSettlement,
	AuthorityClientConfiguration
} from './authority-client-operation.js'

export type AuthorityClientRequest = Readonly<{
	endpoint: string
	accountId: string
	body: unknown
	/** A selected native I/O deadline; timeout leaves write settlement unknown. */
	timeoutMs?: number
}>
/** One authenticated, non-cacheable HTTP exchange with bounded native body cleanup.
 * Consumer parsing must validate its schema and exact operation identity. The
 * owning chart decides readiness, interpretation, interruption and status lookup. */
export async function requestAuthority<Reply>(
	request: AuthorityClientRequest,
	parse: (body: unknown) => Reply | undefined
): Promise<Reply> {
	const signal = AbortSignal.timeout(request.timeoutMs ?? 30_000)
	const response = await fetch(request.endpoint, {
		signal,
		method: 'POST',
		credentials: 'include',
		cache: 'no-store',
		redirect: 'error',
		referrerPolicy: 'no-referrer',
		headers: { 'Content-Type': 'application/json', 'x-delightful-account-id': request.accountId },
		body: JSON.stringify(request.body)
	})
	try {
		if (!response.ok && response.status !== 401) throw new Error('Unconfirmed authority reply')
		if (response.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
			throw new Error('Unconfirmed authority reply')
		const reply = parse(await readAuthorityJson(response.body, signal))
		if (reply === undefined) throw new Error('Unconfirmed authority reply')
		return reply
	} finally {
		await response.body?.cancel().catch(() => {})
	}
}
