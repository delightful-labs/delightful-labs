/// <reference lib="webworker" />
import { createActor, setup, types } from 'xstate'
import { z } from 'zod'
import {
	createEpubImportMachine,
	type EpubImportCapability
} from '../../src/lib/epub/import-machine.js'

declare const self: DedicatedWorkerGlobalScope
type StorageInput = Parameters<EpubImportCapability['spawnStorage']>[1]
type StorageResult =
	import('delightful-local-first/workspace/creation/contracts').WorkspaceCreationResult<
		import('../../src/lib/epub/storage.js').EpubStorageDraft,
		import('../../src/lib/contracts/storage.js').SyncReceipt
	>
// This fixture stops at the native storage boundary. Native persistence and
// cancellation are qualified separately against production schemas/permissions.
const decline = setup({
	schemas: {
		input: types<StorageInput>(),
		context: types<StorageInput>(),
		output: types<StorageResult>(),
		events: { SHUTDOWN: types() }
	}
}).createMachine({
	context: ({ input }) => input,
	initial: 'done',
	output: ({ context }) => ({
		attempt: context.attempt,
		outcome: 'blocked',
		reason: 'fixture-storage-boundary',
		settlement: { kind: 'notStarted' }
	}),
	states: { done: { type: 'final' } }
})
self.addEventListener(
	'message',
	(event: MessageEvent<unknown>) => {
		const file = z.instanceof(Blob).parse(event.data)
		let staged:
			| { chapters: number; resources: number; bytes: number; archiveHash: string }
			| undefined
		const machine = createEpubImportMachine({
			libraryId: crypto.randomUUID(),
			isCurrent: () => true,
			lookup: async () => null,
			openParser: () => {
				const worker = new Worker(
					new URL('../../src/lib/runtime/worker/epub-parser-worker.ts', import.meta.url),
					{ type: 'module' }
				)
				self.postMessage({ type: 'PARSER_STARTED' })
				return worker
			},
			spawnStorage: (spawn, input) => {
				const draft = input.attempt.draft
				staged = {
					chapters: draft.chapters.length,
					resources: draft.assets.length,
					bytes: draft.archive.byteLength,
					archiveHash: draft.archiveHash
				}
				return spawn(decline, { input })
			},
			spawnRestore: () => {
				throw new Error('Unexpected restore')
			}
		})
		const actor = createActor(machine, {
			input: { file, operationId: crypto.randomUUID(), generation: 1 }
		})
		self.addEventListener('message', (command: MessageEvent<unknown>) => {
			if (command.data === 'CANCEL') actor.send({ type: 'SHUTDOWN' })
		})
		actor.subscribe({
			next: (snapshot) => {
				if (snapshot.status === 'done')
					self.postMessage({
						type: 'DONE',
						result: snapshot.output.result,
						staged,
						windowPresent: typeof window !== 'undefined'
					})
			},
			error: () => self.postMessage({ type: 'ERROR' })
		})
		actor.start()
	},
	{ once: true }
)
