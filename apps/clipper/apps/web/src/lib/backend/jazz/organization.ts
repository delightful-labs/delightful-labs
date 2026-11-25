import { documentRecord } from './document-record.js'
import { z } from 'zod'
import { tagOperationSchema, tagRequestSchema, tagKey } from '../../capture/tags.js'
import type { TagOperation } from '../../capture/tags.js'
import { createOrganizationDomain } from '../../machines/storage/organization-domain.js'
import type { OrganizationFacts } from '../../machines/storage/organization-domain.js'
import { createDomainTransaction } from '../../machines/storage/domain-transaction.js'
import { ReadTier } from 'jazz-tools'
import type { Db } from 'jazz-tools'
import { organizationRequestSchema } from '../../capture/organization.js'
import { causalHeads } from '../../capture/causal.js'
import { createOrganizationInitialization } from './organization-initialization.js'
import {
	createOrganizationMachine,
	type OrganizationDraft
} from '../../machines/storage/organize.js'
import { transactionLifecycle, transactionReceipt } from './transaction.js'
import type { TransactionResource } from './transaction.js'
import { app } from './jazz.generated.js'
import { documentsQuery } from './queries.js'
const tagHistorySchema = z.array(tagOperationSchema)
/** Data projection only: observed spelling is reused without renaming the shared tag. */
function tagAssignmentValues(draft: OrganizationDraft, libraryId: string, parents: string[]) {
	const request = tagRequestSchema.parse(draft)
	const known = draft.operations
		.filter((operation) => operation.field === 'tag')
		.sort((a, b) => a.id.localeCompare(b.id))[0]
	return {
		libraryId,
		parents: JSON.stringify(parents),
		key: tagKey(request.value),
		name: known?.name ?? request.value,
		assigned: request.assigned
	}
}
export function createOrganizationRecords(
	db: Pick<Db, 'one' | 'all' | 'beginTransaction' | 'subscribe'>,
	libraryId: string,
	isCurrent: () => boolean
) {
	const readLocal = async (
		resource: TransactionResource,
		input: OrganizationDraft,
		operationId: string
	): Promise<OrganizationFacts> => {
		const request = organizationRequestSchema.parse(input)
		const draft = { ...request, operations: input.operations }
		const document = await resource.tx.one(documentsQuery.where({ id: request.id, libraryId }), {
			tier: ReadTier.LocalFirst
		})
		const parents = causalHeads(
			draft.operations.filter((row) => row.documentId === request.id)
		).map((row) => row.id)
		return { draft, operationId, document, parents }
	}

	const insertTag = (resource: TransactionResource, facts: OrganizationFacts) => {
		resource.tx.insert(
			app.tagOperations,
			{
				documentId: facts.draft.id,
				...tagAssignmentValues(facts.draft, libraryId, facts.parents)
			},
			{ id: facts.operationId }
		)
	}
	const insertOrganization = (resource: TransactionResource, facts: OrganizationFacts) => {
		const document = documentRecord(facts.document, libraryId)
		const change = facts.draft
		if (change.field === 'favorite')
			resource.tx.update(app.libraryDocuments, document.id, { isFavorite: change.value })
		else if (change.field === 'status')
			resource.tx.update(app.libraryDocuments, document.id, { readingStatus: change.value })
		else if (change.field === 'trashed')
			resource.tx.update(app.libraryDocuments, document.id, { trashed: change.value })
	}
	const stage = createDomainTransaction<OrganizationDraft>(
		(spawn, input) =>
			spawn(
				createOrganizationDomain({
					read: readLocal,
					insertOrganization,
					insertTag,
					receipt: transactionReceipt
				}),
				{ input }
			),
		transactionLifecycle(db, isCurrent)
	)

	return {
		initialize: createOrganizationInitialization(db, libraryId, isCurrent),
		machine: createOrganizationMachine(
			(spawn, input) => spawn(stage, { input }),
			isCurrent,
			async (request) => {
				const tag = tagRequestSchema.parse(request)
				const rows = await db.all(app.tagOperations.where({ libraryId, key: tagKey(tag.value) }), {
					tier: ReadTier.LocalFirst
				})
				return tagHistorySchema.parse(rows)
			}
		),
		subscribeTags: (next: (rows: TagOperation[]) => void, error: () => void) =>
			db.subscribe(
				app.tagOperations.where({ libraryId }),
				{
					onUpdate: (rows) => {
						const parsed = tagHistorySchema.safeParse(rows)
						if (!parsed.success) {
							error()
							return
						}
						next(parsed.data)
					},
					onError: error
				},
				{ tier: ReadTier.LocalFirst }
			)
	}
}
