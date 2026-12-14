import type { Db } from 'jazz-tools'
import { app } from '#lib/queries.js'

/** Synthetic native fixture only; no Toshl calls or personal capture data. */
export async function seedMigrationPreservation(
	db: Db,
	scope: {
		organizationId: string
		ownerId: string
		accountId: string
		categoryId: string
		transactionId: string
	},
	media: readonly Uint8Array[] = [new TextEncoder().encode('%PDF-1.7\noriginal receipt\n%%EOF\n')]
) {
	const importId = crypto.randomUUID(),
		manifestFileId = crypto.randomUUID(),
		sourceFileId = crypto.randomUUID()
	const text = new TextEncoder().encode(
		JSON.stringify({
			account: { id: 'source-account' },
			transaction: { id: 'source-entry', unknown: 'retained exactly' }
		})
	)
	const files: {
		id: string
		path: string
		role: 'manifest' | 'source'
		mimeType: string
		data: Uint8Array
	}[] = [
		{
			id: manifestFileId,
			path: 'bundle.json',
			role: 'manifest',
			mimeType: 'application/json',
			data: new TextEncoder().encode('{}')
		},
		{
			id: sourceFileId,
			path: 'source/records-0000.json',
			role: 'source',
			mimeType: 'application/json',
			data: text
		},
		...media.map((data, index): (typeof files)[number] => ({
			id: crypto.randomUUID(),
			path: `source/media/receipt-${index}.pdf`,
			role: 'source',
			mimeType: 'application/pdf',
			data
		}))
	]
	const prepared = await Promise.all(
		files.map(async (file) => ({
			...file,
			sizeBytes: file.data.length,
			sha256: [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(file.data)))]
				.map((value) => value.toString(16).padStart(2, '0'))
				.join('')
		}))
	)
	await db
		.insert(
			app.migrationImports,
			{
				organizationId: scope.organizationId,
				ownerId: scope.ownerId,
				manifestFileId,
				status: 'incomplete'
			},
			{ id: importId }
		)
		.wait({ tier: 'global' })
	const origin = { organizationId: scope.organizationId, importId, sourceFileId }
	const result = await db.transaction((tx) => {
		for (const { id, ...file } of prepared)
			tx.insert(
				app.migrationFiles,
				{ ...file, organizationId: scope.organizationId, importId },
				{ id }
			)
		tx.insert(app.migrationAccountOrigins, {
			...origin,
			accountId: scope.accountId,
			bundleKey: 'account:source-account',
			sourceRecordId: 'source-account',
			sourcePointer: '/account'
		})
		tx.insert(app.migrationTransactionOrigins, {
			...origin,
			transactionId: scope.transactionId,
			bundleKey: 'entry:source-entry',
			sourceRecordId: 'source-entry',
			sourcePointer: '/transaction'
		})
	})
	await result.wait({ tier: 'global' })
	await db.update(app.migrationImports, importId, { status: 'active' }).wait({ tier: 'global' })
	return { importId, manifestFileId, sourceFileId, files: prepared, text }
}
