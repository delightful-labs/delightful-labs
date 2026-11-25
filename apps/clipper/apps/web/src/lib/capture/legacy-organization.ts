// Read-only upgrade boundary; current organization writes and observers use native fields.
import { z } from 'zod'
import { documentReadingStatusSchema } from './document-schema.js'
import { causalParentsSchema, indexCausalHistory } from './causal.js'
import { lowercaseUuidSchema } from '../validation/values.js'
import type { NativeOrganization } from './native-organization.js'
const articleStatuses = documentReadingStatusSchema.options
export const organizationOperationSchema = z
	.object({
		id: lowercaseUuidSchema,
		libraryId: lowercaseUuidSchema,

		documentId: lowercaseUuidSchema,
		field: z.enum(['status', 'favorite', 'trashed']),
		value: z.string().max(7),
		parents: causalParentsSchema
	})
	.refine((r) =>
		r.field === 'status'
			? articleStatuses.some((s) => s === r.value)
			: r.value === 'true' || r.value === 'false'
	)
export type OrganizationOperation = z.infer<typeof organizationOperationSchema>

export const organizationHistorySchema = z.array(organizationOperationSchema)
export function missingLegacyOrganization(
	documents: readonly ({ id: string } & NativeOrganization)[],
	operations: OrganizationOperation[]
) {
	const history = indexCausalHistory(operations, (operation) => operation.field)
	return documents.flatMap((document) => {
		const heads = history(new Set([document.id]))
		const status = heads.get('status'),
			favorite = heads.get('favorite'),
			trashed = heads.get('trashed')
		const patch: Partial<NativeOrganization> = {
			...(document.readingStatus === null && status
				? { readingStatus: documentReadingStatusSchema.parse(status.value) }
				: {}),
			...(document.isFavorite === null && favorite
				? { isFavorite: favorite.value === 'true' }
				: {}),
			...(document.trashed === null && trashed ? { trashed: trashed.value === 'true' } : {})
		}
		return Object.keys(patch).length ? [{ id: document.id, patch }] : []
	})
}
