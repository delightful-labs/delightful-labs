import { createNoteDraftStore } from '../../notes/drafts.js'
import { isOnline } from '../../offline/connectivity.js'
import { createImageCapability } from '../../images/browser.js'
import { openSearchWorker } from '../../search/browser.js'
import type { LibraryCapability } from '../../contracts/library.js'
import { createActor, toPromise } from 'xstate'
import { createArticleWorkerHostMachine } from '../../machines/capture/article-worker-host.js'
import { openArticleWorkerBrowser } from '../../machines/capture/article-worker-browser.js'
import { readCaptureResponse } from '../../machines/capture/article-worker-io.js'
import { machineDiagnostics } from '../../diagnostics/inspect.js'
import { debugEnabled } from '../../diagnostics/logger.js'
import type { LibraryRecords } from './records.js'
import { createEpubImportMachine } from '../../epub/import-machine.js'
/** Binding only. The library owns saving, worker lifetime and SDK leaf resources. */
export function createLibraryCapability(
	records: LibraryRecords,
	_libraryId: string,
	request: (
		mode: 'resolve' | 'extract' | 'asset',
		body: unknown,
		signal: AbortSignal
	) => Promise<Response>,
	cacheNamespace: string
): LibraryCapability {
	const epubImport = createEpubImportMachine({
		libraryId: records.articles.libraryId,
		isCurrent: records.isCurrent,
		lookup: records.epubs.lookup,
		spawnStorage: (spawn, input) => spawn(records.epubs.stage, { input }),
		spawnRestore: (spawn, input) => spawn(records.articles.organization.machine, { input }),
		openParser: () =>
			new Worker(new URL('../../runtime/worker/epub-parser-worker.ts', import.meta.url), {
				type: 'module'
			})
	})
	const workerMachine = createArticleWorkerHostMachine({
		libraryId: records.articles.libraryId,
		isCurrent: records.isCurrent,
		debug: debugEnabled,
		online: isOnline,
		open: (report) => openArticleWorkerBrowser(records, report),
		network: (call, signal) => readCaptureResponse(request, call, signal, records.isCurrent),
		lookup: async (call) =>
			call.method === 'document'
				? { method: 'document', exists: await records.hasDocument(call.operationId) }
				: { method: 'intent', exists: await records.hasIntent(call.operationId) },
		save: (spawn, input) => spawn(records.articles.saveMachine, { input }),
		failure: (spawn, input) => spawn(records.articles.failure, { input })
	})
	return {
		subscribeTags: records.articles.organization.subscribeTags,
		bookReader: records.bookReader,
		spawnEpubImport: (spawn, input) => spawn(epubImport, { input }),
		reader: records.reader.capability,
		publicationCleanup: records.publicationCleanup,
		annotations: {
			...records.annotations,
			recovery: {
				store: createNoteDraftStore(cacheNamespace, _libraryId),
				libraryId: _libraryId,
				writerId: crypto.randomUUID()
			}
		},
		images: createImageCapability(records.images.capability, request),
		spawnFakeData: (spawn) =>
			spawn(records.fakeData(import.meta.env.PUBLIC_FAKE_DATA === 'true'), { input: undefined }),
		libraryId: records.articles.libraryId,
		search: {
			isCurrent: records.isCurrent,
			libraryId: cacheNamespace + ':' + records.articles.libraryId,
			load: records.searchDocuments,
			observe: records.observeSearch,
			open: openSearchWorker
		},
		spawnOrganization: (spawn, request) =>
			spawn(records.articles.organization.machine, { input: request }),
		isCurrent: records.isCurrent,
		read: records.readCapabilities,
		subscribe: records.articles.subscribe,
		spawnSave: (spawn, input) => spawn(records.articles.saveMachine, { input }),
		worker: (report) => {
			const actor = createActor(workerMachine, {
				input: { report },
				...machineDiagnostics
			}).start()
			const stopped = toPromise(actor).then(() => {})
			return {
				send: (event) => {
					if (actor.getSnapshot().status === 'active') actor.send(event)
				},
				stop: () => {
					if (actor.getSnapshot().status === 'active') actor.send({ type: 'STOP' })
					return stopped
				}
			}
		}
	}
}
