import { financeBackupLimits } from './limits.js'
import {
	migrationBackupRows,
	originTargets,
	migrationBackupQueries,
	validMigrationBackup
} from './migrations.js'
import { z } from 'zod'
import type { QueryBuilder } from 'jazz-tools'
import type {
	JazzArchiveReaderInput,
	JazzExportErrorCode
} from 'delightful-local-first/backend/jazz/backup'
import type {
	ArchivePayload,
	ArchiveRecord,
	ArchiveValue,
	ArchiveAttachment
} from 'delightful-local-first/backup/archive'
import { parseArchivePayload } from 'delightful-local-first/backup/archive'
import { app } from '../queries.js'
import { currencyText, dateOnlyText } from '../validation/transactions.js'
import { syncOutcome, syncSettlement, syncFailureCode } from '../validation/bank-sync-log.js'
import { accountGrantAccessSchema, appAccountSchema } from '../validation/accounts.js'
import { appWorkspaceSchema } from '../validation/identity.js'
import { ACCOUNT_ACCESS } from '../domain/account-access.js'
import { ORGANIZATION_ROLE } from '../domain/organization-role.js'
import { PAYMENT_METHOD } from '../domain/payment-method.js'
import { TRANSACTION_SOURCE } from '../domain/transaction-source.js'
import { INCOME, EXPENSE } from '../domain/transaction-kind.js'
import { entityNameText } from '../validation/values.js'
import { checkNumberText } from '../validation/checks.js'

const id = z.uuid(),
	text = z.string(),
	integer = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const kind = z.enum([INCOME, EXPENSE])
