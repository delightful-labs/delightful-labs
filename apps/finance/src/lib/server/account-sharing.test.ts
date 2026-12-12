import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { startTestJazz, type TestJazz } from 'jazz-tools/testing'
import { hashInvitationCode } from 'delightful-local-first/backend/jazz/invitation-authority'
import { createFinanceAccountSharingAuthority } from './account-sharing.js'
import { createFinanceSharingAdministration } from './account-sharing-administration.js'
import { createFinanceSharingHttpHandler } from './account-sharing-http.js'
import { financeSharingAdministrationReceipt } from '../validation/account-sharing.js'
import { financeSharingAdministrationRequest } from '../validation/account-sharing.js'
import type { z } from 'zod'
import { app } from '../queries.js'
import permissions from '../jazz.permissions.json' with { type: 'json' }

type Binding = ReturnType<typeof createFinanceAccountSharingAuthority>
type Owner = ReturnType<typeof createActor<Binding['machine']>>
type Administration = ReturnType<typeof createFinanceSharingAdministration>
type Administrator = ReturnType<typeof createActor<Administration['machine']>>
let server: TestJazz
let binding: Binding
let administration: Administration
let ownerId: string, recipientId: string, otherId: string
let workspaceId: string, ownerMembershipId: string, accountId: string, secondAccountId: string
let foreignWorkspaceId: string, foreignAccountId: string, categoryId: string, transactionId: string
let offerId: string, secondOfferId: string
const code = 'synthetic-finance-account-offer'
const actors = new Set<Owner>()
const administrators = new Set<Administrator>()
const detached: unknown[] = []

function httpRequest(
	body: unknown,
	user: string | null = 'owner',
	origin = new URL(server.url).origin
) {
	return new Request(server.url + '/api/account-sharing', {
		method: 'POST',
		headers: {
			origin,
			'content-type': 'application/json',
			...(user ? { authorization: `Bearer ${server.bearer(user)}` } : {})
		},
		body: JSON.stringify(body)
	})
}

function credentials(user: string | null = 'recipient') {
	return new Request(server.url + '/account-share-fixture', {
		method: 'POST',
		headers: user ? { authorization: `Bearer ${server.bearer(user)}` } : {},
		body: JSON.stringify({ userId: otherId, accountId: foreignAccountId })
	})
}
function redeem(
	invitationId = offerId,
	operationId = crypto.randomUUID(),
	suppliedCode = code,
	user: string | null = 'recipient'
) {
	const actor = createActor(binding.machine, {
		input: {
			credentials: credentials(user),
			request: { invitationId, operationId, code: suppliedCode }
		}
	})
	actors.add(actor)
	actor.start()
	return toPromise(actor)
}
function status(invitationId: string, operationId: string, user = 'recipient') {
	const actor = createActor(binding.machine, {
		input: {
			credentials: credentials(user),
			request: { kind: 'status', invitationId, operationId }
		}
	})
	actors.add(actor)
	actor.start()
	return toPromise(actor)
}
function administer(
	request: z.output<typeof financeSharingAdministrationRequest>,
	user: string | null = 'owner'
) {
	const actor = createActor(administration.machine, {
		input: { credentials: credentials(user), request }
	})
	administrators.add(actor)
	actor.start()
	return toPromise(actor)
}
async function client() {
	return server.jazz.forReqUser(credentials())
}

