import { detachedTransactionCloseAdmission } from 'delightful-local-first/transactions/detached'
import { selectSampleTransactionsView } from '../samples/sample-transactions.js'
import { m } from '../../paraglide/messages.js'
import {
	type WorkerSharingCommand,
	type WorkerSharingMessage
} from '../../contracts/worker-sharing.js'
import {
	sameWorkerCommandScope,
	sameWorkerWorkspaceActivation
} from '../../contracts/worker-scope.js'
import { createOwnedOperation } from 'delightful-local-first/lifecycle/operation/workflow'
import type {
	WorkspaceDeletionResult,
	WorkspaceDeletionRequest,
	WorkspaceDeletionSpawner
} from 'delightful-local-first/workspace/deletion/workflow'
import type { WorkspaceDeletionScope } from '../workspaces/workspace-deletion.js'
import type { WorkspaceLease } from 'delightful-local-first/workspace/contracts'
import { createOrderedSignOutMachine } from 'delightful-local-first/session/sign-out/workflow'
import {
	financeAtprotoMachine,
	selectFinanceAtprotoView,
	type FinanceAuthMessage
} from '../identity/atproto.js'
import { workerAccount } from '../../contracts/worker-application.js'
import { debugEnabled } from '../../diagnostics/logger.js'
import type { WorkerBankCommand, WorkerBankHistoryCommand } from '../../contracts/worker-banks.js'
import type { WorkerTransactionImageCommand } from '../../contracts/worker-images.js'
import { selectWorkerTransfers } from './worker-transfers.js'
import { transferIdForPath } from '../../domain/transaction-list-routes.js'
import { selectInternalTransferEntryAccounts } from '../transfers/internal-transfer-entry.js'
import {
	rejectedTransferMutation,
	type TransferMutationRequest
} from '../transfers/internal-transfer-mutation-owner.js'
import type { WorkerTransferEditCommand } from '../../contracts/worker-transfers.js'
import { selectWorkerOverview } from './worker-overview.js'
import type { BackupSubmission } from '../../backup/submission.js'
import type {
	WorkspaceRestoreFile,
	WorkspaceRestoreCommand
} from '../workspaces/workspace-restore.js'
import type { WorkerWorkspaceCreationCommand } from '../../contracts/worker-forms.js'
import { classificationCounts } from '../../domain/classification-counts.js'
import { managementAccounts, selectManagementArchiveIds } from '../management/management.js'
import type { ClassificationForm } from '../../contracts/worker-forms.js'
import { orderAccounts } from '../accounts/account-order.js'
import type { AccountOrderStorage } from '../../contracts/worker-forms.js'
import type { WorkerAccountOrderCommand } from '../../contracts/worker-forms.js'
import { toggleSelectedAccount } from '../../filters/finance-filters.js'
import {
	transactionListLocation,
	transactionListQuery,
	transactionIdForPath
} from '../../domain/transaction-list-routes.js'
import { withQueryParams } from '../../domain/query-params.js'
import { workspaceRoute, workspaceHref } from '../../domain/workspace-routes.js'
import { transactionKindForPath, transactionPages } from '../../domain/transaction-kind.js'
import type {
	WorkspaceNavigationFacts,
	WorkspaceRoute,
	WorkspaceNavigate
} from '../../contracts/workspace-orchestration-contract.js'
import type {
	RecoveryResult,
	RecoveryNavigation,
	RecoveryNotice
} from 'delightful-local-first/recovery/coordination'
import type { FinanceRecoveryFinished } from '../../contracts/worker-recovery.js'
import type { RestorationScope } from 'delightful-local-first/restoration/contracts'
import {
	createAsyncLogic,
	createCallbackLogic,
	setup,
	types,
	matchesState,
	type SnapshotFrom,
	type ActorRefFrom,
	type ActorRef,
	type Snapshot
} from 'xstate'
import {
	sessionCloseMachine,
	createSessionChangeMachine,
	type SessionRuntimeChangeInput,
	type SessionRuntimeObservation,
	type SessionRuntimeView
} from 'delightful-local-first/session/runtime'
import type { WorkerHostClosed } from 'delightful-local-first/worker/channel/contracts'
import type {
	FinanceWorkerCapabilities,
	FinanceWorkerSession,
	FinanceWorkerView,
	WorkerSelection,
	WorkerCommandScope
} from '../../contracts/worker-application.js'
import type { ArchiveObservation } from '../accounts/account-archive-operation.js'
import {
	projectAccountArchiveFeedback,
	accountArchiveControl
} from '../accounts/account-archive.js'
import {
	createFinanceFormsMachine,
	selectFinanceFormsView,
	selectFinanceFormsLease
} from './worker-forms.js'
import type { AccountCreationObservation } from '../../contracts/account-creation-contract.js'
import type { WorkerFormCommand, FinanceFormsObservation } from '../../contracts/worker-forms.js'
import { EXPENSE, type TransactionKind } from '../../domain/transaction-kind.js'
import {
	writableTransactionAccounts,
	applicableTransactionCategories,
	applicableTransactionTags,
	transactionAccountOptions
} from '../transactions/transaction-entry.js'
import { calculateAccountBalances } from '../../domain/account-balances.js'
import { emptyLedgerFilters, selectWorkerLedger } from './worker-ledger.js'
import type { TransactionListFilters } from '../../filters/transaction-list-filters.js'
import { defaultTransactionCategory } from '../../validation/transactions.js'
import {
	combineFinanceQueryFacts,
	emptyFinanceContentFacts,
	type FinanceContentFacts,
	type FinanceQueryFacts
} from './worker-queries.js'
import {
	financeWorkspaceAccessMachine,
	selectFinanceWorkspaceAccessFacts,
	financeMembershipAccess,
	financeWorkspaceAccess,
	type WorkspaceAccessFacts
} from './worker-workspace-access.js'

type Ready = Extract<SessionRuntimeObservation<FinanceWorkerCapabilities>, { status: 'ready' }>
type FormsReport =
	| { type: 'FORMS_VIEW'; binding: object; view: ReturnType<typeof selectFinanceFormsView> }
	| { type: 'FORMS_CLOSED'; binding: object }
	| { type: 'FORMS_FAILED'; binding: object }
type Input = {
	accountOrderStorage: AccountOrderStorage
	session: FinanceWorkerSession
	closeAccountStore: () => Promise<void>
	closeBroker: () => Promise<WorkerHostClosed>
	brokerIdentity: WorkerHostClosed
	navigate: WorkspaceNavigate
	callbackAttempt?: string | null | undefined
	navigateProvider?: (url: string) => Promise<void>
	clearAppSession?: () => Promise<void>
	authReturned?: () => void
}
type RestorationFinished = Omit<FinanceRecoveryFinished, 'type'>
type RestorationOwner = ActorRef<Snapshot<unknown>, { type: 'SHUTDOWN' | 'WORKSPACE_DRAINED' }>
type SignOutRequest = {
	scope: RestorationScope
	before: { status: 'ready'; binding: object }
	continuation: 'resume' | 'close'
}
const financeSignOutMachine = createOrderedSignOutMachine()
type Deletion = {
	operationId: string
	workspaceId: string
	name: string
	scope: WorkspaceDeletionScope
	operation: WorkspaceDeletionSpawner<WorkspaceDeletionScope>
	continuation: 'resume' | 'close' | 'invalidate'
}
const deletionOwner = createOwnedOperation<
	WorkspaceDeletionRequest<WorkspaceDeletionScope>,
	WorkspaceDeletionResult<WorkspaceDeletionScope>,
	{ type: 'CANCEL' | 'SHUTDOWN' }
>()
type Context = Input & {
	deletion: Deletion | undefined
	deletionAttempt: number
	deletionResult: WorkspaceDeletionResult<WorkspaceDeletionScope> | undefined
	deletionNavigationFailed: boolean

	signedOutBinding: object | undefined
	signOutRequest: SignOutRequest | undefined
	signOutFeedback: FinanceAuthMessage | undefined
	authAdmission: { revision: number; binding: object; pathname: string } | undefined
	reloadFrom: string | undefined
	providerDestination: string | undefined
	offline: boolean
	restoration:
		| { scope: RestorationScope; owner: RestorationOwner; operation: 'restore' | 'navigate' }
		| undefined
	recoveryNavigation: RecoveryNavigation | undefined
	href: string | undefined
	route: WorkspaceRoute | undefined
	routeRevision: number
	restorationOutcome: RecoveryResult['outcome'] | undefined
	restorationAttempt: number
	validatedRestorationAttempt: number
	settledRestoration: RestorationFinished | undefined
	ready: Ready | undefined
	selection: WorkerSelection
	transactionId: string | null
	transactionKind: TransactionKind
	ledgerPage: number
	selectedAccountIds: string[] | null
	overviewFilters: TransactionListFilters | undefined
	ledgerFilters: TransactionListFilters
	sessionRevision: number
	facts: FinanceQueryFacts | undefined
	contentFacts: FinanceContentFacts | undefined
	accessFacts: WorkspaceAccessFacts | undefined
	accessBinding: object
	forms:
		| {
				binding: object
				owner: ActorRefFrom<ReturnType<typeof createFinanceFormsMachine>>
				observer: ActorRef<Snapshot<unknown>, never>
		  }
		| undefined
	formsAttachmentRevision: number
	formsView: ReturnType<typeof selectFinanceFormsView> | undefined
	readBinding: object | undefined
	sessionStatus: SessionRuntimeView['status']
}
function deletionSessionPatch(
	context: Context,
	observation: SessionRuntimeObservation<FinanceWorkerCapabilities> | undefined
) {
	return observation?.status === 'ready' && observation.binding === context.deletion?.scope.binding
		? {}
		: { deletion: undefined, deletionResult: undefined, deletionNavigationFailed: false }
}
const observeSession = createCallbackLogic<{ type: 'REFRESH' }, FinanceWorkerSession>(
	({ input, receive, sendBack }) => {
		let active = true
		const publish = (view: SessionRuntimeView<FinanceWorkerCapabilities>) => {
			if (active) sendBack({ type: 'SESSION', view })
		}
		const read = () => {
			try {
				publish(input.view.get())
			} catch {
				sendBack({ type: 'NATIVE_FAILED' })
			}
		}
		const sub = input.view.subscribe({
			next: publish,
			error: () => sendBack({ type: 'NATIVE_FAILED' }),
			complete: read
		})
		receive(read)
		read()
		return () => {
			active = false
			sub.unsubscribe()
		}
	}
)

/** A committed deletion intent withdraws active workspace access, independently of session readiness. */
function activeWorkspaceMembership(context: Context) {
	return context.facts?.workspace?.deletionRequestedBy ? null : context.facts?.membership
}
function archiveObservation(context: Context): ArchiveObservation {
	return {
		identityId: context.ready?.identityId ?? null,
		organizationId: context.selection.workspaceId,
		binding: context.readBinding ?? null,
		sessionReady: context.ready !== undefined,
		loading:
			!context.facts ||
			context.facts.accounts === null ||
			context.facts.membership === undefined ||
			context.facts.grants === null,
		failed: context.facts?.status === 'failed',
		accounts: context.facts?.accounts?.filter((account) => !account.archivedAt) ?? [],
		membership: activeWorkspaceMembership(context),
		grants: context.facts?.grants ?? []
	}
}
function creationObservation(context: Context): AccountCreationObservation {
	const observation = archiveObservation(context)
	return {
		...observation,
		binding: context.ready?.binding ?? null,
		loading:
			!context.facts ||
			context.facts.accounts === null ||
			context.facts.membership === undefined ||
			context.facts.workspaces === null,
		error: context.facts?.status === 'failed' ? 'readFailed' : null
	}
}
function navigationObservation(context: Context): WorkspaceNavigationFacts {
	const route = context.route ?? { pathname: '/', search: '', hash: '' },
		selected = workspaceRoute(route.search)
	const member = context.facts?.membership
	const access =
		context.facts?.status === 'failed'
			? 'failed'
			: selected.scoped && !selected.workspaceId
				? 'denied'
				: financeMembershipAccess(context.ready?.identityId, selected.workspaceId, member)
	return {
		...route,
		generation: context.selection.revision,
		userId: context.ready?.identityId,
		ready: context.route !== undefined && context.ready !== undefined,
		loading: context.facts?.workspaces == null,
		error: context.facts?.status === 'failed' ? 'readFailed' : undefined,
		organizations: context.facts?.workspaces ?? [],
		access
	}
}

