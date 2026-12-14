import type {
	ArchivePayload,
	ArchiveAttachment,
	ArchiveRecord
} from 'delightful-local-first/backup/archive'
import {
	migrationBundleSchema,
	migrationReview,
	type MigrationBundle
} from '../validation/migration-bundle.js'
import { appWorkspaceSchema } from '../validation/identity.js'
import { financeBackupLimits } from '../backup/limits.js'
import {
	migrationArchiveRecord,
	financeBackupProfile,
	financeBackupRecordTypes,
	encodeAttachmentBytes
} from '../backup/workspace.js'

export type MigrationMember = { bytes: Uint8Array; sha256: string }
export type MigrationMembers = ReadonlyMap<string, MigrationMember>
type Source = MigrationBundle['accounts'][number]['source']

/** Reserve retained input plus conservative native audit/metadata growth before delivery. */
export function migrationArchiveFitsRestore(payload: ArchivePayload, sourceBytes: number) {
	const raw = payload.attachments.reduce((sum, file) => sum + file.sizeBytes, sourceBytes)
	const metadataBytes = new TextEncoder().encode(
		JSON.stringify({
			...payload,
			attachments: payload.attachments.map(({ data: _data, ...file }) => file)
		})
	).length
	const bodyBytes = payload.attachments.reduce(
		(sum, file) => sum + file.data.length,
		4 * Math.ceil(sourceBytes / 3)
	)
	const rows = payload.records.length + payload.references.length + 4
	return (
		sourceBytes <= financeBackupLimits.attachmentBytes &&
		raw <= financeBackupLimits.totalAttachmentBytes &&
		payload.attachments.length + 1 <= financeBackupLimits.attachments &&
		rows <= financeBackupLimits.records &&
		metadataBytes + bodyBytes + rows * 16 * 1024 <= financeBackupLimits.payloadBytes
	)
}

export function verifyMigrationPointers(bundle: MigrationBundle, members: MigrationMembers) {
	const documents = new Map<string, unknown>()
	for (const record of [
		...bundle.accounts,
		...bundle.categories,
		...bundle.tags,
		...bundle.transactions,
		...bundle.attachments,
		...bundle.deletedEntries
	]) {
		const ref = record.source
		if (!documents.has(ref.file)) {
			const file = members.get(ref.file)
			if (!file) throw new Error('missingSource')
			documents.set(
				ref.file,
				JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(file.bytes))
			)
		}
		let value: unknown = documents.get(ref.file)
		for (const part of ref.pointer === ''
			? []
			: ref.pointer
					.slice(1)
					.split('/')
					.map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'))) {
			if (!value || typeof value !== 'object' || !Object.hasOwn(value, part))
				throw new Error('invalidPointer')
			value = Reflect.get(value, part)
		}
		if (
			!value ||
			typeof value !== 'object' ||
			!('id' in value) ||
			!(
				typeof value.id === 'string' ||
				(typeof value.id === 'number' && Number.isSafeInteger(value.id))
			) ||
			String(value.id) !== ref.id
		)
			throw new Error('invalidSourceIdentity')
	}
}