beforeEach(async () => {
	server = await startTestJazz({ app, permissions })
	const identities = await Promise.all(
		['owner', 'recipient', 'other'].map((user) => server.jazz.createAccountFor(user))
	)
	const [owner, recipient, other] = identities
	if (!owner || !recipient || !other) throw new Error('Missing native fixture identity')
	ownerId = owner
	recipientId = recipient
	otherId = other
	workspaceId = crypto.randomUUID()
	ownerMembershipId = crypto.randomUUID()
	accountId = crypto.randomUUID()
	secondAccountId = crypto.randomUUID()
	foreignWorkspaceId = crypto.randomUUID()
	foreignAccountId = crypto.randomUUID()
	categoryId = crypto.randomUUID()
	transactionId = crypto.randomUUID()
	offerId = crypto.randomUUID()
	secondOfferId = crypto.randomUUID()
	const tx = server.jazz.db.beginTransaction()
	tx.insert(
		app.organizations,
		{ name: 'Shared Finance', kind: 'personal', defaultCurrency: 'USD', ownerId },
		{ id: workspaceId }
	)
	tx.insert(
		app.organizations,
		{ name: 'Other Finance', kind: 'personal', defaultCurrency: 'USD', ownerId: otherId },
		{ id: foreignWorkspaceId }
	)
	tx.insert(
		app.organizationMembers,
		{ organizationId: workspaceId, userId: ownerId, role: 'owner', accountAccessMode: 'all' },
		{ id: ownerMembershipId }
	)
	for (const id of [accountId, secondAccountId])
		tx.insert(
			app.accounts,
			{ organizationId: workspaceId, name: 'Ledger', kind: 'cash', currency: 'USD' },
			{ id }
		)
	tx.insert(
		app.accounts,
		{ organizationId: foreignWorkspaceId, name: 'Foreign ledger', kind: 'cash', currency: 'USD' },
		{ id: foreignAccountId }
	)
	tx.insert(
		app.categories,
		{ organizationId: workspaceId, name: 'Expense', kind: 'expense', isSystem: false },
		{ id: categoryId }
	)
	tx.insert(
		app.transactions,
		{
			organizationId: workspaceId,
			accountId,
			categoryId,
			kind: 'expense',
			amountMinor: 125,
			currency: 'USD',
			bookedOn: '2026-12-12',
			source: 'manual'
		},
		{ id: transactionId }
	)
	for (const offer of [
		{ id: offerId, accountId, bundle: 'collaborator' },
		{ id: secondOfferId, accountId: secondAccountId, bundle: 'collaboratorWithSettings' }
	] satisfies {
		id: string
		accountId: string
		bundle: 'collaborator' | 'collaboratorWithSettings'
	}[]) {
		tx.insert(
			app.accountShareOffers,
			{
				organizationId: workspaceId,
				accountId: offer.accountId,
				inviterId: ownerId,
				inviterMembershipId: ownerMembershipId,
				bundle: offer.bundle,
				codeDigest: hashInvitationCode(code),
				expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
				revoked: false
			},
			{ id: offer.id }
		)
	}
	await tx.commit().wait({ tier: 'global' })
	administration = createFinanceSharingAdministration(server.jazz, (userId, custody) =>
		detached.push({ userId, custody })
	)
	binding = createFinanceAccountSharingAuthority(server.jazz, (accountId, custody) =>
		detached.push({ accountId, custody })
	)
}, 30000)
afterEach(async () => {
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
		detached.length = 0
		await server?.stop()
	}
})