function formsObservation(context: Context): FinanceFormsObservation {
	const creation = creationObservation(context),
		archive = archiveObservation(context)
	const selected = context.facts?.transaction
	const transaction = {
		...archive,
		binding: creation.binding,
		kind: context.transactionKind,
		loading:
			archive.loading ||
			!context.facts ||
			context.facts.categories === null ||
			context.facts.tags === null ||
			context.facts.accountCategories === null ||
			context.facts.accountTags === null,
		failed: context.facts?.status === 'failed',
		categories: context.facts?.categories ?? [],
		tags: context.facts?.tags ?? [],
		accountCategories: context.facts?.accountCategories ?? [],
		accountTags: context.facts?.accountTags ?? []
	}
	return {
		workspaceLease: context.forms
			? selectFinanceFormsLease(context.forms.owner.getSnapshot())
			: undefined,
		sampleSelectedAccounts: context.selectedAccountIds,
		bank: {
			organizationId: creation.organizationId,
			userId: creation.identityId ?? undefined,
			sessionReady: creation.sessionReady,
			membership: creation.membership,
			connections: context.facts?.bankConnections ?? [],
			accounts: context.facts?.accounts ?? [],
			links: context.facts?.bankLinks ?? []
		},
		transferCreate: transaction,
		transfers: {
			rows: context.facts?.transfers ?? [],
			transactions: context.facts?.transactions ?? [],
			loading: context.facts?.transfers == null || context.facts?.transactions == null,
			failed: context.facts?.status === 'failed'
		},
		accountAccess: {
			...archive,
			accounts: context.facts?.accounts?.filter((account) => !account.archivedAt) ?? [],
			members: context.facts?.workspaceMembers ?? [],
			grants: context.facts?.accountGrants ?? [],
			loading:
				archive.loading ||
				context.facts?.workspaceMembers == null ||
				context.facts?.accountGrants == null
		},
		backup: {
			identityId: creation.identityId,
			workspaceId: creation.organizationId,
			membershipId: creation.membership?.id ?? null,
			memberUserId: creation.membership?.userId ?? null,
			ownerId: context.facts?.workspace?.ownerId ?? null,
			role: creation.membership?.role ?? null,
			access: creation.membership?.accountAccessMode ?? null,
			sessionReady: creation.sessionReady,
			attached: creation.binding !== null,
			loading: context.facts?.workspace === undefined || context.facts?.membership === undefined,
			failed: context.facts?.status === 'failed'
		},
		profile: {
			identityId: creation.identityId,
			binding: creation.binding,
			sessionReady: creation.sessionReady,
			loading: context.facts?.profile === undefined,
			failed: context.facts?.status === 'failed',
			profile: context.facts?.profile
		},
		workspace: {
			identityId: creation.identityId,
			binding: creation.binding,
			organizationId: creation.organizationId,
			sessionReady: creation.sessionReady,
			workspaceLoading: !!creation.organizationId && context.facts?.workspace === undefined,
			membershipLoading: context.facts?.membership === undefined,
			workspaceError: context.facts?.status === 'failed',
			membershipError: context.facts?.status === 'failed',
			workspace: context.facts?.workspace,
			membership: creation.membership
		},
		classification: {
			binding: creation.binding,
			accounts: context.facts?.accounts ?? [],
			grants: context.facts?.grants ?? [],
			identityId: creation.identityId,
			organizationId: creation.organizationId,
			sessionReady: creation.sessionReady,
			membership: creation.membership,
			loading:
				!context.facts ||
				context.facts.membership === undefined ||
				context.facts.categories === null ||
				context.facts.tags === null ||
				context.facts.accountCategories === null ||
				context.facts.accountTags === null,
			failed: context.facts?.status === 'failed',
			categories: context.facts?.categories ?? [],
			tags: context.facts?.tags ?? [],
			accountCategories: context.facts?.accountCategories ?? [],
			accountTags: context.facts?.accountTags ?? []
		},
		order: {
			key:
				context.ready?.identityId && context.selection.workspaceId
					? JSON.stringify([context.ready.identityId, context.selection.workspaceId])
					: null,
			ids: context.facts?.accounts?.map((account) => account.id) ?? []
		},
		navigation: navigationObservation(context),
		archive,
		creation,
		transaction,
		edit: {
			...transaction,
			transactionId: context.transactionId,
			transaction:
				selected?.id === context.transactionId &&
				selected.organizationId === context.selection.workspaceId &&
				selected.kind === context.transactionKind
					? selected
					: null,
			loading:
				transaction.loading || (!!context.transactionId && context.facts?.transaction === undefined)
		}
	}
}

function formsInput(context: Context) {
	return {
		observation: formsObservation(context),
		selectionRevision: context.selection.revision,
		read: {
			binding: required(context.readBinding),
			selection: context.selection,
			transactionId: context.transactionId
		},
		access: context.accessFacts
	}
}
function contentForAccess(context: Context, access: WorkspaceAccessFacts): FinanceContentFacts {
	const status = financeWorkspaceAccess(
		context.ready?.identityId,
		context.selection.workspaceId,
		access
	)
	if (status === 'failed') return emptyFinanceContentFacts(required(context.readBinding), 'failed')
	if (!context.selection.workspaceId || status === 'denied')
		return emptyFinanceContentFacts(required(context.readBinding), 'ready')
	if (status !== 'allowed') return emptyFinanceContentFacts(required(context.readBinding))
	return context.contentFacts ?? emptyFinanceContentFacts(required(context.readBinding))
}

function transactionContextForRoute(route: WorkspaceRoute | undefined) {
	const location = route ? transactionListLocation(route.search) : undefined
	return {
		transactionId: route ? transactionIdForPath(route.pathname) : null,
		ledgerFilters: location?.filters ?? emptyLedgerFilters,
		ledgerPage: location?.requestedPage ?? 1
	}
}

function commandForms(context: Context, scope: WorkerCommandScope) {
	const forms = context.forms
	if (!sameWorkerCommandScope(context, scope) || !forms || forms.binding !== context.ready?.binding)
		return
	return forms
}

/** Profiles belong to the native identity; workspace navigation does not retire it. */
function sameIdentityCommandScope(context: Context, scope: WorkerCommandScope) {
	return scope.sessionRevision === context.sessionRevision
}

/** The fixed worker transport owns attachment revisions; DLF owns each lease epoch. */
function currentWorkspaceActivation(context: Context) {
	const lease = context.forms
		? selectFinanceFormsLease(context.forms.owner.getSnapshot())
		: undefined
	return lease &&
		context.ready?.binding === lease.scope.binding &&
		context.selection.workspaceId === lease.request.workspaceId
		? { attachment: context.formsAttachmentRevision, epoch: lease.epoch }
		: undefined
}
function sameFinancialCommandScope(context: Context, scope: WorkerCommandScope) {
	const current = currentWorkspaceActivation(context)
	return (
		sameWorkerCommandScope(context, scope) &&
		current !== undefined &&
		sameWorkerWorkspaceActivation({ ...context.selection, activation: current }, scope.selection)
	)
}

