import { afterEach, describe, expect, it } from 'vitest'
import { createPolicyTestApp, type PolicyTestSession } from 'jazz-tools/testing'
import { app } from './queries.js'
import permissions from './jazz.permissions.json' with { type: 'json' }
import { migrationFileSchema, migrationTransactionOriginSchema } from './validation/migrations.js'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
	for (const close of cleanups.splice(0)) await close()
})
const session = (user_id: string) =>
	({ user_id, authMode: 'device-account', claims: {} }) satisfies PolicyTestSession

async function fixture() {
	const policy = await createPolicyTestApp(app, permissions, expect)
	cleanups.push(() => policy.shutdown())
	const sessions = {
		owner: session('importer'),
		admin: session('admin'),
		member: session('selected'),
		stranger: session('stranger')
	}
	const ownerId = policy.accountFor(sessions.owner),
		organizationId = crypto.randomUUID(),
		otherOrganizationId = crypto.randomUUID()
	const owner = policy.as(sessions.owner),
		admin = policy.as(sessions.admin),
		member = policy.as(sessions.member),
		stranger = policy.as(sessions.stranger)
	for (const id of [organizationId, otherOrganizationId])
		await policy.seed((db) =>
			db.insert(
				app.organizations,
				{
					name: 'Synthetic migration workspace',
					kind: 'personal',
					defaultCurrency: 'USD',
					ownerId
				},
				{ id }
			)
		)
	let ownerMembership = ''
	for (const [name, role, accountAccessMode] of [
		['owner', 'owner', 'all'],
		['admin', 'admin', 'all'],
		['member', 'member', 'selected']
	] satisfies ['owner' | 'admin' | 'member', 'owner' | 'admin' | 'member', 'all' | 'selected'][]) {
		const row = await policy.seed((db) =>
			db.insert(app.organizationMembers, {
				organizationId,
				userId: policy.accountFor(sessions[name]),
				role,
				accountAccessMode
			})
		)
		if (name === 'owner') ownerMembership = row.id
	}
	const accountId = crypto.randomUUID(),
		foreignAccountId = crypto.randomUUID(),
		categoryId = crypto.randomUUID(),
		tagId = crypto.randomUUID(),
		transactionId = crypto.randomUUID(),
		fileId = crypto.randomUUID(),
		attachmentId = crypto.randomUUID()
	for (const [id, scope] of [
		[accountId, organizationId],
		[foreignAccountId, otherOrganizationId]
	] satisfies [string, string][])
		await policy.seed((db) =>
			db.insert(
				app.accounts,
				{ organizationId: scope, name: 'Synthetic account', kind: 'cash', currency: 'USD' },
				{ id }
			)
		)
	await policy.seed((db) =>
		db.insert(
			app.categories,
			{ organizationId, name: 'Synthetic category', kind: 'expense', isSystem: false },
			{ id: categoryId }
		)
	)
	await policy.seed((db) =>
		db.insert(app.tags, { organizationId, name: 'Synthetic tag', kind: 'expense' }, { id: tagId })
	)
	await policy.seed((db) =>
		db.insert(
			app.transactions,
			{
				organizationId,
				accountId,
				categoryId,
				kind: 'expense',
				amountMinor: 100,
				currency: 'USD',
				bookedOn: '2026-01-01',
				source: 'manual'
			},
			{ id: transactionId }
		)
	)
	await policy.seed((db) =>
		db.insert(
			app.files,
			{
				transactionId,
				organizationId,
				accountId,
				fileName: 'receipt.png',
				mimeType: 'image/png',
				sizeBytes: 1,
				data: new Uint8Array([1])
			},
			{ id: fileId }
		)
	)
	await policy.seed((db) =>
		db.insert(app.transactionAttachments, { transactionId, fileId }, { id: attachmentId })
	)
	await policy.seed((db) =>
		db.insert(app.accountMemberships, {
			organizationId,
			accountId,
			userId: policy.accountFor(sessions.member),
			access: 'write',
			canDelete: false
		})
	)
	const importId = crypto.randomUUID(),
		manifestFileId = crypto.randomUUID(),
		sourceFileId = crypto.randomUUID()
	const descriptor = {
		organizationId,
		ownerId,
		manifestFileId,
		status: 'incomplete'
	} satisfies import('jazz-tools').InsertOf<typeof app.migrationImports>
	await owner.insert(app.migrationImports, descriptor, { id: importId }).wait({ tier: 'global' })
	async function file(path: string, role: 'source' | 'manifest' | 'evidence', data: Uint8Array) {
		const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(data)))]
			.map((byte) => byte.toString(16).padStart(2, '0'))
			.join('')
		return migrationFileSchema.parse({
			organizationId,
			importId,
			path,
			role,
			mimeType: 'application/json',
			sizeBytes: data.length,
			sha256: digest,
			data
		})
	}
	const bytes = new TextEncoder().encode('[{"id":"source-entry","private":"synthetic profile"}]')
	const source = await file('source/entries-0000.json', 'source', bytes)
	await owner.insert(app.migrationFiles, source, { id: sourceFileId }).wait({ tier: 'global' })
	const manifest = await file('bundle.json', 'manifest', new TextEncoder().encode('{}'))
	const origin = migrationTransactionOriginSchema.parse({
		organizationId,
		importId,
		transactionId,
		bundleKey: 'entry:source-entry',
		sourceRecordId: 'source-entry',
		sourceFileId,
		sourcePointer: '/0'
	})
	return {
		policy,
		owner,
		admin,
		member,
		stranger,
		ownerId,
		ownerMembership,
		organizationId,
		otherOrganizationId,
		importId,
		manifestFileId,
		sourceFileId,
		descriptor,
		source,
		manifest,
		origin,
		bytes,
		accountId,
		foreignAccountId,
		categoryId,
		tagId,
		transactionId,
		fileId,
		attachmentId
	}
}

