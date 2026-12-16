import { beforeAll, afterAll, expect, it, vi } from 'vitest'
import { createActor, toPromise, SimulatedClock, type ActorOptions } from 'xstate'
import { z } from 'zod'
import { createPolicyTestApp, type PolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { app } from '../../src/lib/backend/jazz/jazz.generated.js'
import permissions from '../../src/lib/backend/jazz/jazz.permissions.json' with { type: 'json' }
import { createEpubRecords } from '../../src/lib/backend/jazz/epubs.js'
import { createOrganizationRecords } from '../../src/lib/backend/jazz/organization.js'
import { createEpubImportMachine } from '../../src/lib/epub/import-machine.js'
import { draftFor } from './fixtures.js'
import { parserTransport } from './parser.test-support.js'

let fixture: PolicyTestApp
beforeAll(async () => {
	fixture = await createPolicyTestApp(app, permissions, expect)
})
afterAll(async () => {
	await fixture?.shutdown()
})
async function scenario(name: string, restoreAllowed = true, exhaustQuota = false) {
	const session = {
		user_id: `epub-import-${name}`,
		authMode: 'device-account',
		claims: {}
	} satisfies PolicyTestSession
	const db = fixture.as(session),
		libraryId = fixture.accountFor(session)
	await db
		.upsert(app.libraries, libraryId, { ownerId: libraryId, bootstrapVersion: '1' })
		.wait({ tier: 'global' })
	const draft = await draftFor(libraryId)
	let current = true,
		parserStarts = 0,
		storageStarts = 0
	const transport = parserTransport()
	const storageDb = exhaustQuota
		? {
				one: db.one.bind(db),
				all: db.all.bind(db),
				beginTransaction: () => {
					const tx = db.beginTransaction()
					const upsert = tx.upsert.bind(tx)
					vi.spyOn(tx, 'upsert')
						.mockImplementationOnce(upsert)
						.mockImplementationOnce(() => {
							throw new DOMException('Storage quota exhausted', 'QuotaExceededError')
						})
					return tx
				}
			}
		: db
	const records = createEpubRecords(storageDb, libraryId, () => current)
	const organization = createOrganizationRecords(
		db,
		libraryId,
		() => current && restoreAllowed
	).machine
	const machine = createEpubImportMachine({
		libraryId,
		isCurrent: () => current,
		lookup: records.lookup,
		openParser: () => {
			parserStarts++
			return transport.worker
		},
		spawnStorage: (spawn, input) => {
			storageStarts++
			return spawn(records.stage, { input })
		},
		spawnRestore: (spawn, input) => spawn(organization, { input })
	})
	const start = (inspect?: ActorOptions<typeof machine>['inspect'], clock = new SimulatedClock()) =>
		createActor(machine, {
			input: { operationId: crypto.randomUUID(), generation: 7, file: new Blob([draft.archive]) },
			clock,
			...(inspect ? { inspect } : {})
		})
	const prepare = async () => {
		const request = await transport.posted
		transport.reply({
			type: 'RESULT',
			operationId: request.operationId,
			generation: request.generation,
			outcome: { kind: 'prepared', book: draft.prepared }
		})
	}
	return {
		db,
		libraryId,
		draft,
		records,
		organization,
		transport,
		start,
		prepare,
		counts: () => ({ parserStarts, storageStarts }),
		expire: () => {
			current = false
		}
	}
}

it('imports once, preserves mutable state and annotations on an exact repeat, and restores through organization', async () => {
	const s = await scenario('duplicate')
	const first = toPromise(s.start().start())
	await s.prepare()
	const imported = await first
	expect(imported.result).toMatchObject({
		kind: 'available',
		source: 'imported',
		documentId: s.draft.documentId
	})
	await Promise.all(imported.receipts.map((receipt) => receipt.global()))
	const noteId = crypto.randomUUID()
	await s.db
		.insert(
			app.notes,
			{
				libraryId: s.libraryId,
				documentId: s.draft.documentId,
				highlightId: null,
				text: 'Keep this note.'
			},
			{ id: noteId }
		)
		.wait({ tier: 'global' })
	await s.db
		.update(app.libraryDocuments, s.draft.documentId, {
			readingProgress: 0.73,
			favorite: true,
			status: 'later'
		})
		.wait({ tier: 'global' })
	const repeated = await toPromise(s.start().start())
	expect(repeated.result).toMatchObject({
		kind: 'available',
		source: 'existing',
		documentId: s.draft.documentId
	})
	expect(repeated.receipts).toEqual([])
	expect(s.counts()).toEqual({ parserStarts: 1, storageStarts: 1 })
	const trashed = await toPromise(
		createActor(s.organization, {
			input: { id: s.draft.documentId, field: 'trashed', value: true }
		}).start()
	)
	if (trashed.kind !== 'saved') throw new Error('Trash failed')
	await Promise.all(trashed.receipts.map((receipt) => receipt.global()))
	const restored = await toPromise(s.start().start())
	expect(restored.result).toMatchObject({
		kind: 'available',
		source: 'restored',
		documentId: s.draft.documentId
	})
	await Promise.all(restored.receipts.map((receipt) => receipt.global()))
	expect(s.counts()).toEqual({ parserStarts: 1, storageStarts: 1 })
	expect(await s.db.one(app.libraryDocuments.where({ id: s.draft.documentId }))).toMatchObject({
		readingProgress: 0.73,
		favorite: true,
		status: 'later',
		trashed: false
	})
	expect(await s.db.one(app.notes.where({ id: noteId }))).toMatchObject({ text: 'Keep this note.' })
})

it('keeps a matching book in Trash when ordinary restoration fails, without reparsing or replacing it', async () => {
	const s = await scenario('restore-failure', false)
	const first = toPromise(s.start().start())
	await s.prepare()
	await Promise.all((await first).receipts.map((receipt) => receipt.global()))
	await s.db
		.update(app.libraryDocuments, s.draft.documentId, { trashed: true })
		.wait({ tier: 'global' })
	const restored = await toPromise(s.start().start())
	expect(restored.result).toMatchObject({ kind: 'failed', code: 'restoreFailed' })
	expect(s.counts()).toEqual({ parserStarts: 1, storageStarts: 1 })
	expect((await s.db.one(app.libraryDocuments.where({ id: s.draft.documentId })))?.trashed).toBe(
		true
	)
})

for (const stale of ['operation', 'generation', 'malformed'])
	it(`rejects a ${stale} parser report before storage and releases its Worker`, async () => {
		const s = await scenario(`stale-${stale}`)
		const result = toPromise(s.start().start())
		const request = await s.transport.posted
		s.transport.reply(
			stale === 'malformed'
				? { unexpected: true }
				: {
						type: 'RESULT',
						operationId: stale === 'operation' ? crypto.randomUUID() : request.operationId,
						generation: stale === 'generation' ? request.generation + 1 : request.generation,
						outcome: { kind: 'prepared', book: s.draft.prepared }
					}
		)
		expect((await result).result).toMatchObject({ kind: 'failed', code: 'parserFailed' })
		expect(s.transport.terminated()).toBe(1)
		expect(s.counts().storageStarts).toBe(0)
		expect(await s.db.all(app.epubs.where({ libraryId: s.libraryId }))).toEqual([])
	})

it('terminates a stalled parser at the host deadline without issuing a write', async () => {
	const s = await scenario('deadline'),
		clock = new SimulatedClock()
	const result = toPromise(s.start(undefined, clock).start())
	await s.transport.posted
	clock.increment(45000)
	expect((await result).result).toMatchObject({ kind: 'failed', code: 'timedOut' })
	expect(s.transport.terminated()).toBe(1)
	expect(s.counts().storageStarts).toBe(0)
})

for (const mode of ['cancel', 'scope'])
	it(`withdraws ${mode} during parsing and refuses late delivery`, async () => {
		const s = await scenario(mode),
			actor = s.start().start(),
			result = toPromise(actor)
		await s.transport.posted
		if (mode === 'scope') s.expire()
		actor.send({ type: 'SHUTDOWN' })
		expect((await result).result.kind).toBe('cancelled')
		await s.prepare()
		expect(s.counts().storageStarts).toBe(0)
		expect(s.transport.terminated()).toBe(1)
		expect(actor.getSnapshot().context.archive).toBeUndefined()
	})

for (const point of ['before', 'after'])
	it(`drains native storage when cancellation arrives ${point} commit`, async () => {
		const s = await scenario(`commit-${point}`)
		let interrupted = false,
			transaction: string | undefined
		const atCommit = z.object({
			value: z.object({ running: z.object({ work: z.literal('persistingLocal') }) })
		})
		const actor = s.start((event) => {
			if (event.type === '@xstate.actor' && event.id === 'transaction')
				transaction = event.actorRef.sessionId
			if (event.type !== '@xstate.transition' || interrupted) return
			const eligible =
				point === 'before'
					? z
							.object({ value: z.object({ working: z.object({ work: z.literal('storing') }) }) })
							.safeParse(event.snapshot).success
					: event.actorRef.sessionId === transaction && atCommit.safeParse(event.snapshot).success
			if (eligible) {
				interrupted = true
				actor.send({ type: 'SHUTDOWN' })
			}
		})
		const result = toPromise(actor.start())
		await s.prepare()
		const output = await result
		expect(interrupted).toBe(true)
		expect(output.result.kind).toBe('cancelled')
		await Promise.all(output.receipts.map((receipt) => receipt.global()))
		const row = await s.db.one(app.libraryDocuments.where({ id: s.draft.documentId }))
		if (point === 'after') {
			expect(output.receipts).toHaveLength(1)
			expect(row?.epubId).toBe(s.draft.epubId)
		} else expect(row).toBeNull()
	})

it('rolls back a staged native book batch when storage reports quota exhaustion', async () => {
	const s = await scenario('quota', true, true)
	const finished = toPromise(s.start().start())
	await s.prepare()
	const output = await finished
	expect(output.result).toMatchObject({ kind: 'failed', code: 'storageFailed' })
	expect(output.receipts).toEqual([])
	expect(s.counts()).toEqual({ parserStarts: 1, storageStarts: 1 })
	expect(await s.db.all(app.libraryDocuments.where({ libraryId: s.libraryId }))).toEqual([])
	expect(await s.db.all(app.epubs.where({ libraryId: s.libraryId }))).toEqual([])
	expect(await s.db.all(app.epubChapters.where({ libraryId: s.libraryId }))).toEqual([])
	expect(await s.db.all(app.assets.where({ libraryId: s.libraryId }))).toEqual([])
	expect(await s.db.all(app.storageOperations.where({ libraryId: s.libraryId }))).toEqual([])
})