function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('Finance worker resource unavailable')
	return value
}
const closeStore = createAsyncLogic({
	run: ({ input }: { input: Input['closeAccountStore'] }) => input()
})
const closeBroker = createAsyncLogic({
	run: ({ input }: { input: Input['closeBroker'] }) => input()
})
const navigateProvider = createAsyncLogic({
	run: ({ input }: { input: { navigate: Input['navigateProvider']; url: string } }) => {
		if (!input.navigate) throw new Error('Provider navigation unavailable')
		return input.navigate(input.url)
	}
})
export function createFinanceWorkerMachine({
	observeForms
}: {
	observeForms: () => FinanceFormsObservation
}) {
	const withdrawn = { facts: undefined, contentFacts: undefined, accessFacts: undefined }
	return setup({
		schemas: {
			input: types<Input>(),
			context: types<Context>(),
			meta: types<{
				authMessage?: FinanceAuthMessage
			}>(),
			output: types<{ outcome: 'closed'; reloadFrom?: string }>(),
			events: {
				BEGIN_AUTH: types<{ handle: string; sessionRevision: number }>(),
				CONFIRM_AUTH: types<{ sessionRevision: number }>(),
				CANCEL_AUTH: types<{ sessionRevision: number }>(),
				RETRY_AUTH: types<{ sessionRevision: number }>(),
				SIGN_OUT: types<{ sessionRevision: number }>(),
				OAUTH_REDIRECT: types<{ url: string }>(),
				OAUTH_RETURNED: types(),
				REGISTER_RESTORATION: types<{
					scope: RestorationScope
					owner: RestorationOwner
					operation: 'restore' | 'navigate'
					sessionRevision: number
				}>(),
				RECOVERY_VALIDATED:
					types<Omit<Extract<RecoveryNotice, { type: 'RECOVERY_VALIDATED' }>, 'type'>>(),
				RECOVERY_DRAIN_REQUESTED:
					types<Omit<Extract<RecoveryNotice, { type: 'RECOVERY_DRAIN_REQUESTED' }>, 'type'>>(),
				RESTORATION_FINISHED: types<RestorationFinished>(),
				RESTORATION_FAILED: types<RestorationScope>(),
				OBSERVE_LOCATION: types<{ href: string }>(),
				OBSERVE_NETWORK: types<{ offline: boolean }>(),
				OBSERVE_ROUTE: types<WorkspaceRoute & { revision: number }>(),
				NAVIGATE_WORKSPACE: types<WorkerCommandScope & { workspaceId: string }>(),
				RETRY_WORKSPACE_NAVIGATION: types<WorkerCommandScope>(),
				SESSION: types<{ view: SessionRuntimeView<FinanceWorkerCapabilities> }>(),
				SELECT_CONTEXT: types<{
					selection: WorkerSelection
					kind: TransactionKind
					transactionId?: string | null | undefined
				}>(),
				TRANSACTION_ENTRY: types<{
					selection: WorkerSelection
					sessionRevision: number
					command: WorkerFormCommand
				}>(),
				TRANSFER_MUTATION_REQUEST: types<{ request: TransferMutationRequest }>(),
				CANCEL_TRANSFER_MUTATION: types<{ requestId: string }>(),
				ADD_SAMPLES: types<WorkerCommandScope & { kind: TransactionKind }>(),
				RETRY_SESSION: types(),
				RETRY_INITIALIZATION: types<WorkerCommandScope>(),
				RETRY_INTEGRITY: types<WorkerCommandScope>(),
				DISMISS_MUTATION_NOTICE: types<WorkerCommandScope>(),
				BANK_HISTORY: types<WorkerCommandScope & { command: WorkerBankHistoryCommand }>(),
				BANK: types<WorkerCommandScope & { command: WorkerBankCommand }>(),
				TRANSACTION_IMAGE: types<WorkerCommandScope & { command: WorkerTransactionImageCommand }>(),
				TRANSFER_EDIT: types<WorkerCommandScope & { command: WorkerTransferEditCommand }>(),
				TRANSFER_ENTRY: types<WorkerCommandScope & { command: WorkerFormCommand }>(),
				TRANSACTION_EDIT: types<WorkerCommandScope & { command: WorkerFormCommand }>(),
				ARCHIVE_ACCOUNT: types<{
					selection: WorkerSelection
					sessionRevision: number
					accountId: string
				}>(),
				INITIALIZE_OVERVIEW_FILTERS: types<
					WorkerCommandScope & { filters: TransactionListFilters }
				>(),
				SET_OVERVIEW_FILTERS: types<
					WorkerCommandScope & { filters: Partial<TransactionListFilters> }
				>(),
				SHARING: types<WorkerCommandScope & { command: WorkerSharingCommand }>(),
				SET_ACCOUNT_DELETE_GRANT: types<
					WorkerCommandScope & { accountId: string; userId: string; canDelete: boolean }
				>(),
				START_BACKUP: types<WorkerCommandScope & { submission: BackupSubmission }>(),
				START_WORKSPACE_RESTORE: types<WorkerCommandScope & { request: WorkspaceRestoreFile }>(),
				BACKUP_COMMAND: types<WorkerCommandScope & { command: 'CANCEL' | 'RELOAD' }>(),
				WORKSPACE_RESTORE_COMMAND: types<
					WorkerCommandScope & { command: WorkspaceRestoreCommand['type'] }
				>(),
				WORKSPACE_CREATION: types<
					WorkerCommandScope & { command: WorkerWorkspaceCreationCommand }
				>(),
				PROFILE: types<
					WorkerCommandScope & { form: 'name' | 'avatar'; command: WorkerFormCommand }
				>(),
				WORKSPACE_SETTINGS: types<WorkerCommandScope & { command: WorkerFormCommand }>(),
				DELETE_WORKSPACE: types<WorkerCommandScope>(),
				RETRY_DELETE_NAVIGATION: types<WorkerCommandScope>(),
				CLASSIFICATION: types<
					WorkerCommandScope & { form: ClassificationForm; command: WorkerFormCommand }
				>(),
				ACCOUNT_ORDER: types<WorkerCommandScope & { command: WorkerAccountOrderCommand }>(),
				ACCOUNT_CREATION: types<{
					selection: WorkerSelection
					sessionRevision: number
					command: WorkerFormCommand
				}>(),
				FORMS_VIEW: types<{ binding: object; view: ReturnType<typeof selectFinanceFormsView> }>(),
				FORMS_CLOSED: types<{ binding: object }>(),
				FORMS_FAILED: types<{ binding: object }>(),
				CONTENT_FACTS: types<{
					binding: object
					lease: WorkspaceLease
					facts: FinanceContentFacts
				}>(),
				OPEN_TRANSACTION: types<WorkerCommandScope & { transactionId: string | null }>(),
				SET_ACCOUNT_SELECTED: types<WorkerCommandScope & { accountId: string; checked: boolean }>(),
				SET_ALL_ACCOUNTS_SELECTED: types<WorkerCommandScope & { checked: boolean }>(),
				SET_LEDGER_PAGE: types<WorkerCommandScope & { page: number }>(),
				SET_LEDGER_FILTERS: types<WorkerCommandScope & { filters: TransactionListFilters }>(),
				NEWER_BUILD: types<{ build: string }>(),
				CLOSE: types(),
				NATIVE_FAILED: types(),
				READ_DISPOSAL_FAILED: types()
			},
			children: {
				oauth: types<ActorRefFrom<typeof financeAtprotoMachine>>(),
				sessionObservation: types<ActorRefFrom<typeof observeSession>>(),
				workspaceAccess: types<ActorRefFrom<typeof financeWorkspaceAccessMachine>>(),
				forms: types<ActorRefFrom<ReturnType<typeof createFinanceFormsMachine>>>(),
				deletion: types<ActorRefFrom<typeof deletionOwner>>()
			}
		},
		actors: {
			oauth: financeAtprotoMachine,
			navigateProvider,
			signOut: financeSignOutMachine,
			observeSession,
			workspaceAccess: financeWorkspaceAccessMachine,
			closeSession: sessionCloseMachine,
			custody: detachedTransactionCloseAdmission,
			retrySession: createSessionChangeMachine<SessionRuntimeChangeInput>((input) => input),
			closeStore,
			closeBroker,
			deletion: deletionOwner,
			deletionNavigation: createAsyncLogic({
				run: ({
					input,
					signal
				}: {
					input: { navigate: WorkspaceNavigate; href: string }
					signal: AbortSignal
				}) => input.navigate('/settings/workspace', signal, input.href, true)
			})
		}
	}).createMachine({
		id: 'finance-worker',

		initial: 'running',
		context: ({ input }) => ({
			...input,
			deletion: undefined,
			deletionAttempt: 0,
			deletionResult: undefined,
			deletionNavigationFailed: false,
			authAdmission: undefined,
			signedOutBinding: undefined,
			signOutRequest: undefined,
			signOutFeedback: undefined,
			reloadFrom: undefined,
			providerDestination: undefined,
			offline: true,
			recoveryNavigation: undefined,
			href: undefined,
			route: undefined,
			routeRevision: 0,
			restoration: undefined,
			restorationOutcome: undefined,
			restorationAttempt: 0,
			validatedRestorationAttempt: 0,
			settledRestoration: undefined,
			ready: undefined,
			selection: { workspaceId: null, revision: 0 },
			overviewFilters: undefined,
			transactionId: null,
			transactionKind: EXPENSE,
			ledgerPage: 1,
			selectedAccountIds: null,
			ledgerFilters: emptyLedgerFilters,
			sessionRevision: 0,
			facts: undefined,
			contentFacts: undefined,
			accessFacts: undefined,
			accessBinding: {},
			forms: undefined,
			formsView: undefined,
			formsAttachmentRevision: 0,
			readBinding: undefined,
			sessionStatus: 'starting'
		}),
		output: ({ context }) =>
			context.reloadFrom
				? { outcome: 'closed', reloadFrom: context.reloadFrom }
				: { outcome: 'closed' },
		invoke: [
			{
				id: 'oauth',
				src: 'oauth',
				input: ({ context }) => ({ callbackAttempt: context.callbackAttempt }),
				onSnapshot: () => ({}),
				onError: (_args, enq) => {
					enq.raise({ type: 'NATIVE_FAILED' })
				}
			},
			{
				id: 'sessionObservation',
				src: 'observeSession',
				input: ({ context }) => context.session,
				onError: {
					target: '.failed',
					context: { ready: undefined, ...withdrawn }
				}
			}
		],
		on: {
			NEWER_BUILD: ({ context, event, value }, enq) => {
				if (!matchesState('running', value) || context.reloadFrom) return
				enq.raise({ type: 'CLOSE' })
				return { context: { reloadFrom: event.build, providerDestination: undefined } }
			},
			SIGN_OUT: ({ context, event, value, children }, enq) => {
				const ready = context.ready
				const auth = selectFinanceAtprotoView(children.oauth?.getSnapshot())
				if (
					!matchesState('running', value) ||
					!ready ||
					ready.identityKind !== 'backend' ||
					!context.clearAppSession ||
					context.restoration ||
					auth.busy ||
					auth.confirmationRequired ||
					event.sessionRevision !== context.sessionRevision
				)
					return
				enq.raise({ type: 'CLOSE' })
				return {
					context: {
						signOutRequest: {
							scope: { binding: context.session.binding, attempt: context.restorationAttempt + 1 },
							before: { status: 'ready', binding: ready.binding },
							continuation: 'resume'
						},
						restorationAttempt: context.restorationAttempt + 1,
						signOutFeedback: { text: m['actions.sign_out'](), variant: 'loading' },
						authAdmission: undefined,
						providerDestination: undefined
					}
				}
			},
			BEGIN_AUTH: ({ context, event, children, value }, enq) => {
				const ready = context.ready
				const identityBinding = ready?.binding ?? context.signedOutBinding
				if (
					!matchesState('running', value) ||
					!identityBinding ||
					!context.route ||
					!context.navigateProvider ||
					context.restoration ||
					context.sessionRevision !== event.sessionRevision
				)
					return
				const command = {
					type: 'BEGIN',
					handle: event.handle,
					requiresConfirmation: ready?.identityKind === 'device'
				} satisfies Parameters<NonNullable<typeof children.oauth>['send']>[0]
				if (!children.oauth?.getSnapshot().can(command)) return
				enq.sendTo('oauth', command)
				return {
					context: {
						authAdmission: {
							revision: context.sessionRevision,
							binding: identityBinding,
							pathname: context.route.pathname
						}
					}
				}
			},
			CONFIRM_AUTH: ({ context, event }, enq) => {
				if (
					event.sessionRevision !== context.sessionRevision ||
					context.authAdmission?.binding !== (context.ready?.binding ?? context.signedOutBinding) ||
					context.authAdmission?.revision !== context.sessionRevision
				)
					return
				enq.sendTo('oauth', { type: 'CONFIRM' })
			},
			CANCEL_AUTH: ({ context, event }, enq) => {
				if (event.sessionRevision !== context.sessionRevision) return
				enq.sendTo('oauth', { type: 'CANCEL' })
				return { context: { authAdmission: undefined } }
			},
			OAUTH_RETURNED: ({ context }, enq) => {
				enq(() => context.authReturned?.())
				return { context: { callbackAttempt: undefined } }
			},
			OAUTH_REDIRECT: ({ context, event, value }, enq) => {
				if (
					!matchesState('running', value) ||
					!context.authAdmission ||
					context.authAdmission.revision !== context.sessionRevision ||
					context.authAdmission.binding !== (context.ready?.binding ?? context.signedOutBinding)
				)
					return
				enq.raise({ type: 'CLOSE' })
				return { context: { providerDestination: event.url } }
			},
			START_BACKUP: ({ event }, enq) => enq(() => event.submission.release()),
			START_WORKSPACE_RESTORE: ({ event }, enq) => enq(() => event.request.release()),
			TRANSFER_MUTATION_REQUEST: ({ context, event }, enq) => {
				const lease = context.forms
					? selectFinanceFormsLease(context.forms.owner.getSnapshot())
					: undefined
				if (
					lease &&
					context.forms &&
					context.forms.binding === context.ready?.binding &&
					event.request.scope?.lease === lease
				) {
					enq.sendTo(context.forms.owner, event)
				} else
					enq(() =>
						event.request.recipient.send({
							type: 'TRANSFER_MUTATION_RESULT',
							requestId: event.request.requestId,
							result: rejectedTransferMutation(event.request)
						})
					)
			},
			CANCEL_TRANSFER_MUTATION: ({ context, event }, enq) => {
				if (context.forms) enq.sendTo(context.forms.owner, event)
			},
			RECOVERY_VALIDATED: {},
			OBSERVE_LOCATION: ({ event }) => ({ context: { href: event.href } }),
			OBSERVE_NETWORK: ({ context, event }, enq) => {
				if (context.forms)
					enq.sendTo(context.forms.owner, { type: 'BANK_NETWORK', offline: event.offline })
				return { context: { offline: event.offline } }
			},
			OBSERVE_ROUTE: ({ context, event }, enq) => {
				if (event.revision <= Math.max(context.selection.revision, context.routeRevision)) return
				const leaveAuth =
					context.authAdmission !== undefined && context.authAdmission.pathname !== event.pathname
				if (leaveAuth) enq.sendTo('oauth', { type: 'CANCEL' })
				const route = { pathname: event.pathname, search: event.search, hash: event.hash }
				enq.raise({
					type: 'SELECT_CONTEXT',
					selection: {
						workspaceId: workspaceRoute(event.search).workspaceId,
						revision: event.revision
					},
					kind: transactionKindForPath(event.pathname),
					transactionId: transactionIdForPath(event.pathname)
				})
				return {
					context: {
						route,
						routeRevision: event.revision,
						href: `${route.pathname}${route.search}${route.hash}`,
						...(leaveAuth ? { authAdmission: undefined } : {})
					}
				}
			},
			RESTORATION_FAILED: ({ context, event }) =>
				sameRestoration(context, event)
					? {
							target: '.failed',
							context: { restoration: undefined, ready: undefined, facts: undefined }
						}
					: undefined,
			RESTORATION_FINISHED: ({ context, event }) => {
				if (!sameRestoration(context, event.scope)) return
				const completed = {
					restoration: undefined,
					restorationOutcome: event.result.outcome,
					recoveryNavigation:
						event.result.outcome === 'navigationFailed' ? event.result.navigation : undefined
				}
				return event.result.outcome === 'restorationChildFailed'
					? { target: '.failed', context: { ...completed, ready: undefined, facts: undefined } }
					: { context: completed }
			},
			CLOSE: ({ context }, enq) => {
				enq.sendTo('oauth', { type: 'CANCEL' })
				if (context.restoration) enq.sendTo(context.restoration.owner, { type: 'SHUTDOWN' })
				if (context.forms) enq.sendTo(context.forms.owner, { type: 'SHUTDOWN' })
				return {
					target: '.draining',
					context: {
						ready: undefined,
						facts: undefined,
						settledRestoration: undefined
					}
				}
			},
			FORMS_VIEW: ({ context, event }) =>
				event.binding === context.forms?.binding &&
				event.view.selectionRevision === context.selection.revision
					? event.view.status === 'failed'
						? {
								target: '.drainFailed',
								context: { formsView: undefined, ready: undefined, ...withdrawn }
							}
						: event.view.status === 'loading' &&
							  context.formsView?.status === 'ready' &&
							  context.formsView.selectionRevision === event.view.selectionRevision &&
							  event.view.workspaceLease !== undefined &&
							  event.view.workspaceLease === context.formsView.workspaceLease
							? // Keep the current scope's form DOM mounted while its fixed children publish updates.
								// Commands still go through the latest observations and native admission guards.
								undefined
							: { context: { formsView: event.view } }
					: undefined,
			FORMS_FAILED: ({ context, event }) =>
				event.binding === context.forms?.binding
					? {
							target: '.drainFailed',
							context: { formsView: undefined, ready: undefined, ...withdrawn }
						}
					: undefined,
			FORMS_CLOSED: ({ context, event, value }, enq) => {
				if (event.binding !== context.forms?.binding || !context.forms) return
				enq.stop(context.forms.observer)
				if (value === 'retiringForms')
					return {
						target:
							context.sessionStatus === 'error' || context.sessionStatus === 'closed'
								? '.failed'
								: context.ready
									? '.running.ready'
									: '.running.waiting',
						context: { forms: undefined, formsView: undefined }
					}
				if (value === 'cleanupFailed' || value === 'failed' || value === 'drainFailed')
					return { context: { forms: undefined, formsView: undefined } }
				return {
					target: '.drainFailed',
					context: {
						forms: undefined,
						formsView: undefined,
						ready: undefined,
						...withdrawn
					}
				}
			},
			READ_DISPOSAL_FAILED: {
				target: '.cleanupFailed',
				context: { ready: undefined, ...withdrawn }
			},
			NATIVE_FAILED: {
				target: '.failed',
				context: { ready: undefined, ...withdrawn }
			}
		},
		states: {
			running: {
				initial: 'waiting',
				on: {
					REGISTER_RESTORATION: ({ context, event }) => {
						if (
							context.restoration ||
							event.scope.binding !== context.session.binding ||
							event.sessionRevision !== context.sessionRevision ||
							event.scope.attempt <= context.restorationAttempt
						)
							return
						return {
							context: {
								restoration: { scope: event.scope, owner: event.owner, operation: event.operation },
								recoveryNavigation: undefined,
								restorationAttempt: event.scope.attempt,
								restorationOutcome: undefined
							}
						}
					},
					RECOVERY_VALIDATED: ({ context, event }) => {
						if (event.attempt !== context.restoration?.scope.attempt) return
						return { context: { validatedRestorationAttempt: event.attempt } }
					},
					RECOVERY_DRAIN_REQUESTED: ({ context, event }, enq) => {
						if (event.attempt !== context.restoration?.scope.attempt) return
						if (context.forms) enq.sendTo(context.forms.owner, { type: 'SHUTDOWN' })
						return {
							target: '#finance-worker.restoring.draining',
							context: {
								ready: undefined,
								facts: undefined,
								formsView: undefined,
								readBinding: undefined,
								sessionRevision: context.sessionRevision + 1
							}
						}
					},
					SESSION: ({ context, event }, enq) => {
						const view = event.view,
							ready = view.observation
						if (
							context.authAdmission &&
							(view.stage !== 'active' ||
								(ready?.status !== 'ready' && ready?.status !== 'signed-out') ||
								ready.binding !== context.authAdmission.binding)
						)
							enq.sendTo('oauth', { type: 'CANCEL' })
						if (
							context.restoration &&
							(context.ready
								? ready?.status !== 'ready' || ready.binding !== context.ready.binding
								: view.status !== context.sessionStatus)
						)
							enq.sendTo(context.restoration.owner, { type: 'SHUTDOWN' })
						if (
							view.stage === 'failed' ||
							view.stage === 'closed' ||
							view.stage === 'openFailed' ||
							view.stage === 'observerFailed' ||
							(view.status === 'error' && ready?.status !== 'ready')
						) {
							const next = {
								...context,
								...deletionSessionPatch(context, ready),
								signedOutBinding: ready?.status === 'signed-out' ? ready.binding : undefined,
								authAdmission: undefined,
								ready: undefined,
								...withdrawn,
								sessionStatus: view.status
							}
							if (context.forms) enq.sendTo(context.forms.owner, { type: 'SHUTDOWN' })
							return {
								target: context.forms ? '#finance-worker.retiringForms' : '#finance-worker.failed',
								context: { ...next, sessionStatus: 'error' }
							}
						}
						if (
							view.stage === 'active' &&
							ready?.status === 'signed-out' &&
							context.signedOutBinding === ready.binding
						)
							return { context: { sessionStatus: view.status } }
						if (ready?.status !== 'ready') {
							const next = {
								...context,
								...deletionSessionPatch(context, ready),
								sessionRevision:
									ready?.status === 'signed-out' && context.signedOutBinding !== ready.binding
										? context.sessionRevision + 1
										: context.sessionRevision,
								signedOutBinding: ready?.status === 'signed-out' ? ready.binding : undefined,
								authAdmission: undefined,
								ready: undefined,
								...withdrawn,
								sessionStatus: view.status
							}
							if (context.forms) {
								enq.sendTo(context.forms.owner, { type: 'SHUTDOWN' })
								return { target: '#finance-worker.retiringForms', context: next }
							}
							return { target: '.waiting', context: next }
						}
						if (context.ready?.binding === ready.binding)
							return { context: { ready, sessionStatus: view.status } }
						const next = {
							...context,
							...deletionSessionPatch(context, ready),
							signedOutBinding: undefined,
							authAdmission: undefined,
							ready,
							...withdrawn,
							readBinding: {},
							accessBinding: {},
							sessionRevision: context.sessionRevision + 1,
							overviewFilters: undefined,
							...transactionContextForRoute(context.route),
							selectedAccountIds: null,
							sessionStatus: view.status
						}
						if (context.forms && context.forms.binding !== ready.binding) {
							enq.sendTo(context.forms.owner, { type: 'SHUTDOWN' })
							return { target: '#finance-worker.retiringForms', context: next }
						}
						return { target: '.ready', reenter: true, context: next }
					},
					SELECT_CONTEXT: ({ context, event, value }, enq) => {
						if (event.selection.revision <= context.selection.revision) return
						const retainReads =
							context.route !== undefined &&
							context.facts !== undefined &&
							context.facts.status !== 'failed' &&
							event.selection.workspaceId === context.selection.workspaceId &&
							event.kind === context.transactionKind &&
							(event.transactionId ?? null) === context.transactionId
						const retainAccess =
							matchesState({ running: 'ready' }, value) &&
							event.selection.workspaceId === context.selection.workspaceId &&
							context.accessFacts?.status !== 'failed'
						const readBinding = retainReads ? required(context.readBinding) : {}
						const location = context.route
							? transactionListLocation(context.route.search)
							: undefined
						const next = {
							...context,
							selection: {
								workspaceId: event.selection.workspaceId,
								revision: event.selection.revision
							},
							overviewFilters:
								event.selection.workspaceId === context.selection.workspaceId
									? context.overviewFilters
									: undefined,
							selectedAccountIds:
								event.selection.workspaceId === context.selection.workspaceId
									? context.selectedAccountIds
									: null,
							transactionKind: event.kind,
							transactionId: event.transactionId ?? null,
							ledgerFilters: location?.filters ?? context.ledgerFilters,
							ledgerPage:
								location?.requestedPage ??
								(event.selection.workspaceId === context.selection.workspaceId &&
								event.kind === context.transactionKind
									? context.ledgerPage
									: 1),
							readBinding,
							accessBinding: retainAccess ? context.accessBinding : {},
							accessFacts: retainAccess ? context.accessFacts : undefined,
							contentFacts: retainReads ? context.contentFacts : undefined,
							facts: retainReads
								? context.facts
								: context.facts
									? ({
											...context.facts,
											binding: readBinding,
											status: 'loading',
											bankConnections: null,
											bankLinks: null,
											transfers: null,
											workspaceMembers: null,
											accountGrants: null,
											workspace: retainAccess ? context.accessFacts?.workspace : undefined,
											accounts: null,
											membership: retainAccess ? context.accessFacts?.membership : undefined,
											grants: null,
											categories: null,
											tags: null,
											accountCategories: null,
											accountTags: null,
											transaction: undefined,
											transactions: null
										} satisfies FinanceQueryFacts)
									: undefined
						}
						if (context.forms)
							enq.sendTo(context.forms.owner, {
								type: 'OBSERVE',
								...formsInput(next)
							})
						if (retainReads) return { context: next }
						if (retainAccess) {
							return { context: { ...next, formsView: undefined } }
						}
						return {
							target: context.ready ? '.ready' : '.waiting',
							reenter: true,
							context: { ...next, formsView: undefined }
						}
					},
					NAVIGATE_WORKSPACE: ({ context, event }, enq) => {
						const forms = commandForms(context, event)
						if (!forms || !context.route) return
						enq.sendTo(forms.owner, {
							type: 'SELECT_WORKSPACE',
							workspaceId: event.workspaceId
						})
					},
					RETRY_WORKSPACE_NAVIGATION: ({ context, event }, enq) => {
						const forms = commandForms(context, event)
						if (!forms || !context.route) return
						enq.sendTo(forms.owner, { type: 'RETRY_NAVIGATION' })
					},
					OPEN_TRANSACTION: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.route ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding ||
							!context.selection.workspaceId
						)
							return
						if (
							event.transactionId !== null &&
							!context.facts?.transactions?.some(
								(row) =>
									row.id === event.transactionId &&
									row.organizationId === context.selection.workspaceId &&
									row.kind === context.transactionKind
							)
						)
							return
						const path = transactionPages[context.transactionKind].path
						enq.sendTo(context.forms.owner, {
							type: 'NAVIGATE',
							replace: false,
							destination: withQueryParams(
								workspaceHref(
									context.selection.workspaceId,
									event.transactionId ? `${path}/${encodeURIComponent(event.transactionId)}` : path
								),
								transactionListQuery(context.ledgerFilters, context.ledgerPage)
							)
						})
					},
					SET_ACCOUNT_SELECTED: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.facts?.accounts?.some(
								(account) => account.id === event.accountId && !account.archivedAt
							)
						)
							return
						if (
							context.route &&
							context.forms &&
							new URLSearchParams(context.route.search).has('page')
						)
							enq.sendTo(context.forms.owner, {
								type: 'NAVIGATE',
								replace: true,
								destination: withQueryParams(
									`${context.route.pathname}${context.route.search}${context.route.hash}`,
									{ page: null }
								)
							})
						return {
							context: {
								selectedAccountIds: toggleSelectedAccount(
									context.selectedAccountIds,
									context.facts.accounts,
									event.accountId,
									event.checked
								),
								ledgerPage: 1
							}
						}
					},
					SET_ALL_ACCOUNTS_SELECTED: ({ context, event }, enq) => {
						if (!sameFinancialCommandScope(context, event) || !context.facts?.accounts) return
						if (
							context.route &&
							context.forms &&
							new URLSearchParams(context.route.search).has('page')
						)
							enq.sendTo(context.forms.owner, {
								type: 'NAVIGATE',
								replace: true,
								destination: withQueryParams(
									`${context.route.pathname}${context.route.search}${context.route.hash}`,
									{ page: null }
								)
							})
						return { context: { selectedAccountIds: event.checked ? null : [], ledgerPage: 1 } }
					},
					SET_LEDGER_PAGE: ({ context, event }, enq) => {
						if (!sameFinancialCommandScope(context, event)) return
						if (context.route && context.forms) {
							enq.sendTo(context.forms.owner, {
								type: 'NAVIGATE',
								replace: false,
								destination: withQueryParams(
									`${context.route.pathname}${context.route.search}${context.route.hash}`,
									{ page: event.page > 1 ? event.page : null }
								)
							})
							return
						}
						return { context: { ledgerPage: event.page } }
					},
					SET_LEDGER_FILTERS: ({ context, event }) => {
						if (!sameFinancialCommandScope(context, event)) return
						if (context.route) return
						return { context: { ledgerFilters: event.filters, ledgerPage: 1 } }
					},
					INITIALIZE_OVERVIEW_FILTERS: ({ context, event }) => {
						if (!sameFinancialCommandScope(context, event) || context.overviewFilters !== undefined)
							return
						return { context: { overviewFilters: event.filters } }
					},
					SET_OVERVIEW_FILTERS: ({ context, event }, enq) => {
						if (!sameFinancialCommandScope(context, event) || !context.overviewFilters) return
						if (
							context.overviewFilters &&
							Object.entries(event.filters).every(
								([key, value]) => Reflect.get(context.overviewFilters ?? {}, key) === value
							)
						)
							return
						if (context.route && context.forms && context.ledgerPage !== 1)
							enq.sendTo(context.forms.owner, {
								type: 'NAVIGATE',
								replace: true,
								destination: withQueryParams(
									`${context.route.pathname}${context.route.search}${context.route.hash}`,
									{ page: null }
								)
							})
						return {
							context: {
								overviewFilters: { ...context.overviewFilters, ...event.filters },
								ledgerPage: 1
							}
						}
					},
					SHARING: ({ context, event }, enq) => {
						const forms = commandForms(context, event)
						if (!forms) return
						enq.sendTo(forms.owner, { type: 'SHARING', command: event.command })
					},
					SET_ACCOUNT_DELETE_GRANT: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, {
							type: 'SET_ACCOUNT_DELETE_GRANT',
							accountId: event.accountId,
							userId: event.userId,
							canDelete: event.canDelete
						})
					},
					START_BACKUP: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						) {
							enq(() => event.submission.release())
							return {}
						}
						enq.sendTo(context.forms.owner, { type: 'START_BACKUP', submission: event.submission })
					},
					START_WORKSPACE_RESTORE: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						) {
							enq(() => event.request.release())
							return {}
						}
						enq.sendTo(context.forms.owner, {
							type: 'START_WORKSPACE_RESTORE',
							request: event.request
						})
					},
					BACKUP_COMMAND: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'BACKUP_COMMAND', command: event.command })
					},
					WORKSPACE_RESTORE_COMMAND: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, {
							type: 'WORKSPACE_RESTORE_COMMAND',
							command: event.command
						})
					},
					WORKSPACE_CREATION: ({ context, event }, enq) => {
						const forms = commandForms(context, event)
						if (!forms) return
						enq.sendTo(forms.owner, { type: 'WORKSPACE_CREATION', command: event.command })
					},
					PROFILE: ({ context, event }, enq) => {
						if (
							!sameIdentityCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, {
							type: 'PROFILE',
							form: event.form,
							command: event.command
						})
					},
					DELETE_WORKSPACE: ({ context, event }, enq) => {
						const ready = context.ready,
							workspace = context.facts?.workspace,
							member = context.facts?.membership
						if (
							!sameWorkerCommandScope(context, event) ||
							context.facts?.status !== 'ready' ||
							context.offline ||
							!ready?.capabilities.workspaceDeletion ||
							!workspace ||
							workspace.id !== context.selection.workspaceId ||
							workspace.ownerId !== ready.identityId ||
							member?.role !== 'owner' ||
							member.userId !== ready.identityId ||
							member.organizationId !== workspace.id ||
							context.restoration ||
							!context.forms ||
							context.forms.binding !== ready.binding ||
							context.deletionResult?.result.settlement.kind === 'unresolved' ||
							context.deletionResult?.intent === 'unresolved'
						)
							return
						enq.sendTo(context.forms.owner, { type: 'SHUTDOWN' })
						return {
							target: '#finance-worker.deleting.draining',
							context: {
								deletion: {
									operationId: `${ready.identityId}:${workspace.id}:${context.sessionRevision}:${context.deletionAttempt + 1}`,
									workspaceId: workspace.id,
									name: workspace.name,
									scope: { identityId: ready.identityId, binding: ready.binding },
									operation: ready.capabilities.workspaceDeletion,
									continuation: 'resume'
								},
								deletionAttempt: context.deletionAttempt + 1,
								deletionResult: undefined,
								deletionNavigationFailed: false,
								facts: undefined,
								readBinding: undefined,
								formsView: undefined
							}
						}
					},
					RETRY_DELETE_NAVIGATION: ({ context, event }) =>
						sameWorkerCommandScope(context, event) &&
						context.deletionNavigationFailed &&
						context.deletionResult?.result.settlement.kind === 'confirmed'
							? {
									target: '#finance-worker.deleting.navigating',
									context: { deletionNavigationFailed: false }
								}
							: undefined,

					WORKSPACE_SETTINGS: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'WORKSPACE_SETTINGS', command: event.command })
					},
					CLASSIFICATION: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, {
							type: 'CLASSIFICATION',
							form: event.form,
							command: event.command
						})
					},
					ACCOUNT_ORDER: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'ACCOUNT_ORDER', command: event.command })
					},
					ACCOUNT_CREATION: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'ACCOUNT_CREATION', command: event.command })
					},
					ADD_SAMPLES: ({ context, event }, enq) => {
						if (debugEnabled && sameFinancialCommandScope(context, event) && context.forms)
							enq.sendTo(context.forms.owner, { type: 'ADD_SAMPLES', kind: event.kind })
					},
					RETRY_INITIALIZATION: ({ context, event }, enq) => {
						if (
							!sameWorkerCommandScope(context, event) ||
							!context.forms ||
							!context.formsView?.canRetryInitialization
						)
							return
						enq.sendTo(context.forms.owner, { type: 'SHUTDOWN' })
						return { target: '#finance-worker.retiringForms', context: { formsView: undefined } }
					},
					RETRY_INTEGRITY: ({ context, event }, enq) => {
						if (sameFinancialCommandScope(context, event) && context.forms)
							enq.sendTo(context.forms.owner, { type: 'RETRY_INTEGRITY' })
					},
					DISMISS_MUTATION_NOTICE: ({ context, event }, enq) => {
						if (sameFinancialCommandScope(context, event) && context.forms)
							enq.sendTo(context.forms.owner, { type: 'DISMISS_MUTATION_NOTICE' })
					},
					BANK_HISTORY: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'BANK_HISTORY', command: event.command })
					},
					BANK: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'BANK', event: event.command })
					},
					TRANSACTION_IMAGE: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'TRANSACTION_IMAGE', command: event.command })
					},
					TRANSFER_EDIT: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'TRANSFER_EDIT', command: event.command })
					},
					TRANSFER_ENTRY: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'TRANSFER_ENTRY', command: event.command })
					},
					TRANSACTION_EDIT: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'TRANSACTION_EDIT', command: event.command })
					},
					TRANSACTION_ENTRY: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'TRANSACTION_ENTRY', command: event.command })
					},
					ARCHIVE_ACCOUNT: ({ context, event }, enq) => {
						if (
							!sameFinancialCommandScope(context, event) ||
							!context.forms ||
							context.forms.binding !== context.ready?.binding
						)
							return
						enq.sendTo(context.forms.owner, { type: 'ARCHIVE_ACCOUNT', accountId: event.accountId })
					}
				},
				states: {
					waiting: {},
					ready: {
						entry: ({ context, self }, enq) => {
							if (!context.ready || context.forms) return
							if (context.formsAttachmentRevision >= Number.MAX_SAFE_INTEGER) {
								enq.raise({ type: 'NATIVE_FAILED' })
								return
							}
							const binding = context.ready.binding
							const owner = enq.spawn(
								context.ready.capabilities.createForms(
									observeForms,
									context.ready.capabilities.archiveAccount,
									context.navigate,
									context.accountOrderStorage,
									(event) => self.send(event),
									context.route !== undefined,
									(lease, facts) => self.send({ type: 'CONTENT_FACTS', binding, lease, facts }),
									() => self.send({ type: 'READ_DISPOSAL_FAILED' })
								),
								{
									id: 'forms',
									input: {
										...formsInput(context),
										offline: context.offline
									}
								}
							)
							const observer = enq.subscribeTo(owner, {
								snapshot: (snapshot): FormsReport => ({
									type: 'FORMS_VIEW',
									binding,
									view: selectFinanceFormsView(snapshot)
								}),
								done: (): FormsReport => ({ type: 'FORMS_CLOSED', binding }),
								error: (): FormsReport => ({ type: 'FORMS_FAILED', binding })
							})
							return {
								context: {
									forms: { binding, owner, observer },
									formsView: undefined,
									formsAttachmentRevision: context.formsAttachmentRevision + 1
								}
							}
						},
						initial: 'reading',
						on: {
							CONTENT_FACTS: ({ context, event }, enq) => {
								if (
									!context.forms ||
									event.binding !== context.ready?.binding ||
									event.lease !== selectFinanceFormsLease(context.forms.owner.getSnapshot()) ||
									event.facts.binding !== context.readBinding ||
									event.lease.request.workspaceId !== context.selection.workspaceId ||
									financeWorkspaceAccess(
										context.ready?.identityId,
										context.selection.workspaceId,
										context.accessFacts
									) !== 'allowed'
								)
									return
								const contentFacts = event.facts
								const facts = combineFinanceQueryFacts(contentFacts, context.accessFacts)
								if (context.forms)
									enq.sendTo(context.forms.owner, {
										type: 'OBSERVE',
										...formsInput({ ...context, facts, contentFacts })
									})
								return {
									target: facts.status === 'failed' ? '.readFailed' : '.reading',
									context: { facts, contentFacts }
								}
							}
						},
						invoke: {
							id: 'workspaceAccess',
							src: 'workspaceAccess',
							input: ({ context, self }) => ({
								ready: required(context.ready),
								workspaceId: context.selection.workspaceId,
								binding: context.accessBinding,
								initialWorkspaces: context.facts?.workspaces ?? null,
								initialProfile: context.facts?.profile,
								initialMembership:
									context.accessFacts?.status === 'observing' &&
									context.accessFacts.binding === context.accessBinding &&
									context.accessFacts.membership?.organizationId === context.selection.workspaceId
										? context.accessFacts.membership
										: undefined,
								reportDisposalFailure: () => self.send({ type: 'READ_DISPOSAL_FAILED' })
							}),
							onSnapshot: ({ context, event }, enq) => {
								const accessFacts = selectFinanceWorkspaceAccessFacts(event.snapshot)
								if (accessFacts.binding !== context.accessBinding) return
								const contentFacts = contentForAccess(context, accessFacts)
								const facts = combineFinanceQueryFacts(contentFacts, accessFacts)
								if (context.forms)
									enq.sendTo(context.forms.owner, {
										type: 'OBSERVE',
										...formsInput({ ...context, facts, contentFacts, accessFacts })
									})
								return accessFacts.status === 'failed'
									? { target: '.readFailed', context: { accessFacts, contentFacts, facts } }
									: { context: { accessFacts, facts, contentFacts } }
							},
							onError: ({ context }, enq) => {
								const accessFacts: WorkspaceAccessFacts = {
									binding: context.accessBinding,
									status: 'failed',
									profile: undefined,
									workspace: undefined,
									workspaces: null,
									membership: undefined
								}
								const contentFacts = emptyFinanceContentFacts(
									required(context.readBinding),
									'failed'
								)
								const facts = combineFinanceQueryFacts(contentFacts, accessFacts)
								if (context.forms)
									enq.sendTo(context.forms.owner, {
										type: 'OBSERVE',
										...formsInput({ ...context, facts, contentFacts, accessFacts })
									})
								return { target: '.readFailed', context: { facts, contentFacts, accessFacts } }
							}
						},
						states: {
							reading: {},
							readFailed: {
								on: {
									RETRY_WORKSPACE_NAVIGATION: ({ context, event }) =>
										sameWorkerCommandScope(context, event) && context.route && context.ready
											? {
													target: '#finance-worker.running.ready',
													reenter: true,
													context: {
														facts: undefined,
														contentFacts: undefined,
														accessFacts: undefined,
														accessBinding: {},
														readBinding: {},
														formsView: undefined
													}
												}
											: undefined
								}
							}
						}
					}
				}
			},
			restoring: {
				initial: 'draining',
				on: {
					SESSION: {},
					SELECT_CONTEXT: ({ context, event }) =>
						event.selection.revision > context.selection.revision
							? {
									context: {
										selection: { workspaceId: null, revision: event.selection.revision },
										transactionKind: event.kind
									}
								}
							: undefined,
					FORMS_VIEW: {},
					RECOVERY_VALIDATED: {},
					RECOVERY_DRAIN_REQUESTED: {},
					RESTORATION_FINISHED: ({ context, event, value }) => {
						if (!sameRestoration(context, event.scope)) return
						return matchesState({ restoring: 'mutating' }, value)
							? { target: '.resuming', context: { settledRestoration: event } }
							: { context: { settledRestoration: event } }
					}
				},
				states: {
					draining: {
						initial: 'assessing',
						states: {
							assessing: {
								type: 'choice',
								choice: ({ context }) => ({
									target: context.forms ? 'waiting' : '#finance-worker.restoring.prepared'
								})
							},
							waiting: {
								on: {
									FORMS_CLOSED: ({ context, event }, enq) => {
										if (!context.forms || event.binding !== context.forms.binding) return
										enq.stop(context.forms.observer)
										return {
											target: '#finance-worker.restoring.prepared',
											context: { forms: undefined, formsView: undefined }
										}
									}
								}
							}
						}
					},
					prepared: {
						type: 'choice',
						choice: ({ context }) => ({
							target: context.settledRestoration ? 'resuming' : 'mutating'
						})
					},
					mutating: {
						entry: ({ context }, enq) => {
							if (context.restoration)
								enq.sendTo(context.restoration.owner, {
									type: 'WORKSPACE_DRAINED'
								})
						}
					},
					resuming: {
						type: 'choice',
						choice: ({ context }) => {
							const settled = required(context.settledRestoration),
								view = settled.view
							const ready =
								view.stage === 'active' &&
								settled.result.outcome !== 'restorationChildFailed' &&
								view.observation?.status === 'ready'
									? view.observation
									: undefined
							return {
								target:
									view.stage === 'active' &&
									view.status !== 'error' &&
									settled.result.outcome !== 'restorationChildFailed'
										? ready
											? '#finance-worker.running.ready'
											: '#finance-worker.running.waiting'
										: '#finance-worker.failed',
								context: {
									ready,
									sessionStatus: view.status,
									signedOutBinding:
										view.observation?.status === 'signed-out'
											? view.observation.binding
											: undefined,
									readBinding: {},
									accessBinding: {},
									accessFacts: undefined,
									contentFacts: undefined,
									restoration: undefined,
									settledRestoration: undefined,
									restorationOutcome: settled.result.outcome,
									recoveryNavigation:
										settled.result.outcome === 'navigationFailed'
											? settled.result.navigation
											: undefined,
									selection: { workspaceId: null, revision: context.selection.revision },
									transactionId: null,
									ledgerPage: 1,
									ledgerFilters: emptyLedgerFilters,
									selectedAccountIds: null
								}
							}
						}
					}
				}
			},
			deleting: {
				initial: 'draining',
				on: {
					NATIVE_FAILED: ({ context }, enq) => {
						enq.sendTo('deletion', { type: 'INTERRUPT', command: { type: 'SHUTDOWN' } })
						return {
							context: {
								deletion: {
									...required(context.deletion),
									continuation: context.deletion?.continuation === 'close' ? 'close' : 'invalidate'
								}
							}
						}
					},
					READ_DISPOSAL_FAILED: ({ context }, enq) => {
						enq.sendTo('deletion', { type: 'INTERRUPT', command: { type: 'SHUTDOWN' } })
						return {
							context: {
								deletion: {
									...required(context.deletion),
									continuation: context.deletion?.continuation === 'close' ? 'close' : 'invalidate'
								}
							}
						}
					},
					FORMS_VIEW: {},
					FORMS_FAILED: ({ context, event }) =>
						context.forms?.binding === event.binding
							? { target: '#finance-worker.drainFailed' }
							: undefined,
					SESSION: ({ context, event }, enq) => {
						const observation = event.view.observation
						if (
							event.view.stage === 'active' &&
							observation?.status === 'ready' &&
							observation.binding === context.deletion?.scope.binding
						)
							return
						if (context.deletion) {
							enq.sendTo('deletion', { type: 'INTERRUPT', command: { type: 'CANCEL' } })
							return {
								context: {
									deletion: {
										...context.deletion,
										continuation: context.deletion.continuation === 'close' ? 'close' : 'invalidate'
									}
								}
							}
						}
					},
					CLOSE: ({ context }, enq) => {
						if (context.deletion) {
							enq.sendTo('deletion', { type: 'INTERRUPT', command: { type: 'SHUTDOWN' } })
							return { context: { deletion: { ...context.deletion, continuation: 'close' } } }
						}
					},
					SELECT_CONTEXT: ({ context, event }, enq) => {
						if (event.selection.revision <= context.selection.revision) return
						if (context.deletion) {
							enq.sendTo('deletion', { type: 'INTERRUPT', command: { type: 'CANCEL' } })
							return {
								context: {
									deletion: {
										...context.deletion,
										continuation: context.deletion.continuation === 'close' ? 'close' : 'invalidate'
									}
								}
							}
						}
					}
				},
				states: {
					draining: {
						on: {
							NATIVE_FAILED: ({ context }) => ({
								context: {
									deletion: {
										...required(context.deletion),
										continuation:
											context.deletion?.continuation === 'close' ? 'close' : 'invalidate'
									}
								}
							}),
							READ_DISPOSAL_FAILED: ({ context }) => ({
								context: {
									deletion: {
										...required(context.deletion),
										continuation:
											context.deletion?.continuation === 'close' ? 'close' : 'invalidate'
									}
								}
							}),
							// No deletion child exists yet. Preserve interruption until actual financial cleanup finishes.
							CLOSE: ({ context }) => ({
								context: { deletion: { ...required(context.deletion), continuation: 'close' } }
							}),
							SESSION: ({ context, event }) =>
								event.view.observation?.status === 'ready' &&
								event.view.observation.binding === context.deletion?.scope.binding
									? undefined
									: {
											context: {
												deletion: {
													...required(context.deletion),
													continuation:
														context.deletion?.continuation === 'close' ? 'close' : 'invalidate'
												}
											}
										},
							SELECT_CONTEXT: ({ context, event }) =>
								event.selection.revision <= context.selection.revision
									? undefined
									: {
											context: {
												deletion: {
													...required(context.deletion),
													continuation:
														context.deletion?.continuation === 'close' ? 'close' : 'invalidate'
												}
											}
										},
							FORMS_CLOSED: ({ context, event }, enq) => {
								if (!context.forms || event.binding !== context.forms.binding) return
								enq.stop(context.forms.observer)
								return { target: 'admitting', context: { forms: undefined, formsView: undefined } }
							}
						}
					},
					admitting: {
						type: 'choice',
						choice: ({ context }) => ({
							target: context.deletion?.continuation === 'resume' ? 'working' : 'resuming'
						})
					},
					working: {
						invoke: {
							id: 'deletion',
							src: 'deletion',
							input: ({ context }) => ({
								operationId: required(context.deletion).operationId,
								input: {
									operationId: required(context.deletion).operationId,
									workspaceId: required(context.deletion).workspaceId,
									scope: required(context.deletion).scope
								},
								spawn: required(context.deletion).operation
							}),
							onDone: ({ event, context }) => {
								if (event.output.kind === 'failed') return { target: '#finance-worker.drainFailed' }
								return {
									target:
										context.deletion?.continuation === 'resume' &&
										event.output.output.result.settlement.kind === 'confirmed'
											? 'navigating'
											: 'resuming',
									context: { deletionResult: event.output.output }
								}
							},
							onError: { target: '#finance-worker.drainFailed' }
						}
					},
					navigating: {
						on: {
							SESSION: {},
							NATIVE_FAILED: {},
							READ_DISPOSAL_FAILED: {},
							SELECT_CONTEXT: {},
							CLOSE: ({ context }) => ({
								context: { deletion: { ...required(context.deletion), continuation: 'close' } }
							})
						},
						invoke: {
							src: 'deletionNavigation',
							input: ({ context }) => ({
								navigate: context.navigate,
								href: context.href ?? '/settings/workspace'
							}),
							onDone: { target: 'resuming' },
							onError: { target: 'resuming', context: { deletionNavigationFailed: true } }
						}
					},
					resuming: {
						entry: (_args, enq) => enq.sendTo('sessionObservation', { type: 'REFRESH' }),
						always: ({ context }) => {
							return {
								target:
									context.deletion?.continuation === 'close'
										? '#finance-worker.draining'
										: '#finance-worker.running.waiting',
								context: {
									ready: undefined,
									facts: undefined,
									readBinding: {},
									formsView: undefined,
									selection: { workspaceId: null, revision: context.selection.revision + 1 },
									sessionRevision: context.sessionRevision + 1
								}
							}
						}
					}
				}
			},

			retiringForms: {
				on: {
					FORMS_VIEW: {},
					SESSION: ({ context, event }) => {
						const observation = event.view.observation
						const ready =
							event.view.stage === 'active' && observation?.status === 'ready'
								? observation
								: undefined
						return {
							context: {
								ready,
								signedOutBinding:
									event.view.stage === 'active' && observation?.status === 'signed-out'
										? observation.binding
										: undefined,
								selectedAccountIds:
									ready && ready.binding !== context.ready?.binding
										? null
										: context.selectedAccountIds,
								...(ready && ready.binding !== context.ready?.binding
									? transactionContextForRoute(context.route)
									: {}),
								...withdrawn,
								formsView: undefined,
								readBinding: {},
								accessBinding: {},
								accessFacts: undefined,
								contentFacts: undefined,
								sessionRevision:
									ready && ready.binding !== context.ready?.binding
										? context.sessionRevision + 1
										: context.sessionRevision,
								sessionStatus:
									event.view.stage === 'failed' ||
									event.view.stage === 'observerFailed' ||
									event.view.stage === 'openFailed'
										? 'error'
										: event.view.status
							}
						}
					},
					SELECT_CONTEXT: ({ context, event }) =>
						event.selection.revision > context.selection.revision
							? {
									context: {
										selection: event.selection,
										selectedAccountIds:
											event.selection.workspaceId === context.selection.workspaceId
												? context.selectedAccountIds
												: null,
										transactionKind: event.kind,
										transactionId: event.transactionId ?? null,
										formsView: undefined
									}
								}
							: undefined
				}
			},
			draining: {
				meta: { authMessage: { text: m['login.atproto_working'](), variant: 'info' } },
				type: 'parallel',
				on: {
					CLOSE: ({ context }) =>
						context.signOutRequest
							? {
									context: { signOutRequest: { ...context.signOutRequest, continuation: 'close' } }
								}
							: undefined,
					NATIVE_FAILED: {},
					FORMS_VIEW: ({ context, event }) =>
						event.binding === context.forms?.binding && event.view.status === 'failed'
							? {
									target: '#finance-worker.drainFailed',
									context: { formsView: undefined, ready: undefined, ...withdrawn }
								}
							: undefined
				},
				onDone: ({ context }) => ({
					target: context.signOutRequest ? 'signingOut' : 'closingSession'
				}),
				states: {
					financial: {
						initial: 'assessing',
						states: {
							assessing: {
								type: 'choice',
								choice: ({ context }) => ({ target: context.forms ? 'waiting' : 'closed' })
							},
							waiting: {
								on: {
									FORMS_CLOSED: ({ context, event }, enq) => {
										if (!context.forms || event.binding !== context.forms.binding) return
										enq.stop(context.forms.observer)
										return { target: 'closed', context: { forms: undefined, formsView: undefined } }
									}
								}
							},
							closed: { type: 'final' }
						}
					},
					recovery: {
						initial: 'assessing',
						states: {
							assessing: {
								type: 'choice',
								choice: ({ context }) => ({ target: context.restoration ? 'waiting' : 'closed' })
							},
							waiting: {
								on: {
									RESTORATION_FINISHED: ({ context, event }) =>
										sameRestoration(context, event.scope)
											? { target: 'closed', context: { restoration: undefined } }
											: undefined,
									RESTORATION_FAILED: ({ context, event }) =>
										sameRestoration(context, event)
											? { target: 'closed', context: { restoration: undefined } }
											: undefined
								}
							},
							closed: { type: 'final' }
						}
					}
				}
			},
			signingOut: {
				on: {
					SESSION: {},
					NATIVE_FAILED: {},
					READ_DISPOSAL_FAILED: {},
					FORMS_VIEW: {},
					CLOSE: ({ context }) => ({
						context: {
							signOutRequest: { ...required(context.signOutRequest), continuation: 'close' }
						}
					})
				},
				invoke: {
					src: 'signOut',
					input: ({ context }) => {
						const request = required(context.signOutRequest)
						return {
							provider: required(context.clearAppSession),
							observeSession: () => {
								const view = context.session.view.get(),
									observation = view.observation
								return view.stage !== 'active'
									? 'unavailable'
									: observation?.status === 'signed-out'
										? 'signed-out'
										: observation?.status === 'ready'
											? observation.binding === request.before.binding
												? 'current'
												: 'replaced'
											: 'unavailable'
							},
							session: {
								session: context.session,
								scope: request.scope,
								change: { operation: 'signOut', before: request.before }
							}
						}
					},
					onDone: ({ event }) => ({
						target: 'resumingIdentity',
						context: {
							...(event.output.outcome === 'completed' ? { callbackAttempt: undefined } : {}),
							signOutFeedback:
								event.output.outcome === 'failed'
									? { text: m['login.sign_out_failed'](), variant: 'error' }
									: undefined
						}
					}),
					onError: {
						target: 'resumingIdentity',
						context: { signOutFeedback: { text: m['login.sign_out_failed'](), variant: 'error' } }
					}
				}
			},
			resumingIdentity: {
				type: 'choice',
				choice: ({ context }) => {
					if (required(context.signOutRequest).continuation === 'close')
						return { target: 'closingSession', context: { signOutRequest: undefined } }
					const view = context.session.view.get(),
						observation = view.observation
					const ready =
						view.stage === 'active' && observation?.status === 'ready' ? observation : undefined
					return {
						target:
							view.stage === 'active' ? (ready ? 'running.ready' : 'running.waiting') : 'failed',
						context: {
							ready,
							signedOutBinding:
								observation?.status === 'signed-out' ? observation.binding : undefined,
							sessionStatus: view.status,
							sessionRevision: context.sessionRevision + 1,
							signOutRequest: undefined,
							readBinding: {},
							accessBinding: {},
							accessFacts: undefined,
							contentFacts: undefined,
							facts: undefined,
							formsView: undefined,
							selectedAccountIds: null,
							selection: {
								workspaceId: workspaceRoute(context.route?.search ?? '').workspaceId,
								revision: Math.max(context.selection.revision, context.routeRevision)
							},
							...transactionContextForRoute(context.route)
						}
					}
				}
			},
			drainFailed: {
				meta: { authMessage: { text: m['login.atproto_failed'](), variant: 'error' } },
				on: { CLOSE: {} }
			},
			closeFailed: {
				meta: { authMessage: { text: m['login.atproto_failed'](), variant: 'error' } },
				on: {
					CLOSE: { target: 'closingSession' },
					RETRY_AUTH: ({ context, event }) =>
						context.providerDestination && event.sessionRevision === context.sessionRevision
							? { target: 'closingSession' }
							: undefined
				}
			},
			closingSession: {
				meta: { authMessage: { text: m['login.atproto_working'](), variant: 'info' } },
				on: { CLOSE: {}, NATIVE_FAILED: { target: 'closeFailed' } },
				invoke: {
					src: 'custody',
					onDone: ({ event }) => ({
						target: event.output ? 'releasingSession' : 'closeFailed'
					}),
					onError: { target: 'closeFailed' }
				}
			},
			releasingSession: {
				meta: { authMessage: { text: m['login.atproto_working'](), variant: 'info' } },
				on: { CLOSE: {}, NATIVE_FAILED: { target: 'closeFailed' } },
				invoke: {
					src: 'closeSession',
					input: ({ context }) => context.session,
					onDone: ({ event }) => ({
						target: event.output.outcome === 'closed' ? 'closingAccountStore' : 'closeFailed'
					}),
					onError: { target: 'closeFailed' }
				}
			},
			closingAccountStore: {
				meta: { authMessage: { text: m['login.atproto_working'](), variant: 'info' } },
				on: { CLOSE: {}, NATIVE_FAILED: { target: 'closeFailed' } },
				invoke: {
					src: 'closeStore',
					input: ({ context }) => context.closeAccountStore,
					onDone: { target: 'closingBroker' },
					onError: { target: 'closeFailed' }
				}
			},
			closingBroker: {
				meta: { authMessage: { text: m['login.atproto_working'](), variant: 'info' } },
				on: { CLOSE: {}, NATIVE_FAILED: { target: 'closeFailed' } },
				invoke: {
					src: 'closeBroker',
					input: ({ context }) => context.closeBroker,
					onDone: ({ context, event }) => {
						const receipt = event.output
						return {
							target:
								receipt.scope === context.brokerIdentity.scope &&
								receipt.requestId === context.brokerIdentity.requestId
									? context.providerDestination
										? 'navigatingProvider'
										: 'closed'
									: 'closeFailed'
						}
					},
					onError: { target: 'closeFailed' }
				}
			},
			navigatingProvider: {
				meta: { authMessage: { text: m['login.atproto_working'](), variant: 'info' } },
				on: { CLOSE: {} },
				invoke: {
					src: 'navigateProvider',
					input: ({ context }) => ({
						navigate: context.navigateProvider,
						url: required(context.providerDestination)
					}),
					onDone: { target: 'closed' },
					onError: { target: 'providerNavigationFailed' }
				}
			},
			providerNavigationFailed: {
				meta: { authMessage: { text: m['login.atproto_failed'](), variant: 'error' } },
				on: {
					CLOSE: {},
					RETRY_AUTH: ({ context, event }) =>
						event.sessionRevision === context.sessionRevision
							? { target: 'navigatingProvider' }
							: undefined
				}
			},
			cleanupFailed: { on: { CLOSE: {}, NATIVE_FAILED: {}, FORMS_VIEW: {}, FORMS_FAILED: {} } },
			failed: {
				on: {
					SELECT_CONTEXT: ({ context, event }) =>
						event.selection.revision > context.selection.revision
							? {
									context: {
										selection: event.selection,
										transactionKind: event.kind,
										transactionId: event.transactionId ?? null
									}
								}
							: undefined,
					RETRY_SESSION: ({ context }) => {
						if (context.forms || context.restoration) return
						return { target: 'retryingSession' }
					}
				}
			},
			retryingSession: {
				invoke: {
					src: 'retrySession',
					input: ({ context }) => ({
						session: context.session,
						scope: { binding: context.session.binding, attempt: context.sessionRevision },
						change: { operation: 'retry' }
					}),
					onDone: ({ event }, enq) => {
						if (event.output.outcome !== 'completed') return { target: 'failed' }
						enq.sendTo('sessionObservation', { type: 'REFRESH' })
						return { target: 'running.waiting' }
					},
					onError: { target: 'failed' }
				}
			},
			closed: { type: 'final' }
		}
	})
}
function invitationEntryMessage(facts: {
	online: boolean | undefined
	canBegin: boolean
	canSignOut: boolean
	canReview: boolean
}): WorkerSharingMessage {
	if (facts.online === false) return { text: m['database.offline'](), variant: 'info' }
	if (facts.canBegin && !facts.canSignOut && !facts.canReview)
		return { text: m['navigation.login'](), variant: 'info', action: 'signIn' }
	return { text: m['status.loading'](), variant: 'loading' }
}