describe('private migration preservation', () => {
	it('rejects ordinary migration-labelled inserts and source relabeling even for an owner', async () => {
		const f = await fixture()
		await expect(
			f.owner.expectDenied((writer) =>
				writer.insert(app.transactions, {
					organizationId: f.organizationId,
					accountId: f.accountId,
					categoryId: f.categoryId,
					kind: 'expense',
					amountMinor: 100,
					currency: 'USD',
					bookedOn: '2026-01-01',
					source: 'migration'
				})
			)
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) =>
				writer.update(app.transactions, f.transactionId, { source: 'migration' })
			)
		).resolves.toBeUndefined()
	})
	it('exposes only minimal presence metadata to other members while keeping native bytes private', async () => {
		const f = await fixture()
		await f.owner.insert(app.migrationTransactionOrigins, f.origin).wait({ tier: 'global' })
		expect((await f.owner.all(app.migrationFiles))[0]?.data).toEqual(f.bytes)
		await f.owner
			.insert(app.migrationFiles, f.manifest, { id: f.manifestFileId })
			.wait({ tier: 'global' })
		for (const reader of [f.admin, f.member]) {
			expect(await reader.all(app.migrationFiles)).toEqual([])
			expect(await reader.all(app.migrationTransactionOrigins)).toEqual([])
			expect(
				await reader.all(app.migrationFiles.where({ id: f.sourceFileId }).select('data'))
			).toEqual([])
			const included = await reader.all(app.migrationImports.include({ manifest: true }))
			expect(included.flatMap((row) => (row.manifest ? [row.manifest] : []))).toEqual([])
		}
		expect(await f.admin.all(app.migrationImports)).toMatchObject([
			{ id: f.importId, ...f.descriptor }
		])
		expect(await f.member.all(app.migrationImports)).toEqual([])
		expect(await f.stranger.all(app.migrationImports)).toEqual([])
		expect(await f.member.all(app.files)).toHaveLength(1)
	})
	it('requires the importing owner to append or seal and rejects incomplete manifests', async () => {
		const f = await fixture()
		for (const db of [f.admin, f.member, f.stranger]) {
			await expect(
				db.expectDenied((writer) =>
					writer.insert(app.migrationFiles, f.manifest, { id: f.manifestFileId })
				)
			).resolves.toBeUndefined()
			await expect(
				db.expectDenied((writer) => writer.insert(app.migrationTransactionOrigins, f.origin))
			).resolves.toBeUndefined()
			await expect(
				db.expectDenied((writer) =>
					writer.update(app.migrationImports, f.importId, { status: 'active' })
				)
			).resolves.toBeUndefined()
		}
		await expect(
			f.owner.expectDenied((writer) =>
				writer.update(app.migrationImports, f.importId, { status: 'active' })
			)
		).resolves.toBeUndefined()
		for (const db of [f.admin, f.member, f.stranger]) {
			await expect(
				db.expectDenied((writer) =>
					writer.insert(app.migrationImports, {
						...f.descriptor,
						ownerId: crypto.randomUUID()
					})
				)
			).resolves.toBeUndefined()
		}
		const second = await f.owner.insert(app.migrationImports, f.descriptor).wait({ tier: 'global' })
		await f.owner
			.insert(app.migrationFiles, f.manifest, { id: f.manifestFileId })
			.wait({ tier: 'global' })
		await expect(
			f.owner.expectDenied((writer) =>
				writer.update(app.migrationImports, second.id, { status: 'active' })
			)
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) =>
				writer.insert(app.migrationTransactionOrigins, { ...f.origin, importId: second.id })
			)
		).resolves.toBeUndefined()
	})
	it('seals without changing ownership and rejects later appends, replacement, deletion or reopening', async () => {
		const f = await fixture()
		await f.owner
			.insert(app.migrationFiles, f.manifest, { id: f.manifestFileId })
			.wait({ tier: 'global' })
		const origin = await f.owner
			.insert(app.migrationTransactionOrigins, f.origin)
			.wait({ tier: 'global' })
		await expect(
			f.owner.expectDenied((writer) =>
				writer.update(app.migrationImports, f.importId, {
					ownerId: crypto.randomUUID(),
					status: 'active'
				})
			)
		).resolves.toBeUndefined()
		await f.owner
			.update(app.migrationImports, f.importId, { status: 'active' })
			.wait({ tier: 'global' })
		await expect(
			f.owner.expectDenied((writer) => writer.insert(app.migrationFiles, f.source))
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) => writer.insert(app.migrationTransactionOrigins, f.origin))
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) =>
				writer.update(app.migrationFiles, f.sourceFileId, { data: new Uint8Array([0]) })
			)
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) => writer.delete(app.migrationFiles, f.sourceFileId))
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) =>
				writer.update(app.migrationTransactionOrigins, origin.id, { sourceRecordId: 'changed' })
			)
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) => writer.delete(app.migrationTransactionOrigins, origin.id))
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) =>
				writer.update(app.migrationImports, f.importId, { status: 'incomplete' })
			)
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) => writer.delete(app.migrationImports, f.importId))
		).resolves.toBeUndefined()
		expect((await f.owner.all(app.migrationFiles.where({ id: f.sourceFileId })))[0]?.data).toEqual(
			f.bytes
		)
	})
	it('validates native target relations and rejects foreign workspaces or mismatched source files', async () => {
		const f = await fixture()
		const { transactionId: _transactionId, ...origin } = f.origin
		await f.owner
			.insert(app.migrationAccountOrigins, { ...origin, accountId: f.accountId })
			.wait({ tier: 'global' })
		await f.owner
			.insert(app.migrationCategoryOrigins, { ...origin, categoryId: f.categoryId })
			.wait({ tier: 'global' })
		await f.owner
			.insert(app.migrationTagOrigins, { ...origin, tagId: f.tagId })
			.wait({ tier: 'global' })
		await f.owner.insert(app.migrationTransactionOrigins, f.origin).wait({ tier: 'global' })
		await f.owner
			.insert(app.migrationFileOrigins, { ...origin, fileId: f.fileId })
			.wait({ tier: 'global' })
		expect(await f.owner.all(app.migrationAccountOrigins)).toHaveLength(1)
		expect(await f.owner.all(app.migrationCategoryOrigins)).toHaveLength(1)
		expect(await f.owner.all(app.migrationTagOrigins)).toHaveLength(1)
		expect(await f.owner.all(app.migrationTransactionOrigins)).toHaveLength(1)
		expect(await f.owner.all(app.migrationFileOrigins)).toHaveLength(1)
		expect(await f.admin.all(app.migrationAccountOrigins)).toEqual([])
		expect(await f.admin.all(app.migrationCategoryOrigins)).toEqual([])
		expect(await f.member.all(app.migrationTagOrigins)).toEqual([])
		expect(await f.member.all(app.migrationFileOrigins)).toEqual([])
		await expect(
			f.owner.expectDenied((writer) =>
				writer.insert(app.migrationAccountOrigins, { ...origin, accountId: f.foreignAccountId })
			)
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) =>
				writer.insert(app.migrationAccountOrigins, { ...origin, accountId: f.transactionId })
			)
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) =>
				writer.insert(app.migrationFileOrigins, { ...origin, fileId: f.attachmentId })
			)
		).resolves.toBeUndefined()
		for (const value of [
			{ sourceFileId: crypto.randomUUID() },
			{ organizationId: f.otherOrganizationId }
		]) {
			await expect(
				f.owner.expectDenied((writer) =>
					writer.insert(app.migrationTransactionOrigins, { ...f.origin, ...value })
				)
			).resolves.toBeUndefined()
		}
		await expect(
			f.owner.expectDenied((writer) =>
				writer.insert(app.migrationFiles, { ...f.source, organizationId: f.otherOrganizationId })
			)
		).resolves.toBeUndefined()
	})

	it('retains provenance after a ledger deletion and revokes source reads when membership is removed', async () => {
		const f = await fixture()
		await f.owner.insert(app.migrationTransactionOrigins, f.origin).wait({ tier: 'global' })
		await f.policy.seed((db) => db.delete(app.transactions, f.transactionId))
		expect(await f.owner.all(app.migrationTransactionOrigins)).toHaveLength(1)
		await f.policy.seed((db) => db.delete(app.organizationMembers, f.ownerMembership))
		expect(await f.owner.all(app.migrationFiles)).toEqual([])
		expect(await f.owner.all(app.migrationTransactionOrigins)).toEqual([])
		expect(await f.admin.all(app.migrationImports)).toHaveLength(1)
	})
	it('keeps the importing member read access after demotion but rejects further writes', async () => {
		const f = await fixture()
		await f.policy.seed((db) =>
			db.update(app.organizationMembers, f.ownerMembership, { role: 'member' })
		)
		expect((await f.owner.all(app.migrationFiles))[0]?.data).toEqual(f.bytes)
		await expect(
			f.owner.expectDenied((writer) => writer.insert(app.migrationFiles, f.manifest))
		).resolves.toBeUndefined()
		await expect(
			f.owner.expectDenied((writer) =>
				writer.update(app.migrationImports, f.importId, { status: 'active' })
			)
		).resolves.toBeUndefined()
	})
})
