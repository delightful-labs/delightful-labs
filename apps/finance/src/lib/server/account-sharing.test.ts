import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { startTestJazz, type TestJazz } from 'jazz-tools/testing'
import { hashInvitationCode } from 'delightful-local-first/backend/jazz/invitation-authority'
import { createFinanceAccountSharingAuthority } from './account-sharing.js'
import { app } from '../queries.js'
import permissions from '../jazz.permissions.json' with { type: 'json' }

type Binding = ReturnType<typeof createFinanceAccountSharingAuthority>
type Owner = ReturnType<typeof createActor<Binding['machine']>>
let server: TestJazz
let binding: Binding
let ownerId: string, recipientId: string, otherId: string
let workspaceId: string, ownerMembershipId: string, accountId: string, secondAccountId: string
let foreignWorkspaceId: string, foreignAccountId: string, categoryId: string, transactionId: string
let offerId: string, secondOfferId: string
const code = 'synthetic-finance-account-offer'
const actors = new Set<Owner>()
const detached: unknown[] = []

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
	binding = createFinanceAccountSharingAuthority(server.jazz, (accountId, custody) =>
		detached.push({ accountId, custody })
	)
}, 30000)
afterEach(async () => {
	try {
		for (const actor of actors)
			if (actor.getSnapshot().status === 'active') actor.send({ type: 'SHUTDOWN' })
		await Promise.all([...actors].map((actor) => toPromise(actor)))
		expect(detached).toEqual([])
	} finally {
		for (const actor of actors) actor.stop()
		actors.clear()
		detached.length = 0
		await server?.stop()
	}
})

describe('Finance binding of the shared invitation authority', () => {
	it('accepts one account with transaction deletion, then adds settings-enabled scope without replacing membership', async () => {
		expect(workspaceId).not.toBe(recipientId)
		const recipient = await client()
		expect(await recipient.all(app.accounts, { tier: 'remote' })).toEqual([])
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