export function selectFinanceWorkerView(
	snapshot: SnapshotFrom<ReturnType<typeof createFinanceWorkerMachine>>
): FinanceWorkerView {
	const { context } = snapshot
	const status = snapshot.matches('closed')
		? 'closed'
		: snapshot.status !== 'active' ||
			  snapshot.matches('failed') ||
			  snapshot.matches('cleanupFailed') ||
			  snapshot.matches('drainFailed') ||
			  snapshot.matches('closeFailed') ||
			  snapshot.matches('providerNavigationFailed') ||
			  snapshot.matches({ running: { ready: 'readFailed' } })
			? 'failed'
			: snapshot.matches('draining') ||
				  snapshot.matches('closingSession') ||
				  snapshot.matches('releasingSession') ||
				  snapshot.matches('signingOut') ||
				  snapshot.matches('closingAccountStore') ||
				  snapshot.matches('closingBroker') ||
				  snapshot.matches('navigatingProvider')
				? 'closing'
				: snapshot.matches('restoring')
					? 'loading'
					: context.ready
						? context.facts?.status !== 'ready'
							? 'loading'
							: 'ready'
						: context.sessionStatus === 'signed-out'
							? 'signed-out'
							: 'starting'
	const balances =
		context.facts?.accounts && context.facts.transactions
			? calculateAccountBalances(context.facts.accounts, context.facts.transactions)
			: null
	const observations = formsObservation(context)
	const transactionFacts = observations.transaction
	const edited = observations.edit.transaction
	const group =
		snapshot.status === 'active' &&
		context.forms?.binding === context.ready?.binding &&
		context.formsView?.selectionRevision === context.selection.revision
			? context.formsView
			: undefined
	const orderedAccounts = orderAccounts(
		context.facts?.accounts?.filter((account) => !account.archivedAt) ?? [],
		group?.order?.view.ids ?? []
	)
	const transactionAccounts = writableTransactionAccounts({
		...transactionFacts,
		accounts: orderedAccounts
	})
	const forms = group?.status === 'ready' ? group : undefined
	const navigation = status === 'failed' ? 'failed' : (group?.navigation?.status ?? 'waiting')
	const navigationNotice =
		navigation === 'waiting' || navigation === 'unavailable' || navigation === 'failed'

	const archive = forms?.archive
	const archiveRows = new Map(archive?.view.rows.map((row) => [row.account.id, row]) ?? [])

	const authView = selectFinanceAtprotoView(snapshot.children.oauth?.getSnapshot())
	const authMessage = Object.values(snapshot.getMeta()).find(
		(meta) => meta?.authMessage
	)?.authMessage

	const auth = {
		canBegin:
			snapshot.matches('running') &&
			(context.ready !== undefined || context.signedOutBinding !== undefined) &&
			context.navigateProvider !== undefined &&
			!context.restoration &&
			!authView.busy &&
			!authView.confirmationRequired,
		busy: authView.busy || (context.providerDestination !== undefined && status === 'closing'),
		confirmationRequired: authView.confirmationRequired,
		canSignOut:
			snapshot.matches('running') &&
			context.ready?.identityKind === 'backend' &&
			context.clearAppSession !== undefined &&
			!context.restoration &&
			!authView.busy &&
			!authView.confirmationRequired,
		signOutBusy:
			context.signOutRequest !== undefined &&
			(snapshot.matches('draining') || snapshot.matches('signingOut')),
		...(context.signOutFeedback ? { signOutMessage: context.signOutFeedback } : {}),
		canRetryNavigation:
			context.providerDestination !== undefined &&
			(snapshot.matches('closeFailed') || snapshot.matches('providerNavigationFailed')),
		...((authMessage ?? authView.message) ? { message: authMessage ?? authView.message } : {})
	}
	const canReviewInvitation =
		snapshot.matches('running') &&
		context.ready !== undefined &&
		Boolean(group?.sharing?.canReview) &&
		!context.restoration &&
		!authView.busy &&
		!authView.confirmationRequired

	const startupMessages: {
		scope: 'session' | 'workspace'
		text: string
		error: boolean
		retry: boolean
	}[] = []
	if (status === 'starting')
		startupMessages.push({
			scope: 'session',
			text: m['database.starting'](),
			error: false,
			retry: false
		})
	if (snapshot.matches('failed') && !context.forms && !context.restoration)
		startupMessages.push({
			scope: 'session',
			text: m['database.start_error'](),
			error: true,
			retry: true
		})
	if (group?.initialization === 'checking')
		startupMessages.push({
			scope: 'workspace',
			text: m['workspace.loading'](),
			error: false,
			retry: false
		})
	if (group?.initialization === 'failed' || group?.initialization === 'unavailable')
		startupMessages.push({
			scope: 'workspace',
			text: m['workspace.setup_error'](),
			error: true,
			retry: group?.canRetryInitialization ?? false
		})

	const identityRestore: Omit<FinanceWorkerView['identityRestore'], 'message' | 'submitLabel'> = {
		canSubmit: selectFinanceRestorationAdmission(snapshot, context.sessionRevision) !== undefined,
		busy: context.restoration !== undefined,
		navigationOnly: context.restoration?.operation === 'navigate',
		navigationError: context.restorationOutcome === 'navigationFailed',
		canRetryNavigation:
			selectFinanceNavigationRetry(snapshot, context.sessionRevision) !== undefined,
		feedback: restorationFeedback(context.restorationOutcome),
		draftRevision: context.validatedRestorationAttempt
	}

	return {
		startupMessages,
		type: 'VIEW',
		auth,
		sharing: group?.sharing ?? null,
		canOpenSharing: group?.canOpenSharing ?? false,
		sharingCollaborators: group?.sharingCollaborators ?? [],
		canLeaveWorkspace: group?.canLeaveWorkspace ?? false,
		canReviewInvitation,
		invitationEntryMessage: invitationEntryMessage({
			online: group?.sharing?.online,
			canBegin: auth.canBegin,
			canSignOut: auth.canSignOut,
			canReview: canReviewInvitation
		}),
		sessionRevision: context.sessionRevision,
		transactionKind: context.transactionKind,
		transactionId: context.transactionId,
		selection: { ...context.selection, activation: currentWorkspaceActivation(context) },
		status,
		identityRestore: {
			...identityRestore,
			message: restorationMessage(identityRestore, status),
			submitLabel: restorationSubmitLabel(identityRestore)
		},
		workspaceNavigation: context.route
			? {
					status: navigation,
					showContent: !navigationNotice,
					notice: workspaceNavigationNotice(navigation, navigationNotice && status !== 'failed'),
					canRetry:
						snapshot.matches('running') &&
						!!context.ready &&
						(navigation === 'failed' || navigation === 'unavailable')
				}
			: null,
		recoveryAvailable:
			snapshot.status === 'active' &&
			snapshot.matches('running') &&
			context.ready?.identityKind === 'device',
		selectedAccountIds: snapshot.status === 'active' ? context.selectedAccountIds : null,
		identityId: snapshot.status === 'active' ? (context.ready?.identityId ?? null) : null,
		workspaces: snapshot.status === 'active' ? (context.facts?.workspaces ?? null) : null,
		accounts:
			snapshot.status === 'active'
				? orderedAccounts.map(({ id, name, kind, currency }) => ({
						id,
						name,
						kind,
						currency,
						balanceMinor: balances?.get(id) ?? null,
						archiveAction:
							archive && archive.binding === context.readBinding
								? (archiveRows.get(id)?.action ?? 'unavailable')
								: 'unavailable'
					}))
				: [],
		archiveFeedback:
			snapshot.status === 'active' && archive && archive.binding === context.readBinding
				? projectAccountArchiveFeedback(archive.view.feedback)
				: null,
		workspaceStartup: group?.initialization ?? null,
		accountCreation: forms?.creation ?? null,
		accountArchive: archive
			? {
					kind: archive.view.kind,
					statusText: archive.view.statusText,
					rows: orderedAccounts.map((account) => ({
						account,
						action: archiveRows.get(account.id)?.action ?? 'unavailable',
						control: archiveRows.get(account.id)?.control ?? accountArchiveControl('unavailable')
					})),
					feedback: projectAccountArchiveFeedback(archive.view.feedback)
				}
			: null,
		accountAccess: group?.accountAccess ?? null,
		overviewFilters: snapshot.status === 'active' ? (context.overviewFilters ?? null) : null,
		overview: selectWorkerOverview(
			context.facts,
			context.overviewFilters,
			context.ledgerPage,
			context.selectedAccountIds
		),
		workspaceDeletion: {
			canDelete:
				!context.offline &&
				snapshot.matches({ running: 'ready' }) &&
				context.facts?.status === 'ready' &&
				!!context.ready?.capabilities.workspaceDeletion &&
				!!context.facts?.workspace &&
				context.facts.workspace.ownerId === context.ready.identityId &&
				context.facts.membership?.role === 'owner' &&
				context.facts.membership.userId === context.ready.identityId &&
				context.facts.membership.organizationId === context.selection.workspaceId &&
				!context.restoration &&
				context.deletionResult?.result.settlement.kind !== 'unresolved' &&
				context.deletionResult?.intent !== 'unresolved',
			busy: snapshot.matches('deleting'),
			canRetryNavigation: context.deletionNavigationFailed,
			name: context.facts?.workspace?.name ?? context.deletion?.name ?? '',
			messageName: context.deletion?.name ?? '',
			messageKey: snapshot.matches('deleting')
				? 'forms.settling'
				: context.deletionNavigationFailed
					? 'forms.completion_failed'
					: context.deletionResult?.result.settlement.kind === 'confirmed'
						? 'status.removed_subject_name'
						: context.deletionResult?.result.settlement.kind === 'unresolved' ||
							  context.deletionResult?.intent === 'unresolved'
							? 'forms.unknown'
							: context.deletionResult?.result.outcome === 'cancelled'
								? 'forms.scope_changed'
								: context.deletionResult
									? 'errors.operation_failed'
									: null,
			priority:
				(context.deletionResult && context.deletionResult.result.settlement.kind !== 'confirmed') ||
				context.deletionNavigationFailed
					? 'alert'
					: 'status'
		},

		workspaceCreation: group?.workspaceCreation ?? null,
		backup: group?.backup ?? null,
		workspaceRestore: group?.workspaceRestore ?? null,
		profile: group?.profile ? { row: context.facts?.profile ?? null, forms: group.profile } : null,
		workspace: group?.workspace
			? { row: context.facts?.workspace ?? null, form: group.workspace }
			: null,
		classification:
			group?.classification && observations.classification.binding
				? {
						forms: group.classification,
						creationAccounts: managementAccounts(observations.classification),
						countsLoading: context.facts?.transactions == null,
						countsMessage:
							context.facts?.transactions == null
								? m['status.loading_subject']({ subject: m['nouns.category']({ count: 2 }) })
								: undefined,
						categories: observations.classification.categories.filter((row) => !row.deleted),
						tags: [...observations.classification.tags],
						categoryOptions: observations.classification.categories.filter((c) => !c.archivedAt),
						counts: [
							...classificationCounts(
								observations.classification.categories,
								context.facts?.transactions ?? [],
								observations.classification.tags
							)
						],
						archivableCategoryIds: selectManagementArchiveIds(
							observations.classification,
							observations.classification.binding,
							'archiveCategory'
						),
						manageableCategoryIds: selectManagementArchiveIds(
							observations.classification,
							observations.classification.binding,
							'archiveCategory',
							'rename'
						),
						manageableTagIds: selectManagementArchiveIds(
							observations.classification,
							observations.classification.binding,
							'archiveTag',
							'rename'
						)
					}
				: null,
		accountOrder: group?.order
			? {
					ids: [...group.order.view.ids],
					editing: group.order.view.editing,
					canToggle: group.order.view.canToggle,
					moves: group.order.view.moves
				}
			: null,
		ledger:
			snapshot.status === 'active'
				? selectWorkerLedger(
						context.facts,
						context.transactionKind,
						context.ledgerFilters,
						context.ledgerPage,
						context.selectedAccountIds
					)
				: null,
		transfers:
			snapshot.status === 'active'
				? selectWorkerTransfers(
						context.facts,
						context.ledgerPage,
						context.selectedAccountIds,
						context.route ? transferIdForPath(context.route.pathname) : null
					)
				: null,
		samples: group?.samples ?? {
			income: selectSampleTransactionsView(undefined),
			expense: selectSampleTransactionsView(undefined)
		},
		canRetrySession: snapshot.matches('failed') && !context.forms && !context.restoration,
		canRetryInitialization: group?.canRetryInitialization ?? false,
		workspaceIntegrity: group?.integrity ?? null,
		mutationRejected: group?.mutationRejected ?? false,
		bank: group?.bank ?? null,
		transactionDetails: group?.transactionDetails ?? null,
		transferEdit: group?.transferEdit ?? null,
		transferCreation: group?.transferCreation
			? {
					form: group.transferCreation,
					accounts: selectInternalTransferEntryAccounts(observations.transferCreate).map(
						({ id, name, kind, currency }) => workerAccount.parse({ id, name, kind, currency })
					)
				}
			: null,
		transactionEdit:
			forms && context.transactionId
				? {
						transactionId: context.transactionId,
						kind: context.transactionKind,
						form: forms.edit,
						accounts: transactionAccounts,
						accountOptions: transactionAccountOptions(observations.edit),
						categories: applicableTransactionCategories(transactionFacts),
						tagSuggestions: applicableTransactionTags(transactionFacts).map(({ id, name }) => ({
							id,
							name
						})),
						defaultAccountId: edited?.accountId ?? null,
						defaultCategoryId: edited?.categoryId ?? null,
						initialTransaction: edited
							? {
									accountId: edited.accountId,
									...(edited.account?.name ? { accountName: edited.account.name } : {}),
									...(edited.category?.name ? { categoryName: edited.category.name } : {}),
									categoryId: edited.categoryId,
									amountMinor: edited.amountMinor,
									currency: edited.currency,
									bookedOn: edited.bookedOn,
									description: edited.description,
									memo: edited.memo,
									paymentMethod: edited.paymentMethod,
									checkId: edited.checkId,
									...(edited.check
										? {
												check: {
													checkNumber: edited.check.checkNumber,
													checkDate: edited.check.checkDate ?? ''
												}
											}
										: {}),
									tags:
										edited.tags?.flatMap((link) =>
											link.tag && link.assigned ? [link.tag.id] : []
										) ?? [],
									tagOptions:
										edited.tags?.flatMap((link) =>
											link.tag && link.assigned ? [{ id: link.tag.id, name: link.tag.name }] : []
										) ?? []
								}
							: null
					}
				: null,
		transactionEntry:
			forms && group?.order
				? {
						kind: context.transactionKind,
						form: forms.transaction,
						accounts: transactionAccounts,
						accountOptions: transactionAccountOptions(transactionFacts),
						categories: applicableTransactionCategories(transactionFacts),
						tagSuggestions: applicableTransactionTags(transactionFacts).map(({ id, name }) => ({
							id,
							name
						})),
						defaultAccountId:
							transactionAccounts.find(
								(account) =>
									context.selectedAccountIds === null ||
									context.selectedAccountIds.includes(account.id)
							)?.id ?? null,
						defaultCategoryId: defaultTransactionCategory(transactionFacts)?.id ?? null
					}
				: null
	}
}

