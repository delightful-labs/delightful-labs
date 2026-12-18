import { getJazzBackendDb, getJazzBackendClient, jazzRequestAuthority } from './hosted-client.js'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { Transaction } from 'jazz-tools'
import { startTestJazz, type TestJazz } from 'jazz-tools/testing'
import { createJazzClient } from 'jazz-tools/backend'
import {
	invitationApp as app,
	invitationPermissions as permissions
} from '../../../../tests/fixtures/invitations/schema.js'
import { createJazzInvitationAuthority } from './invitation-authority.js'

let server: TestJazz
let recipientId: string
let otherId: string
const notebookId = crypto.randomUUID()
const invitationId = crypto.randomUUID()
const transactions = new Set<Transaction<'serializable'>>()
const detached: unknown[] = []

function request(bearer?: string) {
	return new Request(server.url + '/invitation/redemption', {
		method: 'POST',
		headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
		body: JSON.stringify({ accountId: 'forged-body-account', code: 'synthetic-private-code' })
	})
}
function authority() {
	return createJazzInvitationAuthority(jazzRequestAuthority(server.jazz), (accountId, custody) => {
		detached.push({ accountId, custody })
	})
}
async function admitted(user = 'recipient') {
	const result = await authority().admit(request(server.bearer(user)))
	if (result.outcome !== 'admitted') throw new Error('Expected native request admission')
	return result
}

beforeAll(async () => {
	server = await startTestJazz({ app, permissions })
	recipientId = await server.jazz.createAccountFor('recipient')
	otherId = await server.jazz.createAccountFor('other')
	const tx = (await getJazzBackendDb(server.jazz)).beginTransaction()
	tx.insert(app.notebooks, { name: 'Private invitation fixture' }, { id: notebookId })
	tx.insert(
		app.notebookInvitations,
		{
			notebookId,
			codeDigest: 'synthetic-private-digest',
			role: 'collaborator',
			expiresAt: null,
			revoked: false,
			consumedAccountId: null,
			consumedOperationId: null,
			consumedMembershipId: null
		},
		{ id: invitationId }
	)
	await tx.commit().wait({ tier: 'global' })
}, 30000)
afterEach(async () => {
	for (const tx of transactions) expect(await tx.rollback()).toBe(true)
	transactions.clear()
	expect(detached).toEqual([])
})
afterAll(async () => {
	await server?.stop()
})

describe('native authenticated invitation authority', () => {
	it('admits a proven local-first account only when the host explicitly enables it', async () => {
		const session = await createJazzClient({
			appId: server.appId,
			serverUrl: server.url,
			app,
			permissions,
			initial: 'device',
			driver: { type: 'memory' }
		})
		try {
			const snapshot = session.getSnapshot()
			if (snapshot.status !== 'ready' || !snapshot.client || !snapshot.user)
				throw new Error('Missing local-first identity')
			const caller = snapshot.client.db
			await expect.poll(() => Boolean(caller.getDeviceAccountProof())).toBe(true)
			const incoming = request(caller.getDeviceAccountProof() ?? undefined)
			incoming.headers.set('x-delightful-account-id', snapshot.user.accountId)
			expect(await authority().admit(incoming)).toEqual({ outcome: 'unauthenticated' })
			const enabled = createJazzInvitationAuthority(jazzRequestAuthority(server.jazz), () => {}, {
				deviceAccounts: true
			})
			const admission = await enabled.admit(incoming)
			expect(admission).toMatchObject({ outcome: 'admitted', accountId: snapshot.user.accountId })
			if (admission.outcome !== 'admitted') throw new Error('Missing device admission')
			const tx = await admission.transactions.open()
			transactions.add(tx)
			expect(await tx.one(app.notebookInvitations.where({ id: invitationId }))).not.toBeNull()
			incoming.headers.set('x-delightful-account-id', otherId)
			expect(await enabled.admit(incoming)).toEqual({ outcome: 'unauthenticated' })
			expect(await enabled.admit(request('invalid-device-proof'))).toEqual({
				outcome: 'unauthenticated'
			})
		} finally {
			await session.close()
		}
	})
	it('reads a private offer in the attributed transaction while the caller cannot read it', async () => {
		const incoming = request(server.bearer('recipient'))
		const session = await server.jazz.sessionFor(incoming)
		if (!session) throw new Error('Expected admitted native session')
		const caller = await (await getJazzBackendClient(server.jazz)).forUser(session)
		expect(caller.getAuthState().session?.user).toBe(recipientId)
		expect(
			await caller.one(app.notebookInvitations.where({ id: invitationId }), { tier: 'remote' })
		).toBeNull()
		const admission = await authority().admit(incoming)
		if (admission.outcome !== 'admitted') throw new Error('Expected verified native caller')
		expect(admission.accountId).toBe(recipientId)
		expect(incoming.bodyUsed).toBe(false)
		const tx = await admission.transactions.open()
		transactions.add(tx)
		expect(tx.kind).toBe('serializable')
		const offer = await tx.one(app.notebookInvitations.where({ id: invitationId }))
		expect(offer?.codeDigest).toBe('synthetic-private-digest')
		expect(offer?.notebookId).toBe(notebookId)
		expect(await tx.one(app.notebookInvitations.where({ id: crypto.randomUUID() }))).toBeNull()
	})
	it('keeps independently attributed callers separate and stamps the verified author', async () => {
		const [recipient, other] = await Promise.all([admitted(), admitted('other')])
		expect(recipient.accountId).toBe(recipientId)
		expect(other.accountId).toBe(otherId)
		for (const admission of [recipient, other]) {
			const tx = await admission.transactions.open()
			transactions.add(tx)
			const evidenceId = crypto.randomUUID()
			tx.insert(
				app.notebookRedemptions,
				{
					operationId: crypto.randomUUID(),
					invitationId,
					notebookId,
					accountId: admission.accountId,
					membershipId: crypto.randomUUID(),
					acceptedAt: 1000
				},
				{ id: evidenceId }
			)
			const receipt = await admission.transactions.commit(tx)
			transactions.delete(tx)
			await admission.transactions.confirm(receipt.write)
			const row = await (
				await getJazzBackendDb(server.jazz)
			).one(app.notebookRedemptions.where({ id: evidenceId }).select('*', '$createdBy'), {
				tier: 'remote'
			})
			expect(row?.accountId).toBe(admission.accountId)
			expect(row?.$createdBy.account).toBe(admission.accountId)
		}
	})
	it.each([undefined, 'not-a-valid-fixture-bearer'])(
		'rejects a missing or unrecognized bearer without granting authority',
		async (bearer) => {
			expect(await authority().admit(request(bearer))).toEqual({ outcome: 'unauthenticated' })
		}
	)
	it('does not provision an account merely because the authentication provider names a user', async () => {
		expect(await authority().admit(request(server.bearer('not-provisioned')))).toEqual({
			outcome: 'unauthenticated'
		})
	})
	it('rolls back a private offer change without consuming or publishing it', async () => {
		const admission = await admitted()
		const tx = await admission.transactions.open()
		transactions.add(tx)
		tx.update(app.notebookInvitations, invitationId, { revoked: true })
		expect(await admission.transactions.rollback(tx)).toBe(true)
		transactions.delete(tx)
		const offer = await (
			await getJazzBackendDb(server.jazz)
		).one(app.notebookInvitations.where({ id: invitationId }), {
			tier: 'remote'
		})
		expect(offer?.revoked).toBe(false)
		expect(offer?.consumedAccountId).toBeNull()
	})
})
