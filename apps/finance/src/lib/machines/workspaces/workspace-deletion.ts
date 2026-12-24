import { ReadTier, type Db } from 'jazz-tools'
import { createWorkspaceDeletionTransaction } from 'delightful-local-first/workspace/deletion/workflow'
import type { DetachedTransaction } from 'delightful-local-first/workspace/creation/contracts'
import { app } from '../../queries.js'
import { relatedRead, settledReads } from '../persistence/related-snapshot.js'

type Transaction = ReturnType<Db['beginSerializableTransaction']>
type Write = ReturnType<Transaction['commit']>
export type WorkspaceDeletionScope = { identityId: string; binding: object }
const detached = new WeakMap<object, Set<DetachedTransaction<Transaction, Write>>>()

/** Related ID-only graph reads. Authority hydration precedes the transaction; the transaction
 * rereads the hydrated scopes and validates its read set at authority commit. No financial values or
 * attachment bytes are loaded into the deletion graph. Partial local replicas are not used.
 * Dispatch independent reads together and drain every result before staging or rollback. */
async function read(
	transaction: Pick<Db, 'one' | 'all'>,
	workspaceId: string,
	identityId: string,
	tier: 'local-first' | 'remote'
) {
	const options = { tier }
	const [
		workspace,
		membership,
		accounts,
		accountMemberships,
		accountCategories,
		accountTags,
		categories,
		tags,
		transactions,
		transactionTags,
		checkDetails,
		checks,
		internalTransfers,
		transactionBatches,
		batchTemplates,
		simplefinConnections,
		simplefinAccountLinks,
		simplefinSyncAttempts,
		simplefinSyncAccountResults,
		organizationMembers,
		attachments,
		files,
		uploads,
		restores
	] = await settledReads([
		relatedRead(() => transaction.one(app.organizations.where({ id: workspaceId }), options)),
		relatedRead(() =>
			transaction.one(
				app.organizationMembers.where({
					organizationId: workspaceId,
					userId: identityId,
					role: 'owner'
				}),
				options
			)
		),
		relatedRead(() =>
			transaction.all(app.accounts.where({ organizationId: workspaceId }).select('id'), options)
		),
		relatedRead(() =>
			transaction.all(
				app.accountMemberships.where({ organizationId: workspaceId }).select('id'),
				options
			)
		),
		relatedRead(() =>
			transaction.all(
				app.accountCategories.where({ organizationId: workspaceId }).select('id'),
				options
			)
		),
		relatedRead(() =>
			transaction.all(app.accountTags.where({ organizationId: workspaceId }).select('id'), options)
		),
		relatedRead(() =>
			transaction.all(app.categories.where({ organizationId: workspaceId }).select('id'), options)
		),
		relatedRead(() =>
			transaction.all(app.tags.where({ organizationId: workspaceId }).select('id'), options)
		),
		relatedRead(() =>
			transaction.all(app.transactions.where({ organizationId: workspaceId }).select('id'), options)
		),
		relatedRead(() =>
			transaction.all(
				app.transactionTags.where({ organizationId: workspaceId }).select('id'),
				options
			)
		),
		relatedRead(() =>
			transaction.all(app.checkDetails.where({ organizationId: workspaceId }).select('id'), options)
		),
		relatedRead(() =>
			transaction.all(app.checks.where({ organizationId: workspaceId }).select('id'), options)
		),
		relatedRead(() =>
			transaction.all(
				app.internalTransfers.where({ organizationId: workspaceId }).select('id'),
				options
			)
		),
		relatedRead(() =>
			transaction.all(
				app.transactionBatches.where({ organizationId: workspaceId }).select('id'),
				options
			)
		),
		relatedRead(() =>
			transaction.all(
				app.batchTemplates.where({ organizationId: workspaceId }).select('id'),
				options
			)
		),
		relatedRead(() =>
			transaction.all(
				app.simplefinConnections.where({ organizationId: workspaceId }).select('id'),
				options
			)
		),
		relatedRead(() =>
			transaction.all(
				app.simplefinAccountLinks.where({ organizationId: workspaceId }).select('id'),
				options
			)
		),
		relatedRead(() =>
			transaction.all(
				app.simplefinSyncAttempts.where({ organizationId: workspaceId }).select('id'),
				options
			)
		),
		relatedRead(() =>
			transaction.all(
				app.simplefinSyncAccountResults.where({ organizationId: workspaceId }).select('id'),
				options
			)
		),
		relatedRead(() =>
			transaction.all(
				app.organizationMembers.where({ organizationId: workspaceId }).select('id'),
				options
			)
		),
		relatedRead(() =>
			transaction.all(app.transactionAttachments.select('id', 'transactionId', 'fileId'), options)
		),
		relatedRead(() =>
			transaction.all(
				app.files.select('id', 'organizationId', 'transactionId', 'accountId'),
				options
			)
		),
		relatedRead(() => transaction.all(app.uploads.select('id', 'fileId'), options)),
		relatedRead(() =>
			transaction.all(
				app.restoreOperations.where({ workspaceId }).select('id', 'sourceFileId'),
				options
			)
		)
	])
	return {
		workspace: workspace ? { id: workspace.id, ownerId: workspace.ownerId } : null,
		membership: membership ? { id: membership.id, role: membership.role } : null,
		accountCategories: accountCategories.map((row) => ({ id: row.id })),
		accountTags: accountTags.map((row) => ({ id: row.id })),
		accounts: accounts.map((row) => ({ id: row.id })),
		accountMemberships: accountMemberships.map((row) => ({ id: row.id })),
		categories: categories.map((row) => ({ id: row.id })),
		tags: tags.map((row) => ({ id: row.id })),
		transactions: transactions.map((row) => ({ id: row.id })),
		transactionTags: transactionTags.map((row) => ({ id: row.id })),
		checkDetails: checkDetails.map((row) => ({ id: row.id })),
		checks: checks.map((row) => ({ id: row.id })),
		internalTransfers: internalTransfers.map((row) => ({ id: row.id })),
		transactionBatches: transactionBatches.map((row) => ({ id: row.id })),
		batchTemplates: batchTemplates.map((row) => ({ id: row.id })),
		simplefinConnections: simplefinConnections.map((row) => ({ id: row.id })),
		simplefinAccountLinks: simplefinAccountLinks.map((row) => ({ id: row.id })),
		simplefinSyncAttempts: simplefinSyncAttempts.map((row) => ({ id: row.id })),
		simplefinSyncAccountResults: simplefinSyncAccountResults.map((row) => ({ id: row.id })),
		organizationMembers: organizationMembers.map((row) => ({ id: row.id })),
		attachments: attachments.map((row) => ({
			id: row.id,
			transactionId: row.transactionId,
			fileId: row.fileId
		})),
		files: files.map((row) => ({
			id: row.id,
			organizationId: row.organizationId,
			transactionId: row.transactionId,
			accountId: row.accountId
		})),
		uploads: uploads.map((row) => ({ id: row.id, fileId: row.fileId })),
		restores: restores.map((row) => ({ id: row.id, sourceFileId: row.sourceFileId }))
	}
}
type Records = Awaited<ReturnType<typeof read>>

