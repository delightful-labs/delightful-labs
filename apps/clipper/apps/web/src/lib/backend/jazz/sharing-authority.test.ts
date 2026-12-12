import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createActor, toPromise, waitFor } from 'xstate'
import { z } from 'zod'
import {
	createSharingMachine,
	selectSharingView
} from 'delightful-local-first/workspace/sharing/workflow'
import {
	captureInvitationSecret,
	readInvitationSecret
} from 'delightful-local-first/workspace/sharing/secrets'
import { startTestJazz, type TestJazz } from 'jazz-tools/testing'
import {
	clipperSharingAuthority,
	clipperSharingHttpHandler,
	clipperSharingAdministration,
	clipperSharingOwner,
	codeDigest
} from '../../../../tests/sharing/authority.js'
import { app } from '../../../../tests/sharing/jazz/jazz.generated.js'
import permissions from '../../../../tests/sharing/jazz/jazz.permissions.json' with { type: 'json' }

type Binding = ReturnType<typeof clipperSharingAuthority>
type Owner = ReturnType<typeof createActor<Binding['machine']>>
let server: TestJazz
let binding: Binding
let ownerId: string, recipientId: string, otherId: string
let libraryId: string,
	foreignLibraryId: string,
	documentId: string,
	secondDocumentId: string,
	foreignDocumentId: string
let offerId: string, secondOfferId: string
const code = 'c'.repeat(43)
const actors = new Set<Owner>()
const administrators = new Set<
	ReturnType<typeof createActor<ReturnType<typeof clipperSharingAdministration>['machine']>>
>()
const releases = new Set<() => void>()
const detached: unknown[] = []

beforeAll(() => {
	const cli = join(
		dirname(createRequire(import.meta.url).resolve('jazz-tools/package.json')),
		'bin/jazz-tools.js'
	)
	execFileSync(
		process.execPath,
		[cli, 'generate', '--schema-dir', 'tests/sharing/jazz', '--check'],
		{
			cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
			stdio: 'pipe'
		}
	)
})

function request(user = 'recipient') {
	return new Request(server.url + '/sharing-fixture', {
		method: 'POST',
		headers: { authorization: `Bearer ${server.bearer(user)}` },
		body: JSON.stringify({ accountId: otherId, libraryId: foreignLibraryId })
	})
}
function start(
	invitationId = offerId,
	operationId = crypto.randomUUID(),
	user = 'recipient',
	machine = binding.machine
) {
	const actor = createActor(machine, {
		input: { credentials: request(user), request: { invitationId, operationId, code } }
	})
	actors.add(actor)
	actor.start()
	return actor
}
function status(invitationId: string, operationId: string, user = 'recipient') {
	const actor = createActor(binding.machine, {
		input: { credentials: request(user), request: { kind: 'status', invitationId, operationId } }
	})
	actors.add(actor)
	actor.start()
	return actor
}
async function client(user = 'recipient') {
	return server.jazz.forReqUser(request(user))
}
beforeEach(async () => {
	server = await startTestJazz({ app, permissions })
	const [owner, recipient, other] = await Promise.all([
		server.jazz.createAccountFor('owner'),
		server.jazz.createAccountFor('recipient'),
		server.jazz.createAccountFor('other')
	])
	ownerId = owner
	recipientId = recipient
	otherId = other
	libraryId = crypto.randomUUID()
	foreignLibraryId = crypto.randomUUID()
	documentId = crypto.randomUUID()
	secondDocumentId = crypto.randomUUID()
	foreignDocumentId = crypto.randomUUID()
	offerId = crypto.randomUUID()
	secondOfferId = crypto.randomUUID()
	const tx = server.jazz.db.beginTransaction()
	tx.insert(app.libraries, { ownerId, bootstrapVersion: '1' }, { id: libraryId })
	tx.insert(app.libraries, { ownerId: otherId, bootstrapVersion: '1' }, { id: foreignLibraryId })
	for (const id of [documentId, secondDocumentId])
		tx.insert(app.libraryDocuments, { libraryId }, { id })
	tx.insert(app.libraryDocuments, { libraryId: foreignLibraryId }, { id: foreignDocumentId })
	for (const [id, target] of [
		[offerId, documentId],
		[secondOfferId, secondDocumentId]
	]) {
		if (!id || !target) throw new Error('Missing native fixture identity')
		tx.insert(
			app.sharingOffers,
			{
				libraryId,
				documentId: target,
				inviterId: ownerId,
				codeDigest: codeDigest(code),
				role: 'collaborator',
				expiresAt: Date.now() + 60000,
				revoked: false,
				consumedAccountId: null,
				consumedOperationId: null,
				consumedMembershipId: null
			},
			{ id }
		)
	}
	await tx.commit().wait({ tier: 'global' })
	binding = clipperSharingAuthority(server.jazz, (accountId, custody) =>
		detached.push({ accountId, custody })
	)
}, 30000)
afterEach(async () => {
	for (const release of releases) release()
	releases.clear()
	try {
		for (const actor of actors)
			if (actor.getSnapshot().status === 'active') actor.send({ type: 'SHUTDOWN' })
		for (const actor of administrators)
			if (actor.getSnapshot().status === 'active') actor.send({ type: 'SHUTDOWN' })
		await Promise.all([...actors].map((actor) => toPromise(actor)))
		await Promise.all([...administrators].map((actor) => toPromise(actor)))
		expect(detached).toEqual([])
	} finally {
		for (const actor of actors) actor.stop()
		actors.clear()
		for (const actor of administrators) actor.stop()
		administrators.clear()
		await server?.stop()
	}
})

