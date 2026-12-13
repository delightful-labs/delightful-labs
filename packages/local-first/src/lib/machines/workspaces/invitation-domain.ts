import { createAsyncLogic, matchesState, setup, types } from 'xstate'
import type {
	TransactionDomainInput,
	NativeTransactionCall
} from '../../contracts/domain-transaction.js'
import type { InvitationDecision } from '../../contracts/workspace-invitation.js'
import type {
	InvitationAuthorityCapability,
	InvitationAuthorityIdentity,
	InvitationAuthorityRequest,
	InvitationAuthorityReviewRequest,
	InvitationAuthorityStatusRequest,
	InvitationAuthorityRecords,
	InvitationAuthorityAssessment,
	InvitationAuthorityPlan,
	InvitationAuthorityResult
} from '../../contracts/workspace-invitation-authority.js'
import type { AuthorityOperationDraft } from './authority-operation.js'

export type InvitationOperationRequest =
	| InvitationAuthorityRequest
	| InvitationAuthorityReviewRequest
	| InvitationAuthorityStatusRequest
export type InvitationReceipt<Role> = Extract<
	InvitationAuthorityResult<never, never, Role>,
	{ outcome: 'reviewed' | 'reconciled' | 'completed' }
>
export function invitationPurpose(request: InvitationOperationRequest) {
	if ('kind' in request) return request.kind
	return 'redeem'
}
function required<T>(value: T | null | undefined): T {
	if (value === null || value === undefined) throw new Error('Missing invitation fact')
	return value
}
function matchesSubject(
	record: { workspaceId: string; accountId: string },
	workspaceId: string,
	accountId: string
) {
	return record.workspaceId === workspaceId && record.accountId === accountId
}
function matchingEvidence<Role, Policy>(
	records: InvitationAuthorityRecords<Role, Policy>,
	identity: InvitationAuthorityIdentity,
	accountId: string,
	workspaceId: string
) {
	const evidence = records.evidence
	return (
		evidence === null ||
		(evidence.operationId === identity.operationId &&
			evidence.invitationId === identity.invitationId &&
			matchesSubject(evidence, workspaceId, accountId))
	)
}

/** Shared invitation decisions inside the existing transaction owner. This child
 * never acquires, commits or rolls back. Read results and write plans use the
 * same preparation protocol as administration in every consumer. */
