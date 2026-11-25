import { z } from 'zod'
import {
	documentFieldsSchema,
	documentReadingStatusSchema,
	documentStatusSchema
} from './document-schema.js'
export const nativeOrganizationSchema = z.object({
	readingStatus: documentReadingStatusSchema.nullable(),
	isFavorite: z.boolean().nullable(),
	trashed: z.boolean().nullable()
})
export type NativeOrganization = z.infer<typeof nativeOrganizationSchema>
export const nativeOrganizationRowSchema = documentFieldsSchema
	.pick({ id: true, favorite: true })
	.extend({
		...nativeOrganizationSchema.shape,
		status: documentStatusSchema,
		previousStatus: documentReadingStatusSchema.nullish()
	})
export const ORGANIZATION_IMPORT_NOT_NEEDED = 'Document organization already current'
export function documentIsTrashed(row: { trashed: boolean | null; status: string }) {
	return row.trashed ?? row.status === 'trashed'
}
export function organizationFromNative(row: z.infer<typeof nativeOrganizationRowSchema>) {
	return {
		id: row.id,
		status:
			row.readingStatus ??
			(row.status === 'trashed'
				? documentReadingStatusSchema.parse(row.previousStatus)
				: row.status),
		favorite: row.isFavorite ?? row.favorite,
		trashed: documentIsTrashed(row)
	}
}