/** Pure graph projection; it cannot enlarge the target to a different workspace. */
function related(records: Records, workspaceId: string) {
	const transactions = new Set(records.transactions.map((row) => row.id))
	const accounts = new Set(records.accounts.map((row) => row.id))
	const attachments = records.attachments.filter((row) => transactions.has(row.transactionId))
	const references = new Set([
		...attachments.map((row) => row.fileId),
		...records.restores.map((row) => row.sourceFileId)
	])
	const files = records.files.filter(
		(row) =>
			row.organizationId === workspaceId ||
			references.has(row.id) ||
			transactions.has(row.transactionId ?? '') ||
			accounts.has(row.accountId ?? '')
	)
	const fileIds = new Set(files.map((row) => row.id))
	return {
		attachments,
		files,
		uploads: records.uploads.filter((row) => fileIds.has(row.fileId))
	}
}

export function createFinanceWorkspaceDeletion(
	db: Pick<Db, 'beginSerializableTransaction' | 'one' | 'all'>,
	isCurrent: () => boolean
) {
	return createWorkspaceDeletionTransaction<WorkspaceDeletionScope, Transaction, Records, Write>({
		readTimeoutMs: 30_000,
		prepare: async (attempt) => {
			await read(db, attempt.workspaceId, attempt.draft.identityId, ReadTier.Remote)
		},
		open: () => db.beginSerializableTransaction(),
		retainDetached: (receipt) => {
			const retained = detached.get(db) ?? new Set()
			retained.add(receipt)
			detached.set(db, retained)
		},
		read: (transaction, attempt) =>
			read(transaction, attempt.workspaceId, attempt.draft.identityId, ReadTier.LocalFirst),
		assess: (records, attempt) => {
			if (!isCurrent()) return { outcome: 'blocked', reason: 'scopeChanged' }
			if (records.workspace?.ownerId !== attempt.draft.identityId || !records.membership)
				return { outcome: 'blocked', reason: 'permissionDenied' }
			const graph = related(records, attempt.workspaceId)
			if (
				graph.files.some(
					(file) =>
						(file.organizationId !== null && file.organizationId !== attempt.workspaceId) ||
						(file.transactionId !== null &&
							!records.transactions.some((row) => row.id === file.transactionId)) ||
						(file.accountId !== null && !records.accounts.some((row) => row.id === file.accountId))
				)
			)
				return { outcome: 'blocked', reason: 'inconsistentGraph' }
			return { outcome: 'eligible' }
		},
		mark: (transaction, attempt) => {
			if (!isCurrent()) throw new Error('Workspace deletion scope changed')
			transaction.update(app.organizations, attempt.workspaceId, {
				deletionRequestedBy: attempt.draft.identityId
			})
			return attempt.workspaceId
		},
		stage: (transaction, attempt, records) => {
			if (!isCurrent()) throw new Error('Workspace deletion scope changed')
			const graph = related(records, attempt.workspaceId)
			for (const row of graph.uploads) transaction.delete(app.uploads, row.id)
			for (const row of graph.attachments) transaction.delete(app.transactionAttachments, row.id)
			for (const row of graph.files) transaction.delete(app.files, row.id)
			for (const row of records.accountCategories) transaction.delete(app.accountCategories, row.id)
			for (const row of records.accountTags) transaction.delete(app.accountTags, row.id)
			for (const row of records.accounts) transaction.delete(app.accounts, row.id)
			for (const row of records.accountMemberships)
				transaction.delete(app.accountMemberships, row.id)
			for (const row of records.categories) transaction.delete(app.categories, row.id)
			for (const row of records.tags) transaction.delete(app.tags, row.id)
			for (const row of records.transactions) transaction.delete(app.transactions, row.id)
			for (const row of records.transactionTags) transaction.delete(app.transactionTags, row.id)
			for (const row of records.checkDetails) transaction.delete(app.checkDetails, row.id)
			for (const row of records.checks) transaction.delete(app.checks, row.id)
			for (const row of records.internalTransfers) transaction.delete(app.internalTransfers, row.id)
			for (const row of records.transactionBatches)
				transaction.delete(app.transactionBatches, row.id)
			for (const row of records.batchTemplates) transaction.delete(app.batchTemplates, row.id)
			for (const row of records.simplefinConnections)
				transaction.delete(app.simplefinConnections, row.id)
			for (const row of records.simplefinAccountLinks)
				transaction.delete(app.simplefinAccountLinks, row.id)
			for (const row of records.simplefinSyncAttempts)
				transaction.delete(app.simplefinSyncAttempts, row.id)
			for (const row of records.simplefinSyncAccountResults)
				transaction.delete(app.simplefinSyncAccountResults, row.id)
			for (const row of records.restores) transaction.delete(app.restoreOperations, row.id)
			for (const row of records.organizationMembers)
				transaction.delete(app.organizationMembers, row.id)
			transaction.delete(app.organizations, attempt.workspaceId)
			return attempt.workspaceId
		},
		commit: (transaction) => {
			if (!isCurrent()) throw new Error('Workspace deletion scope changed')
			return transaction.commit()
		},
		persist: async (write) => {
			await write.wait({ timeoutMs: 30_000 })
		},
		rollback: (transaction) => transaction.rollback()
	})
}
