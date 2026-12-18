import { m } from '../../paraglide/messages.js'
import {
	publicFinanceLocation,
	publicFinanceHref,
	clearReviewedInvitationFragment,
	replyWithSharingClipboard
} from './sharing-window.js'
import {
	financeSharingClipboardRequest,
	financeSharingReviewRequest,
	type WorkerSharingCommand
} from '../../contracts/worker-sharing.js'
import {
	sameWorkerCommandScope,
	sameWorkerWorkspaceActivation
} from '../../contracts/worker-scope.js'
import { acceptInspection } from '../../diagnostics/inspector.js'
import {
	financeBankConnectRequest,
	type WorkerBankCommand,
	type WorkerBankHistoryCommand
} from '../../contracts/worker-banks.js'
import { dispatchWindowWebAuthn } from '../../integrations/webauthn.js'
import type { WorkerTransactionImageCommand } from '../../contracts/worker-images.js'
import type { WorkerTransferEditCommand } from '../../contracts/worker-transfers.js'
import {
	financeBackupRequest,
	financeWorkspaceRestoreRequest
} from '../../contracts/worker-backup.js'
import { dispatchWindowBackup } from './download.js'
import type { WorkspaceRestoreCommand } from '../../machines/workspaces/workspace-restore.js'
import type { WorkerWorkspaceCreationCommand } from '../../contracts/worker-forms.js'
import { replyWithWindowNavigation } from './navigation.js'
import type { WorkspaceNavigate } from '../../contracts/workspace-orchestration-contract.js'
import type {
	RecoveryScope,
	RecoveryScopeSource,
	RecoveryPhraseCapability
} from 'delightful-local-first/recovery/contracts'
import type { TransactionListFilters } from '../../filters/transaction-list-filters.js'
import {
	transactionListLocation,
	transactionListQuery
} from '../../domain/transaction-list-routes.js'
import { withQueryParams } from '../../domain/query-params.js'
import { workspaceRoute } from '../../domain/workspace-routes.js'
import { derived, get, writable, type Readable } from 'svelte/store'
import {
	openBrowserWorkerHost,
	reloadWindowForJazzBuild
} from 'delightful-local-first/backend/jazz/worker-broker'
import brokerUrl from '#jazz-broker-worker?sharedworker&url'
import {
	financeWorkerOpen,
	financeRecoveryRead,
	financeIdentityRestore,
	financeRecoveryRetry,
	financeRecoveryReply,
	financeWorkerCommand,
	financeWorkerReply,
	type FinanceWorkerView,
	type WorkerCommandScope,
	type FinanceWorkerConfiguration
} from '../../contracts/worker-application.js'
import { EXPENSE, type TransactionKind } from '../../domain/transaction-kind.js'
import type {
	WorkerFormCommand,
	ClassificationForm,
	WorkerAccountOrderCommand
} from '../../contracts/worker-forms.js'

// Callers may pass a complete view. Transport only the command's scope fields.
function commandScope({ sessionRevision, selection }: WorkerCommandScope): WorkerCommandScope {
	return { sessionRevision, selection }
}

function currentFinancialScope(current: FinanceWorkerView, scope: WorkerCommandScope) {
	return (
		current.status === 'ready' &&
		sameWorkerCommandScope(current, scope) &&
		sameWorkerWorkspaceActivation(current.selection, scope.selection)
	)
}

/** Withdraw feature data while retaining the receiving scope for late-reply rejection. */
function emptyFinanceView(view?: FinanceWorkerView): FinanceWorkerView {
	return {
		type: 'VIEW',
		sharing: null,
		canOpenSharing: false,
		sharingCollaborators: [],
		canLeaveWorkspace: false,
		canReviewInvitation: false,
		startupMessages: [],
		invitationEntryMessage: null,
		sessionRevision: view?.sessionRevision ?? 0,
		transactionKind: view?.transactionKind ?? EXPENSE,
		transactionId: view?.transactionId ?? null,
		selection: view?.selection ?? { workspaceId: null, revision: 0 },
		status: 'starting',
		identityId: null,
		selectedAccountIds: null,
		workspaces: null,
		accounts: [],
		archiveFeedback: null,
		workspaceNavigation: null,
		recoveryAvailable: false,
		identityRestore: {
			message: null,
			submitLabel: '',
			canSubmit: false,
			busy: false,
			feedback: 'none',
			draftRevision: 0,
			navigationOnly: false,
			navigationError: false,
			canRetryNavigation: false
		},
		workspaceStartup: null,
		accountCreation: null,
		accountArchive: null,
		accountAccess: null,
		accountOrder: null,
		classification: null,
		backup: null,
		workspaceRestore: null,
		workspaceCreation: null,
		profile: null,
		workspace: null,
		transactionEntry: null,
		transactionEdit: null,
		samples: null,
		canRetrySession: false,
		canRetryInitialization: false,
		workspaceIntegrity: null,
		mutationRejected: false,
		bank: null,
		transactionDetails: null,
		transferEdit: null,
		transferCreation: null,
		transfers: null,
		overviewFilters: null,
		overview: null,
		ledger: null
	}
}

