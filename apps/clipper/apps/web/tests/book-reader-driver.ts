import { openApplicationClient } from '../src/lib/runtime/worker/client.js'
import type { LibraryRender } from '../src/lib/runtime/worker/views.js'
import { fixtureServerUrl } from './browser-account-store.js'
import { z } from 'zod'

/** Test gesture host. Parsing and storage use the actual application/parser Workers. */
export async function importBook(bytes: number[]) {
	const ready = Promise.withResolvers<LibraryRender | undefined>()
	const imported = Promise.withResolvers<string | undefined>()
	const closed = Promise.withResolvers<boolean>()
	const operationId = crypto.randomUUID()
	let scope: string | undefined
	const failed = () => {
		ready.resolve(undefined)
		imported.resolve(undefined)
		closed.resolve(false)
	}
	const host = openApplicationClient({
		appId: import.meta.env.PUBLIC_JAZZ_APP_ID,
		serverUrl: fixtureServerUrl(),
		createWorker: () => {
			const worker = new Worker(
				new URL('../src/lib/runtime/worker/application.worker.ts', import.meta.url),
				{ type: 'module' }
			)
			worker.addEventListener('message', (event: MessageEvent<unknown>) => {
				const reply = z.object({ type: z.enum(['CLOSED', 'FAILED']) }).safeParse(event.data)
				if (reply.success) {
					if (reply.data.type === 'CLOSED') closed.resolve(true)
					else failed()
				}
			})
			return { worker, release: () => worker.terminate() }
		},
		publish: (view) => {
			const library = view.library
			if (library?.view.epubImport?.canImport) ready.resolve(library)
			const result = library?.view.epubImport?.result
			if (library?.scope === scope && result?.operationId === operationId)
				imported.resolve(result.kind === 'available' ? result.documentId : undefined)
		},
		recovery: () => {},
		failed
	})
	let id: string | undefined,
		released = false
	try {
		const library = await ready.promise
		if (!library) throw new Error('Import fixture library unavailable')
		scope = library.scope
		host.post({
			type: 'LIBRARY',
			scope,
			requestId: crypto.randomUUID(),
			event: { type: 'IMPORT_EPUB', operationId, file: new Blob([new Uint8Array(bytes)]) }
		})
		id = await imported.promise
	} finally {
		host.close()
		released = await closed.promise
	}
	if (!released) throw new Error('Import fixture host did not close cleanly')
	if (!id) throw new Error('Import fixture failed')
	return id
}
