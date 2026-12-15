import { z } from 'zod'
import type { RowOf } from 'jazz-tools'
import type { IntegrityCheckedArchive } from 'delightful-local-first/backup/envelope'
import type { ArchivePayload } from 'delightful-local-first/backup/archive'
import type { BackupBinding } from 'delightful-local-first/backup/binding'
import { sameBackupBinding } from 'delightful-local-first/backup/binding'
import {
	createRestoreJournalRecord,
	type RestoreJournalIntent
} from 'delightful-local-first/backup/restore/journal'
import { decodeFinanceBackup } from '../../backup/workspace.js'
import {
	app,
	type Organization,
	type Account,
	type Category,
	type Tag,
	type TransactionRow,
	type InternalTransfer
} from '../../queries.js'
import { stableUuid } from '../../domain/stable-uuid.js'
import { attachmentPositionFields } from '../../domain/transaction-attachments.js'
import { setup, types, createAsyncLogic } from 'xstate'
import type { EventPayload } from '../../contracts/event-payload.js'

export type MigrationRestoreGraph = {
	imports: RowOf<typeof app.migrationImports>[]
	files: Omit<RowOf<typeof app.migrationFiles>, 'data'>[]
	accountOrigins: RowOf<typeof app.migrationAccountOrigins>[]
	categoryOrigins: RowOf<typeof app.migrationCategoryOrigins>[]
	tagOrigins: RowOf<typeof app.migrationTagOrigins>[]
	transactionOrigins: RowOf<typeof app.migrationTransactionOrigins>[]
	fileOrigins: RowOf<typeof app.migrationFileOrigins>[]
}
export const migrationGraphRows = (graph: MigrationRestoreGraph) => [
	graph.imports,
	graph.files,
	graph.accountOrigins,
	graph.categoryOrigins,
	graph.tagOrigins,
	graph.transactionOrigins,
	graph.fileOrigins
]

