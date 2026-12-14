import { z } from 'zod'
import { app } from '../queries.js'
import {
	migrationFileMetadataSchema,
	migrationImportSchema,
	migrationAccountOriginSchema,
	migrationCategoryOriginSchema,
	migrationTagOriginSchema,
	migrationTransactionOriginSchema,
	migrationFileOriginSchema
} from '../validation/migrations.js'
import type { ArchiveAttachment } from 'delightful-local-first/backup/archive'

export const migrationBackupRows = {
	migrationImports: migrationImportSchema.extend({ status: z.literal('active') }),
	migrationFiles: migrationFileMetadataSchema,
	migrationAccountOrigins: migrationAccountOriginSchema,
	migrationCategoryOrigins: migrationCategoryOriginSchema,
	migrationTagOrigins: migrationTagOriginSchema,
	migrationTransactionOrigins: migrationTransactionOriginSchema,
	migrationFileOrigins: migrationFileOriginSchema
}
export const originTargets: Readonly<Record<string, string>> = {
	migrationAccountOrigins: 'accountId',
	migrationCategoryOrigins: 'categoryId',
	migrationTagOrigins: 'tagId',
	migrationTransactionOrigins: 'transactionId',
	migrationFileOrigins: 'fileId'
}

const audit: ['$createdAt', '$updatedAt', '$createdBy', '$updatedBy'] = [
	'$createdAt',
	'$updatedAt',
	'$createdBy',
	'$updatedBy'
]

export function migrationBackupQueries(organizationId: string) {
	return {
		migrationImports: app.migrationImports.where({ organizationId }).select('*', ...audit),
		migrationFiles: app.migrationFiles
			.where({ organizationId })
			.select(
				'id',
				'organizationId',
				'importId',
				'path',
				'role',
				'mimeType',
				'sizeBytes',
				'sha256',
				...audit
			),
		migrationAccountOrigins: app.migrationAccountOrigins
			.where({ organizationId })
			.select('*', ...audit),
		migrationCategoryOrigins: app.migrationCategoryOrigins
			.where({ organizationId })
			.select('*', ...audit),
		migrationTagOrigins: app.migrationTagOrigins.where({ organizationId }).select('*', ...audit),
		migrationTransactionOrigins: app.migrationTransactionOrigins
			.where({ organizationId })
			.select('*', ...audit),
		migrationFileOrigins: app.migrationFileOrigins.where({ organizationId }).select('*', ...audit)
	}
}

type Row = Record<string, unknown> & { id: string }
export function validMigrationBackup(
	groups: Map<string, Map<string, Row>>,
	attachments: Map<string, ArchiveAttachment>
) {
	const imports = groups.get('migrationImports') ?? new Map<string, Row>()
	const files = groups.get('migrationFiles') ?? new Map<string, Row>()
	for (const value of imports.values()) {
		const manifest =
			typeof value.manifestFileId === 'string' ? files.get(value.manifestFileId) : undefined
		if (
			!manifest ||
			manifest.importId !== value.id ||
			manifest.role !== 'manifest' ||
			manifest.path !== 'bundle.json' ||
			manifest.mimeType !== 'application/json'
		)
			return false
	}
	const paths = new Set<string>()
	for (const value of files.values()) {
		const parent = typeof value.importId === 'string' ? imports.get(value.importId) : undefined
		const bytes = attachments.get(value.id)
		const parsed = migrationFileMetadataSchema.safeParse(
			Object.fromEntries(
				Object.entries(value).filter(
					([key]) =>
						!key.startsWith('sourceCreated') && !key.startsWith('sourceUpdated') && key !== 'id'
				)
			)
		)
		const key = JSON.stringify([value.importId, value.path])
		if (
			!parsed.success ||
			!parent ||
			parent.organizationId !== value.organizationId ||
			paths.has(key) ||
			!bytes ||
			bytes.fileName !== value.path ||
			bytes.mediaType !== value.mimeType ||
			bytes.sizeBytes !== value.sizeBytes ||
			bytes.sha256 !== value.sha256
		)
			return false
		paths.add(key)
	}
	for (const type of Object.keys(originTargets))
		for (const value of groups.get(type)?.values() ?? []) {
			const file =
				typeof value.sourceFileId === 'string' ? files.get(value.sourceFileId) : undefined
			if (
				!file ||
				file.importId !== value.importId ||
				file.organizationId !== value.organizationId ||
				file.role !== 'source' ||
				file.mimeType !== 'application/json'
			)
				return false
		}
	return true
}
