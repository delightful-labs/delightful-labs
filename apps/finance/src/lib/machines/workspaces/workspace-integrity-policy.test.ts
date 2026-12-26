import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createPolicyTestApp, type PolicyTestApp } from 'jazz-tools/testing'
import { createActor, toPromise } from 'xstate'
import { app, type OrganizationMember } from '../../queries.js'
import permissions from '../../jazz.permissions.json' with { type: 'json' }
import { workspaceIntegrity } from './workspace-integrity.js'

const ownerSession = {
	user_id: 'attribution-owner',
	authMode: 'device-account',
	claims: {}
} satisfies import('jazz-tools/testing').PolicyTestSession
const recipientSession = {
	user_id: 'attribution-recipient',
	authMode: 'device-account',
	claims: {}
} satisfies import('jazz-tools/testing').PolicyTestSession
const profileId = crypto.randomUUID()
const foreignProfileId = crypto.randomUUID()
let fixture: PolicyTestApp
beforeAll(async () => {
	fixture = await createPolicyTestApp(app, permissions, expect)
	for (const [session, id] of [
		[ownerSession, foreignProfileId],
		[recipientSession, profileId]
	] satisfies [typeof ownerSession, string][]) {
		await fixture.seed((seed) =>
			seed.insert(app.profiles, { userId: fixture.accountFor(session) }, { id })
		)
	}
}, 30_000)
afterAll(async () => {
	await fixture?.shutdown()
})
afterEach(() => vi.restoreAllMocks())

async function scenario(role: 'member' | 'viewer', link: string | null = null) {
	const organizationId = crypto.randomUUID()
	const membershipId = crypto.randomUUID()
	const ownerMembershipId = crypto.randomUUID()
	const ownerId = fixture.accountFor(ownerSession)
	const userId = fixture.accountFor(recipientSession)
	await fixture.seed((seed) =>
		seed.insert(
			app.organizations,
			{
				name: 'Shared attribution',
				kind: 'business',
				defaultCurrency: 'USD',
				ownerId
			},
			{ id: organizationId }
		)
	)
	await fixture.seed((seed) =>
		seed.insert(
			app.organizationMembers,
			{
				organizationId,
				userId: ownerId,
				role: 'owner',
				accountAccessMode: 'all',
				profileId: foreignProfileId
			},
			{ id: ownerMembershipId }
		)
	)
	await fixture.seed((seed) =>
		seed.insert(
			app.organizationMembers,
			{
				organizationId,
				userId,
				role,
				accountAccessMode: 'selected',
				profileId: link
			},
			{ id: membershipId }
		)
	)
	return {
		organizationId,
		membershipId,
		ownerMembershipId,
		ownerId,
		userId,
		db: fixture.as(recipientSession),
		owner: fixture.as(ownerSession)
	}
}

for (const role of ['member', 'viewer'] satisfies ('member' | 'viewer')[]) {
	describe(`${role} self-attribution with the full Finance policy`, () => {
		for (const link of [null, foreignProfileId]) {
			it(`repairs a ${link === null ? 'missing' : 'foreign'} link through the real workflow`, async () => {
				const s = await scenario(role, link)
				const tx = s.db.beginTransaction()
				vi.spyOn(s.db, 'beginTransaction').mockReturnValueOnce(tx)
				const commit = vi.spyOn(tx, 'commit')
				const actor = createActor(workspaceIntegrity, {
					input: { db: s.db, userId: s.userId, organizationId: s.organizationId, profileId }
				}).start()
				try {
					expect(await toPromise(actor)).toEqual({
						outcome: 'complete',
						settlement: 'locallyPersisted'
					})
					const write = commit.mock.results[0]
					if (write?.type !== 'return') throw new Error('Expected issued repair commit')
					await write.value.wait({ tier: 'global' })
					// Remote reads independently confirm authority acceptance, rather than just optimistic local state.
					expect(
						await s.db.one(app.organizationMembers.where({ id: s.membershipId }), {
							tier: 'remote'
						})
					).toMatchObject({
						id: s.membershipId,
						userId: s.userId,
						organizationId: s.organizationId,
						role,
						accountAccessMode: 'selected',
						profileId
					})
				} finally {
					actor.stop()
				}
			})
		}
		const forbidden: {
			name: string
			patch: Partial<
				Pick<
					OrganizationMember,
					'profileId' | 'role' | 'accountAccessMode' | 'organizationId' | 'userId'
				>
			>
		}[] = [
			{ name: 'foreign profile', patch: { profileId: foreignProfileId } },
			{ name: 'missing profile', patch: { profileId: crypto.randomUUID() } },
			{ name: 'owner escalation', patch: { role: 'owner' } },
			{ name: 'admin escalation', patch: { role: 'admin' } },
			{ name: 'account access expansion', patch: { accountAccessMode: 'all' } },
			{ name: 'user replacement', patch: { userId: crypto.randomUUID() } },
			{ name: 'workspace replacement', patch: { organizationId: crypto.randomUUID() } }
		]
		for (const { name, patch } of forbidden) {
			it(`rejects ${name} during profile linking`, async () => {
				const s = await scenario(role, profileId)
				await expect(
					s.db.expectDenied((writer) =>
						writer.update(app.organizationMembers, s.membershipId, { profileId, ...patch })
					)
				).resolves.toBeUndefined()
				expect(
					await s.owner.one(app.organizationMembers.where({ id: s.membershipId }), {
						tier: 'remote'
					})
				).toMatchObject({
					profileId,
					role,
					accountAccessMode: 'selected',
					userId: s.userId,
					organizationId: s.organizationId
				})
			})
		}
		it('rejects linking another membership to the recipient profile', async () => {
			const s = await scenario(role)
			await expect(
				s.db.expectDenied((writer) =>
					writer.update(app.organizationMembers, s.ownerMembershipId, { profileId })
				)
			).resolves.toBeUndefined()
		})
		it('preserves finance permissions after successful repair', async () => {
			const s = await scenario(role)
			const account = await s.owner
				.insert(app.accounts, {
					organizationId: s.organizationId,
					name: 'Granted ledger',
					kind: 'cash',
					currency: 'USD'
				})
				.wait({ tier: 'global' })
			await fixture.seed((seed) =>
				seed.insert(app.accountMemberships, {
					organizationId: s.organizationId,
					accountId: account.id,
					userId: s.userId,
					access: 'write',
					canDelete: false
				})
			)
			await s.db
				.update(app.organizationMembers, s.membershipId, { profileId })
				.wait({ tier: 'global' })
			await expect(
				s.db.expectDenied((writer) =>
					writer.update(app.accounts, account.id, { name: 'Forbidden settings edit' })
				)
			).resolves.toBeUndefined()
			const check = {
				organizationId: s.organizationId,
				accountId: account.id,
				checkNumber: '101',
				checkDate: '2026-12-26'
			}
			if (role === 'viewer') {
				await expect(
					s.db.expectDenied((writer) => writer.insert(app.checks, check))
				).resolves.toBeUndefined()
			} else {
				const saved = await s.db.insert(app.checks, check).wait({ tier: 'global' })
				expect(
					await s.owner.one(app.checks.where({ id: saved.id }), { tier: 'remote' })
				).toMatchObject(check)
			}
		})
	})
}
