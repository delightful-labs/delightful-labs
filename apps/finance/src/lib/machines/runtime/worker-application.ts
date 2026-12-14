import { selectSampleTransactionsView } from '../samples/sample-transactions.js'
import { formatSharingAction } from 'delightful-local-first/workspace/sharing/messages'
import type { FinanceControlLabels } from '../../contracts/worker-control-labels.js'
import type { WorkerAuthLabels } from '../../contracts/worker-auth.js'
import type { WorkerInvitationPage } from '../../contracts/worker-sharing.js'
import { m } from '../../paraglide/messages.js'
import {
	type WorkerSharingCommand,
	type WorkerSharingMessage
} from '../../contracts/worker-sharing.js'
import {
	sameWorkerCommandScope,
	sameWorkerWorkspaceActivation
} from '../../contracts/worker-scope.js'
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
import { managementCatalogs, selectManagementArchiveIds } from '../management/management.js'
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
	transactionCatalogs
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
type Context = Input & {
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
		membership: context.facts?.membership,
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
			context.facts.tags === null,
		failed: context.facts?.status === 'failed',
		categories: context.facts?.categories ?? [],
		tags: context.facts?.tags ?? []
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
			membershipId: context.facts?.membership?.id ?? null,
			memberUserId: context.facts?.membership?.userId ?? null,
			ownerId: context.facts?.workspace?.ownerId ?? null,
			role: context.facts?.membership?.role ?? null,
			access: context.facts?.membership?.accountAccessMode ?? null,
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
			membership: context.facts?.membership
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
				context.facts.tags === null,
			failed: context.facts?.status === 'failed',
			categories: context.facts?.categories ?? [],
			tags: context.facts?.tags ?? []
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
				controlLabels?: (
					accounts: readonly {
						id: string
						name: string
						kind: import('../../domain/account-kind.js').AccountKind
					}[],
					workspaceName: string | undefined
				) => FinanceControlLabels
				authLabels?: WorkerAuthLabels
				invitationPage?: WorkerInvitationPage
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
				forms: types<ActorRefFrom<ReturnType<typeof createFinanceFormsMachine>>>()
			}
		},
		actors: {
			oauth: financeAtprotoMachine,
			navigateProvider,
			signOut: financeSignOutMachine,
			observeSession,
			workspaceAccess: financeWorkspaceAccessMachine,
			closeSession: sessionCloseMachine,
			retrySession: createSessionChangeMachine<SessionRuntimeChangeInput>((input) => input),
			closeStore,
			closeBroker
		}
	}).createMachine({
		id: 'finance-worker',
		meta: {
			controlLabels: (accounts, workspaceName) => ({
				leaveWorkspace: formatSharingAction(
					'en',
					'leave',
					workspaceName ?? m['nouns.workspace']({ count: 1 })
				),
				addExpenses: m['actions.add_subject']({ subject: m['nouns.expense']({ count: 2 }) }),
				addIncome: m['actions.add_subject']({ subject: m['nouns.income']({ count: 1 }) }),
				expenseDetails: m['labels.subject_details']({ subject: m['nouns.expense']({ count: 1 }) }),
				incomeDetails: m['labels.subject_details']({ subject: m['nouns.income']({ count: 1 }) }),
				developerMenu: m['developer.menu'](),
				developerBrowserOrigin: m['developer.browser_origin'](),
				developerUnavailable: m['developer.unavailable'](),
				developerJazzAppId: m['developer.jazz_app_id'](),
				developerJazzServerUrl: m['developer.jazz_server_url'](),
				developerAccountId: m['developer.account_id'](),
				openStateInspector: m['actions.open_subject']({
					subject: m['developer.stately_inspector']()
				}),
				openJazzInspector: m['actions.open_subject']({ subject: m['developer.jazz_inspector']() }),

				accountRows: Object.fromEntries(
					accounts.map((account) => [
						account.id,
						{
							kindLabel: accountKindLabel(account.kind),
							manage: m['actions.manage_subject']({ subject: account.name }),
							share: formatSharingAction('en', 'share', account.name),
							moveUp: m['actions.move_up_name']({ name: account.name }),
							moveDown: m['actions.move_down_name']({ name: account.name })
						}
					])
				),
				account: m['nouns.account']({ count: 1 }),
				accountName: m['labels.subject_name']({ subject: m['nouns.account']({ count: 1 }) }),
				accountType: m['labels.subject_type']({ subject: m['nouns.account']({ count: 1 }) }),
				accounts: m['nouns.account']({ count: 2 }),

				accountsEmptyTitle: m['accounts.empty.title'](),
				accountsTypeBank: m['accounts.type.bank'](),
				accountsTypeCard: m['accounts.type.card'](),
				actions: m['labels.actions'](),
				addAccount: m['actions.add_subject']({ subject: m['nouns.account']({ count: 1 }) }),
				addAnotherTransaction: m['actions.add_another_subject']({
					subject: m['nouns.transaction']({ count: 1 })
				}),
				addAnotherTransfer: m['actions.add_another_subject']({
					subject: m['nouns.transfer']({ count: 1 })
				}),
				addCategory: m['actions.add_subject']({ subject: m['nouns.category']({ count: 1 }) }),
				addImages: m['actions.add_subject']({ subject: m['nouns.image']({ count: 2 }) }),
				addTransfer: m['actions.add_subject']({ subject: m['nouns.transfer']({ count: 1 }) }),
				allAccounts: m['labels.all_subjects']({
					subjects: m['nouns.account']({ count: 2 })
				}),
				allCategories: m['labels.all_subjects']({ subjects: m['nouns.category']({ count: 2 }) }),
				amount: m['labels.amount'](),
				appName: m['app.name'](),

				archiveFilterActive: m['archive_filter.active'](),
				archiveFilterAll: m['archive_filter.all'](),
				archiveFilterArchived: m['archive_filter.archived'](),
				backToList: m['actions.back_to_subject']({ subject: m['nouns.list']({ count: 1 }) }),
				backup: m['nouns.backup']({ count: 1 }),
				bankSync: m['bank.sync'](),
				bankSyncOffline: m['bank.sync_offline'](),
				bankSystemAccountName: m['bank.system_account_name'](),
				bankTitle: m['bank.title'](),
				calculatedBalance: m['labels.calculated_balance'](),
				cancel: m['actions.cancel'](),
				cash: m['labels.cash'](),
				category: m['nouns.category']({ count: 1 }),
				categories: m['nouns.category']({ count: 2 }),
				check: m['nouns.check']({ count: 1 }),
				checkDate: m['labels.subject_date']({ subject: m['nouns.check']({ count: 1 }) }),
				checkNumber: m['labels.subject_number']({ subject: m['nouns.check']({ count: 1 }) }),
				close: m['actions.close'](),
				closeNavigationLabel: m['actions.close_subject']({ subject: m['navigation.label']() }),
				closeTransactions: m['actions.close_subject']({
					subject: m['nouns.transaction']({ count: 2 })
				}),
				createAnotherWorkspace: m['actions.create_another_subject']({
					subject: m['nouns.workspace']({ count: 1 })
				}),
				createWorkspace: m['actions.create_subject']({
					subject: m['nouns.workspace']({ count: 1 })
				}),
				currenciesTanzanianShilling: m['currencies.tanzanian_shilling'](),
				currenciesUsDollar: m['currencies.us_dollar'](),
				currency: m['labels.currency'](),
				currentWorkspace: m['labels.current_subject']({
					subject: m['nouns.workspace']({ count: 1 })
				}),
				custom: m['labels.custom'](),
				databaseOffline: m['database.offline'](),
				databaseOnline: m['database.online'](),
				date: m['nouns.date']({ count: 1 }),
				description: m['labels.description'](),
				dismiss: m['actions.dismiss'](),
				downloadBackup: m['actions.download_subject']({ subject: m['nouns.backup']({ count: 1 }) }),
				editImage: m['actions.edit_subject']({ subject: m['nouns.image']({ count: 1 }) }),
				editOrder: m['actions.edit_subject']({
					subject: m['nouns.order']({ count: 1 })
				}),
				endDate: m['labels.end_subject']({ subject: m['nouns.date']({ count: 1 }) }),

				errorsDateRangeInvalid: m['errors.date_range_invalid'](),
				errorsLoadAccounts: m['errors.load_subject']({ subject: m['nouns.account']({ count: 2 }) }),
				errorsLoadBankLogTitle: m['errors.load_subject']({ subject: m['bank.log_title']() }),
				errorsLoadWorkspaces: m['errors.load_subject']({
					subject: m['nouns.workspace']({ count: 2 })
				}),

				expenses: m['nouns.expense']({ count: 2 }),
				expensesByCategory: m['labels.subjects_by_subject']({
					subjects: m['nouns.expense']({ count: 2 }),
					subject: m['nouns.category']({ count: 1 })
				}),
				expensesInPeriod: m['labels.subjects_in_period']({
					subjects: m['nouns.expense']({ count: 2 })
				}),
				filterAccounts: m['actions.filter_subject']({
					subject: m['nouns.account']({ count: 2 })
				}),
				filterCategory: m['actions.filter_subject']({ subject: m['nouns.category']({ count: 1 }) }),
				filterDates: m['actions.filter_subject']({ subject: m['nouns.date']({ count: 2 }) }),
				filterCurrency: m['actions.filter_subject']({ subject: m['labels.currency']() }),
				filterTransactions: m['actions.filter_subject']({
					subject: m['nouns.transaction']({ count: 2 })
				}),
				enterCheckNumber: m['forms.enter_subject']({
					subject: m['labels.subject_number']({ subject: m['nouns.check']({ count: 1 }) })
				}),
				enterCheckDate: m['forms.enter_subject']({
					subject: m['labels.subject_date']({ subject: m['nouns.check']({ count: 1 }) })
				}),
				formsEnterDate: m['forms.enter_subject']({ subject: m['nouns.date']({ count: 1 }) }),
				enterAmount: m['forms.enter_subject']({ subject: m['labels.amount']() }),

				enterPaymentMethod: m['forms.enter_subject']({
					subject: m['labels.subject_method']({ subject: m['nouns.payment']({ count: 1 }) })
				}),

				formsLoadFailed: m['forms.load_failed'](),
				formsSelectAccount: m['forms.select_subject']({
					subject: m['nouns.account']({ count: 1 })
				}),
				formsSelectCategory: m['forms.select_subject']({
					subject: m['nouns.category']({ count: 1 })
				}),
				formsValidationError: m['forms.validation_error'](),
				imageDetails: m['labels.subject_details']({ subject: m['nouns.image']({ count: 1 }) }),
				imagesAvatarAlt: m['images.avatar_alt'](),
				imagesEditFailed: m['images.edit_failed'](),
				imagesFormats: m['images.formats'](),
				imagesMaxCount: m['images.max_count'](),
				imagesMaxFileSize: m['images.max_file_size'](),
				imagesRemoveFailed: m['images.remove_failed'](),
				income: m['nouns.income']({ count: 1 }),
				lastMonth: m['labels.last_month'](),
				lastWeek: m['labels.last_week'](),
				loginDescription: m['login.description'](),

				loginRecoveryPhrase: m['login.recovery_phrase'](),

				manageAccounts: m['actions.manage_subject']({
					subject: m['nouns.account']({ count: 2 })
				}),
				memo: m['labels.memo'](),
				morePages: m['labels.more_subjects']({ subjects: m['nouns.page']({ count: 2 }) }),
				navigationLabel: m['navigation.label'](),
				navigationLogin: m['navigation.login'](),
				navigationOverview: m['navigation.overview'](),
				navigationSettings: m['navigation.settings'](),
				nextPage: m['labels.next_subject']({ subject: m['nouns.page']({ count: 1 }) }),
				noAccountsYet: m['labels.no_subjects_yet']({ subjects: m['nouns.account']({ count: 2 }) }),
				noExpensesInPeriod: m['labels.no_subjects_in_period']({
					subjects: m['nouns.expense']({ count: 0 })
				}),
				openTransactions: m['actions.open_subject']({
					subject: m['nouns.transaction']({ count: 2 })
				}),
				openWorkspace: m['actions.open_subject']({ subject: m['nouns.workspace']({ count: 1 }) }),
				overviewExpensesChart: m['overview_expenses.chart'](),
				password: m['labels.password'](),
				paymentMethod: m['labels.subject_method']({ subject: m['nouns.payment']({ count: 1 }) }),
				previousPage: m['labels.previous_subject']({ subject: m['nouns.page']({ count: 1 }) }),
				removeImage: m['actions.remove_subject']({ subject: m['nouns.image']({ count: 1 }) }),
				restoreWorkspace: m['actions.restore_subject']({
					subject: m['nouns.workspace']({ count: 1 })
				}),
				retry: m['actions.retry'](),
				save: m['actions.save'](),
				saveTransaction: m['actions.save_subject']({
					subject: m['nouns.transaction']({ count: 1 })
				}),
				saveTransfer: m['actions.save_subject']({ subject: m['nouns.transfer']({ count: 1 }) }),
				searchTransactions: m['actions.search_subject']({
					subject: m['nouns.transaction']({ count: 2 })
				}),
				selectAccount: m['actions.select_subject']({ subject: m['nouns.account']({ count: 1 }) }),
				selectAccountType: m['actions.select_subject']({
					subject: m['labels.subject_type']({ subject: m['nouns.account']({ count: 1 }) })
				}),
				selectCategory: m['actions.select_subject']({ subject: m['nouns.category']({ count: 1 }) }),
				selectImages: m['actions.select_subject']({ subject: m['nouns.image']({ count: 2 }) }),
				selectWorkspace: m['actions.select_subject']({
					subject: m['nouns.workspace']({ count: 1 })
				}),
				signOut: m['actions.sign_out'](),
				startDate: m['labels.start_subject']({ subject: m['nouns.date']({ count: 1 }) }),
				statusArchive: m['labels.status_subject']({ subject: m['nouns.archive']({ count: 1 }) }),

				statusDone: m['status.done'](),

				statusLoading: m['status.loading'](),
				statusLoadingAccounts: m['status.loading_subject']({
					subject: m['nouns.account']({ count: 2 })
				}),
				statusLoadingTransactions: m['status.loading_subject']({
					subject: m['nouns.transaction']({ count: 2 })
				}),
				statusLoadingWorkspaces: m['status.loading_subject']({
					subject: m['nouns.workspace']({ count: 2 })
				}),

				statusUnavailableAccount: m['status.unavailable_subject']({
					subject: m['nouns.account']({ count: 1 })
				}),
				statusUnavailableCategory: m['status.unavailable_subject']({
					subject: m['nouns.category']({ count: 1 })
				}),
				statusUnavailableTransfer: m['status.unavailable_subject']({
					subject: m['nouns.transfer']({ count: 1 })
				}),
				syncMutationRejected: m['sync.mutation_rejected'](),
				tags: m['nouns.tag']({ count: 2 }),
				toggleNavigationLabel: m['actions.toggle_subject']({ subject: m['navigation.label']() }),
				transactionDetails: m['labels.subject_details']({
					subject: m['nouns.transaction']({ count: 1 })
				}),
				transactions: m['nouns.transaction']({ count: 2 }),
				transactionsCreatedAt: m['transactions.created_at'](),
				transactionsCreatedBy: m['transactions.created_by'](),
				transactionsEmptyTitle: m['transactions.empty.title'](),
				transactionsMetadata: m['transactions.metadata'](),
				transactionsNoAccounts: m['transactions.no_accounts'](),
				transactionsNoAccountsSelected: m['transactions.no_accounts_selected'](),
				transactionsPaginationLabel: m['transactions.pagination.label'](),
				transactionsPaymentElectronic: m['transactions.payment.electronic'](),
				transactionsPaymentTransfer: m['transactions.payment.transfer'](),

				transactionsUnavailable: m['transactions.unavailable'](),
				transactionsUpdatedAt: m['transactions.updated_at'](),
				transactionsUpdatedBy: m['transactions.updated_by'](),
				transfer: m['nouns.transfer']({ count: 1 }),
				transferDetails: m['labels.subject_details']({
					subject: m['nouns.transfer']({ count: 1 })
				}),
				transfers: m['nouns.transfer']({ count: 2 }),
				transfersConvertToTransfer: m['transfers.convert_to_transfer'](),
				transfersDestinationAccount: m['transfers.destination_subject']({
					subject: m['nouns.account']({ count: 1 })
				}),
				transfersDestinationDate: m['transfers.destination_subject']({
					subject: m['nouns.date']({ count: 1 })
				}),
				destinationAmount: m['transfers.destination_subject']({ subject: m['labels.amount']() }),
				transfersSourceAccount: m['transfers.source_subject']({
					subject: m['nouns.account']({ count: 1 })
				}),
				transfersSourceDate: m['transfers.source_subject']({
					subject: m['nouns.date']({ count: 1 })
				}),
				sourceAmount: m['transfers.source_subject']({ subject: m['labels.amount']() }),
				unspecified: m['labels.unspecified'](),
				withPassword: m['labels.with_password'](),
				withoutPassword: m['labels.without_password'](),
				workspace: m['nouns.workspace']({ count: 1 }),

				workspaceEmpty: m['workspace.empty'](),

				workspaceName: m['labels.subject_name']({ subject: m['nouns.workspace']({ count: 1 }) }),
				workspaceSettings: m['labels.subject_settings']({
					subject: m['nouns.workspace']({ count: 1 })
				}),

				workspaces: m['nouns.workspace']({ count: 2 })
			}),

			authLabels: {
				title: m['navigation.login'](),
				documentTitle: `${m['navigation.login']()} · ${m['app.name']()}`,
				handle: m['login.atproto_handle'](),
				signIn: m['login.atproto_sign_in'](),
				switchNotice: m['login.switch_notice'](),
				continueSignIn: m['login.continue_sign_in'](),
				cancel: m['actions.cancel'](),
				retry: m['actions.retry']()
			},
			invitationPage: {
				heading: m['nouns.account']({ count: 1 }),
				documentTitle: `${m['nouns.account']({ count: 1 })} · ${m['app.name']()}`,
				unavailable: m['status.unavailable_subject']({ subject: m['nouns.account']({ count: 1 }) })
			}
		},
		initial: 'running',
		context: ({ input }) => ({
			...input,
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
		return { text: m['login.atproto_sign_in'](), variant: 'info', action: 'signIn' }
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
		labels: Object.values(snapshot.getMeta()).find((meta) => meta?.authLabels)?.authLabels,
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
		context.ready?.identityKind === 'backend' &&
		Boolean(group?.sharing?.canReview) &&
		!context.restoration &&
		!authView.busy &&
		!authView.confirmationRequired

	const startupMessages: {
		scope: 'session' | 'workspace'
		text: string
		error: boolean
		retry: boolean
		retryLabel: string
	}[] = []
	if (status === 'starting')
		startupMessages.push({
			scope: 'session',
			text: m['database.starting'](),
			error: false,
			retry: false,
			retryLabel: m['actions.retry']()
		})
	if (snapshot.matches('failed') && !context.forms && !context.restoration)
		startupMessages.push({
			scope: 'session',
			text: m['database.start_error'](),
			error: true,
			retry: true,
			retryLabel: m['actions.retry']()
		})
	if (group?.initialization === 'checking')
		startupMessages.push({
			scope: 'workspace',
			text: m['workspace.loading'](),
			error: false,
			retry: false,
			retryLabel: m['actions.retry']()
		})
	if (group?.initialization === 'failed' || group?.initialization === 'unavailable')
		startupMessages.push({
			scope: 'workspace',
			text: m['workspace.setup_error'](),
			error: true,
			retry: group?.canRetryInitialization ?? false,
			retryLabel: m['actions.retry']()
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
		controlLabels: Object.values(snapshot.getMeta())
			.find((meta) => meta?.controlLabels)
			?.controlLabels?.(
				snapshot.status === 'active' ? orderedAccounts : [],
				group?.workspace ? context.facts?.workspace?.name : undefined
			),
		invitationPage:
			Object.values(snapshot.getMeta()).find((meta) => meta?.invitationPage)?.invitationPage ??
			null,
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
						catalogs: managementCatalogs(
							observations.classification,
							context.facts?.workspace?.name ?? ''
						),
						countsLoading: context.facts?.transactions == null,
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
							'delete'
						),
						deletableTagIds: selectManagementArchiveIds(
							observations.classification,
							observations.classification.binding,
							'archiveTag',
							'delete'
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
			income: selectSampleTransactionsView(undefined, 'income'),
			expense: selectSampleTransactionsView(undefined, 'expense')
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
						catalogs: transactionCatalogs(observations.edit),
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
						catalogs: transactionCatalogs(transactionFacts),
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
		classification: { ...archive, categories: [], tags: [], accounts: [] },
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
		transaction: { ...archive, kind: EXPENSE, categories: [], tags: [] },
		edit: {
			...archive,
			kind: EXPENSE,
			categories: [],
			tags: [],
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
		snapshot.context.ready?.identityKind !== 'backend' ||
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

function accountKindLabel(kind: import('../../domain/account-kind.js').AccountKind): string {
	if (kind === 'cash') return m['labels.cash']()
	if (kind === 'bank') return m['accounts.type.bank']()
	return m['accounts.type.card']()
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
		showActions: active && !loading,
		retryLabel: m['actions.retry'](),
		selectLabel: m['actions.select_subject']({ subject: m['nouns.workspace']({ count: 1 }) })
	}
}
