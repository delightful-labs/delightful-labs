import { beforeAll, afterAll, expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createPolicyTestApp } from 'jazz-tools/testing'
import type { PolicyTestApp, PolicyTestSession } from 'jazz-tools/testing'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { createLibraryRecords } from './records.js'
import { projectReaderState } from '../../reader/schema.js'
import {
	nativePreferencesSchema,
	preferencesFromNative,
	defaultPreferences
} from '../../reader/preferences.js'
import type { ReaderChange, ReaderDocumentState, ReadingPosition } from '../../reader/schema.js'
let fixture: PolicyTestApp
beforeAll(async () => {
	fixture = await createPolicyTestApp(app, permissions, expect)
})
afterAll(async () => {
	await fixture?.shutdown()
})
async function owner(name: string) {
	const session = {
		user_id: name,
		authMode: 'device-account',
		claims: {}
	} satisfies PolicyTestSession
	const db = fixture.as(session),
		id = fixture.accountFor(session)
	await db
		.upsert(app.libraries, id, { ownerId: id, bootstrapVersion: '1' })
		.wait({ tier: 'global' })
	const records = createLibraryRecords(db, id, () => true),
		documentId = crypto.randomUUID()
	const saved = await toPromise(
		createActor(records.saveMachine, {
			input: {
				operationId: documentId,
				title: 'Reading fixture',
				text: 'Readable content',
				bytes: new TextEncoder().encode('Readable content'),
				mediaType: 'text/plain'
			}
		}).start()
	)
	if (saved.kind !== 'saved') throw new Error('Expected saved content')
	await Promise.all(saved.receipts.map((receipt) => receipt.global()))
	return { db, id, records, documentId }
}
async function change(account: Awaited<ReturnType<typeof owner>>, draft: ReaderChange) {
	const operationId = crypto.randomUUID()
	const result = await toPromise(
		createActor(account.records.reader.stage, {
			input: {
				attempt: { operationId, workspaceId: operationId, membershipId: operationId, draft }
			}
		}).start()
	)
	if (result?.settlement.kind !== 'locallyPersisted')
		throw new Error('Expected local reading write')
	await result.settlement.workspace.global()
	return operationId
}
it('updates one native preference field without creating history and retains document progress', async () => {
	const a = await owner('reader-owner'),
		b = await owner('reader-foreign')
	await change(a, { documentId: null, field: 'theme', value: 'dark' })
	await change(a, { documentId: null, field: 'size', value: 24 })
	await change(a, { documentId: null, field: 'theme', value: 'light' })
	const pos: ReadingPosition = {
		version: 1,
		offset: 5,
		quote: 'able',
		prefix: 'Read',
		suffix: ' content',
		progress: 0.5,
		interactedAt: new Date()
	}
	await change(a, { documentId: a.documentId, field: 'position', value: pos })
	const row = nativePreferencesSchema.parse(await a.db.one(app.libraries.where({ id: a.id })))
	expect(row).toEqual({
		readerTheme: 'light',
		readerFont: null,
		readerSize: 24,
		readerSpacing: null,
		readerWidth: null
	})
	expect(await a.db.all(app.readerOperations.where({ libraryId: a.id }))).toEqual([])
	const observed = Promise.withResolvers<ReaderDocumentState[]>()
	const release = a.records.reader.capability.subscribeDocuments(observed.resolve, () =>
		observed.reject(new Error('Reading observation failed'))
	)
	try {
		const state = projectReaderState(preferencesFromNative(row), await observed.promise)
		expect(state.preferences).toEqual({ ...defaultPreferences, theme: 'light', size: 24 })
		expect(state.positions[a.documentId]).toEqual(pos)
	} finally {
		release()
	}
	expect(await b.db.one(app.libraries.where({ id: a.id }))).toBeNull()
	await expect(
		b.db.update(app.libraries, a.id, { readerSize: 30 }).wait({ tier: 'global' })
	).rejects.toThrow()
})

it('enforces native preference bounds in the actual server policy', async () => {
	const a = await owner('reader-preference-policy')
	for (const patch of [
		{ readerSize: 15 },
		{ readerSize: 33 },
		{ readerSpacing: 1.2 },
		{ readerSpacing: 2.1 },
		{ readerWidth: 39 },
		{ readerWidth: 101 }
	])
		await expect(a.db.update(app.libraries, a.id, patch).wait({ tier: 'global' })).rejects.toThrow(
			/denied|rejected/i
		)
	await a.db
		.update(app.libraries, a.id, { readerSize: 16, readerSpacing: 1.3, readerWidth: 100 })
		.wait({ tier: 'global' })
	expect(await a.db.one(app.libraries.where({ id: a.id }))).toMatchObject({
		readerSize: 16,
		readerSpacing: 1.3,
		readerWidth: 100
	})
})

