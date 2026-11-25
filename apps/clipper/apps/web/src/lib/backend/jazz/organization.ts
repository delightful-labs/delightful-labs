import { documentRecord } from './document-record.js'
import { z } from 'zod'
import { nativeTagSchema } from '../../capture/tags.js'
import type { NativeTag } from '../../capture/tags.js'
import { createOrganizationDomain } from '../../machines/storage/organization-domain.js'
import type { OrganizationFacts } from '../../machines/storage/organization-domain.js'
import { createDomainTransaction } from '../../machines/storage/domain-transaction.js'
import { ReadTier } from 'jazz-tools'
import type { Db } from 'jazz-tools'
import { organizationRequestSchema } from '../../capture/organization.js'
import { createOrganizationInitialization } from './organization-initialization.js'
import {
	createOrganizationMachine,
	prepareOrganizationDraft,
	type OrganizationDraft
} from '../../machines/storage/organize.js'
import { transactionLifecycle, transactionReceipt } from './transaction.js'
import type { TransactionResource } from './transaction.js'
import { app } from './jazz.generated.js'
import { documentsQuery } from './queries.js'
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
		const draft = input
		const document = await resource.tx.one(documentsQuery.where({ id: request.id, libraryId }), {
			tier: ReadTier.LocalFirst
		})
		return { draft, operationId, document, tag: null }
	}

	const insertTag = (resource: TransactionResource, facts: OrganizationFacts) => {
		const draft = facts.draft
		if (draft.field !== 'tag') throw new Error('Missing tag identity')
		resource.tx.upsert(app.documentTags, draft.membershipId, {
			libraryId,
			documentId: draft.id,
			tagId: draft.tagId,
			assigned: draft.assigned
		})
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
					readTag: async (resource, facts) => {
						if (facts.draft.field !== 'tag') throw new Error('Missing tag identity')
						const tag = await resource.tx.one(
							app.tags.where({ id: facts.draft.tagId, libraryId }),
							{ tier: ReadTier.LocalFirst, firstLoadRemoteWaitMs: 0 }
						)
						return { ...facts, tag }
					},
					insertVocabulary: (resource, facts) => {
						const draft = facts.draft
						if (draft.field !== 'tag') throw new Error('Missing tag identity')
						resource.tx.upsert(app.tags, draft.tagId, {
							libraryId,
							key: draft.key,
							name: draft.value
						})
					},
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
			(request) => prepareOrganizationDraft(libraryId, organizationRequestSchema.parse(request))
		),
		subscribeTags: (next: (rows: NativeTag[]) => void, error: () => void) =>
			db.subscribe(
				app.tags.where({ libraryId }).include({ memberships: true }),
				{
					onUpdate: (rows) => {
						const parsed = z.array(nativeTagSchema).safeParse(rows)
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
