import { getJazzBackendDb } from 'delightful-local-first/backend/jazz/hosted-client'
import { makeSignature } from 'better-auth/crypto'
import { authorityFixtureCommand } from './authority-contract.js'
import { configuredAuth } from '../../../src/lib/server/auth.js'
import { jazz } from '../../../src/lib/server/jazz.js'
import { app } from '../../../src/lib/queries.js'

/** Trusted preconditions in the E2E-only build, using the production native backend and auth adapter. */
export async function fixtureAuthority(request: Request): Promise<Response> {
	const url = new URL(request.url)
	if (
		process.env.FINANCE_EPHEMERAL_JAZZ !== 'true' ||
		!['127.0.0.1', 'localhost'].includes(url.hostname) ||
		request.method !== 'POST' ||
		request.headers.get('origin') !== url.origin ||
		!request.headers.get('content-type')?.startsWith('application/json')
	)
		return new Response(null, { status: 403 })
	const body = await request.text()
	if (body.length > 4096) return new Response(null, { status: 413 })
	let value: unknown
	try {
		value = JSON.parse(body)
	} catch {
		return new Response(null, { status: 400 })
	}
	const parsed = authorityFixtureCommand.safeParse(value)
	if (!parsed.success) return new Response(null, { status: 400 })
	await jazz.ready()
	const db = await getJazzBackendDb(jazz)
	const command = parsed.data
	const headers = { 'Cache-Control': 'no-store' }
	if (command.kind === 'member') {
		const row = await db.insert(app.organizationMembers, command.data).wait({ tier: 'global' })
		return Response.json({ id: row.id }, { headers })
	}
	if (command.kind === 'grant') {
		const member = await db.one(
			app.organizationMembers.where({
				organizationId: command.data.organizationId,
				userId: command.data.userId
			})
		)
		const row = await db
			.insert(app.accountMemberships, {
				...command.data,
				membershipId: command.data.membershipId ?? member?.id ?? null,
				sharingBundle: command.data.sharingBundle ?? null
			})
			.wait({ tier: 'global' })
		return Response.json({ id: row.id }, { headers })
	}
	if (command.kind === 'changeMember') {
		const data = command.data
		await db
			.update(app.organizationMembers, command.id, {
				...(data.role !== undefined ? { role: data.role } : {}),
				...(data.accountAccessMode !== undefined
					? { accountAccessMode: data.accountAccessMode }
					: {}),
				...(data.profileId !== undefined ? { profileId: data.profileId } : {})
			})
			.wait({ tier: 'global' })
		return Response.json({ id: command.id }, { headers })
	}
	if (command.kind === 'deleteMember') {
		await db.delete(app.organizationMembers, command.id).wait({ tier: 'global' })
		return Response.json({ id: command.id }, { headers })
	}
	const auth = configuredAuth()
	const secret = process.env.AUTH_SECRET
	if (!auth || !secret) return new Response(null, { status: 503 })
	const context = await auth.$context
	const id = crypto.randomUUID()
	const user = await context.internalAdapter.createUser(
		{ name: command.name, email: `${id}@example.invalid`, emailVerified: true },
		{ method: 'oauth', oauth: { providerId: 'atproto', profile: { did: `did:plc:${id}` } } }
	)
	const session = await context.internalAdapter.createSession(user.id)
	const accountId = await jazz.createAccountFor(user.id)
	const workspaceId = crypto.randomUUID()
	const profileId = crypto.randomUUID()
	const membershipId = crypto.randomUUID()
	const tx = db.beginTransaction()
	tx.insert(
		app.profiles,
		{ userId: accountId, displayName: command.name, initialWorkspaceId: workspaceId },
		{ id: profileId }
	)
	tx.insert(
		app.organizations,
		{
			name: `${command.name} workspace`,
			kind: 'personal',
			defaultCurrency: 'USD',
			ownerId: accountId,
			initialMembershipId: membershipId
		},
		{ id: workspaceId }
	)
	tx.insert(
		app.organizationMembers,
		{
			organizationId: workspaceId,
			userId: accountId,
			profileId,
			role: 'owner',
			accountAccessMode: 'all'
		},
		{ id: membershipId }
	)
	for (const kind of ['expense', 'income'] satisfies ('expense' | 'income')[]) {
		tx.insert(app.categories, {
			organizationId: workspaceId,
			name: kind === 'expense' ? 'Uncategorized expense' : 'Uncategorized income',
			kind,
			isSystem: true
		})
	}
	await tx.commit().wait({ tier: 'global' })
	const token = encodeURIComponent(`${session.token}.${await makeSignature(session.token, secret)}`)
	return Response.json(
		{ accountId, workspaceId },
		{
			headers: {
				'Cache-Control': 'no-store',
				'Set-Cookie': `${context.authCookies.sessionToken.name}=${token}; Path=/; HttpOnly; SameSite=Lax`
			}
		}
	)
}
