import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { migrationBundleSchema, migrationReview } from './migration-bundle.js'

const tools = fileURLToPath(new URL('../../../../../tools/finance-migration/', import.meta.url))
const emitted: unknown = JSON.parse(
	execFileSync(
		'python3',
		['-B', '-c', 'import json,test_convert; print(json.dumps(test_convert.synthetic_bundle()))'],
		{ cwd: tools, encoding: 'utf8' }
	)
)
const bundle = migrationBundleSchema.parse(emitted)

describe('vendor-neutral migration bundle boundary', () => {
	it('accepts actual Python converter output with unresolved account kind and exact money', () => {
		expect(bundle.transactions[0]).toMatchObject({
			amountMinor: '1234',
			kind: 'expense',
			description: ' Original receipt '
		})
		expect(bundle.accounts[0]).toMatchObject({
			kind: null,
			openingBalanceMinor: '0',
			checkpointBalanceMinor: '-1234'
		})
		expect(bundle.categories).toHaveLength(2)
		expect(bundle.tags[0]).toMatchObject({ name: 'Café', categoryId: 'category:expense:system' })
		expect(migrationReview(bundle)).toMatchObject({
			transactions: 1,
			deletedEntriesPreserved: 1,
			attachments: 1,
			pendingAccountKinds: ['account:selected']
		})
	})

	it.each(['bad-number', '1.00', '01', '-0', '9007199254740992', '-1'])(
		'rejects malformed or unsupported unsigned minor units %s without throwing',
		(amountMinor) => {
			const changed = {
				...bundle,
				transactions: bundle.transactions.map((entry) => ({ ...entry, amountMinor }))
			}
			expect(migrationBundleSchema.safeParse(changed).success).toBe(false)
		}
	)

	it('rejects broken references, duplicate identities and ledger checkpoint changes', () => {
		const cases = [
			{ ...bundle, accounts: [...bundle.accounts, ...bundle.accounts] },
			{
				...bundle,
				transactions: bundle.transactions.map((entry) => ({ ...entry, accountId: 'missing' }))
			},
			{
				...bundle,
				transactions: bundle.transactions.map((entry) => ({ ...entry, categoryId: 'missing' }))
			},
			{
				...bundle,
				transactions: bundle.transactions.map((entry) => ({ ...entry, tagIds: ['missing'] }))
			},
			{
				...bundle,
				transactions: bundle.transactions.map((entry) => ({ ...entry, attachmentIds: ['missing'] }))
			},
			{
				...bundle,
				accounts: bundle.accounts.map((account) => ({ ...account, checkpointBalanceMinor: '0' }))
			},
			{
				...bundle,
				accounts: bundle.accounts.map((account) => ({ ...account, sourceLiveEntryCount: 2 }))
			},
			{
				...bundle,
				deletedEntries: bundle.transactions.map((entry) => ({ id: entry.id, source: entry.source }))
			}
		]
		for (const value of cases) expect(migrationBundleSchema.safeParse(value).success).toBe(false)
	})

	it('rejects changed currency precision and kinds without coercing the source', () => {
		for (const value of [
			{ ...bundle, accounts: bundle.accounts.map((account) => ({ ...account, precision: 3 })) },
			{
				...bundle,
				categories: bundle.categories.map((category) => ({ ...category, kind: 'income' }))
			},
			{ ...bundle, tags: bundle.tags.map((tag) => ({ ...tag, kind: 'income' })) },
			{
				...bundle,
				transactions: bundle.transactions.map((entry) => ({ ...entry, currency: 'TZS' }))
			}
		])
			expect(migrationBundleSchema.safeParse(value).success).toBe(false)
	})

	it('rejects traversal, incorrect source ownership and unrelated or missing receipt files', () => {
		const first = bundle.files[0]
		if (!first) throw new Error('Missing fixture member')
		for (const value of [
			{ ...bundle, source: { ...bundle.source, captureManifest: 'source/../private.json' } },
			{ ...bundle, preservationAccess: 'workspace-members' },
			{
				...bundle,
				attachments: bundle.attachments.map((attachment) => ({
					...attachment,
					file: 'receipts/missing.webp'
				}))
			},
			{
				...bundle,
				files: [
					...bundle.files,
					{ ...first, path: 'receipts/unrelated.webp', role: 'prepared', mediaType: 'image/webp' }
				]
			},
			{
				...bundle,
				files: bundle.files.map((file) =>
					file.path === bundle.source.captureManifest ? { ...file, role: 'prepared' } : file
				)
			},
			{
				...bundle,
				files: bundle.files.map((file) =>
					file.path === bundle.source.captureManifest ? { ...file, mediaType: 'image/jpeg' } : file
				)
			}
		])
			expect(migrationBundleSchema.safeParse(value).success).toBe(false)
	})

	it('preserves attachment order as data and reports multi-file entries for destination admission', () => {
		const original = bundle.attachments[0]
		if (!original) throw new Error('Missing fixture attachment')
		const second = { ...original, id: 'attachment:second' }
		const changed = {
			...bundle,
			attachments: [...bundle.attachments, second],
			transactions: bundle.transactions.map((entry) => ({
				...entry,
				attachmentIds: [second.id, original.id]
			}))
		}
		const parsed = migrationBundleSchema.parse(changed)
		expect(parsed.transactions[0]?.attachmentIds).toEqual([second.id, original.id])
		expect(migrationReview(parsed).entriesWithMultipleAttachments).toBe(1)
	})
})