async function initialize(a: Awaited<ReturnType<typeof owner>>) {
	const operationId = crypto.randomUUID()
	const result = await toPromise(
		createActor(a.records.reader.initialize, {
			input: {
				attempt: {
					operationId,
					workspaceId: operationId,
					membershipId: operationId,
					draft: { libraryId: a.id }
				}
			}
		}).start()
	)
	if (result.settlement.kind === 'locallyPersisted') await result.settlement.workspace.global()
	return result
}
it('imports effective known legacy preferences once and never fills unseen fields with persistent defaults', async () => {
	const a = await owner('reader-preference-import')
	const first = crypto.randomUUID(),
		second = crypto.randomUUID()
	const legacy = { libraryId: a.id, field: 'theme', value: '"dark"', parents: '[]' }
	await a.db.insert(app.readerOperations, legacy, { id: first }).wait({ tier: 'global' })
	await a.db
		.insert(
			app.readerOperations,
			{ ...legacy, value: '"light"', parents: JSON.stringify([first]) },
			{ id: second }
		)
		.wait({ tier: 'global' })
	await a.db
		.insert(
			app.readerOperations,
			{ libraryId: a.id, field: 'font', value: '"serif"', parents: '[]' },
			{ id: '00000000-0000-4000-8000-000000000001' }
		)
		.wait({ tier: 'global' })
	await a.db
		.insert(
			app.readerOperations,
			{ libraryId: a.id, field: 'font', value: '"sans"', parents: '[]' },
			{ id: 'ffffffff-ffff-4fff-8fff-ffffffffffff' }
		)
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('succeeded')
	expect(await a.db.one(app.libraries.where({ id: a.id }))).toMatchObject({
		readerTheme: 'light',
		readerFont: 'sans',
		readerSize: null
	})
	await change(a, { documentId: null, field: 'theme', value: 'dark' })
	expect((await initialize(a)).outcome).toBe('blocked')
	expect(await a.db.one(app.libraries.where({ id: a.id }))).toMatchObject({
		readerTheme: 'dark',
		readerSize: null
	})
	expect(await a.db.one(app.readerOperations.where({ id: first }))).toMatchObject(legacy)
	// Later-observed history for a still-null field can be imported; existing native edits win.
	await a.db
		.insert(app.readerOperations, { libraryId: a.id, field: 'size', value: '28', parents: '[]' })
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('succeeded')
	expect(await a.db.one(app.libraries.where({ id: a.id }))).toMatchObject({
		readerTheme: 'dark',
		readerSize: 28
	})
})
it('does not persist defaults from an empty partial history and skips malformed history for complete native preferences', async () => {
	const a = await owner('reader-preference-partial')
	expect((await initialize(a)).outcome).toBe('blocked')
	expect(await a.db.one(app.libraries.where({ id: a.id }))).toMatchObject({
		readerTheme: null,
		readerSize: null
	})
	await a.db
		.insert(app.readerOperations, {
			libraryId: a.id,
			field: 'size',
			value: '"invalid"',
			parents: '[]'
		})
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('failed')
	await a.db
		.update(app.libraries, a.id, {
			readerTheme: 'light',
			readerFont: 'sans',
			readerSize: 24,
			readerSpacing: 1.8,
			readerWidth: 80
		})
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('blocked')
})
it('blocks missing reading parents and rejects invalid commands before staging any row', async () => {
	const a = await owner('reader-missing'),
		operationId = crypto.randomUUID()
	const result = await toPromise(
		createActor(a.records.reader.stage, {
			input: {
				attempt: {
					operationId,
					workspaceId: operationId,
					membershipId: operationId,
					draft: {
						documentId: crypto.randomUUID(),
						field: 'position',
						value: {
							version: 1,
							offset: 0,
							quote: 'read',
							prefix: '',
							suffix: '',
							progress: 0,
							interactedAt: new Date()
						}
					}
				}
			}
		}).start()
	)
	expect(result?.settlement.kind).not.toBe('locallyPersisted')
	expect(await a.db.all(app.readerOperations.where({ libraryId: a.id }))).toEqual([])
})
it('observes only native preferences, independently of malformed historical operations', async () => {
	const a = await owner('reader-native-observation'),
		next = vi.fn(),
		error = vi.fn()
	const dispose = a.records.reader.capability.subscribe(next, error)
	try {
		await expect.poll(() => next.mock.calls.length).toBeGreaterThan(0)
		expect(next.mock.lastCall?.[0]).toEqual(defaultPreferences)
		await a.db
			.insert(app.readerOperations, {
				libraryId: a.id,
				field: 'size',
				value: '"invalid"',
				parents: '[]'
			})
			.wait({ tier: 'global' })
		await change(a, { documentId: null, field: 'width', value: 88 })
		await expect.poll(() => next.mock.lastCall?.[0]).toEqual({ ...defaultPreferences, width: 88 })
		expect(error).not.toHaveBeenCalled()
	} finally {
		dispose()
	}
})
