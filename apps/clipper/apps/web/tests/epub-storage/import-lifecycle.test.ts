import { expect, it } from 'vitest'
import * as fc from 'fast-check'
import { propertyTest, assertTestCoverage, type TestSut } from '@xstate/test'
import { createActor, setup, toPromise, types, type EventFrom, type SnapshotFrom } from 'xstate'
import { createEpubImportMachine } from '../../src/lib/epub/import-machine.js'
import { newDocument } from '../../src/lib/capture/document-schema.js'
import type { Document } from '../../src/lib/capture/document-schema.js'

// Independent delivery obligation: withdrawing while a read is outstanding must
// still drain it, and its eventual success/error cannot make the book available.
const contract = setup({
	schemas: {
		context: types<{ result: 'pending' | 'available' | 'cancelled' | 'failed' }>(),
		events: { CANCEL: types(), SCOPE: types(), REPLY: types<{ failed: boolean }>(), PULSE: types() }
	}
}).createMachine({
	initial: 'pending',
	context: { result: 'pending' },
	states: {
		pending: {
			on: {
				CANCEL: { target: 'withdrawing' },
				SCOPE: { target: 'withdrawing' },
				PULSE: {},
				REPLY: ({ event }) => ({
					target: 'settled',
					context: { result: event.failed ? 'failed' : 'available' }
				})
			}
		},
		withdrawing: {
			on: {
				CANCEL: {},
				SCOPE: {},
				PULSE: {},
				REPLY: { target: 'settled', context: { result: 'cancelled' } }
			}
		},
		settled: { on: { CANCEL: {}, SCOPE: {}, PULSE: {}, REPLY: {} } }
	}
})
const libraryId = 'e0e0e0e0-1234-4567-8910-e0e0e0e0e0e0'
const sut: TestSut<SnapshotFrom<typeof contract>, EventFrom<typeof contract>> = {
	create: async () => {
		const selected = Promise.withResolvers<void>(),
			completion = Promise.withResolvers<Document | null>()
		let current = true,
			parserStarts = 0,
			writes = 0,
			document: Document | undefined
		const machine = createEpubImportMachine({
			libraryId,
			isCurrent: () => current,
			lookup: (identity) => {
				document = {
					...newDocument(identity.documentId, libraryId, null),
					epub: {
						id: identity.epubId,
						archiveHash: identity.archiveHash,
						sourceBytes: identity.sourceBytes,
						metadata: {
							title: 'Book',
							creator: '',
							language: '',
							identifier: '',
							direction: 'ltr'
						},
						spine: [{ path: 'chapter.xhtml', index: 0, linear: true }],
						preparationVersion: 'structural-1',
						navigation: []
					}
				}
				selected.resolve()
				return completion.promise
			},
			openParser: () => {
				parserStarts++
				throw new Error('Exact lookup must skip parsing')
			},
			spawnStorage: () => {
				writes++
				throw new Error('Unexpected storage')
			},
			spawnRestore: () => {
				writes++
				throw new Error('Unexpected restore')
			}
		})
		const actor = createActor(machine, {
			input: { file: new Blob(['archive bytes']), operationId: crypto.randomUUID(), generation: 1 }
		}).start()
		await selected.promise
		return {
			async send(event) {
				if (event.type === 'SCOPE') current = false
				if (event.type === 'CANCEL' || event.type === 'SCOPE') actor.send({ type: 'SHUTDOWN' })
				if (event.type === 'REPLY' && actor.getSnapshot().status === 'active') {
					if (event.failed) completion.reject(new Error('Native read failed'))
					else completion.resolve(document ?? null)
					await toPromise(actor)
				}
			},
			read: () => ({
				result:
					actor.getSnapshot().status === 'done'
						? actor.getSnapshot().output?.result.kind
						: 'pending'
			}),
			async dispose() {
				actor.send({ type: 'SHUTDOWN' })
				completion.resolve(document ?? null)
				await toPromise(actor)
				expect(parserStarts).toBe(0)
				expect(writes).toBe(0)
				expect(actor.getSnapshot().context.request).toBeUndefined()
				actor.stop()
			}
		}
	},
	projectModel: (snapshot) => snapshot.context
}
it('generates late reads, cancellation and scope loss without reviving import delivery', async () => {
	const { coverage } = await propertyTest(contract, {
		seed: 61202,
		numRuns: 100,
		maxCommands: 20,
		events: {
			CANCEL: fc.constant({}),
			SCOPE: fc.constant({}),
			PULSE: fc.constant({}),
			REPLY: fc.record({ failed: fc.boolean() })
		},
		sut,
		failures: { dir: '.xstate-test', key: 'clipper-epub-import' }
	})
	assertTestCoverage(coverage, { stateNodes: 1, eventTypes: 1, transitions: 1 })
})
