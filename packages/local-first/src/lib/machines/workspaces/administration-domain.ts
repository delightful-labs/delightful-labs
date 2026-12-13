import type { AuthorityOperationDraft } from './authority-operation.js'
import { createAsyncLogic, setup, types } from 'xstate'
import type {
	TransactionDomainInput,
	NativeTransactionCall
} from '../../contracts/domain-transaction.js'
import type {
	WorkspaceAdministrationCapability,
	WorkspaceAdministrationIdentity
} from '../../contracts/workspace-invitation-authority.js'

export type AdministrationDraft<
	Request,
	Transaction,
	Write,
	Preparation = never
> = AuthorityOperationDraft<Request, Transaction, Write, Preparation>

function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Missing administration domain resource')
	return value
}

/** One read, one policy-selected plan, and one selected write batch. Native
 * acquisition, cancellation/drain, commit and rollback stay in the existing owner. */
export function createAdministrationDomain<
	Credentials,
	Request extends WorkspaceAdministrationIdentity,
	Transaction,
	Records,
	Receipt,
	Write,
	Plan,
	Preparation
>(
	capability: WorkspaceAdministrationCapability<
		Credentials,
		Request,
		Transaction,
		Records,
		Receipt,
		Write,
		Plan,
		Preparation
	>
) {
	type Input = TransactionDomainInput<
		AdministrationDraft<Request, Transaction, Write, Preparation>,
		Transaction,
		Receipt,
		WorkspaceAdministrationIdentity
	>
	type Context = {
		input: Input
		facts: { records: Records | undefined; plan: Plan | undefined; receipt: Receipt | undefined }
	}
	const read = createAsyncLogic<Records, Input>({
		run: async ({ input }) =>
			input.call(() =>
				capability.read(
					input.resource,
					input.attempt.draft.request,
					input.attempt.draft.admission.accountId
				)
			)
	})
	const stage = createAsyncLogic<
		Receipt,
		{ resource: Transaction; plan: Plan; call: NativeTransactionCall }
	>({
		run: async ({ input }) => input.call(() => capability.stage(input.resource, input.plan))
	})
	return setup({
		schemas: {
			input: types<Input>(),
			context: types<Context>(),
			output: types<Receipt>(),
			events: { STAGE: types() }
		},
		actors: { read, stage }
	}).createMachine({
		id: 'workspace-administration-domain',
		context: ({ input }) => ({
			input,
			facts: { records: undefined, plan: undefined, receipt: undefined }
		}),
		initial: 'reading',
		output: ({ context }) => required(context.facts.receipt),
		states: {
			reading: {
				invoke: {
					src: 'read',
					input: ({ context }) => context.input,
					onDone: ({ context, event }) => ({
						target: 'selectingPlan',
						context: { facts: { ...context.facts, records: event.output } }
					}),
					onError: ({ event }, enq) => {
						enq(() => {
							throw event.error
						})
					}
				}
			},
			selectingPlan: {
				always: ({ context }, enq) => {
					const draft = context.input.attempt.draft
					const assessment = capability.assess(
						required(context.facts.records),
						draft.request,
						draft.admission.accountId,
						draft.preparation
					)
					if (assessment.outcome === 'observed') {
						enq(() => context.input.owner.send({ type: 'PREPARED', assessment }))
						return { target: 'awaitingRollback' }
					}
					if (assessment.outcome === 'blocked') {
						enq(() => context.input.owner.send({ type: 'PREPARED', assessment }))
						return { target: 'awaitingRollback' }
					}
					return {
						target: 'prepared',
						context: { facts: { ...context.facts, records: undefined, plan: assessment.plan } }
					}
				}
			},
			prepared: {
				entry: ({ context }, enq) => {
					enq(() =>
						context.input.owner.send({ type: 'PREPARED', assessment: { outcome: 'eligible' } })
					)
				},
				on: { STAGE: { target: 'staging' } }
			},
			staging: {
				invoke: {
					src: 'stage',
					input: ({ context }) => ({
						resource: context.input.resource,
						call: context.input.call,
						plan: required(context.facts.plan)
					}),
					onDone: ({ event }) => ({
						target: 'done',
						context: { facts: { records: undefined, plan: undefined, receipt: event.output } }
					}),
					onError: ({ event }, enq) => {
						enq(() => {
							throw event.error
						})
					}
				}
			},
			awaitingRollback: {},
			done: { type: 'final' }
		}
	})
}
