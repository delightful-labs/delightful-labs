/** A bounded native body read. No authentication, policy or application work lives here. */
export async function readAuthorityJson(
	body: ReadableStream<Uint8Array> | null,
	signal?: AbortSignal
): Promise<unknown> {
	const reader = body?.getReader()
	if (!reader) throw new Error('Missing request body')
	const chunks: Uint8Array[] = []
	let size = 0
	const cancel = () => {
		void reader.cancel().catch(() => {})
	}
	signal?.addEventListener('abort', cancel, { once: true })
	try {
		signal?.throwIfAborted()
		for (;;) {
			const result = await reader.read()
			signal?.throwIfAborted()
			if (result.done) break
			size += result.value.length
			if (size > 16_384) throw new Error('Request body too large')
			chunks.push(result.value)
		}
		const bytes = new Uint8Array(size)
		let offset = 0
		for (const chunk of chunks) {
			bytes.set(chunk, offset)
			offset += chunk.length
		}
		return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
	} finally {
		signal?.removeEventListener('abort', cancel)
		await reader.cancel().catch(() => {})
		reader.releaseLock()
	}
}
