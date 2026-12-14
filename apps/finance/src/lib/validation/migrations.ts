import { z } from 'zod'
import { migrationBundleSchema } from './migration-bundle.js'

const member = migrationBundleSchema.shape.files.element
const source = migrationBundleSchema.shape.accounts.element.shape.source
const scope = { organizationId: z.uuid(), importId: z.uuid() }

export const migrationImportSchema = z.strictObject({
	organizationId: scope.organizationId,
	ownerId: z.uuid(),
	manifestFileId: z.uuid(),
	status: z.enum(['incomplete', 'active'])
})

export const migrationFileMetadataSchema = member
	.pick({ sizeBytes: true, sha256: true })
	.extend({
		...scope,
		path: z.union([z.literal('bundle.json'), member.shape.path]),
		role: z.enum(['manifest', 'source', 'evidence']),
		mimeType: member.shape.mediaType
	})
	.strict()
	.refine((file) =>
		file.role === 'manifest'
			? file.path === 'bundle.json' && file.mimeType === 'application/json'
			: file.path.startsWith(file.role + '/')
	)

export const migrationFileSchema = migrationFileMetadataSchema
	.safeExtend({ data: z.instanceof(Uint8Array) })
	.refine((file) => file.data.byteLength === file.sizeBytes)

const migrationOriginSchema = z.strictObject({
	...scope,
	bundleKey: source.shape.id,
	sourceRecordId: source.shape.id,
	sourceFileId: z.uuid(),
	sourcePointer: source.shape.pointer
})
export const migrationAccountOriginSchema = migrationOriginSchema.extend({ accountId: z.uuid() })
export const migrationCategoryOriginSchema = migrationOriginSchema.extend({ categoryId: z.uuid() })
export const migrationTagOriginSchema = migrationOriginSchema.extend({ tagId: z.uuid() })
export const migrationTransactionOriginSchema = migrationOriginSchema.extend({
	transactionId: z.uuid()
})
export const migrationFileOriginSchema = migrationOriginSchema.extend({ fileId: z.uuid() })