describe('Finance binding of the shared invitation authority', () => {
	it('accepts one account with transaction deletion, then adds settings-enabled scope without replacing membership', async () => {
		expect(workspaceId).not.toBe(recipientId)
		const recipient = await client()
		expect(await recipient.all(app.accounts, { tier: 'remote' })).toEqual([])
		const reviewer = createActor(binding.machine, {
			input: {
				credentials: credentials(),
				request: { kind: 'review', operationId: crypto.randomUUID(), invitationId: offerId, code }
			}
		})
		actors.add(reviewer)
		expect(await toPromise(reviewer.start())).toMatchObject({
			outcome: 'reviewed',
			settlement: { kind: 'notStarted' },
			review: { scopeId: accountId, role: 'collaborator', expiresAt: expect.any(Number) }
		})
		expect(await recipient.all(app.accounts, { tier: 'remote' })).toEqual([])
		expect(
			(await server.jazz.db.one(app.accountShareOffers.where({ id: offerId })))?.consumedUserId
		).toBeNull()
		expect(await redeem()).toMatchObject({
			outcome: 'completed',
			settlement: { decision: { outcome: 'joined' } }
		})
		const members = await server.jazz.db.all(
			app.organizationMembers.where({ organizationId: workspaceId, userId: recipientId }),
			{ tier: 'remote' }
		)
		const member = members[0]
		if (!member) throw new Error('Missing accepted membership')
		expect(members).toHaveLength(1)
		expect(member).toMatchObject({ role: 'member', accountAccessMode: 'selected' })
		const grants = await server.jazz.db.all(app.accountMemberships.where({ userId: recipientId }), {
			tier: 'remote'
		})
		expect(grants).toHaveLength(1)
		expect(grants[0]).toMatchObject({
			membershipId: member.id,
			accountId,
			access: 'write',
			canDelete: true,
			sharingBundle: 'collaborator'
		})
		expect((await recipient.all(app.accounts, { tier: 'remote' })).map((row) => row.id)).toEqual([
			accountId
		])
		await expect(
			recipient
				.update(app.accounts, accountId, { name: 'Denied settings' })
				.wait({ tier: 'global' })
		).rejects.toThrow()
		await recipient.delete(app.transactions, transactionId).wait({ tier: 'global' })
		expect(
			await server.jazz.db.one(app.transactions.where({ id: transactionId }), { tier: 'remote' })
		).toBeFalsy()
		expect(await redeem(secondOfferId)).toMatchObject({
			settlement: { decision: { outcome: 'joined', membershipId: member.id } }
		})
		expect(
			await server.jazz.db.all(
				app.organizationMembers.where({ organizationId: workspaceId, userId: recipientId }),
				{ tier: 'remote' }
			)
		).toEqual(members)
		const combined = await server.jazz.db.all(
			app.accountMemberships.where({ userId: recipientId }),
			{ tier: 'remote' }
		)
		expect(combined).toHaveLength(2)
		expect(combined).toEqual(expect.arrayContaining(grants))
		await recipient
			.update(app.accounts, secondAccountId, { name: 'Allowed settings' })
			.wait({ tier: 'global' })
		expect(
			(await recipient.one(app.accounts.where({ id: secondAccountId }), { tier: 'remote' }))?.name
		).toBe('Allowed settings')
		expect(await recipient.all(app.accountShareOffers, { tier: 'remote' })).toEqual([])
		expect(await recipient.all(app.accountShareRedemptions, { tier: 'remote' })).toEqual([])
	})
	it('does not reactivate an accepted grant when the same user rejoins with a new membership', async () => {
		await redeem(secondOfferId)
		const recipient = await client()
		const grant = await server.jazz.db.one(
			app.accountMemberships.where({ userId: recipientId, accountId: secondAccountId }),
			{ tier: 'remote' }
		)
		if (!grant?.membershipId) throw new Error('Missing bound grant')
		const staleTransaction = await server.jazz.db
			.insert(app.transactions, {
				organizationId: workspaceId,
				accountId: secondAccountId,
				categoryId,
				kind: 'expense',
				amountMinor: 125,
				currency: 'USD',
				bookedOn: '2026-12-12',
				source: 'manual'
			})
			.wait({ tier: 'global' })
		await recipient
			.update(app.accounts, secondAccountId, { name: 'Before leaving' })
			.wait({ tier: 'global' })
		await server.jazz.db
			.delete(app.organizationMembers, grant.membershipId)
			.wait({ tier: 'global' })
		await server.jazz.db
			.insert(app.organizationMembers, {
				organizationId: workspaceId,
				userId: recipientId,
				role: 'member',
				accountAccessMode: 'selected'
			})
			.wait({ tier: 'global' })
		expect(await recipient.all(app.accounts, { tier: 'remote' })).toEqual([])
		await expect(
			recipient.delete(app.transactions, staleTransaction.id).wait({ tier: 'global' })
		).rejects.toThrow()
		await expect(
			recipient
				.update(app.accounts, secondAccountId, { name: 'Stale settings' })
				.wait({ tier: 'global' })
		).rejects.toThrow()
		await expect(
			recipient
				.insert(app.transactions, {
					organizationId: workspaceId,
					accountId: secondAccountId,
					categoryId,
					kind: 'expense',
					amountMinor: 100,
					currency: 'USD',
					bookedOn: '2026-12-12',
					source: 'manual'
				})
				.wait({ tier: 'global' })
		).rejects.toThrow()
	})
	it('keeps unrelated member profiles and workspace-wide batch metadata private from a selected-account collaborator', async () => {
		const ownerProfileId = crypto.randomUUID()
		await server.jazz.db
			.insert(
				app.profiles,
				{ userId: ownerId, displayName: 'Private workspace owner profile' },
				{ id: ownerProfileId }
			)
			.wait({ tier: 'global' })
		await server.jazz.db
			.update(app.organizationMembers, ownerMembershipId, { profileId: ownerProfileId })
			.wait({ tier: 'global' })
		await server.jazz.db
			.insert(app.profiles, { userId: recipientId, displayName: 'Own profile' })
			.wait({ tier: 'global' })
		await server.jazz.db
			.insert(app.batchTemplates, {
				organizationId: workspaceId,
				name: 'Private workspace template'
			})
			.wait({ tier: 'global' })
		await server.jazz.db
			.insert(app.transactionBatches, {
				organizationId: workspaceId,
				name: 'Private workspace batch'
			})
			.wait({ tier: 'global' })
		await redeem()
		const recipient = await client()
		expect(
			(await recipient.all(app.profiles, { tier: 'remote' })).map((row) => row.userId)
		).toEqual([recipientId])
		expect(
			(await recipient.all(app.organizationMembers, { tier: 'remote' })).map((row) => row.userId)
		).toEqual([recipientId])
		expect(await recipient.all(app.batchTemplates, { tier: 'remote' })).toEqual([])
		expect(await recipient.all(app.transactionBatches, { tier: 'remote' })).toEqual([])
		const owner = await server.jazz.forReqUser(credentials('owner'))
		expect(await owner.all(app.batchTemplates, { tier: 'remote' })).toHaveLength(1)
		expect(await owner.all(app.transactionBatches, { tier: 'remote' })).toHaveLength(1)
	})
	it('recovers without a code after offer deletion and never restores a removed grant', async () => {
		const operationId = crypto.randomUUID()
		await redeem(offerId, operationId)
		const proof = await server.jazz.db.one(
			app.accountShareRedemptions.where({ userId: recipientId, operationId }),
			{ tier: 'remote' }
		)
		if (!proof) throw new Error('Missing accepted evidence')
		await server.jazz.db.delete(app.accountShareOffers, offerId).wait({ tier: 'global' })
		expect(await status(offerId, operationId)).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'accepted', workspaceId, membershipId: proof.membershipId }
		})
		expect(await status(offerId, operationId, 'other')).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'unresolved' }
		})
		await server.jazz.db.delete(app.accountMemberships, proof.grantId).wait({ tier: 'global' })
		expect(await status(offerId, operationId)).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'accessEnded' }
		})
		expect(
			await server.jazz.db.all(app.accountMemberships.where({ userId: recipientId }), {
				tier: 'remote'
			})
		).toEqual([])
	})
	it('rejects wrong secrets and unsigned callers without creating access', async () => {
		expect(await redeem(offerId, crypto.randomUUID(), 'wrong-code')).toMatchObject({
			settlement: { decision: { outcome: 'invalid' } }
		})
		expect(await redeem(offerId, crypto.randomUUID(), code, null)).toMatchObject({
			outcome: 'unauthenticated'
		})
		expect(
			await server.jazz.db.all(app.accountMemberships.where({ userId: recipientId }), {
				tier: 'remote'
			})
		).toEqual([])
	})
	it.each(['foreignAccount', 'lostOwner'] satisfies ('foreignAccount' | 'lostOwner')[])(
		'refuses %s before creating a membership or grant',
		async (scenario) => {
			if (scenario === 'foreignAccount')
				await server.jazz.db
					.update(app.accountShareOffers, offerId, { accountId: foreignAccountId })
					.wait({ tier: 'global' })
			if (scenario === 'lostOwner')
				await server.jazz.db
					.update(app.organizationMembers, ownerMembershipId, { role: 'member' })
					.wait({ tier: 'global' })
			expect(await redeem()).toMatchObject({ settlement: { decision: { outcome: 'denied' } } })
			expect(
				await server.jazz.db.all(
					app.organizationMembers.where({ organizationId: workspaceId, userId: recipientId }),
					{ tier: 'remote' }
				)
			).toEqual([])
			expect(
				await server.jazz.db.all(app.accountMemberships.where({ userId: recipientId }), {
					tier: 'remote'
				})
			).toEqual([])
		}
	)
})

