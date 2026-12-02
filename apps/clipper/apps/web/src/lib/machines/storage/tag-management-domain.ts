import { types } from 'xstate'
import { transactionDomainModel, domainContext } from './domain-model.js'
import type { DomainRead, DomainReceipt } from './domain-model.js'
import { tagKey } from '../../capture/tags.js'
import type { OrganizationDraft } from './organize.js'
import type { TransactionResource } from '../../backend/jazz/transaction.js'
export type TagManagementFacts = {
	draft: OrganizationDraft
	operationId: string
	tags: {
		id: string
		key: string
		archivedAt: Date | null
		deletedAt: Date | null
		membershipIds: string[]
	}[]
}
function refusal(facts: TagManagementFacts) {
	const { draft, tags } = facts
	const row = tags.find((tag) => tag.id === draft.id)
	const key =
		draft.field === 'tagName' || draft.field === 'tagCreate' ? tagKey(draft.value) : row?.key
	const collision = tags.some(
		(tag) =>
			(draft.field === 'tagCreate' || tag.id !== draft.id) &&
			!tag.deletedAt &&
			!tag.archivedAt &&
			tag.key === key
	)
	if (draft.field !== 'tagCreate' && (!row || row.deletedAt)) return 'unavailableReference'
	if (
		collision &&
		(draft.field === 'tagName' ||
			draft.field === 'tagCreate' ||
			(draft.field === 'tagArchived' && !draft.value))
	)
		return 'duplicateName'
	return undefined
}

/** The existing transaction owner retains commit, rollback and shutdown custody. */
export function createTagManagementDomain(io: {
	read: DomainRead<OrganizationDraft, TagManagementFacts>
	stage: (resource: TransactionResource, facts: TagManagementFacts) => void
	receipt: DomainReceipt
}) {
	return transactionDomainModel(io.read, 'Tag unavailable or name already in use')
		.extend({
			guards: {
				admissible: (_, { facts }: { facts: TagManagementFacts }) => refusal(facts) === undefined
			},
			states: {
				reading: {},
				ready: { schemas: { context: types<{ facts: TagManagementFacts }>() } },
				staging: { schemas: { context: types<{ facts: TagManagementFacts }>() } },
				blocked: { schemas: { context: types<{ facts: TagManagementFacts }>() } },
				done: {}
			}
		})
		.createMachine({
			id: 'tag-management-domain',
			context: domainContext<OrganizationDraft, TagManagementFacts>,
			initial: 'reading',
			output: ({ context }) => io.receipt(context.resource),
			states: {
				reading: {
					invoke: {
						src: 'read',
						input: ({ context }) => context,
						onDone: (args) =>
							args.guards.admissible(args, { facts: args.event.output })
								? { target: 'ready', context: { facts: args.event.output } }
								: { target: 'blocked', context: { facts: args.event.output } }
					}
				},
				ready: {
					entry: (args, enq) => {
						enq(() => args.actions.allow(args))
					},
					on: { STAGE: { target: 'staging' } }
				},
				staging: {
					entry: ({ context, self }, enq) => {
						enq(() => io.stage(context.resource, context.facts))
						enq.sendTo(self, { type: 'STAGED' })
					},
					on: { STAGED: { target: 'done' } }
				},
				blocked: {
					entry: (args, enq) => {
						enq.sendTo(args.context.owner, {
							type: 'PREPARED',
							assessment: {
								outcome: 'blocked',
								reason: refusal(args.context.facts) ?? 'unavailableReference'
							}
						})
					}
				},
				done: { type: 'final' }
			}
		})
}
