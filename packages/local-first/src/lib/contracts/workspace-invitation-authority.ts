import type { RetainDetachedTransaction } from './transaction-custody.js'
export type { DetachedTransaction } from './transaction-custody.js'
type Leaf<Value> = Value | PromiseLike<Value>

/** Leaves for a server-owned resource statechart; never an invitation decision by themselves. */
export type InvitationAuthorityTransactions<Transaction, Write> = Readonly<{
	open: () => Leaf<Transaction>
	/** Retain uncertain native receipts after abrupt teardown or unresolved completion. */
	retainDetached: RetainDetachedTransaction<Transaction, Readonly<{ write: Write }>>
	/** The envelope keeps a native receipt opaque until authority confirmation is selected. */
	commit: (transaction: Transaction) => Leaf<Readonly<{ write: Write }>>
	confirm: (write: Write) => Leaf<void>
	rollback: (transaction: Transaction) => Leaf<boolean>
}>

/** Identity comes from verified request admission, never from the redemption body. */
export type InvitationAuthorityAdmission<Transaction, Write> =
	| Readonly<{
			outcome: 'admitted'
			accountId: string
			transactions: InvitationAuthorityTransactions<Transaction, Write>
	  }>
	| Readonly<{ outcome: 'unauthenticated' | 'unavailable' }>

export type InvitationAuthorityRequest = Readonly<{
	operationId: string
	invitationId: string
	code: string
}>
export type InvitationAuthorityIdentity = Pick<
	InvitationAuthorityRequest,
	'operationId' | 'invitationId'
>
/** Authenticated recovery never resubmits an invitation secret. */
export type InvitationAuthorityStatusRequest = InvitationAuthorityIdentity &
	Readonly<{ kind: 'status' }>
/** Reviewing a bearer link is authenticated and read-only; acceptance is a later command. */
export type InvitationAuthorityReviewRequest = InvitationAuthorityRequest &
	Readonly<{ kind: 'review' }>
export type InvitationAuthorityPurpose = 'redeem' | 'status' | 'review'
export type InvitationAuthorityStatus =
	| Readonly<{ outcome: 'accepted'; workspaceId: string; membershipId: string }>
	| Readonly<{ outcome: 'accessEnded' | 'unresolved' }>
export type InvitationAuthorityMember = Readonly<{
	id: string
	workspaceId: string
	accountId: string
}>
export type InvitationAuthorityEvidence = Readonly<{
	operationId: string
	invitationId: string
	workspaceId: string
	accountId: string
	membershipId: string
}>
export type InvitationAuthorityConsumption = Readonly<{
	accountId: string
	operationId: string
	membershipId: string
}>
export type InvitationAuthorityRecords<Role, Policy = undefined> = Readonly<{
	invitation: Readonly<{
		id: string
		workspaceId: string
		codeDigest: string
		role: Role
		expiresAt: number | null
		revoked: boolean
		consumed: InvitationAuthorityConsumption | null
	}> | null
	membership: InvitationAuthorityMember | null
	evidence: InvitationAuthorityEvidence | null
	/** Plain, transaction-coherent consumer facts for resource scope and authority.
	 * Do not put native handles, request credentials or invitation codes here. */
	policy: Policy
}>
export type InvitationAuthorityAssessment = Readonly<{
	/** Current acceptance of this offer's scope, not merely workspace membership.
	 * For reconciliation, it must match the operation evidence's exact grant. */
	access: 'accepted' | 'missing'
	/** Authorization for a new grant, independent of already accepted access. */
	authority: 'allowed' | 'denied' | 'unavailable'
}>
export type InvitationAuthorityObservation<Role, Policy = undefined> =
	| Readonly<{ outcome: 'observed'; records: InvitationAuthorityRecords<Role, Policy> }>
	| Readonly<{ outcome: 'missing' }>
	| Readonly<{ outcome: 'unavailable' }>
/** An already-decided atomic batch: retain/create membership, add the offered
 * scope, consume invitation and insert operation evidence without replacing other grants. */
export type InvitationAuthorityPlan<Role, Policy = undefined> = InvitationAuthorityEvidence &
	Readonly<{ role: Role; acceptedAt: number; membership: 'create' | 'existing'; policy: Policy }>
export type InvitationAuthoritySettlement<Transaction, Write> =
	| Readonly<{ kind: 'notStarted' }>
	| Readonly<{
			kind: 'confirmed'
			decision: import('./workspace-invitation.js').InvitationDecision
	  }>
	| Readonly<{
			kind: 'unknown'
			retained?:
				| Readonly<{
						accountId: string
						transaction: Transaction
						write: Write | undefined
						access: Pick<
							InvitationAuthorityTransactions<Transaction, Write>,
							'confirm' | 'rollback'
						>
				  }>
				| undefined
	  }>
/** Native custody is retained by the shared transaction owner before completion.
 * The optional legacy handoff is consumed by the transport projection, never serialized. */
export type InvitationAuthorityResult<
	Transaction,
	Write,
	Role = unknown
> = InvitationAuthorityIdentity &
	(
		| Readonly<{
				outcome: 'reviewed'
				review: Readonly<{
					workspaceId: string
					scopeId: string
					subjectName: string
					role: Role
					expiresAt: number | null
				}>
				settlement: { kind: 'notStarted' }
		  }>
		| Readonly<{
				outcome: 'reconciled'
				status: InvitationAuthorityStatus
				/** This lookup issued no write; it does not settle an absent original operation. */
				settlement: { kind: 'notStarted' }
		  }>
		| Readonly<{
				outcome: 'completed'
				settlement: Extract<
					InvitationAuthoritySettlement<Transaction, Write>,
					{ kind: 'confirmed' }
				>
		  }>
		| Readonly<{
				outcome: 'invalidRequest' | 'unauthenticated' | 'unavailable'
				settlement: { kind: 'notStarted' }
		  }>
		| Readonly<{
				outcome: 'failed'
				settlement: Exclude<
					InvitationAuthoritySettlement<Transaction, Write>,
					{ kind: 'confirmed' }
				>
		  }>
		| Readonly<{
				outcome: 'cancelled' | 'closed'
				settlement: InvitationAuthoritySettlement<Transaction, Write>
		  }>
	)
