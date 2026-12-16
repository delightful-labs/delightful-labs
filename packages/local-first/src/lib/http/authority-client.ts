import { readBoundedBody } from './body.js'
export { projectInvitationAuthorityReply } from './invitation-reply.js'
export { createAuthorityClientOperation } from '../machines/workspaces/authority-client-operation.js'
export type {
	AuthorityClientCompletion,
	AuthorityClientResult,
	AuthorityClientSettlement,
	AuthorityClientConfiguration
} from '../machines/workspaces/authority-client-operation.js'

export type AuthorityClientRequest = Readonly<{
	endpoint: string
	accountId: string
	body: unknown
	/** Native short-lived proof, read afresh for this exchange; never retained in workflow state. */
	deviceAccountProof?: string | null
	/** A selected native I/O deadline; timeout leaves write settlement unknown. */
	timeoutMs?: number
}>
/** One authenticated, non-cacheable HTTP exchange with bounded native body cleanup.
 * Consumer parsing must validate its schema and exact operation identity. The
 * owning chart decides readiness, interpretation, interruption and status lookup.
 * Errors propagate to that operation owner; the finalizer releases the response. */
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
		headers: {
			'Content-Type': 'application/json',
			'x-delightful-account-id': request.accountId,
			...(request.deviceAccountProof
				? { Authorization: `Bearer ${request.deviceAccountProof}` }
				: {})
		},
		body: JSON.stringify(request.body)
	})
	return readAuthorityReply(response, signal, parse).finally(() =>
		response.body?.cancel().catch(() => {})
	)
}

async function readAuthorityReply<Reply>(
	response: Response,
	signal: AbortSignal,
	parse: (body: unknown) => Reply | undefined
): Promise<Reply> {
	if (!response.ok && response.status !== 401) throw new Error('Unconfirmed authority reply')
	if (response.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
		throw new Error('Unconfirmed authority reply')
	const bytes = await readBoundedBody(response.body, { maxBytes: 16_384, signal })
	const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
	const reply = parse(value)
	if (reply === undefined) throw new Error('Unconfirmed authority reply')
	return reply
}
