import { expect, it } from 'vitest'
import { createActor, createAsyncLogic, setup, types, toPromise, waitFor } from 'xstate'
import { libraryMachine, selectLibraryView } from '../../src/lib/machines/capture/library.js'
import { testLibraryCapability } from '../../src/lib/machines/capture/library.test-support.js'
import type { EpubImportInput } from '../../src/lib/epub/import-machine.js'
import type { EpubImportOutcome } from '../../src/lib/epub/contracts.js'

function fixture() {
	const completion = Promise.withResolvers<EpubImportOutcome>()
	let admissions = 0,
		shutdowns = 0
	const work = createAsyncLogic({ run: () => completion.promise })
	const child = setup({
		schemas: {
			input: types<EpubImportInput>(),
			context: types<{ result: EpubImportOutcome | undefined }>(),
			output: types<EpubImportOutcome>(),
			events: { SHUTDOWN: types() },
			children: { work: types<import('xstate').ActorRefFrom<typeof work>>() }
		},
		actors: { work }
	}).createMachine({
		context: { result: undefined },
		initial: 'running',
		output: ({ context }) => {
			if (!context.result) throw new Error('Missing controlled import result')
			return context.result
		},
		states: {
			running: {
				invoke: {
					id: 'work',
					src: 'work',
					onDone: ({ event }) => ({ target: 'done', context: { result: event.output } })
				},
				on: {
					SHUTDOWN: (_, enq) => {
						enq(() => {
							shutdowns++
						})
					}
				}
			},
			done: { type: 'final' }
		}
	})
	const candidate = {
		id: crypto.randomUUID(),
		title: 'Book',
		submittedUrl: 'https://example.com/',
		finalUrl: 'https://example.com/',
		text: '',
		html: '',
		provenance: '{}',
		imagesMissing: false
	}
	const actor = createActor(libraryMachine, {
		input: testLibraryCapability(candidate, {
			spawnEpubImport: (spawn, input) => {
				admissions++
				return spawn(child, { input })
			}
		})
	}).start()
	const operationId = crypto.randomUUID()
	const command = {
		type: 'IMPORT_EPUB',
		operationId,
		file: new Blob(['archive'])
	} satisfies import('../../src/lib/contracts/library.js').LibraryEvent
	actor.send(command)
	return { actor, completion, command, operationId, counts: () => ({ admissions, shutdowns }) }
}

it('admits one import, retains unknown identity and refuses automatic replacement', async () => {
	const f = fixture()
	f.actor.send({ ...f.command, operationId: crypto.randomUUID() })
	expect(f.counts().admissions).toBe(1)
	f.completion.resolve({ result: { kind: 'unknown', operationId: f.operationId }, receipts: [] })
	await waitFor(f.actor, (snapshot) => snapshot.matches({ running: { epubImport: 'unknown' } }))
	expect(selectLibraryView(f.actor.getSnapshot()).epubImport).toMatchObject({
		canImport: false,
		busy: false,
		result: { kind: 'unknown', operationId: f.operationId },
		canCancel: false,
		href: undefined,
		message: {
			text: 'We couldn’t confirm whether your changes were saved. Check them before trying again.',
			variant: 'error'
		}
	})
	f.actor.send({ ...f.command, operationId: crypto.randomUUID() })
	expect(f.counts().admissions).toBe(1)
	f.actor.send({ type: 'SHUTDOWN' })
	expect(await toPromise(f.actor)).toEqual({ outcome: 'released' })
})

it('suppresses a successful child completion that was already racing with cancellation', async () => {
	const f = fixture()
	f.actor.send({ type: 'CANCEL_IMPORT', operationId: f.operationId })
	f.completion.resolve({
		result: {
			kind: 'available',
			operationId: f.operationId,
			documentId: crypto.randomUUID(),
			source: 'imported'
		},
		receipts: []
	})
	await waitFor(f.actor, (snapshot) => snapshot.matches({ running: { epubImport: 'idle' } }))
	expect(selectLibraryView(f.actor.getSnapshot()).epubImport?.result).toEqual({
		kind: 'cancelled',
		operationId: f.operationId
	})
	f.actor.send({ type: 'SHUTDOWN' })
	await toPromise(f.actor)
})

it('correlates cancellation and waits for the outstanding import before library shutdown', async () => {
	const f = fixture()
	expect(selectLibraryView(f.actor.getSnapshot()).epubImport).toMatchObject({
		canCancel: true,
		message: { text: 'Importing book', variant: 'info' }
	})
	f.actor.send({ type: 'CANCEL_IMPORT', operationId: crypto.randomUUID() })
	expect(f.counts().shutdowns).toBe(0)
	f.actor.send({ type: 'CANCEL_IMPORT', operationId: f.operationId })
	expect(selectLibraryView(f.actor.getSnapshot()).epubImport?.canCancel).toBe(false)
	f.actor.send({ type: 'SHUTDOWN' })
	await Promise.resolve()
	expect(f.counts().shutdowns).toBe(1)
	expect(f.actor.getSnapshot().status).toBe('active')
	f.completion.resolve({ result: { kind: 'cancelled', operationId: f.operationId }, receipts: [] })
	expect(await toPromise(f.actor)).toEqual({ outcome: 'released' })
	expect(f.actor.getSnapshot().context.epubRequest).toBeUndefined()
	expect(selectLibraryView(f.actor.getSnapshot()).epubImport).toBeUndefined()
})

for (const code of ['limitExceeded', 'parserFailed'])
	it(`projects ${code} feedback and permits an explicit new import`, async () => {
		const f = fixture()
		f.completion.resolve({
			result: {
				kind: 'failed',
				operationId: f.operationId,
				code: code === 'limitExceeded' ? 'limitExceeded' : 'parserFailed'
			},
			receipts: []
		})
		await waitFor(f.actor, (snapshot) => snapshot.matches({ running: { epubImport: 'idle' } }))
		expect(selectLibraryView(f.actor.getSnapshot()).epubImport).toMatchObject({
			canImport: true,
			canCancel: false,
			href: undefined,
			message: {
				text:
					code === 'limitExceeded' ? 'book exceeds the current save limit.' : 'book unavailable',
				variant: 'error'
			}
		})
		f.actor.send({ type: 'SHUTDOWN' })
		await toPromise(f.actor)
	})

it('projects the available book destination selected by the import owner', async () => {
	const f = fixture(),
		documentId = crypto.randomUUID()
	f.completion.resolve({
		result: { kind: 'available', operationId: f.operationId, documentId, source: 'existing' },
		receipts: []
	})
	await waitFor(f.actor, (snapshot) => snapshot.matches({ running: { epubImport: 'idle' } }))
	expect(selectLibraryView(f.actor.getSnapshot()).epubImport).toMatchObject({
		operationId: f.operationId,
		href: `/books/${documentId}`,
		message: undefined,
		canImport: true
	})
	f.actor.send({ type: 'SHUTDOWN' })
	await toPromise(f.actor)
})
