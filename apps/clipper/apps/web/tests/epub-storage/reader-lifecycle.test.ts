import { beforeAll, expect, it, vi } from 'vitest'
import * as fc from 'fast-check'
import { propertyTest, assertTestCoverage, type TestSut } from '@xstate/test'
import {
	createActor,
	setup,
	types,
	toPromise,
	waitFor,
	type SnapshotFrom,
	type EventFrom
} from 'xstate'
import { bookReaderMachine, selectBookReaderView } from '../../src/lib/epub/reader-machine.js'
import { readerBookSchema, type ReaderBook } from '../../src/lib/epub/reader-contracts.js'
import { draftFor } from './fixtures.js'

const firstId = '11111111-1234-4567-8910-111111111111',
	secondId = '22222222-1234-4567-8910-222222222222'
let draft: Awaited<ReturnType<typeof draftFor>>
beforeAll(async () => {
	draft = await draftFor(firstId)
})
// Delivery contract only: a new attachment supersedes old work; a close belongs
// to its attachment; scope loss withdraws all delivery permanently.
const contract = setup({
	schemas: {
		context: types<{
			generation: number
			active: number | undefined
			id: string | undefined
			kind: 'loading' | 'available' | 'unavailable' | 'idle'
		}>(),
		events: {
			OPEN: types<{ id: string }>(),
			REPLY: types<{ generation: number; failed: boolean }>(),
			CLOSE: types<{ generation: number }>(),
			SCOPE: types()
		}
	}
}).createMachine({
	initial: 'active',
	context: { generation: 1, active: 1, id: firstId, kind: 'loading' },
	states: {
		active: {
			on: {
				OPEN: ({ context, event }) => ({
					context: {
						generation: context.generation + 1,
						active: context.generation + 1,
						id: event.id,
						kind: 'loading'
					}
				}),
				REPLY: ({ context, event }) =>
					event.generation === context.active && context.kind === 'loading'
						? { context: { kind: event.failed ? 'unavailable' : 'available' } }
						: undefined,
				CLOSE: ({ context, event }) =>
					event.generation === context.active
						? { context: { active: undefined, id: undefined, kind: 'idle' } }
						: undefined,
				SCOPE: {
					target: 'closed',
					context: { generation: 0, active: undefined, id: undefined, kind: 'idle' }
				}
			}
		},
		closed: { on: { OPEN: {}, REPLY: {}, CLOSE: {}, SCOPE: {} } }
	}
})
const sut: TestSut<SnapshotFrom<typeof contract>, EventFrom<typeof contract>> = {
	create: async () => {
		let current = true,
			generation = 0
		const requests = new Map<
			number,
			{
				id: string
				requestId: string
				completion: ReturnType<typeof Promise.withResolvers<ReaderBook | null>>
			}
		>()
		const selected = new Map<number, ReturnType<typeof Promise.withResolvers<void>>>()
		const book = (id: string) =>
			readerBookSchema.parse({
				id,
				epub: {
					id,
					archiveHash: draft.archiveHash,
					sourceBytes: draft.prepared.sourceBytes,
					metadata: draft.prepared.publication.metadata,
					spine: draft.prepared.publication.chapters,
					navigation: draft.prepared.publication.navigation,
					preparationVersion: draft.prepared.preparationVersion
				}
			})
		const actor = createActor(bookReaderMachine, {
			input: {
				capability: {
					isCurrent: () => current,
					document: async (id, signal) => {
						const request = requests.get(generation)
						if (!request) throw new Error('Missing selected request')
						selected.get(generation)?.resolve()
						const row = await request.completion.promise
						signal.throwIfAborted()
						return row
					},
					chapter: async (book, path) => {
						const chapter = draft.chapters.find((entry) => entry.chapter.path === path)
						return chapter
							? { ...chapter.chapter, id: chapter.id, libraryId: firstId, epubId: book.epub.id }
							: null
					},
					metrics: async () =>
						draft.chapters.map(({ id, chapter }) => ({
							...chapter,
							id,
							extent: chapter.text.length
						})),
					resources: async (_book, paths) =>
						draft.prepared.resources.filter((resource) => paths.includes(resource.path))
				}
			}
		}).start()
		const open = async (id: string) => {
			generation++
			const completion = Promise.withResolvers<ReaderBook | null>(),
				admitted = Promise.withResolvers<void>(),
				requestId = crypto.randomUUID()
			requests.set(generation, { id, requestId, completion })
			selected.set(generation, admitted)
			actor.send({ type: 'OPEN_BOOK', id, requestId })
			await admitted.promise
		}
		await open(firstId)
		return {
			async send(event) {
				if (event.type === 'REPLY') {
					const request = requests.get(event.generation)
					if (event.failed) request?.completion.reject(new Error('Read failed'))
					else if (request) request.completion.resolve(book(request.id))
					if (request && event.generation === generation && actor.getSnapshot().matches('reading'))
						await waitFor(actor, (snapshot) => !snapshot.matches('reading'))
				} else if (event.type === 'OPEN' && current) await open(event.id)
				else if (event.type === 'CLOSE')
					actor.send({
						type: 'CLOSE_BOOK',
						requestId: requests.get(event.generation)?.requestId ?? crypto.randomUUID()
					})
				else if (event.type === 'SCOPE') {
					current = false
					actor.send({ type: 'SHUTDOWN' })
				}
				await new Promise<void>((resolve) => setTimeout(resolve, 0))
			},
			read: () => {
				const view = selectBookReaderView(actor.getSnapshot())
				return { generation: view.generation, id: view.target?.id, kind: view.kind }
			},
			async dispose() {
				actor.send({ type: 'SHUTDOWN' })
				for (const request of requests.values()) request.completion.resolve(null)
				await toPromise(actor)
				expect(actor.getSnapshot().context.content).toBeUndefined()
			}
		}
	},
	projectModel: ({ context }) => ({
		generation: context.generation,
		id: context.id,
		kind: context.kind
	})
}
it('generates attachment replacement, late results, stale close and scope loss', async () => {
	const { coverage } = await propertyTest(contract, {
		seed: 61203,
		numRuns: 100,
		maxCommands: 16,
		events: {
			OPEN: fc.record({ id: fc.constantFrom(firstId, secondId) }),
			REPLY: fc.record({ generation: fc.integer({ min: 1, max: 6 }), failed: fc.boolean() }),
			CLOSE: fc.record({ generation: fc.integer({ min: 1, max: 6 }) }),
			SCOPE: fc.constant({})
		},
		sut,
		failures: { dir: '.xstate-test', key: 'clipper-book-reader' }
	})
	assertTestCoverage(coverage, { stateNodes: 1, eventTypes: 1, transitions: 1 })
})

it('refuses malformed chapter targets before native reads', async () => {
	const document = vi.fn(async () => null)
	const actor = createActor(bookReaderMachine, {
		input: {
			capability: {
				isCurrent: () => true,
				document,
				metrics: async () => [],
				chapter: async () => null,
				resources: async () => null
			}
		}
	})
	actor.start()
	for (const chapter of ['../escape.xhtml', '/absolute.xhtml', '']) {
		actor.send({ type: 'OPEN_BOOK', id: firstId, requestId: crypto.randomUUID(), chapter })
		expect(selectBookReaderView(actor.getSnapshot())).toMatchObject({
			kind: 'unavailable',
			message: { text: 'book unavailable' }
		})
	}
	expect(document).not.toHaveBeenCalled()
	actor.send({ type: 'SHUTDOWN' })
	await toPromise(actor)
})
