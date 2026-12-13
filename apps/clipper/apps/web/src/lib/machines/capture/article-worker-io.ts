import { isBodyLimitError, readBoundedBody } from 'delightful-local-first/http/body'
import type { WorkerCall, RpcReply } from '../../contracts/article-worker.js'
export async function readCaptureResponse(
	request: (mode: 'resolve' | 'extract', body: unknown, signal: AbortSignal) => Promise<Response>,
	call: Extract<WorkerCall, { method: 'resolve' | 'extract' }>,
	signal: AbortSignal,
	isCurrent: () => boolean
): Promise<RpcReply> {
	signal.throwIfAborted()
	const response = await request(
		call.method,
		{ protocolVersion: 1, operationId: call.requestId, url: call.url },
		signal
	)
	const bytes = await readResponseBytes(response, signal, isCurrent)
	return { method: call.method, bytes, status: response.status }
}
export function readResponseBytes(
	response: Response,
	signal: AbortSignal,
	isCurrent: () => boolean,
	limit = 5 * 1024 * 1024
) {
	return readCurrentResponse(response, signal, isCurrent, limit).finally(() =>
		response.body?.cancel().catch(() => {})
	)
}

async function readCurrentResponse(
	response: Response,
	signal: AbortSignal,
	isCurrent: () => boolean,
	limit: number
) {
	signal.throwIfAborted()
	if (!isCurrent()) throw new Error('scopeChanged')
	let bytes: Uint8Array
	try {
		bytes = await readBoundedBody(response.body, { maxBytes: limit, signal })
	} catch (error) {
		if (isBodyLimitError(error)) throw new Error('sourceTooLarge')
		throw error
	}
	if (!isCurrent()) throw new Error('scopeChanged')
	return bytes
}