const counts = {
	importedCount: integer.nullable(),
	existingCount: integer.nullable(),
	omittedCount: integer.nullable()
}
const audit = {
	sourceCreatedAt: z.date().nullable(),
	sourceUpdatedAt: z.date().nullable(),
	sourceCreatedBy: id.nullable(),
	sourceUpdatedBy: id.nullable(),
	sourceCreatedIssuer: text.nullable(),
	sourceCreatedSubject: text.nullable(),
	sourceUpdatedIssuer: text.nullable(),
	sourceUpdatedSubject: text.nullable()
}
const author = z.object({ account: id, identity: z.object({ issuer: text, subject: text }) })
const row = <Shape extends z.ZodRawShape>(shape: Shape) => z.object({ id, ...shape, ...audit })
const check = {
	organizationId: id,
	accountId: id,
	checkNumber: text,
	checkDate: dateOnlyText,
	payerName: text.nullable(),
	bankName: text.nullable(),
	memoOnCheck: text.nullable()
}
/** Explicit released-field allowlist. Secret columns, avatars and operational jobs never enter it. */
const rows = {
	migrationImports: row(migrationBackupRows.migrationImports.shape),
	migrationFiles: row(migrationBackupRows.migrationFiles.shape),
	migrationAccountOrigins: row(migrationBackupRows.migrationAccountOrigins.shape),
	migrationCategoryOrigins: row(migrationBackupRows.migrationCategoryOrigins.shape),
	migrationTagOrigins: row(migrationBackupRows.migrationTagOrigins.shape),
	migrationTransactionOrigins: row(migrationBackupRows.migrationTransactionOrigins.shape),
	migrationFileOrigins: row(migrationBackupRows.migrationFileOrigins.shape),

	sourceDocuments: z.object({
		id,
		organizationId: id,
		payloadSha256: z.string().regex(/^[a-f0-9]{64}$/),
		fileName: text,
		mimeType: z.literal('application/json'),
		sizeBytes: integer.min(1)
	}),
	organizations: row({
		name: text.min(1),
		kind: appWorkspaceSchema.shape.kind,
		defaultCurrency: currencyText,
		ownerId: id
	}),
	organizationMembers: row({
		organizationId: id,
		userId: id,
		profileId: id.nullable(),
		role: z.enum(ORGANIZATION_ROLE),
		accountAccessMode: z.enum(ACCOUNT_ACCESS)
	}),
	profiles: row({ userId: id, displayName: text.nullable() }),
	accounts: row({
		organizationId: id,
		name: text.min(1),
		kind: appAccountSchema.shape.kind,
		currency: currencyText,
		archivedAt: z.date().nullable()
	}),
	accountMemberships: row({
		organizationId: id,
		userId: id,
		accountId: id,
		access: accountGrantAccessSchema,
		canDelete: z.boolean()
	}),
	categories: row({
		organizationId: id,
		name: text.min(1),
		kind,
		isSystem: z.boolean(),
		archivedAt: z.date().nullable()
	}),
	tags: row({
		organizationId: id,
		name: text.min(1),
		kind,
		categoryId: id.nullable(),
		archivedAt: z.date().nullable()
	}),
	transactions: row({
		organizationId: id,
		accountId: id,
		categoryId: id,
		amountMinor: integer,
		kind,
		currency: currencyText,
		bookedOn: dateOnlyText,
		description: text.nullable(),
		memo: text.nullable(),
		paymentMethod: z.enum(PAYMENT_METHOD).nullable(),
		checkId: id.nullable(),
		checkDetailsId: z.null(),
		internalTransferId: id.nullable(),
		source: z.enum(TRANSACTION_SOURCE),
		externalId: text.nullable(),
		batchId: id.nullable()
	}),
	transactionTags: row({
		organizationId: id,
		transactionId: id,
		tagId: id,
		assigned: z.boolean().optional()
	}),
	checks: row(check),
	internalTransfers: row({
		organizationId: id,
		expenseTransactionId: id,
		incomeTransactionId: id,
		expenseAccountId: id.nullable(),
		incomeAccountId: id.nullable(),
		expenseAmountMinor: integer.nullable(),
		incomeAmountMinor: integer.nullable(),
		expenseCurrency: currencyText.nullable(),
		incomeCurrency: currencyText.nullable(),
		amountMinor: integer.nullable(),
		currency: currencyText.nullable()
	}),
	transactionBatches: row({ organizationId: id, name: text.nullable() }),
	batchTemplates: row({ organizationId: id, name: text }),
	transactionAttachments: row({
		transactionId: id,
		fileId: id,
		position: integer.nullable().optional()
	}),
	files: row({
		transactionId: id,
		accountId: id.nullable(),
		organizationId: id.nullable(),
		fileName: text,
		mimeType: text.min(1),
		sizeBytes: integer
	}),
	simplefinConnections: row({
		organizationId: id,
		ownerId: id.nullable(),
		status: z.enum(['active', 'error', 'revoked']),
		claimedAt: z.date(),
		lastSyncAt: z.date().nullable(),
		lastOutcome: z.enum(['succeeded', 'partial', 'failed']).nullable(),
		...counts
	}),
	simplefinAccountLinks: row({
		organizationId: id,
		accountId: id,
		connectionId: id.nullable(),
		simplefinAccountId: text,
		simplefinOrgId: text.nullable(),
		availableBalance: text.nullable(),
		balanceDate: z.date().nullable()
	}),
	simplefinSyncAttempts: row({
		organizationId: id,
		connectionId: id,
		initiatedBy: id,
		startedAt: z.date(),
		finishedAt: z.date().nullable(),
		outcome: syncOutcome,
		importSettlement: syncSettlement,
		failureCode: syncFailureCode.nullable(),
		...counts
	}),
	simplefinSyncAccountResults: row({
		organizationId: id,
		attemptId: id,
		accountId: id,
		accountName: text,
		outcome: syncOutcome,
		failureCode: syncFailureCode.nullable(),
		...counts
	})
}
type RowType = keyof typeof rows
type PlainRow = Record<string, unknown> & { id: string }
const inert = new Set<string>([
	'sourceDocuments',
	'organizationMembers',
	'accountMemberships',
	'profiles',
	'simplefinConnections',
	'simplefinAccountLinks',
	'simplefinSyncAttempts',
	'simplefinSyncAccountResults'
])
const targets: Record<string, string> = {
	importId: 'migrationImports',
	manifestFileId: 'migrationFiles',
	sourceFileId: 'migrationFiles',
	organizationId: 'organizations',
	accountId: 'accounts',
	categoryId: 'categories',
	profileId: 'profiles',
	transactionId: 'transactions',
	tagId: 'tags',
	checkId: 'checks',
	internalTransferId: 'internalTransfers',
	batchId: 'transactionBatches',
	fileId: 'files',
	expenseTransactionId: 'transactions',
	incomeTransactionId: 'transactions',
	expenseAccountId: 'accounts',
	incomeAccountId: 'accounts',
	connectionId: 'simplefinConnections',
	attemptId: 'simplefinSyncAttempts'
}
const dateFields = new Set(['bookedOn', 'checkDate'])
const auditColumns: ['$createdAt', '$updatedAt', '$createdBy', '$updatedBy'] = [
	'$createdAt',
	'$updatedAt',
	'$createdBy',
	'$updatedBy'
]
function recordTypes(version: number) {
	return Object.keys(rows).filter(
		(type) =>
			(version >= 2 || type !== 'sourceDocuments') &&
			(version >= 3 || !Object.hasOwn(migrationBackupRows, type))
	)
}

