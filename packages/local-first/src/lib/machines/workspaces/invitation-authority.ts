export { createWorkspaceAdministrationMachine } from './workspace-administration.js'
import { matchesState, type StateValue, types, createAsyncLogic, setup } from 'xstate'

import type { EventPayload } from '../../contracts/machine-events.js'
import {
	createTransactionCustody,
	clearTransactionCustody,
	transactionCall,
	transactionCustodian,
	type TransactionCustody
} from './transaction-custody.js'
import type { InvitationDecision } from '../../contracts/workspace-invitation.js'
import type {
	InvitationAuthorityAdmission,
	InvitationAuthorityAssessment,
	InvitationAuthorityCapability,
	InvitationAuthorityEvent,
	InvitationAuthorityIdentity,
	InvitationAuthorityPlan,
	InvitationAuthorityPurpose,
	InvitationAuthorityRecords,
	InvitationAuthorityRequest,
	InvitationAuthorityResult,
	InvitationAuthorityStatus,
	InvitationAuthorityStatusRequest,
	InvitationAuthorityReviewRequest,
	InvitationAuthorityTransactions
} from '../../contracts/workspace-invitation-authority.js'
type Effect<Value> =
	| {
			outcome: 'succeeded'
			value: Value
	  }
	| {
			outcome: 'failed'
	  }
/** Normalize one effect's exception; never retain errors which could contain credentials or codes. */
async function effect<Value>(operation: () => Value | PromiseLike<Value>): Promise<Effect<Value>> {
	try {
		return { outcome: 'succeeded', value: await operation() }
	} catch {
		return { outcome: 'failed' }
	}
}
function required<Value>(value: Value | undefined): Value {
	if (value === undefined) throw new Error('Missing invitation authority resource')
	return value
}
function matchesWorkspaceAccount(
	record: {
		workspaceId: string
		accountId: string
	},
	workspaceId: string,
	accountId: string
): boolean {
	return record.workspaceId === workspaceId && record.accountId === accountId
}
/** Server-only resource owner. The host receives and owns any unresolved transaction handoff. */
export function createInvitationAuthorityMachine<
	Credentials,
	Transaction,
	Write,
	Role,
	Policy = undefined