describe('shared invitation owner with native Clipper library/document scope', () => {
	it('reuses the identity sharing interaction for native Clipper review and explicit acceptance', async () => {
		const handle = clipperSharingHttpHandler(server.jazz, (accountId, custody) =>
			detached.push({ accountId, custody })
		)
		const schema = z.union([
			z.strictObject({
				operationId: z.uuid(),
				invitationId: z.uuid(),
				outcome: z.literal('reviewed'),
				settlement: z.strictObject({ kind: z.literal('notStarted') }),
				review: z.strictObject({
					workspaceId: z.uuid(),
					scopeId: z.uuid(),
					subjectName: z.string(),
					role: z.literal('collaborator'),
					expiresAt: z.number().nullable()
				})
			}),
			z.strictObject({
				operationId: z.uuid(),
				invitationId: z.uuid(),
				outcome: z.literal('completed'),
				settlement: z.strictObject({
					kind: z.literal('confirmed'),
					decision: z.strictObject({
						outcome: z.enum(['joined', 'alreadyMember']),
						membershipId: z.uuid()
					})
				})
			})
		])
		const messages = {
			loading: 'fixture-loading',
			offline: 'fixture-offline',
			sessionUnavailable: 'fixture-session',
			unavailable: 'fixture-unavailable',
			unknown: 'fixture-unknown',
			saved: 'fixture-saved',
			copied: 'fixture-copied',
			failed: 'fixture-failed'
		}
		const incoming = { invitationId: offerId, secret: captureInvitationSecret(code) }
		const actor = createActor(
			createSharingMachine<'collaborator', string>({
				messages,
				capability: {
					assess: () => ({ kind: 'ready' }),
					newOperationId: () => crypto.randomUUID(),
					copy: async () => {},
					execute: async ({ operationId, command, scope }) => {
						if (command.kind !== 'review' && command.kind !== 'accept')
							throw new Error('Fixture command unavailable')
						const response = await handle(
							new Request(server.url + '/sharing-fixture', {
								method: 'POST',
								headers: {
									origin: new URL(server.url).origin,
									'content-type': 'application/json',
									authorization: `Bearer ${server.bearer('recipient')}`,
									'x-delightful-account-id': scope.identityId
								},
								body: JSON.stringify({
									kind: command.kind,
									operationId,
									invitationId: command.link.invitationId,
									code: readInvitationSecret(command.link.secret)
								})
							})
						)
						const body: unknown = await response.json()
						const reply = schema.parse(body)
						if (
							reply.operationId !== operationId ||
							reply.invitationId !== command.link.invitationId
						)
							throw new Error('Mismatched fixture operation')
						if (reply.outcome === 'reviewed')
							return {
								kind: 'reviewed',
								review: {
									target: {
										workspaceId: reply.review.workspaceId,
										scopeId: reply.review.scopeId,
										name: reply.review.subjectName
									},
									role: reply.review.role,
									expiresAt: reply.review.expiresAt
								}
							}
						return {
							kind: 'accepted',
							workspaceId: libraryId,
							membershipId: reply.settlement.decision.membershipId
						}
					}
				}
			}),
			{
				input: {
					scope: { binding: {}, identityId: recipientId, generation: 1, authenticated: true },
					online: true
				}
			}
		)
		const settled = () =>
			waitFor(
				actor,
				(s) => !s.matches('admitting') && !s.matches('generating') && !s.matches('operating')
			)
		try {
			actor.start()
			actor.send({ type: 'REVIEW', link: incoming })
			await settled()
			expect(selectSharingView(actor.getSnapshot(), messages)).toMatchObject({
				canAccept: true,
				review: { target: { workspaceId: libraryId, scopeId: documentId }, role: 'collaborator' }
			})
			const recipient = await client()
			expect(await recipient.all(app.libraryDocuments, { tier: 'remote' })).toEqual([])
			actor.send({ type: 'ACCEPT' })
			await settled()
			expect(selectSharingView(actor.getSnapshot(), messages).accepted?.workspaceId).toBe(libraryId)
			expect(
				(await recipient.all(app.libraryDocuments, { tier: 'remote' })).map((row) => row.id)
			).toEqual([documentId])
			expect(() => readInvitationSecret(incoming.secret)).toThrow()
		} finally {
			actor.send({ type: 'SHUTDOWN' })
			try {
				await toPromise(actor)
			} finally {
				actor.stop()
				incoming.secret.release()
			}
		}
	})

	it('uses the common HTTP owner for read-only review and explicit native acceptance', async () => {
		const handle = clipperSharingHttpHandler(server.jazz, (accountId, custody) =>
			detached.push({ accountId, custody })
		)
		const identity = { operationId: crypto.randomUUID(), invitationId: offerId, code }
		const call = (kind: 'review' | 'accept') =>
			new Request(server.url + '/sharing-fixture', {
				method: 'POST',
				headers: {
					origin: new URL(server.url).origin,
					'content-type': 'application/json',
					authorization: `Bearer ${server.bearer('recipient')}`
				},
				body: JSON.stringify({ ...identity, kind })
			})
		expect(await (await handle(call('review'))).json()).toMatchObject({
			outcome: 'reviewed',
			review: { scopeId: documentId, role: 'collaborator' }
		})
		const recipient = await client()
		expect(await recipient.all(app.libraryDocuments, { tier: 'remote' })).toEqual([])
		expect(
			(await server.jazz.db.one(app.sharingOffers.where({ id: offerId })))?.consumedAccountId
		).toBeNull()
		expect(await (await handle(call('accept'))).json()).toMatchObject({
			outcome: 'completed',
			settlement: { kind: 'confirmed', decision: { outcome: 'joined' } }
		})
		expect(
			(await recipient.all(app.libraryDocuments, { tier: 'remote' })).map((row) => row.id)
		).toEqual([documentId])
	})
	it('grants only the offered real document and preserves an existing membership for another offer', async () => {
		expect(libraryId).not.toBe(ownerId)
		const recipient = await client()
		expect(await recipient.all(app.libraryDocuments, { tier: 'remote' })).toEqual([])
		const first = await toPromise(start())
		expect(first).toMatchObject({
			outcome: 'completed',
			settlement: { kind: 'confirmed', decision: { outcome: 'joined' } }
		})
		const members = await server.jazz.db.all(
			app.sharingMembers.where({ libraryId, accountId: recipientId }),
			{ tier: 'remote' }
		)
		expect(members).toHaveLength(1)
		const original = members[0]
		if (!original) throw new Error('Missing accepted membership')
		expect(
			(await recipient.all(app.libraryDocuments, { tier: 'remote' })).map((row) => row.id)
		).toEqual([documentId])
		const firstGrants = await server.jazz.db.all(
			app.sharingGrants.where({ accountId: recipientId }),
			{ tier: 'remote' }
		)
		const second = await toPromise(start(secondOfferId))
		expect(second).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome: 'joined', membershipId: original.id } }
		})
		expect(
			await server.jazz.db.all(app.sharingMembers.where({ accountId: recipientId }), {
				tier: 'remote'
			})
		).toEqual(members)
		const grants = await server.jazz.db.all(app.sharingGrants.where({ accountId: recipientId }), {
			tier: 'remote'
		})
		expect(grants).toHaveLength(2)
		expect(grants).toEqual(expect.arrayContaining(firstGrants))
		expect(
			(await recipient.all(app.libraryDocuments, { tier: 'remote' })).map((row) => row.id).sort()
		).toEqual([documentId, secondDocumentId].sort())
		expect(await (await client('owner')).all(app.sharingOffers, { tier: 'remote' })).toEqual([])
		expect(await recipient.all(app.sharingRedemptions, { tier: 'remote' })).toEqual([])
	})
	it('reconciles the same accepted operation once and never regrants it after scope removal', async () => {
		const operationId = crypto.randomUUID()
		await toPromise(start(offerId, operationId))
		expect(await toPromise(start(offerId, operationId))).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome: 'joined' } }
		})
		expect(await toPromise(status(offerId, operationId))).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'accepted', workspaceId: libraryId }
		})
		expect(await server.jazz.db.all(app.sharingRedemptions, { tier: 'remote' })).toHaveLength(1)
		const grants = await server.jazz.db.all(app.sharingGrants, { tier: 'remote' })
		const grant = grants[0]
		if (!grant) throw new Error('Missing native grant')
		await server.jazz.db.delete(app.sharingGrants, grant.id).wait({ tier: 'global' })
		expect(await toPromise(start(offerId, operationId))).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome: 'denied' } }
		})
		expect(await toPromise(status(offerId, operationId))).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'accessEnded' }
		})
		expect(await server.jazz.db.all(app.sharingMembers, { tier: 'remote' })).toHaveLength(1)
		expect(await server.jazz.db.all(app.sharingGrants, { tier: 'remote' })).toEqual([])
		expect(await (await client()).all(app.libraryDocuments, { tier: 'remote' })).toEqual([])
	})
	it('keeps accepted access independent while a lost-and-restored inviter cannot revive a revoked pending offer', async () => {
		const operationId = crypto.randomUUID()
		await toPromise(start(offerId, operationId))
		const tx = server.jazz.db.beginSerializableTransaction()
		tx.update(app.libraries, libraryId, { ownerId: otherId })
		tx.update(app.sharingOffers, secondOfferId, { revoked: true })
		await tx.commit().wait()
		expect(await toPromise(start(offerId, operationId))).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome: 'joined' } }
		})
		await server.jazz.db.update(app.libraries, libraryId, { ownerId }).wait({ tier: 'global' })
		expect(await toPromise(start(secondOfferId))).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome: 'revoked' } }
		})
		expect(
			(await (await client()).all(app.libraryDocuments, { tier: 'remote' })).map((row) => row.id)
		).toEqual([documentId])
	})
	it('refuses a private offer naming a document from a different actual library', async () => {
		await server.jazz.db
			.update(app.sharingOffers, offerId, { documentId: foreignDocumentId })
			.wait({ tier: 'global' })
		expect(await toPromise(start())).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome: 'denied' } }
		})
		expect(await server.jazz.db.all(app.sharingMembers, { tier: 'remote' })).toEqual([])
		expect(await server.jazz.db.all(app.sharingRedemptions, { tier: 'remote' })).toEqual([])
	})
	it('rejects a stale concurrent single-use acceptance without duplicating membership, scope or evidence', async () => {
		const observed = Promise.withResolvers<void>(),
			release = Promise.withResolvers<void>()
		releases.add(() => release.resolve())
		const stale = clipperSharingOwner({
			...binding.capability,
			read: async (...args) => {
				const result = await binding.capability.read(...args)
				observed.resolve()
				await release.promise
				return result
			}
		})
		const loser = start(offerId, crypto.randomUUID(), 'recipient', stale)
		await observed.promise
		const winner = await toPromise(start(offerId, crypto.randomUUID(), 'other'))
		expect(winner).toMatchObject({
			outcome: 'completed',
			settlement: { kind: 'confirmed', decision: { outcome: 'joined' } }
		})
		release.resolve()
		const rejected = await toPromise(loser)
		expect(rejected).toMatchObject({ outcome: 'failed', settlement: { kind: 'unknown' } })
		const members = await server.jazz.db.all(app.sharingMembers, { tier: 'remote' })
		expect(members).toHaveLength(1)
		expect(members[0]?.accountId).toBe(otherId)
		expect(await server.jazz.db.all(app.sharingGrants, { tier: 'remote' })).toHaveLength(1)
		expect(await server.jazz.db.all(app.sharingRedemptions, { tier: 'remote' })).toHaveLength(1)
	})
	it('withdraws document access when its exact membership is removed and rejects forged direct self-grants', async () => {
		await toPromise(start())
		const members = await server.jazz.db.all(app.sharingMembers, { tier: 'remote' })
		const member = members[0]
		if (!member) throw new Error('Missing native membership')
		await server.jazz.db.delete(app.sharingMembers, member.id).wait({ tier: 'global' })
		const recipient = await client()
		expect(await recipient.all(app.libraryDocuments, { tier: 'remote' })).toEqual([])
		await expect(async () => {
			await recipient
				.insert(app.sharingMembers, { libraryId, accountId: recipientId })
				.wait({ tier: 'global' })
		}).rejects.toMatchObject({ code: 'permission_denied' })
	})
	it('denies malformed cross-library native grants independently of the invitation owner', async () => {
		await toPromise(start())
		const members = await server.jazz.db.all(app.sharingMembers, { tier: 'remote' })
		const member = members[0]
		if (!member) throw new Error('Missing native membership')
		const tx = server.jazz.db.beginTransaction()
		// Deliberately malformed private rows, written by test authority rather
		// than by the workflow. Each of the two native parent checks must hold.
		tx.insert(app.sharingGrants, {
			libraryId,
			documentId: foreignDocumentId,
			accountId: recipientId,
			membershipId: member.id
		})
		tx.insert(app.sharingGrants, {
			libraryId: foreignLibraryId,
			documentId: foreignDocumentId,
			accountId: recipientId,
			membershipId: member.id
		})
		await tx.commit().wait({ tier: 'global' })
		const recipient = await client()
		expect(
			(await recipient.all(app.libraryDocuments, { tier: 'remote' })).map((row) => row.id)
		).toEqual([documentId])
		expect(
			(await recipient.all(app.sharingGrants, { tier: 'remote' })).map((row) => row.documentId)
		).toEqual([documentId])
		await server.jazz.db.delete(app.sharingMembers, member.id).wait({ tier: 'global' })
		await server.jazz.db
			.insert(app.sharingMembers, { libraryId, accountId: recipientId })
			.wait({ tier: 'global' })
		// A replacement membership must not reactivate grants tied to the old ID.
		expect(await recipient.all(app.libraryDocuments, { tier: 'remote' })).toEqual([])
	})
	it('rejects a phantom membership inserted after the native snapshot instead of creating a duplicate', async () => {
		const observed = Promise.withResolvers<void>(),
			release = Promise.withResolvers<void>()
		releases.add(() => release.resolve())
		const stale = clipperSharingOwner({
			...binding.capability,
			read: async (...args) => {
				const result = await binding.capability.read(...args)
				observed.resolve()
				await release.promise
				return result
			}
		})
		const loser = start(offerId, crypto.randomUUID(), 'recipient', stale)
		await observed.promise
		expect(await toPromise(start(secondOfferId))).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome: 'joined' } }
		})
		release.resolve()
		expect(await toPromise(loser)).toMatchObject({
			outcome: 'failed',
			settlement: { kind: 'unknown' }
		})
		expect(
			await server.jazz.db.all(app.sharingMembers.where({ accountId: recipientId }), {
				tier: 'remote'
			})
		).toHaveLength(1)
		expect(
			(await (await client()).all(app.libraryDocuments, { tier: 'remote' })).map((row) => row.id)
		).toEqual([secondDocumentId])
		expect(await server.jazz.db.all(app.sharingRedemptions, { tier: 'remote' })).toHaveLength(1)
	})
	it('recovers accepted access without a code after the private offer and inviter authority are gone', async () => {
		const operationId = crypto.randomUUID()
		await toPromise(start(offerId, operationId))
		const before = await server.jazz.db.all(app.sharingRedemptions, { tier: 'remote' })
		const tx = server.jazz.db.beginSerializableTransaction()
		tx.delete(app.sharingOffers, offerId)
		tx.update(app.libraries, libraryId, { ownerId: otherId })
		await tx.commit().wait()
		expect(await toPromise(status(offerId, operationId))).toEqual({
			operationId,
			invitationId: offerId,
			outcome: 'reconciled',
			settlement: { kind: 'notStarted' },
			status: { outcome: 'accepted', workspaceId: libraryId, membershipId: before[0]?.membershipId }
		})
		expect(await server.jazz.db.all(app.sharingRedemptions, { tier: 'remote' })).toEqual(before)
		const grants = await server.jazz.db.all(app.sharingGrants, { tier: 'remote' })
		const grant = grants[0]
		if (!grant) throw new Error('Missing accepted grant')
		const replace = server.jazz.db.beginSerializableTransaction()
		replace.delete(app.sharingGrants, grant.id)
		replace.insert(app.sharingGrants, {
			libraryId,
			documentId,
			accountId: recipientId,
			membershipId: grant.membershipId
		})
		await replace.commit().wait()
		expect(await toPromise(status(offerId, operationId))).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'accessEnded' }
		})
		expect(await server.jazz.db.all(app.sharingRedemptions, { tier: 'remote' })).toEqual(before)
	})
	it("does not disclose private offers or another caller's evidence through status guesses", async () => {
		const operationId = crypto.randomUUID()
		const pending = await toPromise(status(offerId, operationId))
		expect(pending).toEqual({
			operationId,
			invitationId: offerId,
			outcome: 'reconciled',
			settlement: { kind: 'notStarted' },
			status: { outcome: 'unresolved' }
		})
		await toPromise(start(offerId, operationId))
		const foreign = await toPromise(status(offerId, operationId, 'other'))
		expect(foreign).toEqual(pending)
		expect(await toPromise(status(offerId, crypto.randomUUID()))).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'unresolved' }
		})
		expect(await toPromise(status(secondOfferId, operationId))).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'unresolved' }
		})
		expect(await toPromise(status(crypto.randomUUID(), operationId))).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'unresolved' }
		})
		await server.jazz.db
			.update(app.sharingOffers, secondOfferId, { revoked: true })
			.wait({ tier: 'global' })
		expect(await toPromise(status(secondOfferId, operationId))).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'unresolved' }
		})
		expect(await server.jazz.db.all(app.sharingMembers, { tier: 'remote' })).toHaveLength(1)
		expect(await server.jazz.db.all(app.sharingGrants, { tier: 'remote' })).toHaveLength(1)
		expect(await server.jazz.db.all(app.sharingRedemptions, { tier: 'remote' })).toHaveLength(1)
	})
})