/** Window owns native transport and rendering only. Domain state stays in the Worker. */
export function createFinanceWorkerClient(
	configuration: FinanceWorkerConfiguration,
	navigate: WorkspaceNavigate,
	createWorker: () => Worker = () =>
		new Worker(new URL('./application.worker.ts', import.meta.url), { type: 'module' })
) {
	const open = financeWorkerOpen.parse({
		type: 'OPEN',
		callbackAttempt: new URL(location.href).searchParams.get('atproto_attempt'),
		...configuration,
		hostId: crypto.randomUUID()
	})
	const imageEditor = writable<{ file: File; port: MessagePort } | null>(null)
	const observedLocation = writable(publicFinanceLocation(new URL(location.href)))
	const manualSharingLink = writable<{
		url: string
		invitationId: string
		scope: WorkerCommandScope
	} | null>(null)
	const sharingOutputAttached = writable(true)
	let revision = 0
	const state = writable(emptyFinanceView())
	let transportFailed = false
	const setFailure = (canRetrySession: boolean) => {
		manualSharingLink.set(null)
		transportFailed = true
		// Keep receiving control receipts: a data fault never authorizes termination.
		state.update((view) => ({
			...emptyFinanceView(view),
			status: 'failed',
			startupMessages: [
				{
					scope: 'session',
					text: m['database.start_error'](),
					error: true,
					retry: canRetrySession
				}
			],
			identityId: view.identityId,
			identityRestore: {
				...view.identityRestore,
				canSubmit: false,
				canRetryNavigation: false,
				navigationOnly: false,
				navigationError: false,
				busy: false,
				feedback: 'sessionFailed',
				message: m['login.session_error'](),
				submitLabel: m['navigation.login']()
			},
			canRetrySession
		}))
	}
	const fail = () => setFailure(true)
	const receive = (event: MessageEvent<unknown>) => {
		const clipboard = financeSharingClipboardRequest.safeParse(event.data)
		if (clipboard.success) {
			const port = event.ports[0]
			if (!port || event.ports.length !== 1) {
				for (const resource of event.ports) resource.close()
				fail()
				return
			}
			const scope = commandScope(get(state)),
				invitationId = clipboard.data.invitationId
			const current = derived(
				[state, sharingOutputAttached],
				([view, attached]) =>
					attached &&
					sameWorkerCommandScope(view, scope) &&
					Boolean(view.sharing?.open && view.sharing.issued?.invitationId === invitationId)
			)
			manualSharingLink.set(null)
			replyWithSharingClipboard(
				port,
				clipboard.data,
				current,
				(url) => manualSharingLink.set({ url, invitationId, scope }),
				fail
			)
			return
		}
		const decoded = financeWorkerReply.safeParse(event.data)
		if (!decoded.success) {
			if (!transportFailed) fail()
			return
		}
		if (decoded.data.type === 'VIEW') {
			const manual = get(manualSharingLink)
			if (
				manual &&
				(!sameWorkerCommandScope(decoded.data, manual.scope) ||
					!decoded.data.sharing?.open ||
					decoded.data.sharing.issued?.invitationId !== manual.invitationId)
			)
				manualSharingLink.set(null)
			if (!transportFailed && decoded.data.selection.revision === revision) {
				clearReviewedInvitationFragment(Boolean(decoded.data.sharing?.review))
				state.set(decoded.data)
			}
			return
		}
		if (decoded.data.type === 'INSPECTION') {
			acceptInspection(decoded.data.event)
			return
		}
		if (decoded.data.type === 'WEBAUTHN') {
			const port = event.ports[0]
			if (port && event.ports.length === 1) void dispatchWindowWebAuthn(port, decoded.data)
			else fail()
			return
		}
		if (decoded.data.type === 'EDIT_IMAGE') {
			const port = event.ports[0]
			if (!port || event.ports.length !== 1) {
				fail()
				return
			}
			if (get(imageEditor)) {
				port.postMessage({ kind: 'failed', reason: 'input' })
				port.close()
				return
			}
			imageEditor.set({ file: decoded.data.file, port })
			return
		}
		if (decoded.data.type === 'DOWNLOAD_BACKUP') {
			const port = event.ports[0]
			if (port && event.ports.length === 1) dispatchWindowBackup(port, decoded.data.bytes)
			else fail()
			return
		}
		if (decoded.data.type === 'AUTH_RETURNED') {
			const url = new URL(location.href)
			url.searchParams.delete('atproto_attempt')
			history.replaceState(history.state, '', url)
			observeLocation()
			observeRoute()
			return
		}
		if (decoded.data.type === 'PROVIDER_NAVIGATE') {
			const port = event.ports[0]
			if (!port || event.ports.length !== 1) {
				fail()
				return
			}
			try {
				window.location.assign(decoded.data.url)
				port.postMessage({ outcome: 'completed' })
			} catch {
				port.postMessage({ outcome: 'failed' })
			} finally {
				port.close()
			}
			return
		}
		if (decoded.data.type === 'RELOAD_PAGE') {
			if (decoded.data.build) {
				if (!reloadWindowForJazzBuild(decoded.data.build)) setFailure(false)
			} else window.location.reload()
			return
		}
		if (decoded.data.type === 'NAVIGATE') {
			const port = event.ports[0]
			if (port && event.ports.length === 1)
				void replyWithWindowNavigation(port, decoded.data, navigate).finally(observeLocation)
			else fail()
			return
		}
		if (decoded.data.type === 'FAILED') {
			fail()
			return
		}
		manualSharingLink.set(null)
		window.removeEventListener('popstate', observeLocation)
		window.removeEventListener('popstate', observeRoute)
		host.release()
		state.update((view) => ({
			...emptyFinanceView(view),
			status: 'closed',
			identityRestore: {
				...view.identityRestore,
				canSubmit: false,
				canRetryNavigation: false,
				navigationOnly: false,
				navigationError: false,
				busy: false,
				feedback: 'none'
			}
		}))
	}
	const host = openBrowserWorkerHost({
		open: () => ({ worker: createWorker() }),
		message: receive,
		failed: fail,
		network: observeNetwork,
		hostId: open.hostId,
		brokerWorkerUrl: new URL(brokerUrl, location.href).href
	})
	const { worker } = host
	function relativeHref() {
		return publicFinanceHref(new URL(location.href))
	}
	function observeLocation() {
		observedLocation.set(publicFinanceLocation(new URL(location.href)))
		worker.postMessage(
			financeWorkerCommand.parse({ type: 'OBSERVE_LOCATION', href: relativeHref() })
		)
	}
	function observeNetwork() {
		worker.postMessage(
			financeWorkerCommand.parse({ type: 'OBSERVE_NETWORK', offline: !navigator.onLine })
		)
	}
	worker.postMessage(open, [host.data, host.control])
	observeLocation()
	observeNetwork()
	window.addEventListener('popstate', observeLocation)
	const view: Readable<FinanceWorkerView> = { subscribe: state.subscribe }
	const recoveryToken = Object.freeze({})
	function currentRecoveryScope(view: FinanceWorkerView): RecoveryScope {
		return view.recoveryAvailable && view.identityId
			? {
					kind: 'available',
					binding: recoveryToken,
					identityId: view.identityId,
					generation: view.sessionRevision
				}
			: { kind: 'unavailable' }
	}
	const recoverySource: RecoveryScopeSource = {
		subscribe: (publish) => state.subscribe((view) => publish(currentRecoveryScope(view)))
	}
	const recoveryCurrent: RecoveryPhraseCapability['isCurrentScope'] = (scope) => {
		const current = get(state)
		return (
			current.recoveryAvailable &&
			scope.binding === recoveryToken &&
			scope.generation === current.sessionRevision &&
			scope.identityId === current.identityId
		)
	}
	const recoveryCapability: RecoveryPhraseCapability = {
		isCurrentScope: recoveryCurrent,
		readPhrase: (scope) => {
			if (!recoveryCurrent(scope)) return Promise.reject(new Error('Recovery unavailable'))
			const channel = new MessageChannel()
			return new Promise<string>((resolve, reject) => {
				const failed = () => {
					channel.port1.close()
					reject(new Error('Recovery unavailable'))
				}
				channel.port1.onmessageerror = failed
				channel.port1.onmessage = (event) => {
					channel.port1.close()
					const result = financeRecoveryReply.safeParse(event.data)
					if (result.success && result.data.outcome === 'ready' && recoveryCurrent(scope))
						resolve(result.data.phrase)
					else reject(new Error('Recovery unavailable'))
				}
				try {
					worker.postMessage(
						financeRecoveryRead.parse({
							type: 'READ_RECOVERY_PHRASE',
							sessionRevision: scope.generation
						}),
						[channel.port2]
					)
				} catch {
					channel.port2.close()
					failed()
				}
			})
		}
	}
	let observedRouteHref: string | undefined
	function observeRoute() {
		const current = get(state)
		if (current.status === 'closed') return
		const href = relativeHref()
		if (observedRouteHref === href) return
		const previous = observedRouteHref ? new URL(observedRouteHref, location.href) : undefined
		observedRouteHref = href
		observedLocation.set(publicFinanceLocation(new URL(location.href)))
		window.addEventListener('popstate', observeRoute)
		const observed = publicFinanceLocation(new URL(location.href))
		const command = financeWorkerCommand.parse({
			type: 'OBSERVE_ROUTE',
			pathname: observed.pathname,
			search: observed.search,
			hash: observed.hash,
			revision: revision + 1
		})
		revision += 1
		// Query edits preserve the current form. A different page or workspace
		// waits for its own worker view instead of mounting with the previous page's form.
		if (
			previous &&
			(previous.pathname !== location.pathname ||
				previous.searchParams.get('workspace') !==
					new URLSearchParams(location.search).get('workspace'))
		)
			state.update((view) => ({ ...view, workspaceNavigation: null }))

		worker.postMessage(command)
	}

	return {
		manualSharingLink: {
			subscribe: (notify: (value: string | null) => void) =>
				manualSharingLink.subscribe((value) => notify(value?.url ?? null))
		},
		sharingCommand: (command: WorkerSharingCommand, scope: WorkerCommandScope) => {
			if (command.type === 'CLOSE') manualSharingLink.set(null)
			worker.postMessage(
				financeWorkerCommand.parse({ type: 'SHARING', command, ...commandScope(scope) })
			)
		},
		reviewInvitationFromLocation: (scope: WorkerCommandScope) => {
			const current = get(state)
			if (!current.canReviewInvitation || !sameWorkerCommandScope(current, scope)) return false
			const match = /^\/invitations\/([^/]+)\/?$/.exec(location.pathname)
			if (!match || !location.hash) return false
			const request = financeSharingReviewRequest.safeParse({
				type: 'REVIEW_INVITATION',
				...commandScope(scope),
				invitationId: match[1],
				code: location.hash.slice(1)
			})
			if (!request.success) return false
			worker.postMessage(request.data)
			return true
		},
		imageEditor: { subscribe: imageEditor.subscribe },
		closeImageEditor: () => imageEditor.set(null),
		location: { subscribe: observedLocation.subscribe },
		view,
		signOut: () =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'SIGN_OUT',
					sessionRevision: get(state).sessionRevision
				})
			),
		beginAuth: (handle: string) => {
			const command = financeWorkerCommand.safeParse({
				type: 'BEGIN_AUTH',
				handle,
				sessionRevision: get(state).sessionRevision
			})
			if (command.success) worker.postMessage(command.data)
		},
		retryAuth: () =>
			worker.postMessage({ type: 'RETRY_AUTH', sessionRevision: get(state).sessionRevision }),
		confirmAuth: () =>
			worker.postMessage({ type: 'CONFIRM_AUTH', sessionRevision: get(state).sessionRevision }),
		cancelAuth: () =>
			worker.postMessage({ type: 'CANCEL_AUTH', sessionRevision: get(state).sessionRevision }),
		observeLocation,
		observeRoute,
		navigateWorkspace: (workspaceId: string) => {
			const current = get(state)
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'NAVIGATE_WORKSPACE',
					workspaceId,
					sessionRevision: current.sessionRevision,
					selection:
						observedRouteHref === undefined
							? current.selection
							: {
									workspaceId: workspaceRoute(location.search).workspaceId,
									revision
								}
				})
			)
		},
		retryWorkspaceNavigation: () => {
			const current = get(state)
			if (current.workspaceNavigation?.canRetry)
				worker.postMessage(
					financeWorkerCommand.parse({
						type: 'RETRY_WORKSPACE_NAVIGATION',
						sessionRevision: current.sessionRevision,
						selection: current.selection
					})
				)
		},
		retryRecoveryNavigation: () => {
			const current = get(state)
			if (current.identityRestore.canRetryNavigation)
				worker.postMessage(
					financeRecoveryRetry.parse({
						type: 'RETRY_RECOVERY_NAVIGATION',
						sessionRevision: current.sessionRevision
					})
				)
		},
		restoreIdentity: (phrase: string) => {
			const current = get(state)
			if (!current.identityRestore.canSubmit) return
			worker.postMessage(
				financeIdentityRestore.parse({
					type: 'RESTORE_IDENTITY',
					origin: relativeHref(),
					sessionRevision: current.sessionRevision,
					phrase
				})
			)
		},
		recovery: { source: recoverySource, capability: recoveryCapability },
		navigateTransaction: (transactionId: string | null, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'OPEN_TRANSACTION',
					transactionId,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		setAccountDeleteGrant: (
			accountId: string,
			userId: string,
			canDelete: boolean,
			scope: WorkerCommandScope
		) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'SET_ACCOUNT_DELETE_GRANT',
					accountId,
					userId,
					canDelete,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		archiveAccount: (accountId: string, scope: WorkerCommandScope) => {
			const current = get(state)
			if (current.status !== 'ready') return
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'ARCHIVE_ACCOUNT',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection,
					accountId
				})
			)
		},
		startBackup: (
			protection: 'none' | 'password',
			password: string,
			scope: WorkerCommandScope,
			targetWorkspaceId?: string
		) =>
			worker.postMessage(
				financeBackupRequest.parse({
					type: 'START_BACKUP',
					targetWorkspaceId,
					protection,
					password,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		startWorkspaceRestore: (file: File, password: string, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkspaceRestoreRequest.parse({
					type: 'START_WORKSPACE_RESTORE',
					file,
					password,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		backupCommand: (command: 'CANCEL' | 'RELOAD', scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'BACKUP_COMMAND',
					command,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		workspaceRestoreCommand: (
			command: WorkspaceRestoreCommand['type'],
			scope: WorkerCommandScope
		) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'WORKSPACE_RESTORE_COMMAND',
					command,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		workspaceCreationCommand: (
			command: WorkerWorkspaceCreationCommand,
			scope: WorkerCommandScope
		) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'WORKSPACE_CREATION',
					command,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		profileCommand: (
			form: 'name' | 'avatar',
			command: WorkerFormCommand,
			scope: WorkerCommandScope
		) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'PROFILE',
					form,
					command,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		deleteWorkspace: (scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({ type: 'DELETE_WORKSPACE', ...commandScope(scope) })
			),
		retryDeleteNavigation: (scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({ type: 'RETRY_DELETE_NAVIGATION', ...commandScope(scope) })
			),
		workspaceSettingsCommand: (command: WorkerFormCommand, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'WORKSPACE_SETTINGS',
					command,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		classificationCommand: (
			form: ClassificationForm,
			command: WorkerFormCommand,
			scope: WorkerCommandScope
		) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'CLASSIFICATION',
					form,
					command,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		accountOrderCommand: (command: WorkerAccountOrderCommand, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'ACCOUNT_ORDER',
					command,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		accountCreationCommand: (command: WorkerFormCommand, scope: WorkerCommandScope) => {
			const current = get(state)
			if (
				current.status === 'closed' ||
				current.status === 'closing' ||
				current.status === 'failed'
			)
				return
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'ACCOUNT_CREATION',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection,
					command
				})
			)
		},
		addSamples: (kind: TransactionKind, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'ADD_SAMPLES',
					kind,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		retrySession: () => {
			if (transportFailed) window.location.reload()
			else worker.postMessage(financeWorkerCommand.parse({ type: 'RETRY_SESSION' }))
		},
		retryInitialization: (scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'RETRY_INITIALIZATION',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		retryIntegrity: (scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'RETRY_INTEGRITY',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		dismissMutationNotice: (scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'DISMISS_MUTATION_NOTICE',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		bankCommand: (command: WorkerBankCommand, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({ type: 'BANK', command, ...commandScope(scope) })
			),
		bankHistoryCommand: (command: WorkerBankHistoryCommand, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({ type: 'BANK_HISTORY', command, ...commandScope(scope) })
			),
		connectBank: (token: string, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeBankConnectRequest.parse({
					type: 'BANK_CONNECT',
					token,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		transactionImageCommand: (command: WorkerTransactionImageCommand, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({ type: 'TRANSACTION_IMAGE', command, ...commandScope(scope) })
			),
		transferEditCommand: (command: WorkerTransferEditCommand, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({ type: 'TRANSFER_EDIT', command, ...commandScope(scope) })
			),
		transferEntryCommand: (command: WorkerFormCommand, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({ type: 'TRANSFER_ENTRY', command, ...commandScope(scope) })
			),
		transactionEditCommand: (command: WorkerFormCommand, scope: WorkerCommandScope) => {
			const current = get(state)
			if (
				current.status === 'closed' ||
				current.status === 'closing' ||
				current.status === 'failed'
			)
				return
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'TRANSACTION_EDIT',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection,
					command
				})
			)
		},
		transactionEntryCommand: (command: WorkerFormCommand, scope: WorkerCommandScope) => {
			const current = get(state)
			if (
				current.status === 'closed' ||
				current.status === 'closing' ||
				current.status === 'failed'
			)
				return
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'TRANSACTION_ENTRY',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection,
					command
				})
			)
		},
		selectAccount: (accountId: string, checked: boolean, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'SET_ACCOUNT_SELECTED',
					accountId,
					checked,
					...commandScope(scope)
				})
			),
		selectAllAccounts: (checked: boolean, scope: WorkerCommandScope) =>
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'SET_ALL_ACCOUNTS_SELECTED',
					checked,
					...commandScope(scope)
				})
			),
		selectLedgerPage: (page: number, scope: WorkerCommandScope) => {
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'SET_LEDGER_PAGE',
					page,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			)
		},
		initializeOverviewFilters: (filters: TransactionListFilters, scope: WorkerCommandScope) => {
			const current = get(state)
			if (!currentFinancialScope(current, scope) || current.overviewFilters !== null) return
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'INITIALIZE_OVERVIEW_FILTERS',
					filters,
					...commandScope(scope)
				})
			)
		},
		setOverviewFilters: (filters: Partial<TransactionListFilters>, scope: WorkerCommandScope) => {
			if (!currentFinancialScope(get(state), scope)) return false
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'SET_OVERVIEW_FILTERS',
					filters,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			)
			return true
		},
		setLedgerFilters: (change: Partial<TransactionListFilters>, scope: WorkerCommandScope) => {
			const current = get(state)
			if (!currentFinancialScope(current, scope)) return
			if (observedRouteHref !== undefined) {
				// Query controls are native UI navigation. Read the current URL,
				// rather than replacing other fields from an older worker DTO.
				const origin = relativeHref()
				const filters = { ...transactionListLocation(location.search).filters, ...change }
				const destination = withQueryParams(origin, transactionListQuery(filters, 1))
				void navigate(destination, new AbortController().signal, origin, true).then(
					observeRoute,
					fail
				)
				return
			}
			// Standalone hosts can select a context without owning a browser route.
			if (!current.ledger) return
			worker.postMessage(
				financeWorkerCommand.parse({
					type: 'SET_LEDGER_FILTERS',
					filters: { ...current.ledger.filters, ...change },
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			)
		},
		close: () => {
			sharingOutputAttached.set(false)
			manualSharingLink.set(null)
			worker.postMessage({ type: 'CLOSE' })
		}
	}
}