export function backupFailure(code: JazzExportErrorCode): Error {
	return Object.assign(new Error(code), { name: 'JazzExportError', code })
}
function invalid(): never {
	throw backupFailure('invalidData')
}
function knownType(type: string): type is RowType {
	return Object.hasOwn(rows, type)
}
function typeOf(type: string): RowType {
	if (!knownType(type)) return invalid()
	return type
}
function scalar(name: string, value: unknown): ArchiveValue {
	if (value === null) return { kind: 'null' }
	if (targets[name] && typeof value === 'string')
		return { kind: 'reference', type: targets[name], id: value }
	if (value instanceof Date) return { kind: 'timestamp', value: value.toISOString() }
	if (typeof value === 'string') return { kind: dateFields.has(name) ? 'date' : 'text', value }
	if (typeof value === 'boolean') return { kind: 'boolean', value }
	if (typeof value === 'number' && Number.isSafeInteger(value) && !Object.is(value, -0))
		return { kind: 'integer', value: String(value) }
	return invalid()
}
function plain(record: ArchiveRecord): PlainRow {
	return {
		id: record.id,
		...Object.fromEntries(
			Object.entries(record.fields)
				.filter(([name]) => name !== 'originalBytes')
				.map(([name, value]) => [
					name,
					value.kind === 'null'
						? null
						: value.kind === 'reference'
							? value.id
							: value.kind === 'timestamp'
								? new Date(value.value)
								: value.kind === 'integer'
									? Number(value.value)
									: value.kind === 'attachment'
										? invalid()
										: value.value
				])
		)
	}
}
function project(type: RowType, parsed: PlainRow): ArchiveRecord {
	const fields = Object.fromEntries(
		Object.entries(parsed)
			.filter(([name]) => name !== 'id')
			.map(([name, value]): [string, ArchiveValue] => [
				name,
				originTargets[type] === name && typeof value === 'string'
					? { kind: 'text', value }
					: scalar(name, value)
			])
	)
	if (type === 'files' || type === 'sourceDocuments' || type === 'migrationFiles')
		fields.originalBytes = { kind: 'attachment', id: parsed.id }
	return { type, id: parsed.id, fields }
}
/** Finance-owned neutral migration boundary; canonical fields stay in this allowlist. */
export function migrationArchiveRecord(
	type: RowType,
	value: Record<string, unknown>
): ArchiveRecord {
	return project(type, rows[type].strict().parse(value))
}
export const financeBackupRecordTypes = () => recordTypes(financeBackupProfile.version)
/** Pure profile validation, also used after independently opening a retained file. */
function validateFinanceGraph(payload: ArchivePayload): boolean {
	try {
		if (
			payload.profile.id !== 'delightful.finance.workspace' ||
			![1, 2, 3].includes(payload.profile.version) ||
			payload.source.applicationId !== 'delightful-finances' ||
			!['jazz-exclusive-transaction', 'quiescent-single-user'].includes(
				payload.coverage.consistency
			)
		)
			return false
		const types = recordTypes(payload.profile.version)
		if (
			payload.coverage.recordTypes.length !== types.length ||
			!types.every((type) => payload.coverage.recordTypes.includes(type))
		)
			return false
		const groups = new Map<string, Map<string, PlainRow>>()
		const referenceRecords = new Set(payload.references),
			attachments = new Map(payload.attachments.map((file) => [file.id, file])),
			linkedFiles = new Set(
				[...payload.records, ...payload.references]
					.filter((row) => row.type === 'transactionAttachments')
					.map((row) => {
						const value = plain(row)
						return String(value.fileId) + '/' + String(value.transactionId)
					})
			)
		for (const record of [...payload.records, ...payload.references]) {
			const type = typeOf(record.type)
			if (!types.includes(type)) return false
			if (inert.has(type) !== referenceRecords.has(record)) return false
			const decoded = plain(record),
				parsed = rows[type].strict().parse(decoded),
				canonical = project(type, parsed)
			if (
				Object.keys(record.fields).length !== Object.keys(canonical.fields).length ||
				Object.entries(canonical.fields).some(
					([name, value]) => JSON.stringify(record.fields[name]) !== JSON.stringify(value)
				)
			)
				return false
			const group = groups.get(type) ?? new Map<string, PlainRow>()
			if (group.has(record.id)) return false
			group.set(record.id, parsed)
			groups.set(type, group)
		}
		const roots = groups.get('organizations'),
			root = roots?.get(payload.source.workspaceId)
		if (roots?.size !== 1 || !root) return false
		if (
			payload.coverage.consistency === 'quiescent-single-user' &&
			(payload.profile.version !== 3 ||
				!groups.get('migrationImports')?.size ||
				[...(groups.get('transactions')?.values() ?? [])].some((row) => row.source !== 'migration'))
		)
			return false
		const get = (type: string, value: unknown) =>
			typeof value === 'string' ? groups.get(type)?.get(value) : undefined
		for (const [type, group] of groups)
			for (const value of group.values()) {
				if (
					type !== 'organizations' &&
					value.organizationId != null &&
					value.organizationId !== root.id
				)
					return false
				for (const [name, target] of Object.entries(targets))
					if (name !== originTargets[type] && value[name] != null && !get(target, value[name]))
						return false
				if (
					type === 'organizationMembers' &&
					value.profileId &&
					get('profiles', value.profileId)?.userId !== value.userId
				)
					return false
				if (type === 'transactions') {
					const account = get('accounts', value.accountId),
						category = get('categories', value.categoryId),
						check = get('checks', value.checkId)
					if (
						account?.currency !== value.currency ||
						category?.kind !== value.kind ||
						(value.source === 'simplefin' && !value.externalId)
					)
						return false
					if (
						value.source === 'migration' &&
						(value.externalId !== null ||
							![...(groups.get('migrationTransactionOrigins')?.values() ?? [])].some(
								(origin) => origin.transactionId === value.id
							))
					)
						return false
					if (value.internalTransferId) {
						const transfer = get('internalTransfers', value.internalTransferId)
						if (
							transfer?.[
								value.kind === 'expense' ? 'expenseTransactionId' : 'incomeTransactionId'
							] !== value.id
						)
							return false
					}
					if (
						(value.paymentMethod === 'check') !== Boolean(value.checkId) ||
						(check && check.accountId !== value.accountId)
					)
						return false
				}
				if (
					type === 'tags' &&
					value.categoryId &&
					get('categories', value.categoryId)?.kind !== value.kind
				)
					return false
				if (type === 'transactionTags') {
					const tx = get('transactions', value.transactionId),
						tag = get('tags', value.tagId)
					if (tx?.kind !== tag?.kind || (tag?.categoryId && tag.categoryId !== tx?.categoryId))
						return false
				}
				if (
					type === 'transactionAttachments' &&
					get('files', value.fileId)?.transactionId !== value.transactionId
				)
					return false
				if (type === 'files') {
					const tx = get('transactions', value.transactionId)
					if (
						!tx ||
						(value.accountId && value.accountId !== tx.accountId) ||
						!linkedFiles.has(value.id + '/' + String(value.transactionId))
					)
						return false
					const file = attachments.get(value.id)
					if (
						!file ||
						file.fileName !== value.fileName ||
						file.mediaType !== value.mimeType ||
						file.sizeBytes !== value.sizeBytes
					)
						return false
				}
				if (type === 'sourceDocuments') {
					const file = attachments.get(value.id)
					if (
						value.organizationId !== root.id ||
						!file ||
						file.fileName !== value.fileName ||
						file.mediaType !== value.mimeType ||
						file.sizeBytes !== value.sizeBytes ||
						file.sha256 !== value.payloadSha256 ||
						get('files', value.id)
					)
						return false
				}
				if (type === 'internalTransfers') {
					const expense = get('transactions', value.expenseTransactionId),
						income = get('transactions', value.incomeTransactionId)
					if (expense?.kind !== 'expense' || income?.kind !== 'income' || expense.id === income.id)
						return false
					if (
						(expense.internalTransferId !== value.id || income.internalTransferId !== value.id) &&
						(expense.internalTransferId !== null || income.internalTransferId !== null)
					)
						return false
					for (const [side, tx] of [
						['expense', expense],
						['income', income]
					] satisfies [string, PlainRow][]) {
						if (value[side + 'AccountId'] != null && value[side + 'AccountId'] !== tx.accountId)
							return false
						if (
							(value[side + 'AmountMinor'] ?? value.amountMinor) !== tx.amountMinor ||
							(value[side + 'Currency'] ?? value.currency) !== tx.currency
						)
							return false
					}
				}
				if (
					type === 'simplefinSyncAttempts' &&
					((value.outcome === 'unfinished') !== (value.finishedAt === null) ||
						(value.finishedAt instanceof Date &&
							value.startedAt instanceof Date &&
							value.finishedAt < value.startedAt))
				)
					return false
			}
		if (
			(groups.get('sourceDocuments')?.size ?? 0) > 1 ||
			payload.attachments.length !==
				(groups.get('files')?.size ?? 0) +
					(groups.get('sourceDocuments')?.size ?? 0) +
					(groups.get('migrationFiles')?.size ?? 0) ||
			payload.attachments.some(
				(file) =>
					!get('files', file.id) &&
					!get('sourceDocuments', file.id) &&
					!get('migrationFiles', file.id)
			)
		)
			return false
		return validMigrationBackup(groups, attachments)
	} catch {
		return false
	}
}
/** Embedded history stays inert, but must still satisfy the released field/secret allowlist. */
export function validateFinanceBackup(payload: ArchivePayload): boolean {
	try {
		let current = payload,
			remaining = financeBackupLimits.payloadBytes
		for (;;) {
			if (!validateFinanceGraph(current)) return false
			const document = current.references.find((row) => row.type === 'sourceDocuments')
			if (!document) return true
			const file = current.attachments.find((file) => file.id === document.id)
			if (!file || file.sizeBytes > remaining) return false
			remaining -= file.sizeBytes
			const bytes = Uint8Array.from(atob(file.data), (char) => char.charCodeAt(0))
			try {
				current = parseArchivePayload(bytes, financeBackupLimits)
			} finally {
				bytes.fill(0)
			}
		}
	} catch {
		return false
	}
}
export const financeBackupProfile = {
	id: 'delightful.finance.workspace',
	version: 3,
	validate: (payload: ArchivePayload) =>
		payload.profile.version === 3 && validateFinanceBackup(payload)
}
/** Decode only after the shared released-field and relationship validation succeeds. */
export function decodeFinanceBackup(payload: ArchivePayload) {
	if (!validateFinanceBackup(payload)) return invalid()
	const groups = new Map<string, ArchiveRecord[]>()
	for (const record of payload.records) {
		const group = groups.get(record.type) ?? []
		group.push(record)
		groups.set(record.type, group)
	}
	const decode = <Row>(type: RowType, schema: z.ZodType<Row>): Row[] =>
		(groups.get(type) ?? []).map((record) => schema.parse(plain(record)))
	return {
		organizations: decode(
			'organizations',
			rows.organizations.extend({
				name: entityNameText,
				defaultCurrency: appWorkspaceSchema.shape.defaultCurrency.removeDefault()
			})
		),
		accounts: decode(
			'accounts',
			rows.accounts.extend({
				name: entityNameText,
				currency: appAccountSchema.shape.currency.removeDefault()
			})
		),
		categories: decode('categories', rows.categories.extend({ name: entityNameText })),
		tags: decode('tags', rows.tags.extend({ name: entityNameText })),
		transactions: decode('transactions', rows.transactions),
		transactionTags: decode(
			'transactionTags',
			rows.transactionTags.extend({ assigned: z.boolean().default(true) })
		),
		checks: decode('checks', rows.checks.extend({ checkNumber: checkNumberText })),
		internalTransfers: decode('internalTransfers', rows.internalTransfers),
		transactionBatches: decode('transactionBatches', rows.transactionBatches),
		batchTemplates: decode('batchTemplates', rows.batchTemplates),
		transactionAttachments: decode('transactionAttachments', rows.transactionAttachments),
		files: decode('files', rows.files),
		migrationImports: decode('migrationImports', rows.migrationImports),
		migrationFiles: decode('migrationFiles', rows.migrationFiles),
		migrationAccountOrigins: decode('migrationAccountOrigins', rows.migrationAccountOrigins),
		migrationCategoryOrigins: decode('migrationCategoryOrigins', rows.migrationCategoryOrigins),
		migrationTagOrigins: decode('migrationTagOrigins', rows.migrationTagOrigins),
		migrationTransactionOrigins: decode(
			'migrationTransactionOrigins',
			rows.migrationTransactionOrigins
		),
		migrationFileOrigins: decode('migrationFileOrigins', rows.migrationFileOrigins)
	}
}
type PrivateRead = {
	version: 1 | 2 | 3
	sources: { sourceFileId: string; payloadSha256: string }[]
	rows: Map<RowType, PlainRow[]>
	attachments: ArchiveAttachment[]
	bytes: Uint8Array | undefined
	fileIndex: number
}
const reads = new WeakMap<JazzArchiveReaderInput, PrivateRead>()
function data(input: JazzArchiveReaderInput) {
	const value = reads.get(input)
	if (!value || input.signal.aborted) throw backupFailure('sourceChanged')
	return value
}
export function beginFinanceRead(input: JazzArchiveReaderInput) {
	reads.set(input, {
		version: 1,
		sources: [],
		rows: new Map(),
		attachments: [],
		bytes: undefined,
		fileIndex: 0
	})
}
export function clearFinanceRead(input: JazzArchiveReaderInput) {
	reads.get(input)?.bytes?.fill(0)
	reads.delete(input)
}
function retain<Row extends { id: string }>(
	input: JazzArchiveReaderInput,
	type: RowType,
	query: QueryBuilder<Row> & { limit(count: number): QueryBuilder<Row> }
) {
	return input.all(query.limit(input.limits.records + 1)).then((values) => {
		const current = data(input)
		if (
			values.length > input.limits.records ||
			[...current.rows.values()].reduce((sum, rows) => sum + rows.length, 0) + values.length >
				input.limits.records
		)
			return invalid()
		current.rows.set(
			type,
			values.map((value) => {
				const created = author.parse('$createdBy' in value ? value.$createdBy : undefined),
					updated = author.parse('$updatedBy' in value ? value.$updatedBy : undefined)
				return rows[type].parse({
					...value,
					sourceCreatedAt: '$createdAt' in value ? value.$createdAt : null,
					sourceUpdatedAt: '$updatedAt' in value ? value.$updatedAt : null,
					sourceCreatedBy: created.account,
					sourceUpdatedBy: updated.account,
					sourceCreatedIssuer: created.identity.issuer,
					sourceCreatedSubject: created.identity.subject,
					sourceUpdatedIssuer: updated.identity.issuer,
					sourceUpdatedSubject: updated.identity.subject
				})
			})
		)
	})
}
/** Order this snapshot's reads; overlapping alpha.67 browser capture queries stall. */
export async function readFinanceAuthority(input: JazzArchiveReaderInput) {
	const organizationId = input.binding.workspaceId
	await retain(
		input,
		'organizations',
		app.organizations.where({ id: organizationId }).select('*', ...auditColumns)
	)
	await retain(
		input,
		'organizationMembers',
		app.organizationMembers.where({ organizationId }).select('*', ...auditColumns)
	)
}
export function financeOwner(input: JazzArchiveReaderInput): boolean {
	const current = data(input),
		root = current.rows.get('organizations'),
		members = current.rows.get('organizationMembers')
	return (
		root?.length === 1 &&
		root[0]?.ownerId === input.binding.identityId &&
		members?.filter((row) => row.userId === input.binding.identityId).length === 1 &&
		members.some((row) => row.userId === input.binding.identityId && row.role === 'owner')
	)
}
export async function readFinanceMetadata(input: JazzArchiveReaderInput) {
	const organizationId = input.binding.workspaceId
	await retain(
		input,
		'accounts',
		app.accounts.where({ organizationId }).select('*', ...auditColumns)
	)
	await retain(
		input,
		'accountMemberships',
		app.accountMemberships.where({ organizationId }).select('*', ...auditColumns)
	)
	await retain(
		input,
		'categories',
		app.categories.where({ organizationId }).select('*', ...auditColumns)
	)
	await retain(input, 'tags', app.tags.where({ organizationId }).select('*', ...auditColumns))
	await retain(
		input,
		'transactions',
		app.transactions.where({ organizationId }).select('*', ...auditColumns)
	)
	await retain(
		input,
		'transactionTags',
		app.transactionTags.where({ organizationId }).select('*', ...auditColumns)
	)
	await retain(input, 'checks', app.checks.where({ organizationId }).select('*', ...auditColumns))
	await retain(
		input,
		'internalTransfers',
		app.internalTransfers.where({ organizationId }).select('*', ...auditColumns)
	)
	await retain(
		input,
		'transactionBatches',
		app.transactionBatches.where({ organizationId }).select('*', ...auditColumns)
	)
	await retain(
		input,
		'batchTemplates',
		app.batchTemplates.where({ organizationId }).select('*', ...auditColumns)
	)
	await retain(
		input,
		'simplefinConnections',
		app.simplefinConnections
			.where({ organizationId })
			.select(
				'id',
				'organizationId',
				'ownerId',
				'status',
				'claimedAt',
				'lastSyncAt',
				'lastOutcome',
				'importedCount',
				'existingCount',
				'omittedCount',
				...auditColumns
			)
	)
	await retain(
		input,
		'simplefinAccountLinks',
		app.simplefinAccountLinks.where({ organizationId }).select('*', ...auditColumns)
	)
	await retain(
		input,
		'simplefinSyncAttempts',
		app.simplefinSyncAttempts.where({ organizationId }).select('*', ...auditColumns)
	)
	await retain(
		input,
		'simplefinSyncAccountResults',
		app.simplefinSyncAccountResults.where({ organizationId }).select('*', ...auditColumns)
	)
}
export async function readFinanceRelations(input: JazzArchiveReaderInput) {
	const current = data(input),
		transactionIds = (current.rows.get('transactions') ?? []).map((row) => row.id),
		profileIds = (current.rows.get('organizationMembers') ?? []).flatMap((row) =>
			typeof row.profileId === 'string' ? [row.profileId] : []
		)
	await (transactionIds.length
		? retain(
				input,
				'transactionAttachments',
				app.transactionAttachments
					.where({ transactionId: { in: transactionIds } })
					.select('*', ...auditColumns)
			)
		: Promise.resolve(current.rows.set('transactionAttachments', [])))
	await (profileIds.length
		? retain(
				input,
				'profiles',
				app.profiles
					.where({ id: { in: profileIds } })
					.select('id', 'userId', 'displayName', ...auditColumns)
			)
		: Promise.resolve(current.rows.set('profiles', [])))
}
export async function readFinanceFiles(input: JazzArchiveReaderInput) {
	const current = data(input),
		ids = (current.rows.get('transactionAttachments') ?? []).map((row) =>
			z.string().parse(row.fileId)
		)
	await (ids.length
		? retain(
				input,
				'files',
				app.files
					.where({ id: { in: ids } })
					.select(
						'id',
						'transactionId',
						'accountId',
						'organizationId',
						'fileName',
						'mimeType',
						'sizeBytes',
						...auditColumns
					)
			)
		: Promise.resolve(current.rows.set('files', [])))
	await (current.sources.length
		? input
				.all(
					app.files
						.where({ id: { in: current.sources.map((row) => row.sourceFileId) } })
						.select(
							'id',
							'transactionId',
							'accountId',
							'organizationId',
							'fileName',
							'mimeType',
							'sizeBytes'
						)
						.limit(2)
				)
				.then((files) => {
					const target = data(input)
					if (files.length !== target.sources.length) return invalid()
					target.rows.set(
						'sourceDocuments',
						files.map((file) => {
							const binding = target.sources.find((row) => row.sourceFileId === file.id)
							if (
								!binding ||
								file.organizationId !== input.binding.workspaceId ||
								file.transactionId !== null ||
								file.accountId !== null
							)
								return invalid()
							return rows.sourceDocuments.parse({
								...file,
								payloadSha256: binding.payloadSha256
							})
						})
					)
				})
		: Promise.resolve())
}
/** Pure projection of the sealed source binding captured with the related workspace records. */
function retainFinanceSourceBindings(
	input: JazzArchiveReaderInput,
	values: { workspaceId: string; sourceFileId: string; payloadSha256: string; status: string }[]
) {
	if (
		values.length > 1 ||
		values.some((row) => row.workspaceId !== input.binding.workspaceId || row.status !== 'active')
	)
		return invalid()
	const current = data(input)
	current.version = 3
	current.sources = values.map((row) => ({
		sourceFileId: id.parse(row.sourceFileId),
		payloadSha256: rows.sourceDocuments.shape.payloadSha256.parse(row.payloadSha256)
	}))
}
export function readFinanceSources(input: JazzArchiveReaderInput) {
	return input
		.all(
			app.restoreOperations
				.where({ workspaceId: input.binding.workspaceId, status: 'active' })
				.limit(2)
		)
		.then((rows) => retainFinanceSourceBindings(input, rows))
}

