// Read-only upgrade boundary. Current readers and writes never subscribe to this history.
import { z } from 'zod'
import { lowercaseUuidSchema } from '../validation/values.js'
import { causalHeads, causalParentsSchema } from '../capture/causal.js'
import { readerPreferenceChangeSchema } from './schema.js'
import type { NativePreferences } from './preferences.js'
const encodedValue = z
	.string()
	.max(4096)
	.transform((value, context): unknown => {
		try {
			return JSON.parse(value)
		} catch {
			context.addIssue({ code: 'custom', message: 'Invalid reading value' })
			return z.NEVER
		}
	})
export const readerOperationSchema = z
	.object({
		id: lowercaseUuidSchema,
		libraryId: lowercaseUuidSchema,
		field: z.string(),
		value: encodedValue,
		parents: causalParentsSchema
	})
	.transform((row, context) => {
		const change = readerPreferenceChangeSchema.safeParse({ ...row, documentId: null })
		if (!change.success) {
			context.addIssue({ code: 'custom', message: 'Invalid reading operation' })
			return z.NEVER
		}
		return { id: row.id, libraryId: row.libraryId, parents: row.parents, ...change.data }
	})
export type ReaderOperation = z.infer<typeof readerOperationSchema>
export const readerHistorySchema = z.array(readerOperationSchema)

export function missingLegacyPreferences(
	current: NativePreferences,
	rows: readonly ReaderOperation[]
): Partial<NativePreferences> {
	const theme = causalHeads(rows.filter((row) => row.field === 'theme')).at(-1)
	const font = causalHeads(rows.filter((row) => row.field === 'font')).at(-1)
	const size = causalHeads(rows.filter((row) => row.field === 'size')).at(-1)
	const spacing = causalHeads(rows.filter((row) => row.field === 'spacing')).at(-1)
	const width = causalHeads(rows.filter((row) => row.field === 'width')).at(-1)
	return {
		...(current.readerTheme === null && theme?.field === 'theme'
			? { readerTheme: theme.value }
			: {}),
		...(current.readerFont === null && font?.field === 'font' ? { readerFont: font.value } : {}),
		...(current.readerSize === null && size?.field === 'size' ? { readerSize: size.value } : {}),
		...(current.readerSpacing === null && spacing?.field === 'spacing'
			? { readerSpacing: spacing.value }
			: {}),
		...(current.readerWidth === null && width?.field === 'width'
			? { readerWidth: width.value }
			: {})
	}
}
