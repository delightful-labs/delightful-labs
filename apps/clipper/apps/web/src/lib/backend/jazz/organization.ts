import { createTagManagementDomain } from '../../machines/storage/tag-management-domain.js'
import { tagKey } from '../../capture/tags.js'
import { documentRecord } from './document-record.js'
import { z } from 'zod'
import { nativeTagSchema } from '../../capture/tags.js'
import type { NativeTag } from '../../capture/tags.js'
import { createOrganizationDomain } from '../../machines/storage/organization-domain.js'
import type { OrganizationFacts } from '../../machines/storage/organization-domain.js'
import { createDomainTransaction } from '../../machines/storage/domain-transaction.js'
import { ReadTier } from 'jazz-tools'
import type { Db } from 'jazz-tools'
import { organizationRequestSchema, isTagManagementRequest } from '../../capture/organization.js'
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
		if (!draft.assigned) {
			for (const id of facts.selectedMembershipIds ?? [])
				resource.tx.update(app.documentTags, id, { assigned: false })
			return
		}
		resource.tx.upsert(app.documentTags, facts.selectedMembershipId ?? draft.membershipId, {
			libraryId,
			documentId: draft.id,
			tagId: facts.selectedTagId ?? draft.tagId,
			assigned: draft.assigned
		})
	}
	const insertOrganization = (resource: TransactionResource, facts: OrganizationFacts) => {
		const document = documentRecord(facts.document, libraryId)
		const change = facts.draft
		if (change.field === 'favorite')
			resource.tx.update(app.libraryDocuments, document.id, { favorite: change.value })
		else if (change.field === 'status')
			resource.tx.update(app.libraryDocuments, document.id, { status: change.value })
		else if (change.field === 'trashed')
			resource.tx.update(app.libraryDocuments, document.id, { trashed: change.value })
	}
	const stage = createDomainTransaction<OrganizationDraft>(
		(spawn, input) =>
			spawn(
				isTagManagementRequest(input.attempt.draft)
					? createTagManagementDomain({
							read: async (resource, draft, operationId) => {
								const tags = await resource.tx.all(
									app.tags
										.includeDeleted()
										.where({ libraryId })
										.include({ memberships: true })
										.select('id', 'libraryId', 'key', 'name', 'archivedAt', '$deletedAt'),
									{ tier: ReadTier.LocalFirst }
								)
								return {
									draft,
									operationId,
									tags: tags.map((tag) => ({
										id: tag.id,
										key: tag.key,
										archivedAt: tag.archivedAt,
										deletedAt: tag.$deletedAt,
										membershipIds: tag.memberships.map((item) => item.id)
									}))
								}
							},
							stage: (resource, { draft, tags, operationId }) => {
								const row = tags.find((tag) => tag.id === draft.id)
								const membershipIds = row?.membershipIds ?? []
								if (draft.field === 'tagCreate')
									resource.tx.insert(
										app.tags,
										{ libraryId, key: tagKey(draft.value), name: draft.value, archivedAt: null },
										{ id: row ? operationId : draft.id }
									)
								else if (draft.field === 'tagName')
									resource.tx.update(app.tags, draft.id, {
										key: tagKey(draft.value),
										name: draft.value
									})
								else if (draft.field === 'tagArchived')
									resource.tx.update(app.tags, draft.id, {
										archivedAt: draft.value ? new Date() : null
									})
								else if (draft.field === 'tagDeleted') {
									for (const id of membershipIds) resource.tx.delete(app.documentTags, id)
									resource.tx.delete(app.tags, draft.id)
								}
							},
							receipt: transactionReceipt
						})
					: createOrganizationDomain({
							read: readLocal,
							readTag: async (resource, facts) => {
								if (facts.draft.field !== 'tag') throw new Error('Missing tag identity')
								const [tags, memberships] = await Promise.all([
									resource.tx.all(
										app.tags
											.includeDeleted()
											.where({ libraryId })
											.select('id', 'libraryId', 'key', 'name', 'archivedAt', '$deletedAt'),
										{ tier: ReadTier.LocalFirst, firstLoadRemoteWaitMs: 0 }
									),
									resource.tx.all(
										app.documentTags
											.includeDeleted()
											.where({ libraryId, documentId: facts.draft.id })
											.select('*', '$deletedAt'),
										{ tier: ReadTier.LocalFirst, firstLoadRemoteWaitMs: 0 }
									)
								])
								const draft = facts.draft
								const liveMemberships = memberships.filter((item) => !item.$deletedAt)
								const matches = tags.filter(
									(tag) => tag.key === draft.key && !tag.archivedAt && !tag.$deletedAt
								)
								const assigned = liveMemberships.find((item) =>
									tags.some(
										(tag) => tag.id === item.tagId && tag.key === draft.key && !tag.$deletedAt
									)
								)
								const tag =
									!draft.assigned && assigned
										? tags.find((tag) => tag.id === assigned.tagId)
										: matches[0]
								const occupied = tags.some((tag) => tag.id === draft.tagId)
								// A name-derived membership may still belong to a renamed or archived tag.
								// Keep that relationship (and native deletion) when deliberately reusing its name.
								const occupiedMembership = memberships.some(
									(item) => item.id === draft.membershipId
								)
								return {
									...facts,
									tag: tag ?? null,
									selectedTagId: tag?.id ?? (occupied ? facts.operationId : draft.tagId),
									selectedMembershipId:
										liveMemberships.find((item) => item.tagId === tag?.id)?.id ??
										(occupiedMembership || (occupied && !tag)
											? facts.operationId
											: draft.membershipId),
									matchingTagCount: matches.length,
									selectedMembershipIds: liveMemberships
										.filter((item) =>
											tags.some(
												(tag) => tag.id === item.tagId && tag.key === draft.key && !tag.$deletedAt
											)
										)
										.map((item) => item.id)
								}
							},
							insertVocabulary: (resource, facts) => {
								const draft = facts.draft
								if (draft.field !== 'tag') throw new Error('Missing tag identity')
								resource.tx.upsert(app.tags, facts.selectedTagId ?? draft.tagId, {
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
