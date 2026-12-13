import { expect, it, vi } from 'vitest'
import { isBodyLimitError, readBoundedBody } from './body.js'

it('combines native chunks at the exact byte limit and releases the reader', async () => {
	const bytes = new TextEncoder().encode('a😀')
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			controller.enqueue(bytes.slice(0, 3))
			controller.enqueue(bytes.slice(3))
			controller.close()
		}
	})
	expect(
		await readBoundedBody(body, { maxBytes: 5, signal: new AbortController().signal })
	).toEqual(bytes)
	expect(body.locked).toBe(false)
})

it('refuses oversized bodies, cancels the source and releases its lock', async () => {
	const cancel = vi.fn()
	const body = new ReadableStream<Uint8Array>({
		start: (controller) => controller.enqueue(new Uint8Array(6)),
		cancel
	})
	const result = readBoundedBody(body, { maxBytes: 5, signal: new AbortController().signal })
	await expect(result).rejects.toSatisfy(isBodyLimitError)
	expect(cancel).toHaveBeenCalledOnce()
	expect(body.locked).toBe(false)
})

it('drains the original native cancellation promise before reporting abort', async () => {
	const cancelled = Promise.withResolvers<void>(),
		release = Promise.withResolvers<void>()
	const controller = new AbortController()
	const body = new ReadableStream<Uint8Array>({
		cancel: () => {
			cancelled.resolve()
			return release.promise
		}
	})
	let settled = false
	const result = readBoundedBody(body, { maxBytes: 5, signal: controller.signal })
	const checked = expect(
		result.finally(() => {
			settled = true
		})
	).rejects.toMatchObject({ name: 'AbortError' })
	try {
		controller.abort()
		await cancelled.promise
		await Promise.resolve()
		expect(settled).toBe(false)
		expect(body.locked).toBe(true)
	} finally {
		release.resolve()
		await checked
	}
	expect(body.locked).toBe(false)
})

it('releases an already aborted read without consuming input', async () => {
	const cancel = vi.fn()
	const controller = new AbortController()
	controller.abort()
	const body = new ReadableStream<Uint8Array>({ cancel })
	await expect(
		readBoundedBody(body, { maxBytes: 5, signal: controller.signal })
	).rejects.toMatchObject({ name: 'AbortError' })
	expect(cancel).toHaveBeenCalledOnce()
	expect(body.locked).toBe(false)
})

it('preserves stream failures without classifying them as byte-limit errors', async () => {
	const failure = new RangeError('source failure')
	const body = new ReadableStream<Uint8Array>({
		start: (controller) => controller.error(failure)
	})
	await expect(
		readBoundedBody(body, { maxBytes: 5, signal: new AbortController().signal })
	).rejects.toBe(failure)
	expect(isBodyLimitError(failure)).toBe(false)
	expect(body.locked).toBe(false)
})
