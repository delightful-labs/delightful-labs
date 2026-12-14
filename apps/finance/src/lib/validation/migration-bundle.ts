import { z } from 'zod'
import { accountCurrencySchema, appAccountSchema } from './accounts.js'
import { appCategorySchema } from './categories.js'
import { tagFormSchema } from './tags.js'
import { dateOnlyText } from './values.js'
import { currencyFractionDigits } from '../domain/money.js'
import { MAX_TRANSACTION_ATTACHMENT_BYTES } from '../domain/transaction-attachments.js'

const key = z.string().min(1).max(512)
const digest = z.string().regex(/^[a-f0-9]{64}$/)
const relativePath = z
	.string()
	.min(1)
	.max(512)
	.regex(/^(source|receipts|evidence)\/[a-z0-9._/-]+$/)
	.refine((value) => value.split('/').every((part) => part !== '' && part !== '.' && part !== '..'))
function isSafeMinor(value: string) {
	if (value.length > 17 || !/^(0|-?[1-9][0-9]*)$/.test(value)) return false
	return (
		BigInt(value) >= -BigInt(Number.MAX_SAFE_INTEGER) &&
		BigInt(value) <= BigInt(Number.MAX_SAFE_INTEGER)
	)
}
const safeMinor = z.string().refine(isSafeMinor)
const unsignedMinor = safeMinor.refine((value) => !value.startsWith('-'))
const sourceRef = z.strictObject({
	id: key,
	file: relativePath,
	pointer: z
		.string()
		.max(4096)
		.regex(/^(?:\/(?:[^~]|~[01])*)*$/)
})
const account = appAccountSchema
	.pick({ name: true, currency: true })
	.extend({
		id: key,
		currency: accountCurrencySchema,
		kind: appAccountSchema.shape.kind.nullable(),
		precision: z.int().min(0).max(9),
		archived: z.boolean(),
		openingBalanceMinor: safeMinor,
		checkpointBalanceMinor: safeMinor,
		sourceLiveEntryCount: z.int().min(0).max(50_000),
		source: sourceRef
	})
	.strict()
const category = appCategorySchema
	.pick({ name: true, kind: true, isSystem: true })
	.extend({ id: key, source: sourceRef })
	.strict()
const tag = tagFormSchema
	.pick({ name: true, kind: true })
	.extend({ id: key, categoryId: key.nullable(), source: sourceRef })
	.strict()
const entry = z.strictObject({
	id: key,
	accountId: key,
	categoryId: key,
	tagIds: z.array(key).max(1000),
	attachmentIds: z.array(key).max(5),
	kind: z.enum(['income', 'expense']),
	amountMinor: unsignedMinor,
	currency: accountCurrencySchema,
	bookedOn: dateOnlyText,
	description: z.string().max(3072).optional(),
	source: sourceRef
})
const attachment = z.strictObject({
	id: key,
	originalFileName: z.string().min(1).max(4096),
	originalFile: relativePath,
	file: relativePath,
	source: sourceRef
})
const member = z.strictObject({
	path: relativePath,
	role: z.enum(['source', 'prepared', 'evidence']),
	mediaType: z.enum([
		'application/json',
		'image/jpeg',
		'image/png',
		'image/webp',
		'application/pdf'
	]),
	sizeBytes: z
		.int()
		.positive()
		.max(32 * 1024 * 1024),
	sha256: digest
})