export function createInvitationDomain<Credentials, Transaction, Write, Role, Policy>(
	capability: InvitationAuthorityCapability<Credentials, Transaction, Write, Role, Policy>
) {
	type Receipt = InvitationReceipt<Role>
	type Draft = AuthorityOperationDraft<InvitationOperationRequest, Transaction, Write>
	type Input = TransactionDomainInput<Draft, Transaction, Receipt, InvitationAuthorityIdentity>
	type Context = {
		input: Input
		facts: {
			records: InvitationAuthorityRecords<Role, Policy> | undefined
			assessment: InvitationAuthorityAssessment | undefined
			now: number | undefined
			plan: InvitationAuthorityPlan<Role, Policy> | undefined
			receipt: Receipt | undefined
		}
	}
	const records = (context: Context) => required(context.facts.records)
	const offer = (context: Context) => required(records(context).invitation)
	const accountId = (context: Context) => context.input.attempt.draft.admission.accountId
	const identity = (context: Context): InvitationAuthorityIdentity => ({
		operationId: context.input.attempt.operationId,
		invitationId: context.input.attempt.invitationId
	})
	const purpose = (context: Context) => invitationPurpose(context.input.attempt.draft.request)
	const interrupted = (value: import('xstate').StateValue) =>
		!matchesState({ running: { control: 'active' } }, value)
	const decision = (context: Context, value: InvitationDecision) => ({
		facts: {
			...context.facts,
			receipt: {
				...identity(context),
				outcome: 'completed',
				settlement: { kind: 'confirmed', decision: value }
			} satisfies Receipt
		}
	})
	function plan(context: Context, membershipId: string): InvitationAuthorityPlan<Role, Policy> {
		return {
			...identity(context),
			accountId: accountId(context),
			workspaceId: offer(context).workspaceId,
			membershipId,
			role: offer(context).role,
			acceptedAt: required(context.facts.now),
			membership: records(context).membership === null ? 'create' : 'existing',
			policy: records(context).policy
		}
	}
	const read = createAsyncLogic({
		run: async ({ input }: { input: Input }) =>
			input.call(() =>
				capability.read(
					input.resource,
					{ operationId: input.attempt.operationId, invitationId: input.attempt.invitationId },
					input.attempt.draft.admission.accountId,
					invitationPurpose(input.attempt.draft.request)
				)
			)
	})
	const verify = createAsyncLogic({
		run: async ({ input }: { input: { code: string; digest: string } }) =>
			capability.verifyCode(input.code, input.digest)
	})
	const clock = createAsyncLogic({ run: async () => capability.now() })
	const prepare = createAsyncLogic({ run: async () => capability.newMembershipId() })
	const stage = createAsyncLogic<
		Receipt,
		{
			resource: Transaction
			plan: InvitationAuthorityPlan<Role, Policy>
			call: NativeTransactionCall
		}
	>({
		run: async ({ input }) => {
			await input.call(() => capability.stage(input.resource, input.plan))
			return {
				operationId: input.plan.operationId,
				invitationId: input.plan.invitationId,
				outcome: 'completed',
				settlement: {
					kind: 'confirmed',
					decision: { outcome: 'joined', membershipId: input.plan.membershipId }
				}
			}
		}
	})
	return setup({
		schemas: {
			input: types<Input>(),
			context: types<Context>(),
			output: types<Receipt>(),
			events: { STAGE: types(), CANCEL: types(), SHUTDOWN: types() }
		},
		actors: { read, verify, clock, prepare, stage }
	}).createMachine({
		id: 'invitation-domain',
		context: ({ input }) => ({
			input,
			facts: {
				records: undefined,
				assessment: undefined,
				now: undefined,
				plan: undefined,
				receipt: undefined
			}
		}),
		initial: 'running',
		output: ({ context }) => required(context.facts.receipt),
		states: {
			running: {
				type: 'parallel',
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
						initial: 'reading',
						states: {
							reading: {
								invoke: {
									src: 'read',
									input: ({ context }) => context.input,
									onDone: ({ context, event, value }) => {
										if (interrupted(value)) return { target: 'interrupted' }
										if (event.output.outcome === 'missing') return { target: 'missing' }
										if (event.output.outcome !== 'observed') return { target: 'failed' }
										return {
											target: 'correlating',
											context: { facts: { ...context.facts, records: event.output.records } }
										}
									},
									onError: { target: 'failed' }
								}
							},
							missing: {
								type: 'choice',
								choice: ({ context }) => {
									if (purpose(context) === 'status')
										return {
											target: 'observed',
											context: {
												facts: {
													...context.facts,
													receipt: {
														...identity(context),
														outcome: 'reconciled',
														status: { outcome: 'unresolved' },
														settlement: { kind: 'notStarted' }
													}
												}
											}
										}
									return { target: 'observed', context: decision(context, { outcome: 'invalid' }) }
								}
							},

							correlating: {
								type: 'choice',
								choice: ({ context, value }) => {
									if (interrupted(value)) return { target: 'interrupted' }
									if (purpose(context) === 'status') return { target: 'correlatingStatus' }
									const snapshot = records(context)
									if (snapshot.invitation?.id !== identity(context).invitationId)
										return {
											target: 'observed',
											context: decision(context, { outcome: 'invalid' })
										}
									if (
										snapshot.membership &&
										!matchesSubject(
											snapshot.membership,
											offer(context).workspaceId,
											accountId(context)
										)
									)
										return { target: 'failed' }
									if (
										!matchingEvidence(
											snapshot,
											identity(context),
											accountId(context),
											offer(context).workspaceId
										)
									)
										return { target: 'failed' }
									return { target: 'verifyingCode' }
								}
							},
							correlatingStatus: {
								type: 'choice',
								choice: ({ context }) => {
									const snapshot = records(context),
										evidence = snapshot.evidence
									if (snapshot.invitation !== null) return { target: 'failed' }
									if (!evidence)
										return {
											target: 'observed',
											context: {
												facts: {
													...context.facts,
													receipt: {
														...identity(context),
														outcome: 'reconciled',
														status: { outcome: 'unresolved' },
														settlement: { kind: 'notStarted' }
													}
												}
											}
										}
									if (
										!evidence.workspaceId.trim() ||
										!evidence.membershipId.trim() ||
										!matchingEvidence(
											snapshot,
											identity(context),
											accountId(context),
											evidence.workspaceId
										)
									)
										return { target: 'failed' }
									if (
										snapshot.membership &&
										!matchesSubject(snapshot.membership, evidence.workspaceId, accountId(context))
									)
										return { target: 'failed' }
									return { target: 'assessingAuthority' }
								}
							},
							verifyingCode: {
								invoke: {
									src: 'verify',
									input: ({ context }) => {
										const request = context.input.attempt.draft.request
										return {
											code: 'code' in request ? request.code : '',
											digest: offer(context).codeDigest
										}
									},
									onDone: ({ context, event, value }) => {
										if (interrupted(value)) return { target: 'interrupted' }
										if (event.output) return { target: 'assessingAuthority' }
										return {
											target: 'observed',
											context: decision(context, { outcome: 'invalid' })
										}
									},
									onError: { target: 'failed' }
								}
							},
							assessingAuthority: {
								type: 'choice',
								choice: ({ context, value }) => {
									if (interrupted(value)) return { target: 'interrupted' }
									const assessment = capability.assess(records(context), accountId(context))
									if (assessment.access === 'accepted' && records(context).membership === null)
										return { target: 'failed' }
									if (purpose(context) === 'status')
										return {
											target: 'checkingStatusAccess',
											context: { facts: { ...context.facts, assessment } }
										}
									return {
										target: 'checkingEvidence',
										context: { facts: { ...context.facts, assessment } }
									}
								}
							},
							checkingStatusAccess: {
								type: 'choice',
								choice: ({ context, value }) => {
									if (interrupted(value)) return { target: 'interrupted' }
									const evidence = required(records(context).evidence)
									const accepted =
										required(context.facts.assessment).access === 'accepted' &&
										records(context).membership?.id === evidence.membershipId
									return {
										target: 'observed',
										context: {
											facts: {
												...context.facts,
												receipt: {
													...identity(context),
													outcome: 'reconciled',
													status: accepted
														? {
																outcome: 'accepted',
																workspaceId: evidence.workspaceId,
																membershipId: evidence.membershipId
															}
														: { outcome: 'accessEnded' },
													settlement: { kind: 'notStarted' }
												}
											}
										}
									}
								}
							},
							checkingEvidence: {
								type: 'choice',
								choice: ({ context, value }) => {
									if (interrupted(value)) return { target: 'interrupted' }
									const snapshot = records(context),
										evidence = snapshot.evidence
									if (!evidence) return { target: 'checkingMembership' }
									if (
										required(context.facts.assessment).access === 'accepted' &&
										snapshot.membership?.id === evidence.membershipId
									)
										return {
											target: 'observed',
											context: decision(context, {
												outcome: 'joined',
												membershipId: evidence.membershipId
											})
										}
									return { target: 'observed', context: decision(context, { outcome: 'denied' }) }
								}
							},
							checkingMembership: {
								type: 'choice',
								choice: ({ context }) => {
									if (purpose(context) === 'review') return { target: 'checkingRevocation' }
									const member = records(context).membership
									if (required(context.facts.assessment).access === 'accepted' && member)
										return {
											target: 'observed',
											context: decision(context, {
												outcome: 'alreadyMember',
												membershipId: member.id
											})
										}
									return { target: 'checkingRevocation' }
								}
							},
							checkingRevocation: {
								type: 'choice',
								choice: ({ context }) => {
									if (offer(context).revoked)
										return {
											target: 'observed',
											context: decision(context, { outcome: 'revoked' })
										}
									return { target: 'readingClock' }
								}
							},
							readingClock: {
								invoke: {
									src: 'clock',
									onDone: ({ context, event, value }) => {
										if (interrupted(value)) return { target: 'interrupted' }
										if (!Number.isFinite(event.output)) return { target: 'failed' }
										return {
											target: 'checkingExpiry',
											context: { facts: { ...context.facts, now: event.output } }
										}
									},
									onError: { target: 'failed' }
								}
							},
							checkingExpiry: {
								type: 'choice',
								choice: ({ context, value }) => {
									if (interrupted(value)) return { target: 'interrupted' }
									const expiry = offer(context).expiresAt
									if (expiry !== null && !Number.isFinite(expiry)) return { target: 'failed' }
									if (expiry !== null && required(context.facts.now) >= expiry)
										return {
											target: 'observed',
											context: decision(context, { outcome: 'expired' })
										}
									return { target: 'checkingConsumption' }
								}
							},
							checkingConsumption: {
								type: 'choice',
								choice: ({ context }) => {
									if (offer(context).consumed !== null)
										return { target: 'observed', context: decision(context, { outcome: 'used' }) }
									return { target: 'checkingAuthority' }
								}
							},
							checkingAuthority: {
								type: 'choice',
								choice: ({ context }) => {
									const authority = required(context.facts.assessment).authority
									if (authority === 'unavailable') return { target: 'failed' }
									if (authority === 'denied')
										return { target: 'observed', context: decision(context, { outcome: 'denied' }) }
									if (purpose(context) === 'review') return { target: 'describing' }
									const member = records(context).membership
									if (member)
										return {
											target: 'prepared',
											context: { facts: { ...context.facts, plan: plan(context, member.id) } }
										}
									return { target: 'preparing' }
								}
							},
							describing: {
								type: 'choice',
								choice: ({ context, value }) => {
									if (interrupted(value)) return { target: 'interrupted' }
									const description = capability.describe?.(records(context))
									if (!description) return { target: 'failed' }
									return {
										target: 'observed',
										context: {
											facts: {
												...context.facts,
												receipt: {
													...identity(context),
													outcome: 'reviewed',
													review: {
														workspaceId: offer(context).workspaceId,
														scopeId: description.scopeId,
														subjectName: description.subjectName,
														role: offer(context).role,
														expiresAt: offer(context).expiresAt
													},
													settlement: { kind: 'notStarted' }
												}
											}
										}
									}
								}
							},
							preparing: {
								invoke: {
									src: 'prepare',
									onDone: ({ context, event, value }) => {
										if (interrupted(value)) return { target: 'interrupted' }
										if (!event.output.trim()) return { target: 'failed' }
										return {
											target: 'prepared',
											context: { facts: { ...context.facts, plan: plan(context, event.output) } }
										}
									},
									onError: { target: 'failed' }
								}
							},
							observed: {
								entry: ({ context }, enq) => {
									enq(() =>
										context.input.owner.send({
											type: 'PREPARED',
											assessment: { outcome: 'observed', receipt: required(context.facts.receipt) }
										})
									)
								}
							},
							interrupted: {
								entry: ({ context }, enq) => {
									enq(() =>
										context.input.owner.send({
											type: 'PREPARED',
											assessment: { outcome: 'blocked', reason: 'interrupted' }
										})
									)
								}
							},
							prepared: {
								entry: ({ context }, enq) => {
									enq(() =>
										context.input.owner.send({
											type: 'PREPARED',
											assessment: { outcome: 'eligible' }
										})
									)
								},
								on: {
									STAGE: ({ value }) => {
										if (interrupted(value)) return { target: 'failed' }
										return { target: 'staging' }
									}
								}
							},
							staging: {
								invoke: {
									src: 'stage',
									input: ({ context }) => ({
										resource: context.input.resource,
										call: context.input.call,
										plan: required(context.facts.plan)
									}),
									onDone: ({ context, event }) => ({
										target: '#invitation-domain.done',
										context: {
											facts: {
												...context.facts,
												receipt: event.output,
												plan: undefined,
												records: undefined
											}
										}
									}),
									onError: { target: 'failed' }
								}
							},
							failed: {
								entry: (_args, enq) => {
									enq(() => {
										throw new Error('Invitation domain unavailable')
									})
								}
							}
						}
					}
				}
			},
			done: { type: 'final' }
		}
	})
}
