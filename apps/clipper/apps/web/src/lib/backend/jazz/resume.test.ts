import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createPolicyTestApp, type PolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { app } from './jazz.generated.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { createLibraryRecords } from './records.js'
import { newDocumentValues } from './document-values.js'
import {
	encodeResumePosition,
	type ResumePosition,
	type ReaderDocumentState
} from '../../reader/schema.js'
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
		id = fixture.accountFor(session),
		documentId = crypto.randomUUID()
	await db
		.upsert(app.libraries, id, { ownerId: id, bootstrapVersion: '1' })
		.wait({ tier: 'global' })
	await db
		.insert(app.libraryDocuments, newDocumentValues(documentId, id, null), { id: documentId })
		.wait({ tier: 'global' })
	return { db, id, documentId, records: createLibraryRecords(db, id, () => true) }
}
function position(offset: number, at = '2026-11-25T12:00:00.000Z'): ResumePosition {
	return {
		version: 1,
		offset,
		quote: 'Reading 🦊',
		prefix: '',
		suffix: ' context',
		interactedAt: new Date(at)
	}
}
async function change(
	a: Awaited<ReturnType<typeof owner>>,
	value: ResumePosition,
	progress: number
) {
	const operationId = crypto.randomUUID()
	const result = await toPromise(
		createActor(a.records.reader.stage, {
			input: {
				attempt: {
					operationId,
					workspaceId: operationId,
					membershipId: operationId,
					draft: { documentId: a.documentId, field: 'position', value: { ...value, progress } }
				}
			}
		}).start()
	)
	if (result.settlement.kind !== 'locallyPersisted')
		throw new Error('Expected native position write')
	await result.settlement.workspace.global()
	return result
}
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
it('stores one complete native anchor, allows backward/older-clock resume, and keeps furthest progress and legacy data independent', async () => {
	const a = await owner('native-resume-backward')
	const later = position(80),
		earlier = position(10, '2026-11-24T12:00:00.000Z')
	await change(a, later, 0.8)
	await change(a, earlier, 0.2)
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toMatchObject({
		readingProgress: 0.8,
		resumeLocation: encodeResumePosition(earlier),
		resumePosition: []
	})
	expect(
		await a.records.readCapabilities.document(a.documentId, new AbortController().signal)
	).toMatchObject({ readingProgress: 0.8, resumePosition: earlier })
	const observation = Promise.withResolvers<ReaderDocumentState[]>()
	const release = a.records.reader.capability.subscribeDocuments(observation.resolve, () =>
		observation.reject(new Error('Native resume observation failed'))
	)
	try {
		expect(await observation.promise).toEqual([
			{ id: a.documentId, readingProgress: 0.8, resumePosition: earlier }
		])
	} finally {
		release()
	}
})
it('imports only effective known legacy locations, preserves observed native anchors, and imports later-known data', async () => {
	const a = await owner('native-resume-import'),
		old = position(80),
		head = position(20, '2026-11-25T12:01:00.000Z')
	expect((await initialize(a)).outcome).toBe('blocked')
	expect(
		(await a.db.one(app.libraryDocuments.where({ id: a.documentId })))?.resumeLocation
	).toBeNull()
	const history = [
		JSON.stringify(encodeResumePosition(old)),
		JSON.stringify(encodeResumePosition(head))
	]
	await a.db
		.update(app.libraryDocuments, a.documentId, { readingProgress: 0.8, resumePosition: history })
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('succeeded')
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toMatchObject({
		resumeLocation: encodeResumePosition(head),
		readingProgress: 0.8
	})
	const native = position(5, '2026-11-20T12:00:00.000Z')
	await change(a, native, 0.1)
	await a.db
		.update(app.libraryDocuments, a.documentId, {
			resumePosition: [
				JSON.stringify(encodeResumePosition(position(99, '2026-11-30T12:00:00.000Z')))
			]
		})
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('blocked')
	expect(
		(await a.db.one(app.libraryDocuments.where({ id: a.documentId })))?.resumeLocation
	).toEqual(encodeResumePosition(native))
	expect(
		(await a.db.one(app.libraryDocuments.where({ id: a.documentId })))?.resumePosition
	).toHaveLength(3)
	const other = crypto.randomUUID()
	await a.db
		.insert(
			app.libraryDocuments,
			{ ...newDocumentValues(other, a.id, null), resumePosition: [history[0]!] },
			{ id: other }
		)
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('succeeded')
	expect((await a.db.one(app.libraryDocuments.where({ id: other })))?.resumeLocation).toEqual(
		encodeResumePosition(old)
	)
})
it('refuses malformed migration evidence but native observations and populated imports never decode old arrays', async () => {
	const a = await owner('native-resume-malformed')
	await a.db
		.update(app.libraryDocuments, a.documentId, { resumePosition: ['{'] })
		.wait({ tier: 'global' })
	expect((await initialize(a)).outcome).toBe('failed')
	expect(
		(await a.db.one(app.libraryDocuments.where({ id: a.documentId })))?.resumeLocation
	).toBeNull()
	const native = position(8)
	await change(a, native, 0.3)
	expect((await initialize(a)).outcome).toBe('blocked')
	const next = vi.fn(),
		error = vi.fn(),
		release = a.records.reader.capability.subscribeDocuments(next, error)
	try {
		await expect
			.poll(() => next.mock.lastCall?.[0])
			.toEqual([{ id: a.documentId, readingProgress: 0.3, resumePosition: native }])
		expect(
			await a.records.readCapabilities.document(a.documentId, new AbortController().signal)
		).toMatchObject({ resumePosition: native })
		expect(error).not.toHaveBeenCalled()
	} finally {
		release()
	}
})
it('validates native JSON bounds and date representation and denies another library', async () => {
	const a = await owner('native-resume-policy'),
		b = await owner('native-resume-stranger'),
		value = encodeResumePosition(position(3))
	for (const patch of [
		{ ...value, offset: -1 },
		{ ...value, offset: 10000001 },
		{ ...value, quote: '' },
		{ ...value, prefix: 'x'.repeat(49) },
		{ ...value, interactedAt: 'invalid' }
	])
		await expect(async () => {
			await a.db
				.update(app.libraryDocuments, a.documentId, { resumeLocation: patch })
				.wait({ tier: 'global' })
		}).rejects.toThrow()
	await expect(
		b.db
			.update(app.libraryDocuments, a.documentId, { resumeLocation: value })
			.wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	expect(await b.db.one(app.libraryDocuments.where({ id: a.documentId }))).toBeNull()
})

it.each(['documents', 'legacy', 'local'])(
	'drains the real reader initialization during %s shutdown',
	async (boundary) => {
		const a = await owner('native-resume-drain-' + boundary),
			saved = position(7)
		await a.db
			.update(app.libraryDocuments, a.documentId, {
				resumePosition: [JSON.stringify(encodeResumePosition(saved))]
			})
			.wait({ tier: 'global' })
		await a.db
			.update(app.libraries, a.id, {
				readerTheme: 'light',
				readerFont: 'serif',
				readerSize: 20,
				readerSpacing: 1.6,
				readerWidth: 65
			})
			.wait({ tier: 'global' })
		const libraryRow = await a.db.one(app.libraries.where({ id: a.id }))
		if (!libraryRow) throw new Error('Missing native library')
		const entered = Promise.withResolvers<void>(),
			gate = Promise.withResolvers<never[]>()
		const begin = a.db.beginTransaction.bind(a.db)
		let commits = 0
		vi.spyOn(a.db, 'beginTransaction').mockImplementationOnce(() => {
			const tx = begin(),
				commit = tx.commit.bind(tx)
			vi.spyOn(tx, 'commit').mockImplementation(() => {
				commits++
				const write = commit()
				if (boundary === 'local') {
					const wait = write.wait.bind(write)
					vi.spyOn(write, 'wait').mockImplementation(async () => {
						await wait({ tier: 'local' })
						entered.resolve()
						await gate.promise
					})
				}
				return write
			})
			if (boundary !== 'local') {
				const all = vi.spyOn(tx, 'all')
				// The supported transaction one() method delegates its library query to all().
				all.mockResolvedValueOnce([libraryRow])
				if (boundary === 'legacy')
					all.mockResolvedValueOnce([{ id: a.documentId, resumeLocation: null }])
				all.mockImplementationOnce(() => {
					entered.resolve()
					return gate.promise
				})
			}
			return tx
		})
		const operationId = crypto.randomUUID()
		const actor = createActor(a.records.reader.initialize, {
			input: {
				attempt: {
					operationId,
					workspaceId: operationId,
					membershipId: operationId,
					draft: { libraryId: a.id }
				}
			}
		}).start()
		try {
			await Promise.race([
				entered.promise,
				toPromise(actor).then(() => {
					throw new Error('Initialization completed before selected boundary')
				})
			])
			actor.send({ type: 'SHUTDOWN' })
			expect(actor.getSnapshot().status).toBe('active')
			gate.resolve([])
			await toPromise(actor)
			expect(commits).toBe(boundary === 'local' ? 1 : 0)
			expect(
				(await a.db.one(app.libraryDocuments.where({ id: a.documentId })))?.resumeLocation
			).toEqual(boundary === 'local' ? encodeResumePosition(saved) : null)
		} finally {
			gate.resolve([])
			await toPromise(actor)
			actor.stop()
		}
	}
)