describe('Finance binding of shared online administration', () => {
	it('runs the MVP issue, review, accept and remove-access flow through the shared HTTP owner', async () => {
		const tx = server.jazz.db.beginTransaction()
		for (const kind of ['expense', 'income'] satisfies ('expense' | 'income')[])
			tx.insert(app.categories, {
				organizationId: workspaceId,
				name: kind + ' system',
				kind,
				isSystem: true
			})
		await tx.commit().wait({ tier: 'global' })
		const handle = createFinanceSharingHttpHandler(server.jazz)
		const issue = {
			kind: 'issueOffer',
			operationId: crypto.randomUUID(),
			workspaceId,
			accountId,
			bundle: 'collaborator'
		}
		expect((await handle(httpRequest(issue, null))).status).toBe(401)
		expect((await handle(httpRequest(issue, 'owner', 'https://foreign.example'))).status).toBe(403)
		const issued = await handle(httpRequest(issue))
		expect(issued.headers.get('cache-control')).toBe('no-store')
		const body: unknown = await issued.json()
		if (typeof body !== 'object' || body === null || !('receipt' in body))
			throw new Error('Missing issued response')
		const receipt = financeSharingAdministrationReceipt.parse(body.receipt)
		if (receipt.outcome !== 'issued') throw new Error('Missing transient invitation code')
		const identity = { operationId: crypto.randomUUID(), invitationId: receipt.invitationId }
		const review = await handle(
			httpRequest({ ...identity, kind: 'review', code: receipt.code }, 'recipient')
		)
		expect(await review.json()).toMatchObject({
			outcome: 'reviewed',
			review: { scopeId: accountId, subjectName: 'Ledger', role: 'collaborator' }
		})
		const recipient = await client()
		expect(await recipient.all(app.accounts, { tier: 'remote' })).toEqual([])
		const accepted = await handle(
			httpRequest({ ...identity, kind: 'accept', code: receipt.code }, 'recipient')
		)
		expect(await accepted.json()).toMatchObject({
			outcome: 'completed',
			settlement: { kind: 'confirmed', decision: { outcome: 'joined' } }
		})
		expect((await recipient.all(app.accounts, { tier: 'remote' })).map((row) => row.id)).toEqual([
			accountId
		])
		const removed = await handle(
			httpRequest({
				kind: 'revokeAccount',
				operationId: crypto.randomUUID(),
				workspaceId,
				accountId,
				subjectId: recipientId
			})
		)
		expect(await removed.json()).toMatchObject({
			outcome: 'completed',
			receipt: { outcome: 'applied' }
		})
		expect(await recipient.all(app.accounts, { tier: 'remote' })).toEqual([])
		const status = await handle(httpRequest({ ...identity, kind: 'acceptanceStatus' }, 'recipient'))
		expect(await status.json()).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'accessEnded' }
		})
		const unsupported = await handle(
			httpRequest({
				kind: 'revokeOffer',
				operationId: crypto.randomUUID(),
				workspaceId,
				invitationId: receipt.invitationId
			})
		)
		expect(unsupported.status).toBe(400)
	})
	it('issues a seven-day offer, isolates only the used account catalog, and grants access only after explicit acceptance', async () => {
		const seed = server.jazz.db.beginTransaction()
		seed.update(app.categories, categoryId, { deleted: true, archivedAt: new Date(2) })
		for (const kind of ['expense', 'income'] satisfies ('expense' | 'income')[])
			seed.insert(app.categories, {
				organizationId: workspaceId,
				name: kind + ' system',
				kind,
				isSystem: true
			})
		const unusedCategory = seed.insert(app.categories, {
			organizationId: workspaceId,
			name: 'Private unused category',
			kind: 'expense',
			isSystem: false
		})
		const usedTag = seed.insert(app.tags, {
			organizationId: workspaceId,
			name: 'Used tag',
			kind: 'expense',
			categoryId
		})
		seed.insert(app.tags, {
			organizationId: workspaceId,
			name: 'Private unused tag',
			kind: 'expense'
		})
		seed.insert(app.transactionTags, {
			organizationId: workspaceId,
			transactionId,
			tagId: usedTag.id
		})
		await seed.commit().wait({ tier: 'global' })
		const operationId = crypto.randomUUID()
		const before = Date.now()
		const issued = await administer({
			kind: 'issueOffer',
			operationId,
			workspaceId,
			accountId,
			bundle: 'collaborator'
		})
		expect(issued).toMatchObject({
			outcome: 'completed',
			settlement: 'confirmed',
			receipt: { outcome: 'issued' }
		})
		if (issued.outcome !== 'completed' || issued.receipt.outcome !== 'issued')
			throw new Error('Missing issued offer')
		const receipt = issued.receipt
		expect(receipt.expiresAt).toBeGreaterThanOrEqual(before + 7 * 24 * 60 * 60 * 1000)
		expect(receipt.expiresAt).toBeLessThanOrEqual(Date.now() + 7 * 24 * 60 * 60 * 1000)
		const stored = await server.jazz.db.one(
			app.accountShareOffers.where({ id: receipt.invitationId }),
			{ tier: 'remote' }
		)
		expect(stored).toMatchObject({
			accountId,
			inviterId: ownerId,
			inviterMembershipId: ownerMembershipId,
			codeDigest: hashInvitationCode(receipt.code),
			bundle: 'collaborator'
		})
		expect(JSON.stringify(stored)).not.toContain(receipt.code)
		const recipient = await client()
		expect(await recipient.all(app.accounts, { tier: 'remote' })).toEqual([])
		expect(await administer({ kind: 'status', operationId, workspaceId })).toMatchObject({
			receipt: { outcome: 'applied' }
		})
		const replay = await administer({
			kind: 'issueOffer',
			operationId,
			workspaceId,
			accountId,
			bundle: 'collaborator'
		})
		expect(replay).toMatchObject({ receipt: { outcome: 'applied' } })
		expect(JSON.stringify(replay)).not.toContain(receipt.code)
		expect(
			await administer({
				kind: 'issueOffer',
				operationId,
				workspaceId,
				accountId,
				bundle: 'collaboratorWithSettings'
			})
		).toMatchObject({ outcome: 'denied' })
		expect(await redeem(receipt.invitationId, crypto.randomUUID(), receipt.code)).toMatchObject({
			settlement: { decision: { outcome: 'joined' } }
		})
		const categories = await recipient.all(app.categories, { tier: 'remote' })
		expect(categories.map((row) => row.name).sort()).toEqual(
			['Expense', 'expense system', 'income system'].sort()
		)
		expect(categories.every((row) => row.catalogAccountId === accountId)).toBe(true)
		const tags = await recipient.all(app.tags, { tier: 'remote' })
		expect(tags.map((row) => row.name)).toEqual(['Used tag'])
		expect(tags.every((row) => row.catalogAccountId === accountId)).toBe(true)
		const history = await recipient.one(app.transactions.where({ id: transactionId }), {
			tier: 'remote'
		})
		expect(history).toMatchObject({
			id: transactionId,
			amountMinor: 125,
			currency: 'USD',
			source: 'manual'
		})
		expect(history?.categoryId).not.toBe(categoryId)
		if (!history) throw new Error('Missing shared history')
		expect(categories.find((row) => row.id === history.categoryId)).toMatchObject({
			deleted: true,
			archivedAt: new Date(2),
			name: 'Expense'
		})
		await expect(
			recipient.delete(app.categories, history.categoryId).wait({ tier: 'global' })
		).rejects.toThrow()
		expect(
			(await server.jazz.db.one(app.categories.where({ id: categoryId }), { tier: 'remote' }))
				?.catalogAccountId
		).toBeNull()
		const created = await recipient
			.insert(app.categories, {
				organizationId: workspaceId,
				catalogAccountId: accountId,
				name: 'Collaborator category',
				kind: 'expense',
				isSystem: false
			})
			.wait({ tier: 'global' })
		await recipient
			.update(app.categories, created.id, { name: 'Renamed collaborator category' })
			.wait({ tier: 'global' })
		await expect(
			recipient.delete(app.categories, created.id).wait({ tier: 'global' })
		).rejects.toThrow()
		await recipient
			.update(app.categories, created.id, { deleted: true, archivedAt: new Date() })
			.wait({ tier: 'global' })
		expect(await recipient.one(app.categories.where({ id: created.id }))).toMatchObject({
			deleted: true
		})
		await expect(
			recipient
				.update(app.categories, created.id, { deleted: false, archivedAt: null })
				.wait({ tier: 'global' })
		).rejects.toThrow()
		await expect(
			recipient
				.insert(app.categories, {
					organizationId: workspaceId,
					catalogAccountId: accountId,
					name: 'Forged system',
					kind: 'expense',
					isSystem: true
				})
				.wait({ tier: 'global' })
		).rejects.toThrow()
		await recipient
			.insert(app.tags, {
				organizationId: workspaceId,
				catalogAccountId: accountId,
				name: 'Collaborator tag',
				kind: 'expense'
			})
			.wait({ tier: 'global' })
		await expect(
			recipient
				.insert(app.categories, {
					organizationId: workspaceId,
					name: 'Denied workspace category',
					kind: 'expense',
					isSystem: false
				})
				.wait({ tier: 'global' })
		).rejects.toThrow()
		await expect(
			recipient
				.insert(app.transactions, {
					organizationId: workspaceId,
					accountId,
					categoryId: unusedCategory.id,
					kind: 'expense',
					amountMinor: 100,
					currency: 'USD',
					bookedOn: '2026-12-12',
					source: 'manual'
				})
				.wait({ tier: 'global' })
		).rejects.toThrow()
		await expect(
			recipient
				.insert(app.transactionTags, {
					organizationId: workspaceId,
					transactionId,
					tagId: usedTag.id
				})
				.wait({ tier: 'global' })
		).rejects.toThrow()
		const again = await administer({
			kind: 'issueOffer',
			operationId: crypto.randomUUID(),
			workspaceId,
			accountId,
			bundle: 'collaboratorWithSettings'
		})
		expect(again).toMatchObject({ receipt: { outcome: 'issued' } })
		expect(
			(
				await server.jazz.db.all(app.categories.where({ catalogAccountId: accountId }), {
					tier: 'remote'
				})
			)
				.map((row) => row.id)
				.sort()
		).toEqual([...categories.map((row) => row.id), created.id].sort())
		expect(
			(await recipient.all(app.tags, { tier: 'remote' })).map((row) => row.name).sort()
		).toEqual(['Used tag', 'Collaborator tag'].sort())
	})
	it('denies issuance for collaborators and for an account outside the requested workspace', async () => {
		await redeem()
		expect(
			await administer(
				{
					kind: 'issueOffer',
					operationId: crypto.randomUUID(),
					workspaceId,
					accountId,
					bundle: 'collaborator'
				},
				'recipient'
			)
		).toMatchObject({ outcome: 'denied' })
		expect(
			await administer({
				kind: 'issueOffer',
				operationId: crypto.randomUUID(),
				workspaceId,
				accountId: foreignAccountId,
				bundle: 'collaborator'
			})
		).toMatchObject({ outcome: 'denied' })
	})

	it('revokes only the selected account and reconciles its original operation without restoring access', async () => {
		await redeem()
		await redeem(secondOfferId)
		const recipient = await client()
		const operationId = crypto.randomUUID()
		const request = {
			kind: 'revokeAccount',
			operationId,
			workspaceId,
			accountId,
			subjectId: recipientId
		} satisfies z.output<typeof financeSharingAdministrationRequest>
		expect(await administer(request)).toMatchObject({
			outcome: 'completed',
			settlement: 'confirmed',
			receipt: { outcome: 'applied' }
		})
		expect((await recipient.all(app.accounts, { tier: 'remote' })).map((row) => row.id)).toEqual([
			secondAccountId
		])
		expect(await administer({ kind: 'status', operationId, workspaceId })).toMatchObject({
			receipt: { outcome: 'applied' }
		})
		expect(await administer(request)).toMatchObject({ receipt: { outcome: 'applied' } })
		expect(
			await server.jazz.db.all(app.accountShareActions.where({ userId: ownerId, operationId }), {
				tier: 'remote'
			})
		).toHaveLength(1)
		expect(await administer({ ...request, accountId: secondAccountId })).toMatchObject({
			outcome: 'denied'
		})
		expect(
			await administer({ kind: 'status', operationId, workspaceId }, 'recipient')
		).toMatchObject({ receipt: { outcome: 'unresolved' } })
		expect(await recipient.all(app.accountShareActions, { tier: 'remote' })).toEqual([])
	})
	it('lets an accepted collaborator leave and recover the result after membership has ended', async () => {
		await redeem()
		const operationId = crypto.randomUUID()
		expect(
			await administer({ kind: 'leaveWorkspace', operationId, workspaceId }, 'recipient')
		).toMatchObject({ outcome: 'completed', settlement: 'confirmed' })
		const recipient = await client()
		expect(await recipient.all(app.accounts, { tier: 'remote' })).toEqual([])
		expect(await recipient.all(app.organizations, { tier: 'remote' })).toEqual([])
		expect(
			await administer({ kind: 'status', operationId, workspaceId }, 'recipient')
		).toMatchObject({ receipt: { outcome: 'applied' } })
	})
	it('denies unsigned callers, collaborator administration and last-owner departure', async () => {
		await redeem()
		const revoke = {
			kind: 'revokeAccount',
			operationId: crypto.randomUUID(),
			workspaceId,
			accountId,
			subjectId: recipientId
		} satisfies z.output<typeof financeSharingAdministrationRequest>
		expect(await administer(revoke, null)).toMatchObject({ outcome: 'unauthenticated' })
		expect(await administer(revoke, 'recipient')).toMatchObject({ outcome: 'denied' })
		expect(
			await administer({ kind: 'leaveWorkspace', operationId: crypto.randomUUID(), workspaceId })
		).toMatchObject({ outcome: 'denied' })
		expect(
			await administer({
				kind: 'removeMember',
				operationId: crypto.randomUUID(),
				workspaceId,
				subjectId: ownerId
			})
		).toMatchObject({ outcome: 'denied' })
		expect(
			(await (await client()).all(app.accounts, { tier: 'remote' })).map((row) => row.id)
		).toEqual([accountId])
	})
	it('permanently invalidates pending offers when an owner is removed, independently of accepted access', async () => {
		await redeem()
		await server.jazz.db
			.insert(app.organizationMembers, {
				organizationId: workspaceId,
				userId: otherId,
				role: 'owner',
				accountAccessMode: 'all'
			})
			.wait({ tier: 'global' })
		expect(
			await administer(
				{ kind: 'removeMember', operationId: crypto.randomUUID(), workspaceId, subjectId: ownerId },
				'other'
			)
		).toMatchObject({ outcome: 'completed', settlement: 'confirmed' })
		expect(
			(await (await client()).all(app.accounts, { tier: 'remote' })).map((row) => row.id)
		).toEqual([accountId])
		expect(
			(
				await server.jazz.db.one(app.accountShareOffers.where({ id: secondOfferId }), {
					tier: 'remote'
				})
			)?.revoked
		).toBe(true)
		// Native deleted IDs cannot be reused. Restoring this user as an owner must not reactivate the pending offer.
		await server.jazz.db
			.insert(app.organizationMembers, {
				organizationId: workspaceId,
				userId: ownerId,
				role: 'owner',
				accountAccessMode: 'all'
			})
			.wait({ tier: 'global' })
		expect(await redeem(secondOfferId)).toMatchObject({
			settlement: { decision: { outcome: 'revoked' } }
		})
	})
	it('prevents clients from bypassing online administration or restoring creator access', async () => {
		await redeem()
		const owner = await server.jazz.forReqUser(credentials('owner'))
		const grant = await server.jazz.db.one(app.accountMemberships.where({ userId: recipientId }), {
			tier: 'remote'
		})
		if (!grant) throw new Error('Missing accepted grant')
		await expect(
			owner.update(app.accountMemberships, grant.id, { canDelete: false }).wait({ tier: 'global' })
		).rejects.toThrow()
		await expect(
			owner.delete(app.accountMemberships, grant.id).wait({ tier: 'global' })
		).rejects.toThrow()
		await expect(
			owner
				.update(app.organizationMembers, ownerMembershipId, { role: 'member' })
				.wait({ tier: 'global' })
		).rejects.toThrow()
		await expect(
			owner.delete(app.organizationMembers, ownerMembershipId).wait({ tier: 'global' })
		).rejects.toThrow()
		await server.jazz.db
			.insert(app.organizationMembers, {
				organizationId: workspaceId,
				userId: otherId,
				role: 'owner',
				accountAccessMode: 'all'
			})
			.wait({ tier: 'global' })
		await administer(
			{ kind: 'removeMember', workspaceId, operationId: crypto.randomUUID(), subjectId: ownerId },
			'other'
		)
		await expect(
			owner
				.insert(app.organizationMembers, {
					organizationId: workspaceId,
					userId: ownerId,
					role: 'owner',
					accountAccessMode: 'all'
				})
				.wait({ tier: 'global' })
		).rejects.toThrow()
		expect(await owner.all(app.accounts, { tier: 'remote' })).toEqual([])
	})
	it('revokes an unused offer and refuses a foreign offer scope', async () => {
		expect(
			await administer(
				{
					kind: 'revokeOffer',
					operationId: crypto.randomUUID(),
					workspaceId: foreignWorkspaceId,
					invitationId: offerId
				},
				'other'
			)
		).toMatchObject({ outcome: 'denied' })
		expect(
			await administer({
				kind: 'revokeOffer',
				operationId: crypto.randomUUID(),
				workspaceId,
				invitationId: offerId
			})
		).toMatchObject({ outcome: 'completed' })
		expect(await redeem()).toMatchObject({ settlement: { decision: { outcome: 'revoked' } } })
	})
})