/** Typed restore plan; no destination client, writes or access grants are acquired here. */
export type FinanceRestoreGraph = {
	workspace: Organization
	preservation?: MigrationRestoreGraph
	accounts: (Omit<Account, 'archivedAt'> & { archivedAt: string | null })[]
	categories: (Omit<Category, 'archivedAt'> & { archivedAt: string | null })[]
	tags: (Omit<Tag, 'archivedAt'> & { archivedAt: string | null })[]
	transactions: TransactionRow[]
	transfers: InternalTransfer[]
	checks: RowOf<typeof app.checks>[]
	transactionTags: RowOf<typeof app.transactionTags>[]
	batches: RowOf<typeof app.transactionBatches>[]
	templates: RowOf<typeof app.batchTemplates>[]
	files: (Omit<RowOf<typeof app.files>, 'data'> & { data: number[] })[]
	links: (Omit<RowOf<typeof app.transactionAttachments>, 'position'> & { position?: number })[]
	member: RowOf<typeof app.organizationMembers>
	source: {
		file: Omit<RowOf<typeof app.files>, 'data'>
	}
}
export type FinanceRestorePlan = { graph: FinanceRestoreGraph; intent: RestoreJournalIntent }
export type FinanceRestorePlanRequest = {
	toJSON(): { kind: 'financeRestorePlan' }
	read(): FinanceRestorePlan
	release(): void
}
const compare = (left: string, right: string) => (left === right ? 0 : left < right ? -1 : 1)
export function canonicalRecovery(value: unknown): string {
	if (value instanceof Date) return JSON.stringify(value.toISOString())
	if (value instanceof Uint8Array) return canonicalRecovery([...value])
	if (Array.isArray(value)) return '[' + value.map(canonicalRecovery).join(',') + ']'
	if (value && typeof value === 'object')
		return (
			'{' +
			Object.entries(value)
				.sort(([leftField], [rightField]) => compare(leftField, rightField))
				.map(
					([fieldName, fieldValue]) =>
						JSON.stringify(fieldName) + ':' + canonicalRecovery(fieldValue)
				)
				.join(',') +
			'}'
		)
	const encoded = JSON.stringify(value)
	if (encoded === undefined) throw new Error('Unsupported restore value')
	return encoded
}
export const digestRecovery = (value: unknown) =>
	crypto.subtle
		.digest('SHA-256', new TextEncoder().encode(canonicalRecovery(value)))
		.then((digest) =>
			[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
		)
export const financeGraphRows = (graph: FinanceRestoreGraph) => [
	graph.accounts,
	graph.categories,
	graph.tags,
	graph.checks,
	graph.batches,
	graph.templates,
	graph.transactions,
	graph.transactionTags,
	graph.transfers,
	graph.files,
	graph.links,
	...(graph.preservation ? migrationGraphRows(graph.preservation) : [])
]
type DecodedFinanceBackup = ReturnType<typeof decodeFinanceBackup>
type PlanDraft = Omit<RestoreJournalIntent['plan'], 'sha256'>
type RestoreWriteDigests = {
	preparationSha256: string
	financialGraphSha256: string
	activationSha256: string
}
type PrivateValue<Value> = { read(): Value; toJSON(): { kind: string }; release(): void }
type PlanRequestData = {
	archive: IntegrityCheckedArchive
	binding: BackupBinding
	previous: RestoreJournalIntent | undefined
	artifacts: Set<{ release(): void }>
	plan?: FinanceRestorePlan
}
const plans = new WeakMap<FinanceRestorePlanRequest, PlanRequestData>()
function data(request: FinanceRestorePlanRequest) {
	const value = plans.get(request)
	if (!value) throw new Error('Released restore plan')
	return value
}
const required = <Value>(value: Value | undefined): Value => {
	if (value === undefined) throw new Error('Missing planning input')
	return value
}
// Byte custody only. The chart owns every intermediate value and admission decision.
function privateValue<Value>(
	request: FinanceRestorePlanRequest,
	kind: string,
	value: Value,
	dispose?: (value: Value) => void
): PrivateValue<Value> {
	let retained: Value | undefined = value
	const handle = {
		read: () => required(retained),
		toJSON: () => ({ kind }),
		release() {
			if (retained !== undefined) dispose?.(retained)
			retained = undefined
		}
	}
	data(request).artifacts.add(handle)
	return handle
}
export function prepareFinanceRestorePlan(
	archive: IntegrityCheckedArchive,
	binding: BackupBinding,
	previous?: RestoreJournalIntent
): FinanceRestorePlanRequest {
	const request: FinanceRestorePlanRequest = {
		toJSON: () => ({ kind: 'financeRestorePlan' }),
		read: () => {
			const plan = data(request).plan
			if (!plan) throw new Error('Restore plan is not ready')
			return plan
		},
		release: () => {
			for (const value of plans.get(request)?.artifacts ?? []) value.release()
			plans.delete(request)
		}
	}
	plans.set(request, { archive, binding: { ...binding }, previous, artifacts: new Set() })
	return request
}
const restoreIdentityKey = (kind: string, type: string, id: string) =>
	JSON.stringify([kind, type, id])
type Source = { payload: ArchivePayload; sourceSize: number; payloadSha256: string }
type IdentitySource = { kind: 'record' | 'attachment'; type: string; sourceId: string }
type IdentityIndex = { sources: IdentitySource[]; physicalNames: string[] }
function sourceScopeMatches(binding: BackupBinding, source: Source) {
	return (
		z.uuid().safeParse(binding.identityId).success &&
		z.uuid().safeParse(binding.operationId).success &&
		binding.workspaceId === source.payload.source.workspaceId
	)
}
function savedIntentMatches(
	binding: BackupBinding,
	previous: RestoreJournalIntent | undefined,
	source: Source
) {
	const { payload, payloadSha256 } = source
	return (
		previous === undefined ||
		(previous.operation.applicationId === binding.applicationId &&
			previous.operation.environment === binding.environment &&
			previous.operation.identityId === binding.identityId &&
			previous.operation.operationId === binding.operationId &&
			previous.archive.payloadSha256 === payloadSha256 &&
			previous.archive.archiveId === payload.archiveId &&
			canonicalRecovery(previous.archive.profile) === canonicalRecovery(payload.profile) &&
			canonicalRecovery(previous.archive.source) === canonicalRecovery(payload.source))
	)
}
function indexIdentities(source: Source, decoded: DecodedFinanceBackup): IdentityIndex {
	const payload = source.payload
	const attachments = restoredAttachments(payload, decoded)
	const originTargets = [
		...decoded.migrationAccountOrigins.map((origin) => ({
			type: 'accounts',
			id: origin.accountId
		})),
		...decoded.migrationCategoryOrigins.map((origin) => ({
			type: 'categories',
			id: origin.categoryId
		})),
		...decoded.migrationTagOrigins.map((origin) => ({ type: 'tags', id: origin.tagId })),
		...decoded.migrationTransactionOrigins.map((origin) => ({
			type: 'transactions',
			id: origin.transactionId
		})),
		...decoded.migrationFileOrigins.map((origin) => ({ type: 'files', id: origin.fileId }))
	]
	// Deleted ledger records still need stable target IDs for their preserved origins.
	const missingOriginTargets = originTargets.filter(
		(target) =>
			!payload.records.some((record) => record.type === target.type && record.id === target.id)
	)
	const missingTargetNames = missingOriginTargets.map((target) =>
		restoreIdentityKey('record', target.type, target.id)
	)
	return {
		sources: [
			...payload.records.map((row): IdentitySource => ({
				kind: 'record',
				type: row.type,
				sourceId: row.id
			})),
			...attachments.map((file): IdentitySource => ({
				kind: 'attachment',
				type: '',
				sourceId: file.id
			}))
		].sort((a, b) =>
			compare(
				restoreIdentityKey(a.kind, a.type, a.sourceId),
				restoreIdentityKey(b.kind, b.type, b.sourceId)
			)
		),
		physicalNames: ['owner-membership', 'source-payload', ...new Set(missingTargetNames)]
	}
}
function savedMappingsMatch(
	previous: RestoreJournalIntent | undefined,
	identityIndex: IdentityIndex
) {
	const sources = identityIndex.sources
	const saved = previous?.plan.mappings
	return (
		saved === undefined ||
		(saved.length === sources.length &&
			sources.every((source, index) => {
				const old = saved[index]
				return (
					old !== undefined &&
					old.kind === source.kind &&
					old.sourceId === source.sourceId &&
					(old.kind === 'attachment' || old.type === source.type) &&
					z.uuid().safeParse(old.destinationId).success
				)
			}))
	)
}
const mappingKey = (mapping: RestoreJournalIntent['plan']['mappings'][number]) =>
	restoreIdentityKey(
		mapping.kind,
		mapping.kind === 'attachment' ? '' : mapping.type,
		mapping.sourceId
	)
function newMappings(
	index: IdentityIndex,
	ids: Map<string, string>
): RestoreJournalIntent['plan']['mappings'] {
	return index.sources.map((source) => {
		const destinationId = required(
			ids.get(restoreIdentityKey(source.kind, source.type, source.sourceId))
		)
		return source.kind === 'attachment'
			? { kind: 'attachment', sourceId: source.sourceId, destinationId }
			: { kind: 'record', type: source.type, sourceId: source.sourceId, destinationId }
	})
}
const sortById = <Row extends { id: string }>(rows: Row[]) =>
	rows.sort((leftRow, rightRow) => compare(leftRow.id, rightRow.id))
function restoredAttachments(payload: ArchivePayload, decoded: DecodedFinanceBackup) {
	const ids = new Set([...decoded.files, ...decoded.migrationFiles].map((file) => file.id))
	return payload.attachments.filter((file) => ids.has(file.id))
}
function projectRestoreGraph(
	source: Source,
	sourceRows: DecodedFinanceBackup,
	destinationIds: Map<string, string>,
	binding: BackupBinding
): FinanceRestoreGraph {
	const destinationRecordId = (type: string, id: string) => {
		const result = destinationIds.get(restoreIdentityKey('record', type, id))
		if (!result) throw new Error('Unmapped restore reference')
		return result
	}
	const optionalDestinationRecordId = (type: string, id: string | null) =>
		id === null ? null : destinationRecordId(type, id)
	const destinationArtifactId = (name: string) => {
		const id = destinationIds.get(name)
		if (!id) throw new Error('Missing physical restore ID')
		return id
	}
	const sourceAttachmentBytes = (fileId: string) => {
		const attachment = required(source.payload.attachments.find((file) => file.id === fileId))
		return Array.from(atob(attachment.data), (character) => character.charCodeAt(0))
	}
	const sourceWorkspace = required(sourceRows.organizations[0])
	const workspaceId = destinationRecordId('organizations', sourceWorkspace.id)
	const sourceFileId = destinationArtifactId('source-payload')
	// Restore only the fields listed here. Original audit fields stay in the retained archive;
	// Jazz assigns destination audit metadata when these records are inserted.
	const graph: FinanceRestoreGraph = {
		source: {
			file: {
				id: sourceFileId,
				transactionId: null,
				accountId: null,
				organizationId: workspaceId,
				fileName: 'source-' + source.payload.archiveId + '.json',
				mimeType: 'application/json',
				sizeBytes: source.sourceSize
			}
		},
		workspace: {
			id: workspaceId,
			name: sourceWorkspace.name,
			kind: sourceWorkspace.kind,
			defaultCurrency: sourceWorkspace.defaultCurrency,
			ownerId: binding.identityId
		},
		accounts: sortById(
			sourceRows.accounts.map((account) => ({
				id: destinationRecordId('accounts', account.id),
				organizationId: workspaceId,
				name: account.name,
				kind: account.kind,
				currency: account.currency,
				archivedAt: account.archivedAt?.toISOString() ?? null
			}))
		),
		categories: sortById(
			sourceRows.categories.map((category) => ({
				id: destinationRecordId('categories', category.id),
				organizationId: workspaceId,
				name: category.name,
				kind: category.kind,
				isSystem: category.isSystem,
				archivedAt: category.archivedAt?.toISOString() ?? null
			}))
		),
		tags: sortById(
			sourceRows.tags.map((tag) => ({
				id: destinationRecordId('tags', tag.id),
				organizationId: workspaceId,
				name: tag.name,
				kind: tag.kind,
				categoryId: optionalDestinationRecordId('categories', tag.categoryId),
				archivedAt: tag.archivedAt?.toISOString() ?? null
			}))
		),
		checks: sortById(
			sourceRows.checks.map((check) => ({
				id: destinationRecordId('checks', check.id),
				organizationId: workspaceId,
				accountId: destinationRecordId('accounts', check.accountId),
				checkNumber: check.checkNumber,
				checkDate: check.checkDate,
				payerName: check.payerName,
				bankName: check.bankName,
				memoOnCheck: check.memoOnCheck
			}))
		),
		batches: sortById(
			sourceRows.transactionBatches.map((batch) => ({
				id: destinationRecordId('transactionBatches', batch.id),
				organizationId: workspaceId,
				name: batch.name
			}))
		),
		templates: sortById(
			sourceRows.batchTemplates.map((template) => ({
				id: destinationRecordId('batchTemplates', template.id),
				organizationId: workspaceId,
				name: template.name
			}))
		),
		transactions: sortById(
			sourceRows.transactions.map((transaction) => ({
				id: destinationRecordId('transactions', transaction.id),
				organizationId: workspaceId,
				accountId: destinationRecordId('accounts', transaction.accountId),
				categoryId: destinationRecordId('categories', transaction.categoryId),
				amountMinor: transaction.amountMinor,
				kind: transaction.kind,
				currency: transaction.currency,
				bookedOn: transaction.bookedOn,
				description: transaction.description,
				memo: transaction.memo,
				paymentMethod: transaction.paymentMethod,
				checkId: optionalDestinationRecordId('checks', transaction.checkId),
				checkDetailsId: transaction.checkDetailsId,
				batchId: optionalDestinationRecordId('transactionBatches', transaction.batchId),
				internalTransferId: optionalDestinationRecordId(
					'internalTransfers',
					transaction.internalTransferId
				),
				source: transaction.source,
				externalId: transaction.externalId
			}))
		),
		transactionTags: sortById(
			sourceRows.transactionTags.map((assignment) => ({
				id: destinationRecordId('transactionTags', assignment.id),
				organizationId: workspaceId,
				transactionId: destinationRecordId('transactions', assignment.transactionId),
				tagId: destinationRecordId('tags', assignment.tagId),
				assigned: assignment.assigned
			}))
		),
		transfers: sortById(
			sourceRows.internalTransfers.map((transfer) => ({
				id: destinationRecordId('internalTransfers', transfer.id),
				organizationId: workspaceId,
				expenseTransactionId: destinationRecordId('transactions', transfer.expenseTransactionId),
				incomeTransactionId: destinationRecordId('transactions', transfer.incomeTransactionId),
				expenseAccountId: optionalDestinationRecordId('accounts', transfer.expenseAccountId),
				incomeAccountId: optionalDestinationRecordId('accounts', transfer.incomeAccountId),
				expenseAmountMinor: transfer.expenseAmountMinor,
				incomeAmountMinor: transfer.incomeAmountMinor,
				expenseCurrency: transfer.expenseCurrency,
				incomeCurrency: transfer.incomeCurrency,
				amountMinor: transfer.amountMinor,
				currency: transfer.currency
			}))
		),
		files: sortById(
			sourceRows.files.map((file) => ({
				id: destinationRecordId('files', file.id),
				transactionId: destinationRecordId('transactions', file.transactionId),
				organizationId: optionalDestinationRecordId('organizations', file.organizationId),
				accountId: optionalDestinationRecordId('accounts', file.accountId),
				fileName: file.fileName,
				mimeType: file.mimeType,
				sizeBytes: file.sizeBytes,
				data: sourceAttachmentBytes(file.id)
			}))
		),
		links: sortById(
			sourceRows.transactionAttachments.map((attachment) => ({
				id: destinationRecordId('transactionAttachments', attachment.id),
				transactionId: destinationRecordId('transactions', attachment.transactionId),
				fileId: destinationRecordId('files', attachment.fileId),
				...attachmentPositionFields({ position: attachment.position })
			}))
		),
		member: {
			id: destinationArtifactId('owner-membership'),
			organizationId: workspaceId,
			userId: binding.identityId,
			profileId: null,
			role: 'owner',
			accountAccessMode: 'all'
		}
	}
	if (new Set(destinationIds.values()).size !== destinationIds.size)
		throw new Error('Derived restore identity collision')
	if (sourceRows.migrationImports.length) {
		const restoreOriginMetadata = (
			origin: Pick<
				DecodedFinanceBackup['migrationAccountOrigins'][number],
				'id' | 'importId' | 'sourceFileId' | 'sourceRecordId' | 'sourcePointer' | 'bundleKey'
			>,
			type: string
		) => ({
			id: destinationRecordId(type, origin.id),
			organizationId: workspaceId,
			importId: destinationRecordId('migrationImports', origin.importId),
			sourceFileId: destinationRecordId('migrationFiles', origin.sourceFileId),
			bundleKey: origin.bundleKey,
			sourceRecordId: origin.sourceRecordId,
			sourcePointer: origin.sourcePointer
		})
		graph.preservation = {
			imports: sortById(
				sourceRows.migrationImports.map((migrationImport) => ({
					id: destinationRecordId('migrationImports', migrationImport.id),
					organizationId: workspaceId,
					ownerId: binding.identityId,
					manifestFileId: destinationRecordId('migrationFiles', migrationImport.manifestFileId),
					status: migrationImport.status
				}))
			),
			files: sortById(
				sourceRows.migrationFiles.map((file) => ({
					id: destinationRecordId('migrationFiles', file.id),
					organizationId: workspaceId,
					importId: destinationRecordId('migrationImports', file.importId),
					path: file.path,
					role: file.role,
					mimeType: file.mimeType,
					sizeBytes: file.sizeBytes,
					sha256: file.sha256
				}))
			),
			accountOrigins: sortById(
				sourceRows.migrationAccountOrigins.map((origin) => ({
					...restoreOriginMetadata(origin, 'migrationAccountOrigins'),
					accountId: destinationRecordId('accounts', origin.accountId)
				}))
			),
			categoryOrigins: sortById(
				sourceRows.migrationCategoryOrigins.map((origin) => ({
					...restoreOriginMetadata(origin, 'migrationCategoryOrigins'),
					categoryId: destinationRecordId('categories', origin.categoryId)
				}))
			),
			tagOrigins: sortById(
				sourceRows.migrationTagOrigins.map((origin) => ({
					...restoreOriginMetadata(origin, 'migrationTagOrigins'),
					tagId: destinationRecordId('tags', origin.tagId)
				}))
			),
			transactionOrigins: sortById(
				sourceRows.migrationTransactionOrigins.map((origin) => ({
					...restoreOriginMetadata(origin, 'migrationTransactionOrigins'),
					transactionId: destinationRecordId('transactions', origin.transactionId)
				}))
			),
			fileOrigins: sortById(
				sourceRows.migrationFileOrigins.map((origin) => ({
					...restoreOriginMetadata(origin, 'migrationFileOrigins'),
					fileId: destinationRecordId('files', origin.fileId)
				}))
			)
		}
	}
	return graph
}
function identitiesAreUnique(
	payload: ArchivePayload,
	mappings: RestoreJournalIntent['plan']['mappings'],
	graph: FinanceRestoreGraph
) {
	const sources = new Set(
		[...payload.records, ...payload.references, ...payload.attachments].map((row) => row.id)
	)
	const destinations = [
		...mappings.map((row) => row.destinationId),
		graph.member.id,
		graph.source.file.id
	]
	return (
		new Set(destinations).size === destinations.length &&
		!destinations.some((id) => sources.has(id))
	)
}
function buildPlanDraft(
	binding: BackupBinding,
	mappings: RestoreJournalIntent['plan']['mappings'],
	graphHash: string,
	writeDigests: RestoreWriteDigests
): PlanDraft {
	const indexedMappings = mappings.map((mapping, index) => ({ mapping, index }))
	const financialIndexes = indexedMappings
		.filter((entry) => !(entry.mapping.kind === 'record' && entry.mapping.type === 'organizations'))
		.map((entry) => entry.index)
	return {
		id: binding.operationId,
		version: 1,
		expectedGraphSha256: graphHash,
		mappings,
		preparation: {
			writeId: 'preparation',
			expectedContentSha256: writeDigests.preparationSha256,
			mappingIndexes: indexedMappings
				.filter(
					(entry) => entry.mapping.kind === 'record' && entry.mapping.type === 'organizations'
				)
				.map((entry) => entry.index)
		},
		batches: financialIndexes.length
			? [
					{
						writeId: 'financial-graph',
						expectedContentSha256: writeDigests.financialGraphSha256,
						mappingIndexes: financialIndexes
					}
				]
			: [],
		activation: { writeId: 'activation', expectedContentSha256: writeDigests.activationSha256 },
		requirements: { local: 'notRequired', remote: 'required' }
	}
}
type PlanningInput = { request: FinanceRestorePlanRequest }
type PlanningResult =
	{ outcome: 'planned'; plan: FinanceRestorePlanRequest } | { outcome: 'failed' | 'cancelled' }
type PlanningContext = PlanningInput & {
	binding: BackupBinding
	previous: RestoreJournalIntent | undefined
	source: PrivateValue<Source> | undefined
	decoded: PrivateValue<DecodedFinanceBackup> | undefined
	index: IdentityIndex | undefined
	ids: Map<string, string> | undefined
	mappings: RestoreJournalIntent['plan']['mappings'] | undefined
	graph: PrivateValue<FinanceRestoreGraph> | undefined
	graphHash: string | undefined
	draft: PlanDraft | undefined
	planHash: string | undefined
	intent: RestoreJournalIntent | undefined
	result: PlanningResult
}
function buildIntent(input: {
	binding: BackupBinding
	source: PrivateValue<Source>
	graph: PrivateValue<FinanceRestoreGraph>
	draft: PlanDraft
	planHash: string
}) {
	const { payload, payloadSha256 } = input.source.read()
	const intent: RestoreJournalIntent = {
		operation: {
			applicationId: input.binding.applicationId,
			environment: input.binding.environment,
			identityId: input.binding.identityId,
			operationId: input.binding.operationId,
			destinationWorkspaceId: input.graph.read().workspace.id
		},
		archive: {
			archiveId: payload.archiveId,
			payloadSha256,
			profile: payload.profile,
			source: payload.source
		},
		plan: { ...input.draft, sha256: input.planHash }
	}
	createRestoreJournalRecord(intent)
	return intent
}
const planningEvents = {
	CANCEL:
		types<
			EventPayload<
				{ type: 'CANCEL' | 'SHUTDOWN' } | { type: 'INVALIDATE'; binding: BackupBinding },
				'CANCEL'
			>
		>(),
	SHUTDOWN:
		types<
			EventPayload<
				{ type: 'CANCEL' | 'SHUTDOWN' } | { type: 'INVALIDATE'; binding: BackupBinding },
				'SHUTDOWN'
			>
		>(),
	INVALIDATE:
		types<
			EventPayload<
				{ type: 'CANCEL' | 'SHUTDOWN' } | { type: 'INVALIDATE'; binding: BackupBinding },
				'INVALIDATE'
			>
		>()
}

const actors = {
	readSource: createAsyncLogic<PrivateValue<Source>, PlanningInput>({
		run: ({ input }) =>
			Promise.resolve().then(() => {
				const { archive } = data(input.request)
				const bytes = archive.copyPayloadBytes()
				try {
					return privateValue(input.request, 'financeRestoreSource', {
						payload: archive.readPayload(),
						sourceSize: bytes.byteLength,
						payloadSha256: archive.payloadDigest()
					})
				} finally {
					bytes.fill(0)
				}
			})
	}),
	decode: createAsyncLogic<
		PrivateValue<DecodedFinanceBackup>,
		PlanningInput & { source: PrivateValue<Source> }
	>({
		run: ({ input }) =>
			Promise.resolve().then(() =>
				privateValue(
					input.request,
					'financeRestoreRows',
					decodeFinanceBackup(input.source.read().payload)
				)
			)
	}),
	index: createAsyncLogic<
		IdentityIndex,
		{ source: PrivateValue<Source>; decoded: PrivateValue<DecodedFinanceBackup> }
	>({
		run: ({ input }) =>
			Promise.resolve().then(() => indexIdentities(input.source.read(), input.decoded.read()))
	}),
	derive: createAsyncLogic<Map<string, string>, { operationId: string; names: string[] }>({
		run: ({ input }) =>
			Promise.all(
				input.names.map(
					async (name) =>
						[name, await stableUuid(input.operationId, name)] satisfies [string, string]
				)
			).then((entries) => new Map(entries))
	}),
	project: createAsyncLogic<
		PrivateValue<FinanceRestoreGraph>,
		PlanningInput & {
			source: PrivateValue<Source>
			decoded: PrivateValue<DecodedFinanceBackup>
			ids: Map<string, string>
			binding: BackupBinding
		}
	>({
		run: ({ input }) =>
			Promise.resolve().then(() =>
				privateValue(
					input.request,
					'financeRestoreGraph',
					projectRestoreGraph(input.source.read(), input.decoded.read(), input.ids, input.binding),
					(graph) => {
						for (const file of graph.files) file.data.fill(0)
					}
				)
			)
	}),
	hashGraph: createAsyncLogic<string, PrivateValue<FinanceRestoreGraph>>({
		run: ({ input }) => digestRecovery(input.read())
	}),
	hashWrites: createAsyncLogic<
		RestoreWriteDigests,
		{ graph: PrivateValue<FinanceRestoreGraph>; payloadSha256: string }
	>({
		run: async ({ input }) => {
			const graph = input.graph.read()
			const [preparationSha256, financialGraphSha256, activationSha256] = await Promise.all([
				digestRecovery([graph.workspace, graph.source, input.payloadSha256]),
				digestRecovery([financeGraphRows(graph), graph.source, input.payloadSha256]),
				digestRecovery(graph.member)
			])
			return { preparationSha256, financialGraphSha256, activationSha256 }
		}
	}),
	hashPlan: createAsyncLogic<string, PlanDraft>({ run: ({ input }) => digestRecovery(input) }),
	finish: createAsyncLogic<RestoreJournalIntent, Parameters<typeof buildIntent>[0]>({
		run: ({ input }) => Promise.resolve().then(() => buildIntent(input))
	})
}
export const financeRestorePlanningMachine = setup({
	schemas: {
		context: types<PlanningContext>(),
		events: planningEvents,
		input: types<PlanningInput>(),
		output: types<PlanningResult>(),
		children: {
			readSource: types<import('xstate').ActorRefFrom<(typeof actors)['readSource']>>(),
			decode: types<import('xstate').ActorRefFrom<(typeof actors)['decode']>>(),
			index: types<import('xstate').ActorRefFrom<(typeof actors)['index']>>(),
			derive: types<import('xstate').ActorRefFrom<(typeof actors)['derive']>>(),
			project: types<import('xstate').ActorRefFrom<(typeof actors)['project']>>(),
			hashGraph: types<import('xstate').ActorRefFrom<(typeof actors)['hashGraph']>>(),
			hashWrites: types<import('xstate').ActorRefFrom<(typeof actors)['hashWrites']>>(),
			hashPlan: types<import('xstate').ActorRefFrom<(typeof actors)['hashPlan']>>(),
			finish: types<import('xstate').ActorRefFrom<(typeof actors)['finish']>>()
		}
	},
	actors,
	guards: {
		sourceScopeMismatch: ({ context }: { context: PlanningContext }, source) =>
			!sourceScopeMatches(context.binding, source.read()),
		savedIntentMismatch: ({ context }: { context: PlanningContext }, source) =>
			!savedIntentMatches(context.binding, context.previous, source.read()),
		savedMappingsMismatch: ({ context }: { context: PlanningContext }, index) =>
			!savedMappingsMatch(context.previous, index),
		hasSavedMappings: ({ context }: { context: PlanningContext }) => context.previous !== undefined,
		identitiesCollide: ({ context }: { context: PlanningContext }, graph) =>
			!identitiesAreUnique(
				required(context.source).read().payload,
				required(context.mappings),
				graph.read()
			),
		rebuiltIntentMismatch: ({ context }: { context: PlanningContext }, intent) =>
			context.previous !== undefined &&
			canonicalRecovery(context.previous) !== canonicalRecovery(intent)
	}
}).createMachine({
	context: ({ input }) => ({
		...input,
		binding: data(input.request).binding,
		previous: data(input.request).previous,
		source: undefined,
		decoded: undefined,
		index: undefined,
		ids: undefined,
		mappings: undefined,
		graph: undefined,
		graphHash: undefined,
		draft: undefined,
		planHash: undefined,
		intent: undefined,
		result: { outcome: 'failed' }
	}),
	initial: 'readingSource',
	output: ({ context }) => context.result,
	on: {
		CANCEL: { target: '.cancelled' },
		SHUTDOWN: { target: '.cancelled' },
		INVALIDATE: (args) => {
			if (!sameBackupBinding(args.context.binding, args.event.binding)) return
			return { target: '.cancelled' }
		}
	},
	states: {
		readingSource: {
			invoke: {
				src: 'readSource',
				input: ({ context }) => ({ request: context.request }),
				onDone: (args) => {
					const { event } = args
					if (args.guards.sourceScopeMismatch(args, event.output)) {
						return { target: 'failed' }
					}
					if (args.guards.savedIntentMismatch(args, event.output)) {
						return { target: 'failed' }
					}
					return { target: 'decoding', context: { source: event.output } }
				},
				onError: { target: 'failed' }
			}
		},
		decoding: {
			invoke: {
				src: 'decode',
				input: ({ context }) => ({ request: context.request, source: required(context.source) }),
				onDone: (args) => {
					return { target: 'indexing', context: { decoded: args.event.output } }
				},
				onError: { target: 'failed' }
			}
		},
		indexing: {
			invoke: {
				src: 'index',
				input: ({ context }) => ({
					source: required(context.source),
					decoded: required(context.decoded)
				}),
				onDone: (args) => {
					const { event } = args
					if (args.guards.savedMappingsMismatch(args, event.output)) {
						return { target: 'failed' }
					}
					return { target: 'derivingIds', context: { index: event.output } }
				},
				onError: { target: 'failed' }
			}
		},
		derivingIds: {
			invoke: {
				src: 'derive',
				input: ({ context }) => {
					const index = required(context.index)
					return {
						operationId: context.binding.operationId,
						names: [
							...index.physicalNames,
							...(context.previous
								? []
								: index.sources.map((row) => restoreIdentityKey(row.kind, row.type, row.sourceId)))
						]
					}
				},
				onDone: (args) => {
					const { context, event } = args
					if (args.guards.hasSavedMappings(args)) {
						return {
							target: 'projecting',
							context: {
								ids: new Map([
									...event.output,
									...required(context.previous).plan.mappings.map((row): [string, string] => [
										mappingKey(row),
										row.destinationId
									])
								]),
								mappings: required(context.previous).plan.mappings
							}
						}
					}
					return {
						target: 'projecting',
						context: {
							ids: event.output,
							mappings: newMappings(required(context.index), event.output)
						}
					}
				},
				onError: { target: 'failed' }
			}
		},
		projecting: {
			invoke: {
				src: 'project',
				input: ({ context }) => ({
					request: context.request,
					source: required(context.source),
					decoded: required(context.decoded),
					ids: required(context.ids),
					binding: context.binding
				}),
				onDone: (args) => {
					const { event } = args
					if (args.guards.identitiesCollide(args, event.output)) {
						return { target: 'failed' }
					}
					return { target: 'fingerprintingGraph', context: { graph: event.output } }
				},
				onError: { target: 'failed' }
			}
		},
		fingerprintingGraph: {
			invoke: {
				src: 'hashGraph',
				input: ({ context }) => required(context.graph),
				onDone: (args) => {
					return { target: 'fingerprintingWrites', context: { graphHash: args.event.output } }
				},
				onError: { target: 'failed' }
			}
		},
		fingerprintingWrites: {
			invoke: {
				src: 'hashWrites',
				input: ({ context }) => ({
					graph: required(context.graph),
					payloadSha256: required(context.source).read().payloadSha256
				}),
				onDone: (args) => {
					const { context } = args
					return {
						target: 'fingerprintingPlan',
						context: {
							draft: buildPlanDraft(
								context.binding,
								required(context.mappings),
								required(context.graphHash),
								args.event.output
							)
						}
					}
				},
				onError: { target: 'failed' }
			}
		},
		fingerprintingPlan: {
			invoke: {
				src: 'hashPlan',
				input: ({ context }) => required(context.draft),
				onDone: (args) => {
					return { target: 'validatingIntent', context: { planHash: args.event.output } }
				},
				onError: { target: 'failed' }
			}
		},
		validatingIntent: {
			invoke: {
				src: 'finish',
				input: ({ context }) => ({
					binding: context.binding,
					source: required(context.source),
					graph: required(context.graph),
					draft: required(context.draft),
					planHash: required(context.planHash)
				}),
				onDone: (args) => {
					const { event } = args
					if (args.guards.rebuiltIntentMismatch(args, event.output)) {
						return { target: 'failed' }
					}
					return { target: 'planned', context: { intent: event.output } }
				},
				onError: { target: 'failed' }
			}
		},
		planned: {
			type: 'final',
			entry: (args, enq) => {
				const { context } = args
				enq(({ context }) => {
					data(context.request).plan = {
						graph: required(context.graph).read(),
						intent: required(context.intent)
					}
				}, args)
				return { context: { result: { outcome: 'planned', plan: context.request } } }
			}
		},
		failed: { type: 'final', entry: ({ context }) => context.request.release() },
		cancelled: {
			type: 'final',
			entry: (args, enq) => {
				enq(({ context }) => context.request.release(), args)
				return { context: { result: { outcome: 'cancelled' } } }
			}
		}
	}
})