/** Read presence before requesting private rows; another owner's preservation is not omitted. */
export function readFinanceMigrationImports(input: JazzArchiveReaderInput) {
	return retain(
		input,
		'migrationImports',
		migrationBackupQueries(input.binding.workspaceId).migrationImports
	)
}
export function financeMigrationsReadable(input: JazzArchiveReaderInput) {
	return (data(input).rows.get('migrationImports') ?? []).every(
		(row) => row.ownerId === input.binding.identityId
	)
}
export function readFinanceMigrationRelations(input: JazzArchiveReaderInput) {
	const queries = migrationBackupQueries(input.binding.workspaceId)
	return Promise.all([
		retain(input, 'migrationFiles', queries.migrationFiles),
		retain(input, 'migrationAccountOrigins', queries.migrationAccountOrigins),
		retain(input, 'migrationCategoryOrigins', queries.migrationCategoryOrigins),
		retain(input, 'migrationTagOrigins', queries.migrationTagOrigins),
		retain(input, 'migrationTransactionOrigins', queries.migrationTransactionOrigins),
		retain(input, 'migrationFileOrigins', queries.migrationFileOrigins)
	]).then(() => undefined)
}
function financeFiles(input: JazzArchiveReaderInput) {
	const current = data(input),
		files = current.rows.get('files') ?? [],
		sources = current.rows.get('sourceDocuments') ?? [],
		privateFiles = current.rows.get('migrationFiles') ?? []
	return [...files, ...sources, ...privateFiles]
}
/** Checks declarations before allocating any file body. */
export function prepareFinanceFiles(input: JazzArchiveReaderInput) {
	const current = data(input),
		files = financeFiles(input)
	if ([...current.rows.values()].reduce((sum, rows) => sum + rows.length, 0) > input.limits.records)
		return invalid()
	const identities = new Map<string, Set<string>>(
		[...current.rows].map(([type, values]) => [type, new Set(values.map((value) => value.id))])
	)
	for (const [type, values] of current.rows)
		for (const value of values) {
			if (
				type !== 'organizations' &&
				value.organizationId != null &&
				value.organizationId !== input.binding.workspaceId
			)
				return invalid()
			for (const [name, target] of Object.entries(targets))
				if (
					name !== originTargets[type] &&
					value[name] != null &&
					(typeof value[name] !== 'string' || !identities.get(target)?.has(value[name]))
				)
					return invalid()
		}
	if (
		files.length > input.limits.attachments ||
		files.reduce((sum, file) => sum + integer.parse(file.sizeBytes), 0) >
			input.limits.totalAttachmentBytes
	)
		return invalid()
	for (const file of files) integer.min(1).max(input.limits.attachmentBytes).parse(file.sizeBytes)
}
export function hasFinanceFile(input: JazzArchiveReaderInput) {
	return data(input).fileIndex < financeFiles(input).length
}
function file(input: JazzArchiveReaderInput) {
	const current = data(input),
		file = financeFiles(input)[current.fileIndex]
	if (!file) return invalid()
	return file
}
export function readFinanceFile(input: JazzArchiveReaderInput) {
	const metadata = file(input)
	const query =
		metadata.importId !== undefined
			? app.migrationFiles.where({ id: metadata.id }).select('id', 'data', 'sizeBytes').limit(2)
			: app.files.where({ id: metadata.id }).select('id', 'data', 'sizeBytes').limit(2)
	return input.all(query).then((files) => {
		const row = files[0]
		if (
			files.length !== 1 ||
			!row?.data ||
			row.sizeBytes !== metadata.sizeBytes ||
			row.data.byteLength !== metadata.sizeBytes
		)
			return invalid()
		data(input).bytes = new Uint8Array(row.data)
	})
}
/** Pure encoding through APIs available in Node 24 and browsers. Bound spread arguments per chunk. */
export function encodeAttachmentBytes(bytes: Uint8Array): string {
	const chunks: string[] = []
	for (let offset = 0; offset < bytes.length; offset += 0x8000)
		chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)))
	return btoa(chunks.join(''))
}
export function hashFinanceFile(input: JazzArchiveReaderInput) {
	const current = data(input),
		metadata = file(input),
		bytes = current.bytes
	if (!bytes) return invalid()
	return input.sha256(bytes).then((sha256) => {
		const target = data(input)
		if (
			(metadata.payloadSha256 !== undefined && sha256 !== metadata.payloadSha256) ||
			(metadata.sha256 !== undefined && sha256 !== metadata.sha256)
		)
			return invalid()
		target.attachments.push({
			id: metadata.id,
			fileName: z.string().parse(metadata.path ?? metadata.fileName),
			mediaType: z.string().parse(metadata.mimeType),
			sizeBytes: bytes.length,
			sha256,
			data: encodeAttachmentBytes(bytes)
		})
		bytes.fill(0)
		target.bytes = undefined
		target.fileIndex += 1
	})
}
export function depositFinanceBackup(input: JazzArchiveReaderInput) {
	const current = data(input),
		records: ArchiveRecord[] = [],
		references: ArchiveRecord[] = []
	for (const [type, values] of current.rows)
		for (const value of values) (inert.has(type) ? references : records).push(project(type, value))
	const payload: ArchivePayload = {
		archiveId: crypto.randomUUID(),
		profile: { id: financeBackupProfile.id, version: current.version },
		source: { applicationId: input.binding.applicationId, workspaceId: input.binding.workspaceId },
		capturedAt: new Date().toISOString(),
		coverage: {
			mode: 'complete-supported-graph',
			recordTypes: recordTypes(current.version),
			history: 'current-data',
			deletedRecords: 'excluded',
			consistency: 'jazz-exclusive-transaction'
		},
		records,
		references,
		attachments: current.attachments
	}
	input.accept(payload)
}
