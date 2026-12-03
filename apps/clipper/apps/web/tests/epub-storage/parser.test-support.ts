import type { BrowserJobWorker } from 'delightful-local-first/worker/browser-job'
import { epubParserRequestSchema } from '../../src/lib/epub/contracts.js'

/** Controlled transport only; native transaction tests use the production storage owners. */
export function parserTransport() {
	const posted = Promise.withResolvers<ReturnType<typeof epubParserRequestSchema.parse>>()
	let terminated = 0
	const worker: BrowserJobWorker = {
		onmessage: null,
		onerror: null,
		onmessageerror: null,
		postMessage: (value: unknown) => posted.resolve(epubParserRequestSchema.parse(value)),
		terminate: () => {
			terminated++
		}
	}
	return {
		worker,
		posted: posted.promise,
		terminated: () => terminated,
		reply: (data: unknown) => {
			if (worker.onmessage)
				Reflect.apply(worker.onmessage, worker, [new MessageEvent('message', { data })])
		}
	}
}
