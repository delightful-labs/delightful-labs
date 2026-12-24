import { isBodyLimitError, readBoundedBody } from 'delightful-local-first/http/body'
import { captureRequestSchema } from '../../contracts/capture-input.js'
import { CaptureError } from './errors.js'
import { sourceUrl } from './destination.js'
export async function readCaptureInput(request: Request, signal: AbortSignal) {
	if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
		throw new CaptureError('invalidInput', 400)
	if (!request.body) throw new CaptureError('invalidInput', 400)
	let body: Uint8Array
	try {
		body = await readBoundedBody(request.body, { maxBytes: 16_384, signal })
	} catch (error) {
		if (isBodyLimitError(error)) throw new CaptureError('invalidInput', 413)
		throw error
	}
	let input: unknown
	try {
		input = JSON.parse(new TextDecoder().decode(body))
	} catch {
		throw new CaptureError('invalidInput', 400)
	}
	const parsed = captureRequestSchema.safeParse(input)
	if (!parsed.success) throw new CaptureError('invalidInput', 400)
	return { operationId: parsed.data.operationId, url: sourceUrl(parsed.data.url).href }
}
