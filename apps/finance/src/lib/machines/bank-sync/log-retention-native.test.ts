import { getJazzBackendDb } from 'delightful-local-first/backend/jazz/hosted-client'
import { expect, it } from 'vitest'
import { WriteWaitTimeoutError } from 'jazz-tools'
import { createJazzClient } from 'jazz-tools/backend'
import { startTestJazz } from 'jazz-tools/testing'
import { app } from '../../queries.js'
import permissions from '../../jazz.permissions.json' with { type: 'json' }
import { createSilentJazzProxy } from '../../../../../../scripts/testing/silent-jazz-proxy.js'

it('a native serializable confirmation timeout leaves the same write available for later acceptance', async () => {
	const authority = await startTestJazz({ app, permissions })
	const proxy = createSilentJazzProxy(authority.url)
	let session: Awaited<ReturnType<typeof createJazzClient>> | undefined
	try {
		await proxy.listen(0)
		let account: string | null = null
		session = await createJazzClient({
			app,
			scope: authority.appId,
			permissions,
			serverUrl: proxy.url,
			driver: { type: 'memory' },
			initial: 'device',
			store: {
				read: async () => account,
				update: async (transform) => {
					account = transform(account)
				}
			}
		})
		const client = session.getSnapshot().client,
			userId = session.getSnapshot().user?.accountId
		if (!client || !userId) throw new Error('Native identity unavailable')
		const organizationId = crypto.randomUUID()
		await (
			await getJazzBackendDb(authority.jazz)
		)
			.insert(
				app.organizations,
				{
					ownerId: userId,
					name: 'Before timeout',
					kind: 'personal',
					defaultCurrency: 'USD'
				},
				{ id: organizationId }
			)
			.wait({ tier: 'global' })
		await (
			await getJazzBackendDb(authority.jazz)
		)
			.insert(app.organizationMembers, {
				organizationId,
				userId,
				role: 'owner',
				accountAccessMode: 'all'
			})
			.wait({ tier: 'global' })
		await client.db.all(app.organizationMembers.where({ organizationId }), { tier: 'remote' })
		const query = app.organizations.where({ id: organizationId })
		await client.db.one(query, { tier: 'remote' })
		const tx = client.db.beginSerializableTransaction()
		await tx.one(query, { tier: 'local-first' })
		tx.update(app.organizations, organizationId, { name: 'After timeout' })
		proxy.pauseServerReplies()
		const write = tx.commit()
		await expect(write.wait({ timeoutMs: 25 })).rejects.toBeInstanceOf(WriteWaitTimeoutError)
		proxy.resume()
		await write.wait({ timeoutMs: 5000 })
		expect(await client.db.all(query, { tier: 'remote' })).toMatchObject([
			{ id: organizationId, name: 'After timeout' }
		])
		expect(await (await getJazzBackendDb(authority.jazz)).all(query)).toHaveLength(1)
	} finally {
		proxy.resume()
		try {
			await session?.close({ timeoutMs: 0 })
		} finally {
			try {
				await proxy.close()
			} finally {
				await authority.stop()
			}
		}
	}
}, 15000)