export const migrationBundleSchema = z
	.strictObject({
		format: z.literal('delightful-finance-migration'),
		version: z.literal(1),
		source: z.strictObject({ system: key, subjectId: key, captureManifest: relativePath }),
		preservationAccess: z.literal('importer-only'),
		accounts: z.array(account).min(1).max(1000),
		categories: z.array(category).max(50_000),
		tags: z.array(tag).max(50_000),
		transactions: z.array(entry).max(50_000),
		attachments: z.array(attachment).max(5000),
		deletedEntries: z.array(z.strictObject({ id: key, source: sourceRef })).max(50_000),
		files: z.array(member).min(1).max(12_000),
		coverage: z
			.array(
				z.strictObject({ resource: key, field: key, disposition: z.enum(['mapped', 'preserved']) })
			)
			.max(50_000),
		labelNormalizations: z.int().min(0).max(50_000),
		tagCategoryNormalizations: z.int().min(0).max(50_000).default(0)
	})
	.superRefine((bundle, context) => {
		function invalid() {
			context.addIssue({ code: 'custom', message: 'Migration bundle integrity check failed.' })
		}
		function unique<Value>(values: readonly Value[], getKey: (value: Value) => string) {
			const index = new Map(values.map((value) => [getKey(value), value]))
			if (index.size !== values.length) invalid()
			return index
		}
		if (
			bundle.accounts.some(
				(value) =>
					!isSafeMinor(value.openingBalanceMinor) || !isSafeMinor(value.checkpointBalanceMinor)
			) ||
			bundle.transactions.some((value) => !isSafeMinor(value.amountMinor))
		) {
			invalid()
			return
		}
		const accounts = unique(bundle.accounts, (value) => value.id)
		if (bundle.tagCategoryNormalizations > bundle.tags.length) invalid()
		const categories = unique(bundle.categories, (value) => value.id)
		const tags = unique(bundle.tags, (value) => value.id)
		const entries = unique(bundle.transactions, (value) => value.id)
		const attachments = unique(bundle.attachments, (value) => value.id)
		const files = unique(bundle.files, (value) => value.path)
		unique(bundle.deletedEntries, (value) => value.id)
		if (
			bundle.accounts.length +
				bundle.categories.length +
				bundle.tags.length +
				bundle.transactions.length +
				bundle.attachments.length +
				bundle.deletedEntries.length >
			50_000
		)
			invalid()
		if (bundle.files.reduce((total, file) => total + file.sizeBytes, 0) > 2 * 1024 * 1024 * 1024)
			invalid()
		const captureManifest = files.get(bundle.source.captureManifest)
		if (captureManifest?.role !== 'source' || captureManifest.mediaType !== 'application/json')
			invalid()
		for (const file of bundle.files) {
			if (!file.path.startsWith(file.role === 'prepared' ? 'receipts/' : file.role + '/')) invalid()
		}
		for (const record of [
			...bundle.accounts,
			...bundle.categories,
			...bundle.tags,
			...bundle.transactions,
			...bundle.attachments,
			...bundle.deletedEntries
		]) {
			const file = files.get(record.source.file)
			if (file?.role !== 'source' || file.mediaType !== 'application/json') invalid()
		}
		for (const value of bundle.tags) {
			if (value.categoryId !== null && categories.get(value.categoryId)?.kind !== value.kind)
				invalid()
		}
		const usedAttachments = new Set<string>()
		for (const value of bundle.transactions) {
			if (
				accounts.get(value.accountId)?.currency !== value.currency ||
				categories.get(value.categoryId)?.kind !== value.kind
			)
				invalid()
			if (
				new Set(value.tagIds).size !== value.tagIds.length ||
				new Set(value.attachmentIds).size !== value.attachmentIds.length
			)
				invalid()
			for (const id of value.tagIds) {
				const tag = tags.get(id)
				if (
					tag?.kind !== value.kind ||
					(tag.categoryId !== null && tag.categoryId !== value.categoryId)
				)
					invalid()
			}
			for (const id of value.attachmentIds) {
				if (!attachments.has(id)) invalid()
				usedAttachments.add(id)
			}
		}
		for (const value of bundle.deletedEntries) if (entries.has(value.id)) invalid()
		for (const value of bundle.accounts) {
			if (value.precision !== currencyFractionDigits(value.currency)) invalid()
			const rows = bundle.transactions.filter((entry) => entry.accountId === value.id)
			const total = rows.reduce(
				(sum, entry) =>
					sum + (entry.kind === 'income' ? BigInt(entry.amountMinor) : -BigInt(entry.amountMinor)),
				BigInt(value.openingBalanceMinor)
			)
			if (
				total !== BigInt(value.checkpointBalanceMinor) ||
				rows.length !== value.sourceLiveEntryCount
			)
				invalid()
		}
		for (const value of bundle.attachments) {
			const original = files.get(value.originalFile),
				prepared = files.get(value.file)
			if (
				!usedAttachments.has(value.id) ||
				!original ||
				original.role !== 'source' ||
				original.mediaType === 'application/json' ||
				!prepared ||
				prepared.mediaType === 'application/json'
			) {
				invalid()
				continue
			}
			if (prepared.role !== 'prepared' && value.file !== value.originalFile) invalid()
			if (
				value.file !== value.originalFile &&
				(prepared.mediaType !== 'image/webp' || original.mediaType === 'application/pdf')
			)
				invalid()
			if (
				prepared.sizeBytes > MAX_TRANSACTION_ATTACHMENT_BYTES ||
				prepared.sizeBytes > original.sizeBytes
			)
				invalid()
			if (original.mediaType === 'application/pdf' && value.file !== value.originalFile) invalid()
		}
		if (
			bundle.files.some(
				(file) =>
					file.role === 'prepared' && !bundle.attachments.some((value) => value.file === file.path)
			)
		)
			invalid()
	})

export type MigrationBundle = z.output<typeof migrationBundleSchema>

/** A review bundle does not bypass Finance's destination admission prerequisites. */
export function migrationReview(bundle: MigrationBundle) {
	return {
		accounts: bundle.accounts.length,
		transactions: bundle.transactions.length,
		deletedEntriesPreserved: bundle.deletedEntries.length,
		categories: bundle.categories.length,
		tags: bundle.tags.length,
		tagCategoryNormalizations: bundle.tagCategoryNormalizations,
		attachments: bundle.attachments.length,
		pendingAccountKinds: bundle.accounts
			.filter((account) => account.kind === null)
			.map((account) => account.id),
		nonzeroOpeningBalances: bundle.accounts
			.filter((account) => account.openingBalanceMinor !== '0')
			.map((account) => account.id),
		entriesWithMultipleAttachments: bundle.transactions.filter(
			(entry) => entry.attachmentIds.length > 1
		).length,
		sourceBytes: bundle.files
			.filter((file) => file.role === 'source')
			.reduce((sum, file) => sum + file.sizeBytes, 0),
		preparedBytes: bundle.files
			.filter((file) => file.role === 'prepared')
			.reduce((sum, file) => sum + file.sizeBytes, 0),
		totalMemberBytes: bundle.files.reduce((sum, file) => sum + file.sizeBytes, 0)
	}
}
