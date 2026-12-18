const limitExceeded = Symbol('body-limit-exceeded')

/** Distinguish our byte limit from errors raised by the stream itself. */
export function isBodyLimitError(error: unknown): boolean {
	return error instanceof RangeError && error.cause === limitExceeded
}

/** One bounded native I/O operation, invoked by the caller's workflow owner.
 * Native pipeTo owns locking, abort propagation and cancellation settlement.
 * Decoding, schemas and HTTP policy stay with callers. */
export async function readBoundedBody(
	body: ReadableStream<Uint8Array> | null,
	{ maxBytes, signal }: { maxBytes: number; signal: AbortSignal }
): Promise<Uint8Array> {
	if (!body) throw new Error('Missing body')
	const chunks: Uint8Array[] = []
	let size = 0
	await body.pipeTo(
		new WritableStream<Uint8Array>({
			write(chunk) {
				size += chunk.byteLength
				if (size > maxBytes) throw new RangeError('Body too large', { cause: limitExceeded })
				chunks.push(chunk)
			}
		}),
		{ signal }
	)
	signal.throwIfAborted()
	const bytes = new Uint8Array(size)
	let offset = 0
	for (const chunk of chunks) {
		bytes.set(chunk, offset)
		offset += chunk.byteLength
	}
	return bytes
}
