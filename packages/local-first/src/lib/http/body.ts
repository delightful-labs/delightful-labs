const limitExceeded = Symbol('body-limit-exceeded')

/** Distinguish our byte limit from errors raised by the stream itself. */
export function isBodyLimitError(error: unknown): boolean {
	return error instanceof RangeError && error.cause === limitExceeded
}

/** One bounded native I/O operation, invoked by the caller's workflow owner.
 * The supplied signal cancels pending reads; settlement drains cancellation and
 * releases the reader lock. Decoding, schemas and HTTP policy stay with callers.
 * RangeError identifies the byte limit before allocating the combined body. */
export async function readBoundedBody(
	body: ReadableStream<Uint8Array> | null,
	{ maxBytes, signal }: { maxBytes: number; signal: AbortSignal }
): Promise<Uint8Array> {
	const reader = body?.getReader()
	if (!reader) throw new Error('Missing body')
	const chunks: Uint8Array[] = []
	let size = 0
	let cancellation: Promise<void> | undefined
	const cancel = () => (cancellation ??= reader.cancel().catch(() => {}))
	signal.addEventListener('abort', cancel, { once: true })
	try {
		signal.throwIfAborted()
		for (;;) {
			const result = await reader.read()
			signal.throwIfAborted()
			if (result.done) break
			size += result.value.length
			if (size > maxBytes) throw new RangeError('Body too large', { cause: limitExceeded })
			chunks.push(result.value)
		}
		const bytes = new Uint8Array(size)
		let offset = 0
		for (const chunk of chunks) {
			bytes.set(chunk, offset)
			offset += chunk.length
		}
		return bytes
	} finally {
		signal.removeEventListener('abort', cancel)
		await cancel()
		reader.releaseLock()
	}
}
