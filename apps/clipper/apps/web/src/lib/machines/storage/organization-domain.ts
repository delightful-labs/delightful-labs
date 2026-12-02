import { types, createAsyncLogic } from 'xstate'
import type { OrganizationDraft } from './organize.js'
import type { TransactionResource } from '../../backend/jazz/transaction.js'
import { transactionDomainModel, domainContext } from './domain-model.js'
import type { DomainRead, DomainReceipt } from './domain-model.js'
export type OrganizationFacts = {
	draft: OrganizationDraft
	operationId: string
	document: unknown
	tag: unknown
	selectedTagId?: string | undefined
	selectedMembershipId?: string | undefined
	matchingTagCount?: number
	selectedMembershipIds?: string[]
}
type Mutation = (resource: TransactionResource, facts: OrganizationFacts) => void
export function createOrganizationDomain(io: {
	read: DomainRead<OrganizationDraft, OrganizationFacts>
	readTag: (resource: TransactionResource, facts: OrganizationFacts) => Promise<OrganizationFacts>
	insertVocabulary: Mutation
	insertTag: Mutation
	insertOrganization: Mutation
	receipt: DomainReceipt
}) {
	const model = transactionDomainModel(io.read, 'Article unavailable').extend({
		actors: {
			vocabulary: createAsyncLogic({
				run: ({ input }: { input: { resource: TransactionResource; facts: OrganizationFacts } }) =>
					io.readTag(input.resource, input.facts)
			})
		},
		states: {
			reading: {},
			readingTag: { schemas: { context: types<{ facts: OrganizationFacts }>() } },
			creatingTag: { schemas: { context: types<{ facts: OrganizationFacts }>() } },
			ready: { schemas: { context: types<{ facts: OrganizationFacts }>() } },
			insertTag: { schemas: { context: types<{ facts: OrganizationFacts }>() } },
			insertOrganization: { schemas: { context: types<{ facts: OrganizationFacts }>() } },
			blocked: {},
			done: {}
		},
		guards: {
			parentAvailable: (_, { facts }: { facts: OrganizationFacts }) => facts.document != null,
			tagAssignment: (_, { facts }: { facts: OrganizationFacts }) => facts.draft.field === 'tag',
			missingVocabulary: (_, { facts }: { facts: OrganizationFacts }) =>
				facts.tag == null && facts.draft.field === 'tag' && facts.draft.assigned,
			missingRemovalTarget: (_, { facts }: { facts: OrganizationFacts }) =>
				facts.draft.field === 'tag' &&
				!facts.draft.assigned &&
				!facts.selectedMembershipIds?.length,
			ambiguousVocabulary: (_, { facts }: { facts: OrganizationFacts }) =>
				facts.draft.field === 'tag' && facts.draft.assigned && (facts.matchingTagCount ?? 0) > 1
		},
		actions: {
			insertTag: (
				{
					context
				}: {
					context: import('./domain-model.js').DomainContext<OrganizationDraft, OrganizationFacts>
				},
				{ facts }: { facts: OrganizationFacts }
			) => io.insertTag(context.resource, facts),
			insertOrganization: (
				{
					context
				}: {
					context: import('./domain-model.js').DomainContext<OrganizationDraft, OrganizationFacts>
				},
				{ facts }: { facts: OrganizationFacts }
			) => io.insertOrganization(context.resource, facts)
		}
	})
	return model.createMachine({
		id: 'organization-domain',
		context: domainContext<OrganizationDraft, OrganizationFacts>,
		initial: 'reading',
		output: ({
			context
		}: {
			context: import('./domain-model.js').DomainContext<OrganizationDraft, OrganizationFacts>
		}) => io.receipt(context.resource),
		states: {
			reading: {
				invoke: {
					src: 'read',
					input: ({ context }) => context,
					onDone: (args) =>
						args.guards.parentAvailable(args, { facts: args.event.output })
							? {
									target: args.guards.tagAssignment(args, { facts: args.event.output })
										? 'readingTag'
										: 'ready',
									context: { facts: args.event.output }
								}
							: { target: 'blocked' }
				}
			},
			readingTag: {
				invoke: {
					src: 'vocabulary',
					input: ({ context }) => ({ resource: context.resource, facts: context.facts }),
					onDone: (args) =>
						args.guards.ambiguousVocabulary(args, { facts: args.event.output }) ||
						args.guards.missingRemovalTarget(args, { facts: args.event.output })
							? { target: 'blocked' }
							: { target: 'ready', context: { facts: args.event.output } }
				}
			},
			creatingTag: {
				entry: ({ context, self }, enq) => {
					enq(() => io.insertVocabulary(context.resource, context.facts))
					enq.sendTo(self, { type: 'STAGED' })
				},
				on: { STAGED: { target: 'insertTag' } }
			},
			ready: {
				entry: (args, enq) => {
					enq(() => args.actions.allow(args))
				},
				on: {
					STAGE: (args) => ({
						target: args.guards.tagAssignment(args, { facts: args.context.facts })
							? args.guards.missingVocabulary(args, { facts: args.context.facts })
								? 'creatingTag'
								: 'insertTag'
							: 'insertOrganization'
					})
				}
			},
			insertTag: {
				entry: (args, enq) => {
					enq(() => args.actions.insertTag(args, { facts: args.context.facts }))
					enq.sendTo(args.self, { type: 'STAGED' })
				},
				on: { STAGED: { target: 'done' } }
			},
			insertOrganization: {
				entry: (args, enq) => {
					enq(() => args.actions.insertOrganization(args, { facts: args.context.facts }))
					enq.sendTo(args.self, { type: 'STAGED' })
				},
				on: { STAGED: { target: 'done' } }
			},
			blocked: {
				entry: (args, enq) => {
					enq(() => args.actions.block(args))
				}
			},
			done: { type: 'final' }
		}
	})
}