/** Offline projection only. No server, session, membership or destination writes. */
export function createMigrationArchive(input: {
	bundle: MigrationBundle
	members: MigrationMembers
	workspaceName: string
	newId(): string
	capturedAt: string
}): ArchivePayload {
	const bundle = migrationBundleSchema.parse(input.bundle),
		review = migrationReview(bundle)
	if (review.pendingAccountKinds.length || review.nonzeroOpeningBalances.length)
		throw new Error('unresolvedMapping')
	const root = appWorkspaceSchema.omit({ ownerId: true }).parse({
		name: input.workspaceName,
		kind: 'personal',
		defaultCurrency: bundle.accounts[0]?.currency
	})
	const workspaceId = input.newId(),
		ownerId = input.newId(),
		importId = input.newId()
	const records: ArchiveRecord[] = [],
		attachments: ArchiveAttachment[] = []
	const identities = new Map<string, string>()
	const identity = (type: string, key: string) => {
		const composite = JSON.stringify([type, key])
		let id = identities.get(composite)
		if (!id) {
			id = input.newId()
			identities.set(composite, id)
		}
		return id
	}
	const audit = {
		sourceCreatedAt: null,
		sourceUpdatedAt: null,
		sourceCreatedBy: null,
		sourceUpdatedBy: null,
		sourceCreatedIssuer: null,
		sourceCreatedSubject: null,
		sourceUpdatedIssuer: null,
		sourceUpdatedSubject: null
	}
	const row = (
		type: Parameters<typeof migrationArchiveRecord>[0],
		values: Record<string, unknown>
	) => records.push(migrationArchiveRecord(type, { ...audit, ...values }))
	const member = (path: string) => {
		const value = input.members.get(path)
		if (!value) throw new Error('missingMember')
		return value
	}
	const file = (id: string, path: string, fileName: string, mediaType: string) => {
		const value = member(path)
		attachments.push({
			id,
			fileName,
			mediaType,
			sizeBytes: value.bytes.length,
			sha256: value.sha256,
			data: encodeAttachmentBytes(value.bytes)
		})
	}
	const origin = (
		type:
			| 'migrationAccountOrigins'
			| 'migrationCategoryOrigins'
			| 'migrationTagOrigins'
			| 'migrationTransactionOrigins'
			| 'migrationFileOrigins',
		target: Record<string, string>,
		key: string,
		source: Source
	) =>
		row(type, {
			id: input.newId(),
			organizationId: workspaceId,
			importId,
			bundleKey: key,
			sourceRecordId: source.id,
			sourceFileId: identity('migrationFiles', source.file),
			sourcePointer: source.pointer,
			...target
		})
	row('organizations', { id: workspaceId, ...root, ownerId })
	row('migrationImports', {
		id: importId,
		organizationId: workspaceId,
		ownerId,
		manifestFileId: identity('migrationFiles', 'bundle.json'),
		status: 'active'
	})
	for (const entry of [
		{ path: 'bundle.json', role: 'manifest', mediaType: 'application/json' },
		...bundle.files.filter((value) => value.role !== 'prepared')
	]) {
		const id = identity('migrationFiles', entry.path),
			value = member(entry.path)
		row('migrationFiles', {
			id,
			organizationId: workspaceId,
			importId,
			path: entry.path,
			role: entry.role,
			mimeType: entry.mediaType,
			sizeBytes: value.bytes.length,
			sha256: value.sha256
		})
		file(id, entry.path, entry.path, entry.mediaType)
	}
	for (const value of bundle.accounts) {
		const id = identity('accounts', value.id)
		row('accounts', {
			id,
			organizationId: workspaceId,
			name: value.name,
			kind: value.kind,
			currency: value.currency,
			archivedAt: value.archived ? new Date(input.capturedAt) : null
		})
		origin('migrationAccountOrigins', { accountId: id }, value.id, value.source)
	}
	for (const value of bundle.categories) {
		const id = identity('categories', value.id)
		row('categories', {
			id,
			organizationId: workspaceId,
			name: value.name,
			kind: value.kind,
			isSystem: value.isSystem,
			archivedAt: null
		})
		origin('migrationCategoryOrigins', { categoryId: id }, value.id, value.source)
	}
	for (const value of bundle.tags) {
		const id = identity('tags', value.id)
		row('tags', {
			id,
			organizationId: workspaceId,
			name: value.name,
			kind: value.kind,
			categoryId: value.categoryId === null ? null : identity('categories', value.categoryId),
			archivedAt: null
		})
		origin('migrationTagOrigins', { tagId: id }, value.id, value.source)
	}
	const receiptIndex = new Map(bundle.attachments.map((value) => [value.id, value])),
		fileIndex = new Map(bundle.files.map((value) => [value.path, value]))
	for (const value of bundle.transactions) {
		const id = identity('transactions', value.id)
		row('transactions', {
			id,
			organizationId: workspaceId,
			accountId: identity('accounts', value.accountId),
			categoryId: identity('categories', value.categoryId),
			amountMinor: Number(value.amountMinor),
			kind: value.kind,
			currency: value.currency,
			bookedOn: value.bookedOn,
			description: value.description ?? null,
			memo: null,
			paymentMethod: null,
			checkId: null,
			checkDetailsId: null,
			internalTransferId: null,
			source: 'migration',
			externalId: null,
			batchId: null
		})
		origin('migrationTransactionOrigins', { transactionId: id }, value.id, value.source)
		for (const tagId of value.tagIds)
			row('transactionTags', {
				id: input.newId(),
				organizationId: workspaceId,
				transactionId: id,
				tagId: identity('tags', tagId),
				assigned: true
			})
		for (const [position, attachmentId] of value.attachmentIds.entries()) {
			const receipt = receiptIndex.get(attachmentId),
				metadata = receipt && fileIndex.get(receipt.file)
			if (!receipt || !metadata) throw new Error('missingReceipt')
			const fileId = input.newId()
			const extension =
				metadata.mediaType === 'image/webp'
					? 'webp'
					: metadata.mediaType === 'image/png'
						? 'png'
						: metadata.mediaType === 'application/pdf'
							? 'pdf'
							: 'jpg'
			const fileName =
				(receipt.originalFileName.split(/[\\/]/).at(-1) || 'receipt').replace(/\.[^.]*$/, '') +
				'.' +
				extension
			row('files', {
				id: fileId,
				organizationId: workspaceId,
				accountId: null,
				transactionId: id,
				fileName,
				mimeType: metadata.mediaType,
				sizeBytes: metadata.sizeBytes
			})
			file(fileId, receipt.file, fileName, metadata.mediaType)
			row('transactionAttachments', { id: input.newId(), transactionId: id, fileId, position })
			origin('migrationFileOrigins', { fileId }, receipt.id, receipt.source)
		}
	}
	const payload: ArchivePayload = {
		archiveId: input.newId(),
		profile: { id: financeBackupProfile.id, version: financeBackupProfile.version },
		source: { applicationId: 'delightful-finances', workspaceId },
		capturedAt: input.capturedAt,
		coverage: {
			mode: 'complete-supported-graph',
			recordTypes: financeBackupRecordTypes(),
			history: 'current-data',
			deletedRecords: 'excluded',
			consistency: 'quiescent-single-user'
		},
		records,
		references: [],
		attachments
	}
	if (!financeBackupProfile.validate(payload)) throw new Error('invalidProjection')
	return payload
}