function selectFinanceArchiveObservation(
	snapshot: SnapshotFrom<ReturnType<typeof createFinanceWorkerMachine>> | undefined
): ArchiveObservation {
	if (snapshot?.status === 'active') return archiveObservation(snapshot.context)
	return {
		identityId: null,
		organizationId: null,
		binding: null,
		sessionReady: false,
		loading: true,
		failed: false,
		accounts: [],
		membership: undefined,
		grants: []
	}
}

export function selectFinanceFormObservations(
	snapshot: SnapshotFrom<ReturnType<typeof createFinanceWorkerMachine>> | undefined
): FinanceFormsObservation {
	if (snapshot?.status === 'active') return formsObservation(snapshot.context)
	const archive = selectFinanceArchiveObservation(undefined)
	return {
		sampleSelectedAccounts: null,
		bank: {
			organizationId: null,
			userId: undefined,
			sessionReady: false,
			membership: undefined,
			connections: [],
			accounts: [],
			links: []
		},
		transferCreate: { ...archive, categories: [] },
		transfers: { rows: [], transactions: [], loading: true, failed: false },
		accountAccess: { ...archive, members: [], grants: [] },
		backup: {
			identityId: null,
			workspaceId: null,
			membershipId: null,
			memberUserId: null,
			ownerId: null,
			role: null,
			access: null,
			sessionReady: false,
			attached: false,
			loading: true,
			failed: false
		},
		profile: {
			identityId: null,
			binding: null,
			sessionReady: false,
			loading: true,
			failed: false,
			profile: undefined
		},
		workspace: {
			identityId: null,
			organizationId: null,
			binding: null,
			sessionReady: false,
			workspaceLoading: true,
			membershipLoading: true,
			workspaceError: false,
			membershipError: false,
			workspace: undefined,
			membership: undefined
		},
		order: { key: null, ids: [] },
		classification: {
			...archive,
			categories: [],
			tags: [],
			accounts: [],
			accountCategories: [],
			accountTags: []
		},
		navigation: {
			pathname: '/',
			search: '',
			hash: '',
			generation: 0,
			userId: undefined,
			ready: false,
			loading: true,
			error: undefined,
			organizations: [],
			access: 'waiting'
		},
		archive,
		creation: { ...archive, error: null },
		transaction: {
			...archive,
			kind: EXPENSE,
			categories: [],
			tags: [],
			accountCategories: [],
			accountTags: []
		},
		edit: {
			...archive,
			kind: EXPENSE,
			categories: [],
			tags: [],
			accountCategories: [],
			accountTags: [],
			transactionId: null,
			transaction: null
		}
	}
}

