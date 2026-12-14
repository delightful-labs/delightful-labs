import { expect, it } from 'vitest'
import { migrationFileSchema, migrationTransactionOriginSchema } from './migrations.js'

const scope = { organizationId: crypto.randomUUID(), importId: crypto.randomUUID() }
const source = {
	...scope,
	path: 'source/entries-0000.json',
	role: 'source',
	mimeType: 'application/json',
	sizeBytes: 2,
	sha256: '0'.repeat(64),
	data: new TextEncoder().encode('[]')
}

it('validates private source and manifest metadata without accepting derivative copies or unsafe paths', () => {
	expect(migrationFileSchema.safeParse(source).success).toBe(true)
	expect(
		migrationFileSchema.safeParse({ ...source, role: 'manifest', path: 'bundle.json' }).success
	).toBe(true)
	for (const change of [
		{ path: 'source/../private.json' },
		{ path: '/private/data.json' },
		{ role: 'prepared', path: 'receipts/copy.webp' },
		{ sizeBytes: 3 },
		{ sizeBytes: 32 * 1024 * 1024 + 1 },
		{ sha256: 'bad' },
		{ role: 'manifest', path: source.path },
		{ role: 'manifest', path: 'bundle.json', mimeType: 'application/pdf' }
	])
		expect(migrationFileSchema.safeParse({ ...source, ...change }).success).toBe(false)
})

it('retains exact source identity and JSON pointer with a typed destination reference', () => {
	const origin = {
		...scope,
		transactionId: crypto.randomUUID(),
		sourceFileId: crypto.randomUUID(),
		bundleKey: 'entry:one',
		sourceRecordId: 'one',
		sourcePointer: '/0/nested~1field'
	}
	expect(migrationTransactionOriginSchema.parse(origin)).toEqual(origin)
	expect(
		migrationTransactionOriginSchema.safeParse({ ...origin, sourcePointer: '/bad~2escape' }).success
	).toBe(false)
	expect(
		migrationTransactionOriginSchema.safeParse({ ...origin, recordId: origin.transactionId })
			.success
	).toBe(false)
})
