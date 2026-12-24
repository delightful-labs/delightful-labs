import { z } from 'zod'

export type PreferenceRead<Value> =
	{ status: 'found'; value: Value } | { status: 'missing' | 'invalid' }

/** The record selects a key and codec; it owns no storage or selection policy. */
export type PreferenceRecord<Value> = {
	key: readonly string[]
	decode: (stored: unknown) => PreferenceRead<Value>
	encode: (value: Value) => unknown
}

export type PreferenceStorage<Value> = {
	read: () => Promise<PreferenceRead<Value>>
	write: (value: Value) => Promise<void>
}

export type FinancePreferencesStorage = {
	bind: <Value>(record: PreferenceRecord<Value>) => PreferenceStorage<Value>
}

const accountIds = z.array(z.uuid()).readonly()

function versionedPreference<Value>(
	key: readonly string[],
	valueSchema: z.ZodType<Value>
): PreferenceRecord<Value> {
	const storedSchema = z.strictObject({ version: z.literal(1), value: valueSchema })
	return {
		key,
		decode: (stored) => {
			if (stored === undefined) return { status: 'missing' }
			const parsed = storedSchema.safeParse(stored)
			return parsed.success ? { status: 'found', value: parsed.data.value } : { status: 'invalid' }
		},
		encode: (value) => ({ version: 1, value: valueSchema.parse(value) })
	}
}

/** Preserve the existing two-part physical key and unwrapped order array. */
export function accountOrderPreference(key: string): PreferenceRecord<readonly string[]> {
	return {
		key: [z.string().min(1).parse(key)],
		decode: (stored) => {
			if (stored === undefined) return { status: 'missing' }
			const parsed = accountIds.safeParse(stored)
			return parsed.success ? { status: 'found', value: parsed.data } : { status: 'invalid' }
		},
		encode: (value) => accountIds.parse(value)
	}
}

export function lastWorkspacePreference(identityId: string): PreferenceRecord<string> {
	return versionedPreference(['last-workspace', z.uuid().parse(identityId)], z.uuid())
}

export function accountFilterPreference(
	identityId: string,
	workspaceId: string
): PreferenceRecord<readonly string[] | null> {
	return versionedPreference(
		['account-filter', z.uuid().parse(identityId), z.uuid().parse(workspaceId)],
		accountIds.nullable()
	)
}