>(capability: InvitationAuthorityCapability<Credentials, Transaction, Write, Role, Policy>) {
	type Input = {
		credentials: Credentials
		request:
			| InvitationAuthorityRequest
			| InvitationAuthorityStatusRequest
			| InvitationAuthorityReviewRequest
	}
	type Admission = Extract<
		InvitationAuthorityAdmission<Transaction, Write>,
		{
			outcome: 'admitted'
		}
	>
	type Transactions = InvitationAuthorityTransactions<Transaction, Write>
	type Result = InvitationAuthorityResult<Transaction, Write, Role>
	type Custody = TransactionCustody<
		Transaction,
		Readonly<{
			write: Write
		}>
	>
	type Context = {
		custody: Custody
		identity: InvitationAuthorityIdentity
		purpose: InvitationAuthorityPurpose
		request: InvitationAuthorityRequest | undefined
		admission: Admission | undefined
		records: InvitationAuthorityRecords<Role, Policy> | undefined
		assessment: InvitationAuthorityAssessment | undefined
		now: number | undefined
		plan: InvitationAuthorityPlan<Role, Policy> | undefined
		decision: InvitationDecision | undefined
		result: Result | undefined
		resources: {
			credentials: Credentials | undefined
			transaction: Transaction | undefined
			write: Write | undefined
		}
	}
	const records = (context: Context) => required(context.records)
	const invitation = (context: Context) => required(records(context).invitation ?? undefined)
	const admitted = (context: Context) => required(context.admission)
	const plan = (context: Context, membershipId: string): InvitationAuthorityPlan<Role, Policy> => ({
		...context.identity,
		accountId: admitted(context).accountId,
		workspaceId: invitation(context).workspaceId,
		membershipId,
		role: invitation(context).role,
		acceptedAt: required(context.now),
		membership: records(context).membership === null ? 'create' : 'existing',
		policy: records(context).policy
	})
	const decision = (context: Context, value: InvitationDecision): Partial<Context> => ({
		result: {
			...context.identity,
			outcome: 'completed',
			settlement: { kind: 'confirmed', decision: value }
		}
	})
	const status = (context: Context, value: InvitationAuthorityStatus): Partial<Context> => ({
		result: {
			...context.identity,
			outcome: 'reconciled',
			status: value,
			settlement: { kind: 'notStarted' }
		}
	})
	const actors = {
		custodian: transactionCustodian<
			Transaction,
			Readonly<{
				write: Write
			}>
		>(),
		admit: createAsyncLogic({
			run: ({
				input
			}: {
				input: {
					credentials: Credentials
				}
			}) => effect(() => capability.admit(input.credentials))
		}),
		open: createAsyncLogic({
			run: ({
				input
			}: {
				input: {
					transactions: Transactions
					custody: Custody
				}
			}) => {
				input.custody.bindRetainer((receipt) => input.transactions.retainDetached(receipt))
				const call = transactionCall(input.custody, () => input.transactions.open())
				input.custody.recordAcquisition(call)
				return effect(() => call)
			}
		}),
		read: createAsyncLogic({
			run: ({
				input
			}: {
				input: {
					transaction: Transaction
					custody: Custody
					identity: InvitationAuthorityIdentity
					purpose: InvitationAuthorityPurpose
					accountId: string
				}
			}) =>
				effect(() =>
					transactionCall(input.custody, () =>
						capability.read(input.transaction, input.identity, input.accountId, input.purpose)
					)
				)
		}),
		verify: createAsyncLogic({
			run: ({
				input
			}: {
				input: {
					code: string
					digest: string
				}
			}) => effect(() => capability.verifyCode(input.code, input.digest))
		}),
		clock: createAsyncLogic({ run: () => effect(() => capability.now()) }),
		assess: createAsyncLogic({
			run: ({
				input
			}: {
				input: { records: InvitationAuthorityRecords<Role, Policy>; accountId: string }
			}) => effect(() => capability.assess(input.records, input.accountId))
		}),
		prepare: createAsyncLogic({ run: () => effect(() => capability.newMembershipId()) }),
		describe: createAsyncLogic({
			run: ({ input }: { input: InvitationAuthorityRecords<Role, Policy> }) =>
				effect(() => capability.describe?.(input) ?? null)
		}),
		stage: createAsyncLogic({
			run: ({
				input
			}: {
				input: {
					transaction: Transaction
					plan: InvitationAuthorityPlan<Role, Policy>
					custody: Custody
				}
			}) =>
				effect(() =>
					transactionCall(input.custody, () => capability.stage(input.transaction, input.plan))
				)
		}),
		commit: createAsyncLogic({
			run: ({
				input
			}: {
				input: {
					transactions: Transactions
					transaction: Transaction
					custody: Custody
				}
			}) => {
				const call = transactionCall(input.custody, () =>
					input.transactions.commit(input.transaction)
				)
				input.custody.recordCommit(call)
				return effect(() => call)
			}
		}),
		confirm: createAsyncLogic({
			run: ({
				input
			}: {
				input: {
					transactions: Transactions
					write: Write
					custody: Custody
				}
			}) =>
				effect(() => transactionCall(input.custody, () => input.transactions.confirm(input.write)))
		}),
		rollback: createAsyncLogic({
			run: ({
				input
			}: {
				input: {
					transactions: Transactions
					transaction: Transaction
					custody: Custody
				}
			}) =>
				effect(() =>
					transactionCall(input.custody, () => input.transactions.rollback(input.transaction))
				)
		})
	}
	const patches = {
		clear: (_args: { context: Context }): Partial<Context> => ({
			request: undefined,
			admission: undefined,
			records: undefined,
			assessment: undefined,
			now: undefined,
			plan: undefined,
			decision: undefined,
			resources: {
				..._args.context.resources,
				credentials: undefined,
				transaction: undefined,
				write: undefined
			}
		}),
		failure: ({ context }: { context: Context }): Partial<Context> => ({
			result: {
				...context.identity,
				outcome: 'failed',
				settlement: { kind: 'notStarted' }
			}
		}),
		unresolved: ({ context }: { context: Context }): Partial<Context> => ({
			result: {
				...context.identity,
				outcome: 'failed',
				settlement: {
					kind: 'unknown',
					retained: {
						accountId: admitted(context).accountId,
						transaction: required(context.resources.transaction),
						write: context.resources.write,
						access: {
							confirm: admitted(context).transactions.confirm.bind(admitted(context).transactions),
							rollback: admitted(context).transactions.rollback.bind(admitted(context).transactions)
						}
					}
				}
			}
		})
	}
	const model = setup({
		schemas: {
			context: types<Context>(),
			events: {
				CANCEL: types<EventPayload<InvitationAuthorityEvent, 'CANCEL'>>(),
				SHUTDOWN: types<EventPayload<InvitationAuthorityEvent, 'SHUTDOWN'>>()
			},
			input: types<Input>(),
			output: types<Result>()
		},
		actors,
		actions: {
			releaseCustody: ({ context }: { context: Context }) =>
				clearTransactionCustody(context.custody)
		},
		guards: {
			closing: ({ value }: { value: StateValue }) =>
				matchesState({ running: { control: 'closing' } }, value),
			cancelling: ({ value }: { value: StateValue }) =>
				matchesState({ running: { control: 'cancelling' } }, value)
		}
	})
	const transactionInput = ({ context }: { context: Context }) => ({
		custody: context.custody,
		transactions: admitted(context).transactions,
		transaction: required(context.resources.transaction)
	})
	type CompletionEntry = Extract<
		NonNullable<Parameters<typeof model.createStateConfig>[0]['entry']>,
		(...args: never[]) => unknown
	>
	type CompletionArgs = Pick<Parameters<CompletionEntry>[0], 'context' | 'actions'>
	type CompletionQueue = Parameters<CompletionEntry>[1]
	const finalizers = {
		settled: (args, enq) => {
			enq(args.actions.releaseCustody, args)
			return { context: patches.clear(args) satisfies Partial<Context> }
		},
		cancelled: (args, enq) => {
			let context = args.context
			let patch = {}
			patch = {
				...patch,
				result: {
					...context.identity,
					outcome: 'cancelled',
					settlement: context.result?.settlement ?? { kind: 'notStarted' }
				}
			}
			context = { ...args.context, ...patch }
			enq(args.actions.releaseCustody, { ...args, context })
			patch = { ...patch, ...patches.clear({ ...args, context }) }
			context = { ...args.context, ...patch }
			return { context: patch satisfies Partial<Context> }
		},
		closed: (args, enq) => {
			let context = args.context
			let patch = {}
			patch = {
				...patch,
				result: {
					...context.identity,
					outcome: 'closed',
					settlement: context.result?.settlement ?? { kind: 'notStarted' }
				}
			}
			context = { ...args.context, ...patch }
			enq(args.actions.releaseCustody, { ...args, context })
			patch = { ...patch, ...patches.clear({ ...args, context }) }
			context = { ...args.context, ...patch }
			return { context: patch satisfies Partial<Context> }
		}
	} satisfies Record<
		string,
		(
			args: CompletionArgs,
			enq: CompletionQueue
		) => void | {
			context?: Partial<Context>
		}
	>

	return model.createMachine({
		id: 'invitation-authority',
		initial: 'running',
		context: ({ input }) => ({
			custody: createTransactionCustody<
				Transaction,
				Readonly<{
					write: Write
				}>
			>(),
			identity: {
				operationId: input.request.operationId,
				invitationId: input.request.invitationId
			},
			purpose: 'kind' in input.request ? input.request.kind : 'redeem',
			request: 'code' in input.request ? { ...input.request } : undefined,
			admission: undefined,
			records: undefined,
			assessment: undefined,
			now: undefined,
			plan: undefined,
			decision: undefined,
			result: undefined,
			resources: {
				credentials: input.credentials,
				transaction: undefined,
				write: undefined
			}
		}),
		output: ({ context }) => required(context.result),
		states: {
			running: {
				type: 'parallel',
				invoke: {
					src: actors.custodian,
					input: ({ context, self }) => ({ custody: context.custody, owner: self }),
					onError: (args, enq) => {
						enq(() => {
							throw new Error('Transaction custody failed')
						})
					}
				},
				states: {
					control: {
						initial: 'active',
						states: {
							active: { on: { CANCEL: { target: 'cancelling' }, SHUTDOWN: { target: 'closing' } } },
							cancelling: { on: { CANCEL: {}, SHUTDOWN: { target: 'closing' } } },
							closing: { on: { CANCEL: {}, SHUTDOWN: {} } }
						}
					},
					work: {
						initial: 'validating',
						states: {
							validating: {
								always: (args) => {
									const { context } = args
									if (
										context.identity.operationId.trim() &&
										context.identity.invitationId.trim() &&
										(context.purpose === 'status' || context.request?.code.trim())
									) {
										return { target: 'admitting' }
									}
									return {
										target: 'finishing',
										context: {
											result: {
												...context.identity,
												outcome: 'invalidRequest',
												settlement: { kind: 'notStarted' }
											}
										} satisfies Partial<Context>
									}
								}
							},
							admitting: {
								invoke: {
									src: actors.admit,
									input: ({ context }) => ({
										credentials: required(context.resources.credentials)
									}),
									onDone: (args) => {
										const { event } = args
										if (
											event.output.outcome === 'succeeded' &&
											event.output.value.outcome === 'admitted'
										) {
											return {
												target: 'checkingAdmission',
												context: {
													admission:
														event.output.outcome === 'succeeded' &&
														event.output.value.outcome === 'admitted'
															? event.output.value
															: undefined,
													resources: {
														...args.context.resources,
														credentials: undefined
													}
												} satisfies Partial<Context>
											}
										}
										return {
											target: 'finishing',
											context: {
												result: {
													...args.context.identity,
													outcome:
														event.output.outcome === 'succeeded' &&
														event.output.value.outcome === 'unauthenticated'
															? 'unauthenticated'
															: 'unavailable',
													settlement: { kind: 'notStarted' }
												},
												resources: {
													...args.context.resources,
													credentials: undefined
												}
											} satisfies Partial<Context>
										}
									},
									onError: (args) => {
										return {
											target: 'finishing',
											context: {
												result: {
													...args.context.identity,
													outcome: 'unavailable',
													settlement: { kind: 'notStarted' }
												},
												resources: {
													...args.context.resources,
													credentials: undefined
												}
											} satisfies Partial<Context>
										}
									}
								}
							},
							checkingAdmission: {
								type: 'choice',
								choice: (args) => {
									if (args.guards.closing(args)) {
										return { target: 'finishing' }
									}
									if (args.guards.cancelling(args)) {
										return { target: 'finishing' }
									}
									return { target: 'acquiring' }
								}
							},
							acquiring: {
								invoke: {
									src: actors.open,
									input: ({ context }) => ({
										transactions: admitted(context).transactions,
										custody: context.custody
									}),
									onDone: (args) => {
										const { event } = args
										if (event.output.outcome === 'succeeded') {
											return {
												target: 'checkingAcquisition',
												context: {
													resources: {
														...args.context.resources,
														transaction:
															event.output.outcome === 'succeeded' ? event.output.value : undefined
													}
												} satisfies Partial<Context>
											}
										}
										return {
											target: 'finishing',
											context: patches.failure(args) satisfies Partial<Context>
										}
									},
									onError: (args) => {
										return {
											target: 'finishing',
											context: patches.failure(args) satisfies Partial<Context>
										}
									}
								}
							},
							checkingAcquisition: {
								type: 'choice',
								choice: (args) => {
									if (args.guards.closing(args)) {
										return { target: 'rollingBack' }
									}
									if (args.guards.cancelling(args)) {
										return { target: 'rollingBack' }
									}
									return { target: 'reading' }
								}
							},
							reading: {
								invoke: {
									src: actors.read,
									input: ({ context }) => ({
										transaction: required(context.resources.transaction),
										custody: context.custody,
										identity: context.identity,
										purpose: context.purpose,
										accountId: admitted(context).accountId
									}),
									onDone: (args) => {
										const { event } = args
										if (
											event.output.outcome === 'succeeded' &&
											event.output.value.outcome === 'observed'
										) {
											return {
												target: 'correlating',
												context: {
													records:
														event.output.outcome === 'succeeded' &&
														event.output.value.outcome === 'observed'
															? event.output.value.records
															: undefined
												} satisfies Partial<Context>
											}
										}
										return {
											target: 'rollingBack',
											context: patches.failure(args) satisfies Partial<Context>
										}
									},
									onError: (args) => {
										return {
											target: 'rollingBack',
											context: patches.failure(args) satisfies Partial<Context>
										}
									}
								}
							},
							correlating: {
								always: (args) => {
									if (args.guards.closing(args)) {
										return { target: 'rollingBack' }
									}
									if (args.guards.cancelling(args)) {
										return { target: 'rollingBack' }
									}
									if (args.context.purpose === 'status') return { target: 'correlatingStatus' }
									if (
										(({ context }: typeof args) =>
											records(context).invitation?.id !== context.identity.invitationId)(args)
									) {
										let context = args.context
										let patch: Partial<Context> = {}
										patch = {
											...patch,
											...((args: { context: Context }): Partial<Context> => ({
												result: {
													...args.context.identity,
													outcome: 'completed',
													settlement: {
														kind: 'confirmed',
														decision: (({
															context: _context
														}: {
															context: Context
														}): {
															decision: InvitationDecision
														} => ({
															decision: { outcome: 'invalid' }
														}))(args).decision
													}
												}
											}))({ ...args, context })
										}
										context = { ...args.context, ...patch }
										return {
											target: 'rollingBack',
											context: patch satisfies Partial<Context>
										}
									}
									if (
										(({ context }: typeof args) => {
											const member = records(context).membership
											return (
												member !== null &&
												!matchesWorkspaceAccount(
													member,
													invitation(context).workspaceId,
													admitted(context).accountId
												)
											)
										})(args)
									) {
										let context = args.context
										let patch: Partial<Context> = {}
										patch = {
											...patch,
											...((args: { context: Context }) => patches.failure(args))({
												...args,
												context
											})
										}
										context = { ...args.context, ...patch }
										return {
											target: 'rollingBack',
											context: patch satisfies Partial<Context>
										}
									}
									if (
										(({ context }: typeof args) => {
											const evidence = records(context).evidence
											return (
												evidence !== null &&
												(evidence.operationId !== context.identity.operationId ||
													evidence.invitationId !== context.identity.invitationId ||
													!matchesWorkspaceAccount(
														evidence,
														invitation(context).workspaceId,
														admitted(context).accountId
													))
											)
										})(args)
									) {
										let context = args.context
										let patch: Partial<Context> = {}
										patch = {
											...patch,
											...((args: { context: Context }) => patches.failure(args))({
												...args,
												context
											})
										}
										context = { ...args.context, ...patch }
										return {
											target: 'rollingBack',
											context: patch satisfies Partial<Context>
										}
									}
									return { target: 'verifyingCode' }
								}
							},
							correlatingStatus: {
								always: ({ context }) => {
									const snapshot = records(context)
									const evidence = snapshot.evidence
									if (snapshot.invitation !== null)
										return { target: 'rollingBack', context: patches.failure({ context }) }
									if (!evidence)
										return {
											target: 'rollingBack',
											context: status(context, { outcome: 'unresolved' })
										}
									if (
										evidence.operationId !== context.identity.operationId ||
										evidence.invitationId !== context.identity.invitationId ||
										evidence.accountId !== admitted(context).accountId ||
										!evidence.workspaceId.trim() ||
										!evidence.membershipId.trim() ||
										(snapshot.membership !== null &&
											!matchesWorkspaceAccount(
												snapshot.membership,
												evidence.workspaceId,
												admitted(context).accountId
											))
									)
										return { target: 'rollingBack', context: patches.failure({ context }) }
									return { target: 'assessingAuthority' }
								}
							},
							checkingStatusAccess: {
								always: (args) => {
									if (args.guards.closing(args) || args.guards.cancelling(args))
										return { target: 'rollingBack' }
									const { context } = args
									const evidence = required(records(context).evidence ?? undefined)
									if (
										required(context.assessment).access === 'accepted' &&
										records(context).membership?.id === evidence.membershipId
									)
										return {
											target: 'rollingBack',
											context: status(context, {
												outcome: 'accepted',
												workspaceId: evidence.workspaceId,
												membershipId: evidence.membershipId
											})
										}
									return {
										target: 'rollingBack',
										context: status(context, { outcome: 'accessEnded' })
									}
								}
							},
							verifyingCode: {
								invoke: {
									src: 'verify',
									input: ({ context }) => ({
										code: required(context.request).code,
										digest: invitation(context).codeDigest
									}),
									onDone: (args) => {
										if (
											(({ event }: typeof args) =>
												event.output.outcome === 'succeeded' && event.output.value === true)(args)
										) {
											let _context = args.context
											let patch: Partial<Context> = {}
											patch = {
												...patch,
												request: undefined
											}
											_context = { ...args.context, ...patch }
											return {
												target: 'assessingAuthority',
												context: patch satisfies Partial<Context>
											}
										}
										if ((({ event }: typeof args) => event.output.outcome === 'succeeded')(args)) {
											let context = args.context
											let patch: Partial<Context> = {}
											patch = {
												...patch,
												...((args: { context: Context }): Partial<Context> => ({
													result: {
														...args.context.identity,
														outcome: 'completed',
														settlement: {
															kind: 'confirmed',
															decision: (({
																context: _context
															}: {
																context: Context
															}): {
																decision: InvitationDecision
															} => ({
																decision: { outcome: 'invalid' }
															}))(args).decision
														}
													}
												}))({ ...args, context })
											}
											context = { ...args.context, ...patch }
											patch = {
												...patch,
												request: undefined
											}
											context = { ...args.context, ...patch }
											return {
												target: 'rollingBack',
												context: patch satisfies Partial<Context>
											}
										}
										let context = args.context
										let patch: Partial<Context> = {}
										patch = {
											...patch,
											...((args: { context: Context }) => patches.failure(args))({
												...args,
												context
											})
										}
										context = { ...args.context, ...patch }
										patch = {
											...patch,
											request: undefined
										}
										context = { ...args.context, ...patch }
										return {
											target: 'rollingBack',
											context: patch satisfies Partial<Context>
										}
									},
									onError: (args) => {
										return {
											target: 'rollingBack',
											context: {
												...patches.failure(args),
												request: undefined
											} satisfies Partial<Context>
										}
									}
								}
							},
							assessingAuthority: {
								invoke: {
									src: 'assess',
									input: ({ context }) => ({
										records: records(context),
										accountId: admitted(context).accountId
									}),
									onDone: (args) => {
										if (args.guards.closing(args) || args.guards.cancelling(args))
											return { target: 'rollingBack' }
										const output = args.event.output
										if (
											output.outcome !== 'succeeded' ||
											(output.value.access === 'accepted' &&
												records(args.context).membership === null)
										)
											return { target: 'rollingBack', context: patches.failure(args) }
										return {
											target:
												args.context.purpose === 'status'
													? 'checkingStatusAccess'
													: 'checkingEvidence',
											context: { assessment: output.value }
										}
									},
									onError: (args) => ({ target: 'rollingBack', context: patches.failure(args) })
								}
							},
							checkingEvidence: {
								always: (args) => {
									if (args.guards.closing(args)) {
										return { target: 'rollingBack' }
									}
									if (args.guards.cancelling(args)) {
										return { target: 'rollingBack' }
									}
									if (
										(({ context }: typeof args) => {
											const snapshot = records(context)
											return (
												snapshot.evidence !== null &&
												required(context.assessment).access === 'accepted' &&
												snapshot.membership?.id === snapshot.evidence.membershipId
											)
										})(args)
									) {
										let context = args.context
										let patch: Partial<Context> = {}
										patch = {
											...patch,
											...((args: { context: Context }): Partial<Context> => ({
												result: {
													...args.context.identity,
													outcome: 'completed',
													settlement: {
														kind: 'confirmed',
														decision: (({
															context
														}: {
															context: Context
														}): {
															decision: InvitationDecision
														} => ({
															decision: ((context) => ({
																outcome: 'joined',
																membershipId: required(records(context).evidence ?? undefined)
																	.membershipId
															}))(context)
														}))(args).decision
													}
												}
											}))({ ...args, context })
										}
										context = { ...args.context, ...patch }
										return {
											target: 'rollingBack',
											context: patch satisfies Partial<Context>
										}
									}
									if (
										(({ context }: typeof args) => required(context.records).evidence !== null)(
											args
										)
									) {
										let context = args.context
										let patch: Partial<Context> = {}
										patch = {
											...patch,
											...((args: { context: Context }): Partial<Context> => ({
												result: {
													...args.context.identity,
													outcome: 'completed',
													settlement: {
														kind: 'confirmed',
														decision: (({
															context: _context
														}: {
															context: Context
														}): {
															decision: InvitationDecision
														} => ({
															decision: { outcome: 'denied' }
														}))(args).decision
													}
												}
											}))({ ...args, context })
										}
										context = { ...args.context, ...patch }
										return {
											target: 'rollingBack',
											context: patch satisfies Partial<Context>
										}
									}
									return { target: 'checkingMembership' }
								}
							},
							checkingMembership: {
								always: ({ context }) => {
									if (context.purpose === 'review') return { target: 'checkingRevocation' }
									const member = records(context).membership
									if (required(context.assessment).access === 'accepted' && member)
										return {
											target: 'rollingBack',
											context: decision(context, {
												outcome: 'alreadyMember',
												membershipId: member.id
											})
										}
									return { target: 'checkingRevocation' }
								}
							},
							checkingRevocation: {
								always: (args) => {
									if ((({ context }: typeof args) => invitation(context).revoked)(args)) {
										let context = args.context
										let patch: Partial<Context> = {}
										patch = {
											...patch,
											...((args: { context: Context }): Partial<Context> => ({
												result: {
													...args.context.identity,
													outcome: 'completed',
													settlement: {
														kind: 'confirmed',
														decision: (({
															context: _context
														}: {
															context: Context
														}): {
															decision: InvitationDecision
														} => ({
															decision: { outcome: 'revoked' }
														}))(args).decision
													}
												}
											}))({ ...args, context })
										}
										context = { ...args.context, ...patch }
										return {
											target: 'rollingBack',
											context: patch satisfies Partial<Context>
										}
									}
									return { target: 'readingClock' }
								}
							},
							readingClock: {
								invoke: {
									src: actors.clock,
									onDone: (args) => {
										const { event } = args
										if (
											event.output.outcome === 'succeeded' &&
											Number.isFinite(event.output.value)
										) {
											return {
												target: 'checkingExpiry',
												context: {
													now: event.output.outcome === 'succeeded' ? event.output.value : undefined
												} satisfies Partial<Context>
											}
										}
										return {
											target: 'rollingBack',
											context: patches.failure(args) satisfies Partial<Context>
										}
									},
									onError: (args) => {
										return {
											target: 'rollingBack',
											context: patches.failure(args) satisfies Partial<Context>
										}
									}
								}
							},
							checkingExpiry: {
								always: (args) => {
									if (args.guards.closing(args)) {
										return { target: 'rollingBack' }
									}
									if (args.guards.cancelling(args)) {
										return { target: 'rollingBack' }
									}
									if (
										(({ context }: typeof args) => {
											const expiresAt = invitation(context).expiresAt
											return expiresAt !== null && !Number.isFinite(expiresAt)
										})(args)
									) {
										let context = args.context
										let patch: Partial<Context> = {}
										patch = {
											...patch,
											...((args: { context: Context }) => patches.failure(args))({
												...args,
												context
											})
										}
										context = { ...args.context, ...patch }
										return {
											target: 'rollingBack',
											context: patch satisfies Partial<Context>
										}
									}
									if (
										(({ context }: typeof args) => {
											const expiresAt = invitation(context).expiresAt
											return expiresAt !== null && required(context.now) >= expiresAt
										})(args)
									) {
										let context = args.context
										let patch: Partial<Context> = {}
										patch = {
											...patch,
											...((args: { context: Context }): Partial<Context> => ({
												result: {
													...args.context.identity,
													outcome: 'completed',
													settlement: {
														kind: 'confirmed',
														decision: (({
															context: _context
														}: {
															context: Context
														}): {
															decision: InvitationDecision
														} => ({
															decision: { outcome: 'expired' }
														}))(args).decision
													}
												}
											}))({ ...args, context })
										}
										context = { ...args.context, ...patch }
										return {
											target: 'rollingBack',
											context: patch satisfies Partial<Context>
										}
									}
									return { target: 'checkingConsumption' }
								}
							},
							checkingConsumption: {
								always: (args) => {
									if ((({ context }: typeof args) => invitation(context).consumed !== null)(args)) {
										let context = args.context
										let patch: Partial<Context> = {}
										patch = {
											...patch,
											...((args: { context: Context }): Partial<Context> => ({
												result: {
													...args.context.identity,
													outcome: 'completed',
													settlement: {
														kind: 'confirmed',
														decision: (({
															context: _context
														}: {
															context: Context
														}): {
															decision: InvitationDecision
														} => ({
															decision: { outcome: 'used' }
														}))(args).decision
													}
												}
											}))({ ...args, context })
										}
										context = { ...args.context, ...patch }
										return {
											target: 'rollingBack',
											context: patch satisfies Partial<Context>
										}
									}
									return { target: 'checkingAuthority' }
								}
							},
							checkingAuthority: {
								always: (args) => {
									const authority = required(args.context.assessment).authority
									if (authority === 'unavailable')
										return { target: 'rollingBack', context: patches.failure(args) }
									if (authority === 'denied')
										return {
											target: 'rollingBack',
											context: decision(args.context, { outcome: 'denied' })
										}
									if (args.context.purpose === 'review') return { target: 'describing' }
									const member = records(args.context).membership
									if (member)
										return { target: 'staging', context: { plan: plan(args.context, member.id) } }
									return { target: 'preparing' }
								}
							},
							describing: {
								invoke: {
									src: 'describe',
									input: ({ context }) => records(context),
									onDone: (args) => {
										if (args.guards.closing(args) || args.guards.cancelling(args))
											return { target: 'rollingBack' }
										const output = args.event.output
										if (output.outcome !== 'succeeded' || !output.value)
											return { target: 'rollingBack', context: patches.failure(args) }
										const offer = invitation(args.context)
										return {
											target: 'rollingBack',
											context: {
												result: {
													...args.context.identity,
													outcome: 'reviewed',
													review: {
														workspaceId: offer.workspaceId,
														scopeId: output.value.scopeId,
														subjectName: output.value.subjectName,
														role: offer.role,
														expiresAt: offer.expiresAt
													},
													settlement: { kind: 'notStarted' }
												}
											}
										}
									},
									onError: (args) => ({ target: 'rollingBack', context: patches.failure(args) })
								}
							},
							preparing: {
								invoke: {
									src: actors.prepare,
									onDone: (args) => {
										const { event } = args
										if (args.guards.closing(args)) {
											return { target: 'rollingBack' }
										}
										if (args.guards.cancelling(args)) {
											return { target: 'rollingBack' }
										}
										if (
											event.output.outcome === 'succeeded' &&
											Boolean(event.output.value.trim())
										) {
											return {
												target: 'staging',
												context: {
													plan: plan(args.context, event.output.value)
												} satisfies Partial<Context>
											}
										}
										return {
											target: 'rollingBack',
											context: ((args) => patches.failure(args))(args) satisfies Partial<Context>
										}
									},
									onError: (args) => {
										return {
											target: 'rollingBack',
											context: patches.failure(args) satisfies Partial<Context>
										}
									}
								}
							},
							staging: {
								invoke: {
									src: actors.stage,
									input: ({ context }) => ({
										transaction: required(context.resources.transaction),
										custody: context.custody,
										plan: required(context.plan)
									}),
									onDone: (args) => {
										if (args.guards.closing(args)) {
											return { target: 'rollingBack' }
										}
										if (args.guards.cancelling(args)) {
											return { target: 'rollingBack' }
										}
										if (args.event.output.outcome === 'succeeded') {
											return {
												target: 'committing',
												context: {
													decision: {
														outcome: 'joined',
														membershipId: required(args.context.plan).membershipId
													}
												} satisfies Partial<Context>
											}
										}
										return {
											target: 'rollingBack',
											context: ((args) => patches.failure(args))(args) satisfies Partial<Context>
										}
									},
									onError: (args) => {
										return {
											target: 'rollingBack',
											context: patches.failure(args) satisfies Partial<Context>
										}
									}
								}
							},
							committing: {
								invoke: {
									src: actors.commit,
									input: transactionInput,
									onDone: (args) => {
										const { event } = args
										if (event.output.outcome === 'succeeded') {
											return {
												target: 'confirming',
												context: {
													resources: {
														...args.context.resources,
														write:
															event.output.outcome === 'succeeded'
																? event.output.value.write
																: undefined
													}
												} satisfies Partial<Context>
											}
										}
										return {
											target: 'finishing',
											context: patches.unresolved(args) satisfies Partial<Context>
										}
									},
									onError: (args) => {
										return {
											target: 'finishing',
											context: patches.unresolved(args) satisfies Partial<Context>
										}
									}
								}
							},
							confirming: {
								invoke: {
									src: actors.confirm,
									input: ({ context }) => ({
										custody: context.custody,
										transactions: admitted(context).transactions,
										write: required(context.resources.write)
									}),
									onDone: (args, enq) => {
										const { context } = args
										if (args.event.output.outcome === 'succeeded') {
											enq(({ context }) => clearTransactionCustody(context.custody), args)
											return {
												target: 'finishing',
												context: {
													result: {
														...context.identity,
														outcome: 'completed',
														settlement: {
															kind: 'confirmed',
															decision: required(context.decision)
														}
													}
												} satisfies Partial<Context>
											}
										}
										return {
											target: 'finishing',
											context: patches.unresolved(args) satisfies Partial<Context>
										}
									},
									onError: (args) => {
										return {
											target: 'finishing',
											context: patches.unresolved(args) satisfies Partial<Context>
										}
									}
								}
							},
							rollingBack: {
								invoke: {
									src: actors.rollback,
									input: transactionInput,
									onDone: (args, enq) => {
										const { event } = args
										if (event.output.outcome === 'succeeded' && event.output.value === true) {
											enq(() => clearTransactionCustody(args.context.custody))
											return { target: 'finishing' }
										}
										return {
											target: 'finishing',
											context: patches.unresolved(args) satisfies Partial<Context>
										}
									},
									onError: (args) => {
										return {
											target: 'finishing',
											context: patches.unresolved(args) satisfies Partial<Context>
										}
									}
								}
							},
							finishing: {
								entry: (args, enq) => {
									enq(args.actions.releaseCustody, args)
								},
								always: (args) => {
									if (matchesState({ running: { control: 'closing' } }, args.value)) {
										return {
											target: '#invitation-authority.closed'
										}
									}
									if (matchesState({ running: { control: 'cancelling' } }, args.value)) {
										return {
											target: '#invitation-authority.cancelled'
										}
									}

									return {
										target: '#invitation-authority.settled'
									}
								}
							}
						}
					}
				}
			},
			settled: {
				type: 'final',
				entry: finalizers.settled
			},
			cancelled: {
				type: 'final',
				entry: finalizers.cancelled
			},
			closed: {
				type: 'final',
				entry: finalizers.closed
			}
		}
	})
}
