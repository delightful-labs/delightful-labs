import { afterAll, beforeAll, expect, it } from 'vitest'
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
it('stores one complete native anchor, replaces progress with a backward/older-clock resume', async () => {
	const a = await owner('native-resume-backward')
	const later = position(80),
		earlier = position(10, '2026-11-24T12:00:00.000Z')
	await change(a, later, 0.8)
	await change(a, earlier, 0.2)
	expect(await a.db.one(app.libraryDocuments.where({ id: a.documentId }))).toMatchObject({
		readingProgress: 0.2,
		resumePosition: encodeResumePosition(earlier)
	})
	expect(
		await a.records.readCapabilities.document(a.documentId, new AbortController().signal)
	).toMatchObject({ readingProgress: 0.2, resumePosition: earlier })
	const observation = Promise.withResolvers<ReaderDocumentState[]>()
	const release = a.records.reader.capability.subscribeDocuments(observation.resolve, () =>
		observation.reject(new Error('Native resume observation failed'))
	)
	try {
		expect(await observation.promise).toEqual([
			{ id: a.documentId, readingProgress: 0.2, resumePosition: earlier }
		])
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
				.update(app.libraryDocuments, a.documentId, { resumePosition: patch })
				.wait({ tier: 'global' })
		}).rejects.toThrow()
	await expect(
		b.db
			.update(app.libraryDocuments, a.documentId, { resumePosition: value })
			.wait({ tier: 'global' })
	).rejects.toThrow(/denied|rejected/i)
	expect(await b.db.one(app.libraryDocuments.where({ id: a.documentId }))).toBeNull()
})
