import { readBoundedBody } from 'delightful-local-first/http/body'
import { z } from 'zod'

export const publicationHeaders = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }
export const publicationFailure = (status: number) =>
	new Response(null, { status, headers: publicationHeaders })

export function isPublicationPost(request: Request, origin: string) {
	return (
		request.method === 'POST' &&
		!request.headers.has('authorization') &&
		request.headers.get('origin') === origin &&
		new URL(request.url).origin === origin
	)
}

export function isJsonRequest(request: Request) {
	return (
		request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() === 'application/json'
	)
}

/** Shared ordered admission for publication preview and mutation requests. */
export function publicationAdmission(request: Request, origin: string) {
	if (request.signal.aborted) return 'disconnected'
	if (!isPublicationPost(request, origin)) return 'forbidden'
	if (!isJsonRequest(request)) return 'invalid'
	return 'readingInput'
}

/** One bounded native stream read; its request chart owns admission and lifetime. */
export async function readPublicationInput<Schema extends z.ZodType>(
	request: Request,
	signal: AbortSignal,
	schema: Schema,
	limit: number
) {
	const bytes = await readBoundedBody(request.body, { maxBytes: limit, signal })
	const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
	return schema.parse(value)
}
