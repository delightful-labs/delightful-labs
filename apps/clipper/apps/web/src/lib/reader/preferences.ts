import { z } from 'zod'

/** Shared by commands, native fields and permission bounds. */
export const preferenceLimits = {
	size: { minimum: 16, maximum: 32 },
	spacing: { minimum: 1.3, maximum: 2 },
	width: { minimum: 40, maximum: 100 }
}
export const preferenceSchemas = {
	theme: z.enum(['system', 'light', 'dark']),
	font: z.enum(['serif', 'sans']),
	size: z.number().int().min(preferenceLimits.size.minimum).max(preferenceLimits.size.maximum),
	spacing: z.number().min(preferenceLimits.spacing.minimum).max(preferenceLimits.spacing.maximum),
	width: z.number().int().min(preferenceLimits.width.minimum).max(preferenceLimits.width.maximum)
}
export const preferencesSchema = z.object(preferenceSchemas)
export type ReaderPreferences = z.infer<typeof preferencesSchema>
export const defaultPreferences: ReaderPreferences = {
	theme: 'system',
	font: 'serif',
	size: 20,
	spacing: 1.6,
	width: 65
}

export const nativePreferencesSchema = z.object({
	readerTheme: preferenceSchemas.theme.nullable(),
	readerFont: preferenceSchemas.font.nullable(),
	readerSize: preferenceSchemas.size.nullable(),
	readerSpacing: preferenceSchemas.spacing.nullable(),
	readerWidth: preferenceSchemas.width.nullable()
})
export type NativePreferences = z.infer<typeof nativePreferencesSchema>
export function preferencesFromNative(row: NativePreferences): ReaderPreferences {
	return {
		theme: row.readerTheme ?? defaultPreferences.theme,
		font: row.readerFont ?? defaultPreferences.font,
		size: row.readerSize ?? defaultPreferences.size,
		spacing: row.readerSpacing ?? defaultPreferences.spacing,
		width: row.readerWidth ?? defaultPreferences.width
	}
}
export function nativePreferencesComplete(row: NativePreferences) {
	return Object.values(row).every((value) => value !== null)
}

export const PREFERENCE_IMPORT_NOT_NEEDED = 'Reader preferences already current'