export type InvitationAuthorityEvent = { type: 'CANCEL' | 'SHUTDOWN' }
/** Bounded transport output. All native receipts remain in the host's custody. */
export type InvitationAuthorityReply<Role> = InvitationAuthorityIdentity &
	(
		| Readonly<{
				outcome: 'reviewed'
				review: {
					workspaceId: string
					scopeId: string
					subjectName: string
					role: Role
					expiresAt: number | null
				}
				settlement: { kind: 'notStarted' }
		  }>
		| Readonly<{
				outcome: 'reconciled'
				status: InvitationAuthorityStatus
				settlement: { kind: 'notStarted' }
		  }>
		| Readonly<{
				outcome:
					| 'completed'
					| 'invalidRequest'
					| 'unauthenticated'
					| 'unavailable'
					| 'failed'
					| 'cancelled'
					| 'closed'
				settlement: import('./workspace-invitation.js').InvitationSettlement
		  }>
	)
export type InvitationAuthorityCapability<
	Credentials,
	Transaction,
	Write,
	Role,
	Policy = undefined
> = Pick<InvitationAuthorityTransactions<Transaction, Write>, 'commit' | 'confirm' | 'rollback'> &
	Readonly<{
		isRejected?: (error: unknown) => boolean
		admit: (credentials: Credentials) => Leaf<InvitationAuthorityAdmission<Transaction, Write>>
		/** One coherent authority observation in this transaction. Unproven/partial reads are unavailable.
		 * Status reads use caller-scoped evidence/current access only, with invitation: null;
		 * they must not depend on the private offer remaining present. */
		read: (
			transaction: Transaction,
			identity: InvitationAuthorityIdentity,
			accountId: string,
			purpose: InvitationAuthorityPurpose
		) => Leaf<InvitationAuthorityObservation<Role, Policy>>
		/** Pure consumer policy, evaluated separately by the shared owner after secret
		 * verification for redemption, or after own-evidence correlation for status.
		 * Status assesses exact evidence scope/grant, independently of an invitation or
		 * inviter's current authority. No I/O, clocks, writes or lifecycle belong here. */
		assess: (
			records: InvitationAuthorityRecords<Role, Policy>,
			accountId: string
		) => InvitationAuthorityAssessment
		/** Pure bounded display projection, called only after code, scope and authority checks. */
		describe?: (
			records: InvitationAuthorityRecords<Role, Policy>
		) => Readonly<{ scopeId: string; subjectName: string }> | null
		verifyCode: (code: string, digest: string) => Leaf<boolean>
		now: () => number
		newMembershipId: () => Leaf<string>
		/** Stage the plan unconditionally; no reads, new policy decisions or separate commits. */
		stage: (transaction: Transaction, plan: InvitationAuthorityPlan<Role, Policy>) => Leaf<void>
	}>

/** One online access-administration command. Consumer schemas own its domain payload. */
export type WorkspaceAdministrationIdentity = Readonly<{ operationId: string; workspaceId: string }>
export type WorkspaceAdministrationResult<Receipt> = WorkspaceAdministrationIdentity &
	(
		| Readonly<{ outcome: 'completed'; settlement: 'confirmed' | 'notStarted'; receipt: Receipt }>
		| Readonly<{
				outcome: 'denied' | 'invalidRequest' | 'unauthenticated' | 'unavailable'
				settlement: 'notStarted'
		  }>
		| Readonly<{
				outcome: 'failed' | 'cancelled' | 'closed'
				settlement: 'notStarted' | 'confirmed' | 'rejected' | 'unknown'
		  }>
	)
/** Consumer leaves bind schema and policy; the existing transaction owner retains all native custody. */
export type WorkspaceAdministrationAssessment<Plan, Receipt = never> =
	| Readonly<{ outcome: 'eligible'; plan: Plan }>
	| Readonly<{ outcome: 'observed'; receipt: Receipt }>
	| Readonly<{ outcome: 'blocked'; reason: string }>
export type WorkspaceAdministrationCapability<
	Credentials,
	Request extends WorkspaceAdministrationIdentity,
	Transaction,
	Records,
	Receipt,
	Write,
	Plan = Records,
	Preparation = never
> = Pick<InvitationAuthorityTransactions<Transaction, Write>, 'commit' | 'confirm' | 'rollback'> &
	Readonly<{
		admit: (credentials: Credentials) => Leaf<InvitationAuthorityAdmission<Transaction, Write>>
		/** State-owned transient generation after admission; never stage an offer here. */
		preparation?: Readonly<{
			required: (request: Request) => boolean
			generate: (request: Request, accountId: string) => Leaf<Preparation>
		}>
		read: (transaction: Transaction, request: Request, accountId: string) => Leaf<Records>
		assess: (
			records: Records,
			request: Request,
			accountId: string,
			preparation: Preparation | undefined
		) => WorkspaceAdministrationAssessment<Plan, Receipt>
		/** Apply only the plan selected by the policy statechart; no policy, reads or commit here. */
		stage: (transaction: Transaction, plan: Plan) => Leaf<Receipt>
		isRejected: (error: unknown) => boolean
	}>