/** Only an active, current device-account binding can export. The secret is never actor state. */
export function selectFinanceRecoveryReader(
	snapshot: SnapshotFrom<ReturnType<typeof createFinanceWorkerMachine>> | undefined,
	sessionRevision: number
) {
	return snapshot?.status === 'active' &&
		snapshot.matches('running') &&
		snapshot.context.sessionRevision === sessionRevision &&
		snapshot.context.ready?.identityKind === 'device'
		? snapshot.context.ready.capabilities.readRecoveryPhrase
		: undefined
}

function sameRestoration(context: Context, scope: RestorationScope) {
	return (
		context.restoration?.scope.binding === scope.binding &&
		context.restoration.scope.attempt === scope.attempt
	)
}
/** Host admission before constructing any private phrase-bearing actor. */
export function selectFinanceRestorationAdmission(
	snapshot: SnapshotFrom<ReturnType<typeof createFinanceWorkerMachine>> | undefined,
	revision: number
) {
	return snapshot?.status === 'active' &&
		snapshot.matches('running') &&
		!selectFinanceAtprotoView(snapshot.children.oauth?.getSnapshot()).busy &&
		!selectFinanceAtprotoView(snapshot.children.oauth?.getSnapshot()).confirmationRequired &&
		!snapshot.context.restoration &&
		snapshot.context.sessionRevision === revision &&
		(snapshot.context.ready !== undefined || snapshot.context.sessionStatus === 'signed-out')
		? {
				session: snapshot.context.session,
				needsProviderClearance:
					snapshot.context.ready?.identityKind === 'backend' ||
					snapshot.context.callbackAttempt != null,
				scope: {
					binding: snapshot.context.session.binding,
					attempt: snapshot.context.restorationAttempt + 1
				}
			}
		: undefined
}

