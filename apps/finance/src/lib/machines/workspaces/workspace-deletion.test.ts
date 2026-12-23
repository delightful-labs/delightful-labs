import { describe, expect, it } from 'vitest'
import { createActor, toPromise } from 'xstate'
import { createPolicyTestApp } from 'jazz-tools/testing'
import { ReadTier, type Db } from 'jazz-tools'
import { app } from '../../queries.js'
import permissions from '../../jazz.permissions.json' with { type: 'json' }
import { createFinanceWorkspaceDeletion } from './workspace-deletion.js'

describe('authority-confirmed workspace deletion', () => {
	it('deletes 545 transactions and 162 attachments over a slow connection while retaining another workspace', async () => {
		const fixture = await createPolicyTestApp(app, permissions, expect)
		const session = {
			user_id: 'workspace-delete-owner',
			authMode: 'device-account',
			claims: {}
		} satisfies import('jazz-tools/testing').PolicyTestSession
		const db = fixture.as(session),
			ownerId = fixture.accountFor(session)
		const authority: { db?: Db } = {}
		const workspaceId = crypto.randomUUID(),
			otherId = crypto.randomUUID()
		const accountId = crypto.randomUUID(),
			categoryId = crypto.randomUUID(),
			transactionId = crypto.randomUUID(),
			checkDetailsId = crypto.randomUUID(),
			tagId = crypto.randomUUID(),
			fileId = crypto.randomUUID()
		try {
			for (const id of [workspaceId, otherId]) {
				await fixture.seed((seed) => {
					authority.db = seed
					return seed.insert(
						app.organizations,
						{ name: 'Workspace', ownerId, kind: 'personal', defaultCurrency: 'USD' },
						{ id }
					)
				})
				await fixture.seed((seed) =>
					seed.insert(app.organizationMembers, {
						organizationId: id,
						userId: ownerId,
						role: 'owner',
						accountAccessMode: 'all'
					})
				)
			}
			await fixture.seed((seed) =>
				seed.insert(
					app.accounts,
					{ organizationId: workspaceId, name: 'Account', kind: 'cash', currency: 'USD' },
					{ id: accountId }
				)
			)
			await fixture.seed((seed) =>
				seed.insert(
					app.categories,
					{ organizationId: workspaceId, name: 'System', kind: 'expense', isSystem: true },
					{ id: categoryId }
				)
			)
			await fixture.seed((seed) =>
				seed.insert(
					app.transactions,
					{
						organizationId: workspaceId,
						accountId,
						categoryId,
						amountMinor: 100,
						currency: 'USD',
						kind: 'expense',
						bookedOn: '2026-12-15',
						source: 'manual'
					},
					{ id: transactionId }
				)
			)
			await fixture.seed((seed) =>
				seed.insert(
					app.checkDetails,
					{
						transactionId,
						organizationId: workspaceId,
						accountId,
						checkNumber: '123',
						checkDate: '2026-12-15'
					},
					{ id: checkDetailsId }
				)
			)
			await fixture.seed((seed) =>
				seed.insert(
					app.tags,
					{
						organizationId: workspaceId,
						name: 'Tag',
						kind: 'expense'
					},
					{ id: tagId }
				)
			)
			await fixture.seed((seed) =>
				seed.insert(app.transactionTags, {
					organizationId: workspaceId,
					transactionId,
					tagId,
					assigned: false
				})
			)
			await fixture.seed((seed) =>
				seed.insert(
					app.files,
					{
						transactionId,
						fileName: 'Attachment',
						mimeType: 'image/png',
						sizeBytes: 1,
						data: new Uint8Array([1])
					},
					{ id: fileId }
				)
			)
			await fixture.seed((seed) =>
				seed.insert(app.transactionAttachments, { transactionId, fileId })
			)
			await fixture.seed((seed) => seed.insert(app.uploads, { fileId, status: 'complete' }))
			await fixture.seed((seed) =>
				seed.insert(app.accountCategories, { organizationId: workspaceId, accountId, categoryId })
			)
			await fixture.seed((seed) =>
				seed.insert(app.accountTags, { organizationId: workspaceId, accountId, tagId })
			)
			// Match the size of a real imported ledger without using private financial data.
			for (let index = 1; index < 545; index++) {
				const id = crypto.randomUUID()
				await fixture.seed((seed) =>
					seed.insert(
						app.transactions,
						{
							organizationId: workspaceId,
							accountId,
							categoryId,
							amountMinor: 100,
							currency: 'USD',
							kind: 'expense',
							bookedOn: '2026-12-15',
							source: 'manual'
						},
						{ id }
					)
				)
				if (index < 162) {
					const attachmentFileId = crypto.randomUUID()
					await fixture.seed((seed) =>
						seed.insert(
							app.files,
							{
								transactionId: id,
								fileName: 'Synthetic attachment',
								mimeType: 'image/png',
								sizeBytes: 1,
								data: new Uint8Array([1])
							},
							{ id: attachmentFileId }
						)
					)
					await fixture.seed((seed) =>
						seed.insert(app.transactionAttachments, { transactionId: id, fileId: attachmentFileId })
					)
				}
			}
			// The new deletion path must preserve ordinary protection of system categories.
			await db.expectDenied((target) => target.delete(app.categories, categoryId))
			// A 500 ms authority read must cost one round trip per snapshot, not one per table.
			const slowDb: Pick<Db, 'beginSerializableTransaction' | 'one' | 'all'> = {
				beginSerializableTransaction: () => db.beginSerializableTransaction(),
				one: async (query, options) => {
					if (options?.tier === ReadTier.Remote)
						await new Promise((resolve) => setTimeout(resolve, 500))
					return db.one(query, options)
				},
				all: async (query, options) => {
					if (options?.tier === ReadTier.Remote)
						await new Promise((resolve) => setTimeout(resolve, 500))
					return db.all(query, options)
				}
			}
			const startedAt = performance.now()
			const actor = createActor(
				createFinanceWorkspaceDeletion(slowDb, () => true),
				{
					input: {
						request: {
							operationId: crypto.randomUUID(),
							workspaceId,
							scope: { identityId: ownerId, binding: {} }
						}
					}
				}
			).start()
			try {
				const output = await toPromise(actor)
				expect(performance.now() - startedAt).toBeLessThan(10_000)
				expect(output.result).toMatchObject({
					outcome: 'succeeded',
					settlement: { kind: 'confirmed', workspace: workspaceId }
				})
			} finally {
				actor.stop()
			}
			const stored = authority.db
			if (!stored) throw new Error('Missing test authority')
			const options = { tier: ReadTier.Remote }
			expect(
				await stored.all(app.accountCategories.where({ organizationId: workspaceId }), options)
			).toEqual([])
			expect(
				await stored.all(app.accountTags.where({ organizationId: workspaceId }), options)
			).toEqual([])
			expect(await stored.one(app.organizations.where({ id: workspaceId }), options)).toBeNull()
			expect(await stored.one(app.organizations.where({ id: otherId }), options)).not.toBeNull()
			expect(
				await stored.all(app.accounts.where({ organizationId: workspaceId }), options)
			).toEqual([])
			expect(
				await stored.all(app.transactions.where({ organizationId: workspaceId }), options)
			).toEqual([])
			expect(await stored.all(app.checkDetails.where({ id: checkDetailsId }), options)).toEqual([])
			expect(await stored.all(app.tags.where({ id: tagId }), options)).toEqual([])
			expect(
				await stored.all(app.transactionTags.where({ organizationId: workspaceId }), options)
			).toEqual([])
			expect(await stored.all(app.files.where({ id: fileId }), options)).toEqual([])
			expect(await stored.all(app.files.select('id'), options)).toEqual([])
			expect(await stored.all(app.transactionAttachments.select('id'), options)).toEqual([])
			expect(await stored.all(app.uploads.where({ fileId }), options)).toEqual([])
			expect(
				await stored.all(app.transactionAttachments.where({ transactionId }), options)
			).toEqual([])
			expect(
				await stored.all(app.categories.where({ organizationId: workspaceId }), options)
			).toEqual([])
			expect(
				await stored.all(app.organizationMembers.where({ organizationId: workspaceId }), options)
			).toEqual([])
		} finally {
			await fixture.shutdown()
		}
	}, 60_000)

	it.each(['admin', 'member', 'viewer'] satisfies ('admin' | 'member' | 'viewer')[])(
		'refuses %s before recording deletion intent',
		async (role) => {
			const fixture = await createPolicyTestApp(app, permissions, expect)
			const session = {
				user_id: 'workspace-delete-admin',
				authMode: 'device-account',
				claims: {}
			} satisfies import('jazz-tools/testing').PolicyTestSession
			const db = fixture.as(session),
				identityId = fixture.accountFor(session),
				workspaceId = crypto.randomUUID()
			try {
				await fixture.seed((seed) =>
					seed.insert(
						app.organizations,
						{
							name: 'Owned elsewhere',
							ownerId: crypto.randomUUID(),
							kind: 'personal',
							defaultCurrency: 'USD'
						},
						{ id: workspaceId }
					)
				)
				await fixture.seed((seed) =>
					seed.insert(app.organizationMembers, {
						organizationId: workspaceId,
						userId: identityId,
						role,
						accountAccessMode: 'all'
					})
				)
				await db.expectDenied((target) =>
					target.update(app.organizations, workspaceId, { deletionRequestedBy: identityId })
				)
				const actor = createActor(
					createFinanceWorkspaceDeletion(db, () => true),
					{
						input: {
							request: {
								operationId: crypto.randomUUID(),
								workspaceId,
								scope: { identityId, binding: {} }
							}
						}
					}
				).start()
				try {
					expect((await toPromise(actor)).result).toMatchObject({
						outcome: 'blocked',
						reason: 'permissionDenied'
					})
				} finally {
					actor.stop()
				}
				expect(
					(await db.one(app.organizations.where({ id: workspaceId }), { tier: ReadTier.Remote }))
						?.deletionRequestedBy
				).toBeNull()
			} finally {
				await fixture.shutdown()
			}
		},
		30_000
	)
})
