import { expect, it } from 'vitest'
import { relatedRead, settledReads } from './snapshot.js'

it('keeps a failed snapshot pending until its other issued read settles', async () => {
	let release: (() => void) | undefined
	const pending = new Promise<void>((resolve) => {
		release = resolve
	})
	let finished = false
	const snapshot = settledReads([
		relatedRead(() => {
			throw new Error('Read unavailable')
		}),
		relatedRead(() => pending)
	]).finally(() => {
		finished = true
	})
	const outcome = expect(snapshot).rejects.toThrow('Read unavailable')
	await Promise.resolve()
	await Promise.resolve()
	expect(finished).toBe(false)
	release?.()
	await outcome
})

it('preserves a heterogeneous native snapshot tuple without casting its values', async () => {
	const result: [number, string, null] = await settledReads([
		relatedRead(() => 4),
		relatedRead(async () => 'ready'),
		null
	])
	expect(result).toEqual([4, 'ready', null])
})