export function selectFinanceNavigationRetry(
	snapshot: SnapshotFrom<ReturnType<typeof createFinanceWorkerMachine>> | undefined,
	revision: number
) {
	const admitted = selectFinanceRestorationAdmission(snapshot, revision),
		navigation = snapshot?.context.recoveryNavigation
	return admitted &&
		navigation &&
		snapshot?.context.href === navigation.origin &&
		snapshot.context.ready?.identityId === navigation.identity
		? { ...admitted, navigation }
		: undefined
}

/** Private-file/secret admission. Preparation stays outside inspected events; charts own the operation. */
export function selectFinanceBackupAdmission(
	snapshot: SnapshotFrom<ReturnType<typeof createFinanceWorkerMachine>> | undefined,
	scope: WorkerCommandScope
) {
	if (
		!snapshot?.matches('running') ||
		!sameFinancialCommandScope(snapshot.context, scope) ||
		!snapshot.context.ready ||
		snapshot.context.forms?.binding !== snapshot.context.ready.binding
	)
		return undefined
	return snapshot.context.ready.capabilities
}

/** Private bank input admission; tokens never become ordinary Root events. */
export function selectFinanceBankAdmission(
	snapshot: SnapshotFrom<ReturnType<typeof createFinanceWorkerMachine>> | undefined,
	scope: WorkerCommandScope
) {
	return snapshot?.status === 'active' &&
		snapshot.matches('running') &&
		sameFinancialCommandScope(snapshot.context, scope) &&
		snapshot.context.forms?.binding === snapshot.context.ready?.binding
		? snapshot.context.forms?.owner
		: undefined
}