describe('Clipper binding of shared workspace administration', () => {
	it.each(['revoke', 'leave'] satisfies ('revoke' | 'leave')[])(
		'removes only selected document access through %s',
		async (kind) => {
			await toPromise(start())
			await toPromise(start(secondOfferId))
			const administration = clipperSharingAdministration(server.jazz, (accountId, custody) =>
				detached.push({ accountId, custody })
			)
			const actor = createActor(administration.machine, {
				input: {
					credentials: request(kind === 'revoke' ? 'owner' : 'recipient'),
					request: {
						kind,
						operationId: crypto.randomUUID(),
						workspaceId: libraryId,
						documentId,
						subjectId: recipientId
					}
				}
			})
			administrators.add(actor)
			actor.start()
			expect(await toPromise(actor)).toMatchObject({
				outcome: 'completed',
				settlement: 'confirmed',
				receipt: { removed: 1 }
			})
			expect(
				(await (await client()).all(app.libraryDocuments, { tier: 'remote' })).map((row) => row.id)
			).toEqual([secondDocumentId])
		}
	)
	it('denies a collaborator revoking another user through the same owner', async () => {
		await toPromise(start())
		const administration = clipperSharingAdministration(server.jazz, (accountId, custody) =>
			detached.push({ accountId, custody })
		)
		const actor = createActor(administration.machine, {
			input: {
				credentials: request(),
				request: {
					kind: 'revoke',
					operationId: crypto.randomUUID(),
					workspaceId: libraryId,
					documentId,
					subjectId: otherId
				}
			}
		})
		administrators.add(actor)
		actor.start()
		expect(await toPromise(actor)).toMatchObject({ outcome: 'denied', settlement: 'notStarted' })
		expect(
			(await (await client()).all(app.libraryDocuments, { tier: 'remote' })).map((row) => row.id)
		).toEqual([documentId])
	})
})