/** Private bearer input admission before a transient handle is created. */
export function selectFinanceSharingAdmission(
	snapshot: SnapshotFrom<ReturnType<typeof createFinanceWorkerMachine>> | undefined,
	scope: WorkerCommandScope
) {
	if (
		!snapshot?.matches('running') ||
		!snapshot.context.ready ||
		!sameWorkerCommandScope(snapshot.context, scope) ||
		!snapshot.context.forms ||
		snapshot.context.forms.binding !== snapshot.context.ready.binding
	)
		return
	const view = selectFinanceFormsView(snapshot.context.forms.owner.getSnapshot())
	return view.sharing?.canReview ? snapshot.context.forms.owner : undefined
}

type RestorationControls = Omit<FinanceWorkerView['identityRestore'], 'message' | 'submitLabel'>
function restorationFeedback(
	outcome: RecoveryResult['outcome'] | undefined
): RestorationControls['feedback'] {
	if (outcome === 'invalid') return 'invalidPhrase'
	if (outcome === 'restoreFailed' || outcome === 'restorationChildFailed') return 'sessionFailed'
	return 'none'
}
function restorationMessage(
	view: RestorationControls,
	status: FinanceWorkerView['status']
): string | null {
	if (view.navigationError) return m['login.navigation_error']()
	if (view.feedback === 'invalidPhrase') return m['login.restore_error']()
	if (view.feedback === 'sessionFailed' || status === 'failed') return m['login.session_error']()
	return null
}
function restorationSubmitLabel(view: RestorationControls): string {
	if (!view.busy) return m['navigation.login']()
	if (view.navigationOnly) return m['login.opening_destination']()
	return m['status.restoring_subject']({ subject: m['nouns.account']({ count: 1 }) })
}

function workspaceNavigationNotice(
	status: NonNullable<FinanceWorkerView['workspaceNavigation']>['status'],
	active: boolean
): NonNullable<FinanceWorkerView['workspaceNavigation']>['notice'] {
	const loading = status === 'waiting'
	return {
		active,
		loading,
		failed: status === 'failed',
		message: loading
			? m['status.loading_subject']({ subject: m['nouns.workspace']({ count: 2 }) })
			: m['workspace.unavailable'](),
		role: status === 'failed' ? 'alert' : 'status',
		showActions: active && !loading
	}
}
