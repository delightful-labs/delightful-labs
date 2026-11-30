import { createActor } from 'xstate'
import type { ActorFromLogic } from 'xstate'
import { createApplicationWorkerHost } from 'delightful-local-first/worker/application-host/workflow'
import type {
	ApplicationHostCustody,
	ApplicationHostPostReceipt
} from 'delightful-local-first/worker/application-host/contracts'
import { sameWorkerWorkspaceActivation } from '../../contracts/worker-scope.js'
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
import { get, writable, type Readable } from 'svelte/store'
import {
	serveBrowserWorkerHost,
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
	type FinanceWorkerCommand,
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
		current.sessionRevision === scope.sessionRevision &&
		current.selection.revision === scope.selection.revision &&
		current.selection.workspaceId === scope.selection.workspaceId &&
		sameWorkerWorkspaceActivation(current.selection, scope.selection)
	)
}

/** Withdraw feature data while retaining the receiving scope for late-reply rejection. */
function emptyFinanceView(view?: FinanceWorkerView): FinanceWorkerView {
	return {
		type: 'VIEW',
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

type NativeCommand =
	| FinanceWorkerCommand
	| ReturnType<typeof financeRecoveryRead.parse>
	| ReturnType<typeof financeRecoveryRetry.parse>
	| ReturnType<typeof financeIdentityRestore.parse>
	| ReturnType<typeof financeBackupRequest.parse>
	| ReturnType<typeof financeWorkspaceRestoreRequest.parse>
	| ReturnType<typeof financeBankConnectRequest.parse>
type NativeReply = ReturnType<typeof financeWorkerReply.parse>
const nativeHost = createApplicationWorkerHost<NativeCommand, NativeReply>()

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
	let host: ActorFromLogic<typeof nativeHost> | undefined
	const custody = new Set<ApplicationHostCustody>()
	function post(
		message: NativeCommand,
		transfers: Transferable[] = []
	): ApplicationHostPostReceipt {
		let receipt: ApplicationHostPostReceipt = { kind: 'refused' }
		if (host?.getSnapshot().status === 'active')
			host.send({
				type: 'SEND',
				message,
				transfers,
				settle: (native) => {
					receipt = native
				}
			})
		return receipt
	}
	const imageEditor = writable<{ file: File; port: MessagePort } | null>(null)
	const observedLocation = writable(new URL(location.href))
	let revision = 0
	const state = writable(emptyFinanceView())
	const setFailure = (canRetrySession: boolean) => {
		host?.send({ type: 'DETACH' })
		// Keep receiving control receipts: a data fault never authorizes termination.
		state.update((view) => ({
			...emptyFinanceView(view),
			status: 'failed',
			identityId: view.identityId,
			identityRestore: {
				...view.identityRestore,
				canSubmit: false,
				canRetryNavigation: false,
				navigationOnly: false,
				navigationError: false,
				busy: false,
				feedback: 'sessionFailed'
			},
			canRetrySession
		}))
	}
	const fail = () => setFailure(true)
	const receive = (event: MessageEvent<NativeReply>) => {
		const data = event.data
		if (data.type === 'VIEW') {
			if (host?.getSnapshot().hasTag('accepts-posts') && data.selection.revision === revision)
				state.set(data)
			return
		}
		if (data.type === 'INSPECTION') {
			acceptInspection(data.event)
			return
		}
		if (data.type === 'WEBAUTHN') {
			const port = event.ports[0]
			if (port && event.ports.length === 1) void dispatchWindowWebAuthn(port, data)
			else fail()
			return
		}
		if (data.type === 'EDIT_IMAGE') {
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
			imageEditor.set({ file: data.file, port })
			return
		}
		if (data.type === 'DOWNLOAD_BACKUP') {
			const port = event.ports[0]
			if (port && event.ports.length === 1) dispatchWindowBackup(port, data.bytes)
			else fail()
			return
		}
		if (data.type === 'AUTH_RETURNED') {
			const url = new URL(location.href)
			url.searchParams.delete('atproto_attempt')
			history.replaceState(history.state, '', url)
			observeLocation()
			observeRoute()
			return
		}
		if (data.type === 'PROVIDER_NAVIGATE') {
			const port = event.ports[0]
			if (!port || event.ports.length !== 1) {
				fail()
				return
			}
			try {
				window.location.assign(data.url)
				port.postMessage({ outcome: 'completed' })
			} catch {
				port.postMessage({ outcome: 'failed' })
			} finally {
				port.close()
			}
			return
		}
		if (data.type === 'RELOAD_PAGE') {
			if (data.build) {
				if (!reloadWindowForJazzBuild(data.build)) setFailure(false)
			} else window.location.reload()
			return
		}
		if (data.type === 'NAVIGATE') {
			const port = event.ports[0]
			if (port && event.ports.length === 1)
				void replyWithWindowNavigation(port, data, navigate).finally(observeLocation)
			else fail()
			return
		}
		if (data.type === 'FAILED') {
			fail()
			return
		}
	}
	const closed = () => {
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

	function relativeHref() {
		return `${location.pathname}${location.search}${location.hash}`
	}
	function observeLocation() {
		observedLocation.set(new URL(location.href))
		post(financeWorkerCommand.parse({ type: 'OBSERVE_LOCATION', href: relativeHref() }))
	}
	function observeNetwork() {
		post(financeWorkerCommand.parse({ type: 'OBSERVE_NETWORK', offline: !navigator.onLine }))
	}
	host = createActor(nativeHost, {
		input: {
			open: () => ({ worker: createWorker() }),
			configure: ({ channel, own }) => {
				const data = channel(),
					control = channel()
				const releaseBroker = serveBrowserWorkerHost(data.port1, control.port1, open.hostId, {
					origin: location.origin,
					brokerWorkerUrl: new URL(brokerUrl, location.href).href,
					storage: {
						getItem: (key) => localStorage.getItem(key),
						setItem: (key, value) => localStorage.setItem(key, value)
					},
					open: (url, name) => new SharedWorker(url, { type: 'module', name })
				})
				own(releaseBroker)
				window.addEventListener('popstate', observeLocation)
				own(() => window.removeEventListener('popstate', observeLocation))
				own(() => window.removeEventListener('popstate', observeRoute))
				window.addEventListener('online', observeNetwork)
				own(() => window.removeEventListener('online', observeNetwork))
				window.addEventListener('offline', observeNetwork)
				own(() => window.removeEventListener('offline', observeNetwork))
				return { message: open, transfers: [data.port2, control.port2] }
			},
			classify: (event) => {
				const decoded = financeWorkerReply.safeParse(event.data)
				if (!decoded.success || decoded.data.type === 'FAILED') return { kind: 'failed' }
				if (decoded.data.type === 'CLOSED') return { kind: 'closed' }
				const needsPort = [
					'WEBAUTHN',
					'EDIT_IMAGE',
					'DOWNLOAD_BACKUP',
					'PROVIDER_NAVIGATE',
					'NAVIGATE'
				].includes(decoded.data.type)
				return {
					kind: decoded.data.type === 'VIEW' ? 'message' : 'control',
					data: decoded.data,
					...(needsPort && event.ports.length === 1 ? { acceptedPorts: event.ports } : {})
				}
			},
			message: receive,
			postClose: (worker) => worker.postMessage({ type: 'CLOSE' }),
			failed: () => setFailure(true),
			closed,
			retainDetached: (receipt) => {
				custody.add(receipt)
			}
		}
	})
	host.start()
	observeLocation()
	observeNetwork()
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
					const receipt = post(
						financeRecoveryRead.parse({
							type: 'READ_RECOVERY_PHRASE',
							sessionRevision: scope.generation
						}),
						[channel.port2]
					)
					if (receipt.kind !== 'posted') {
						channel.port2.close()
						failed()
					}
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
		observedLocation.set(new URL(location.href))
		window.addEventListener('popstate', observeRoute)
		const command = financeWorkerCommand.parse({
			type: 'OBSERVE_ROUTE',
			pathname: location.pathname,
			search: location.search,
			hash: location.hash,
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

		post(command)
	}

	return {
		imageEditor: { subscribe: imageEditor.subscribe },
		closeImageEditor: () => imageEditor.set(null),
		location: { subscribe: observedLocation.subscribe },
		view,
		signOut: () =>
			post(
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
			if (command.success) post(command.data)
		},
		retryAuth: () => post({ type: 'RETRY_AUTH', sessionRevision: get(state).sessionRevision }),
		confirmAuth: () => post({ type: 'CONFIRM_AUTH', sessionRevision: get(state).sessionRevision }),
		cancelAuth: () => post({ type: 'CANCEL_AUTH', sessionRevision: get(state).sessionRevision }),
		observeLocation,
		observeRoute,
		navigateWorkspace: (workspaceId: string) => {
			const current = get(state)
			post(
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
				post(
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
				post(
					financeRecoveryRetry.parse({
						type: 'RETRY_RECOVERY_NAVIGATION',
						sessionRevision: current.sessionRevision
					})
				)
		},
		restoreIdentity: (phrase: string) => {
			const current = get(state)
			if (!current.identityRestore.canSubmit) return
			post(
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
			post(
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
			post(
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
			post(
				financeWorkerCommand.parse({
					type: 'ARCHIVE_ACCOUNT',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection,
					accountId
				})
			)
		},
		startBackup: (protection: 'none' | 'password', password: string, scope: WorkerCommandScope) =>
			post(
				financeBackupRequest.parse({
					type: 'START_BACKUP',
					protection,
					password,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		startWorkspaceRestore: (file: File, password: string, scope: WorkerCommandScope) =>
			post(
				financeWorkspaceRestoreRequest.parse({
					type: 'START_WORKSPACE_RESTORE',
					file,
					password,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		backupCommand: (command: 'CANCEL' | 'RELOAD', scope: WorkerCommandScope) =>
			post(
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
			post(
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
			post(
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
			post(
				financeWorkerCommand.parse({
					type: 'PROFILE',
					form,
					command,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		workspaceSettingsCommand: (command: WorkerFormCommand, scope: WorkerCommandScope) =>
			post(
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
			post(
				financeWorkerCommand.parse({
					type: 'CLASSIFICATION',
					form,
					command,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		accountOrderCommand: (command: WorkerAccountOrderCommand, scope: WorkerCommandScope) =>
			post(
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
			post(
				financeWorkerCommand.parse({
					type: 'ACCOUNT_CREATION',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection,
					command
				})
			)
		},
		addSamples: (kind: TransactionKind, scope: WorkerCommandScope) =>
			post(
				financeWorkerCommand.parse({
					type: 'ADD_SAMPLES',
					kind,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		retrySession: () => {
			if (!host?.getSnapshot().hasTag('accepts-posts')) window.location.reload()
			else post(financeWorkerCommand.parse({ type: 'RETRY_SESSION' }))
		},
		retryInitialization: (scope: WorkerCommandScope) =>
			post(
				financeWorkerCommand.parse({
					type: 'RETRY_INITIALIZATION',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		retryIntegrity: (scope: WorkerCommandScope) =>
			post(
				financeWorkerCommand.parse({
					type: 'RETRY_INTEGRITY',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		dismissMutationNotice: (scope: WorkerCommandScope) =>
			post(
				financeWorkerCommand.parse({
					type: 'DISMISS_MUTATION_NOTICE',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		bankCommand: (command: WorkerBankCommand, scope: WorkerCommandScope) =>
			post(financeWorkerCommand.parse({ type: 'BANK', command, ...commandScope(scope) })),
		bankHistoryCommand: (command: WorkerBankHistoryCommand, scope: WorkerCommandScope) =>
			post(financeWorkerCommand.parse({ type: 'BANK_HISTORY', command, ...commandScope(scope) })),
		connectBank: (token: string, scope: WorkerCommandScope) =>
			post(
				financeBankConnectRequest.parse({
					type: 'BANK_CONNECT',
					token,
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			),
		transactionImageCommand: (command: WorkerTransactionImageCommand, scope: WorkerCommandScope) =>
			post(
				financeWorkerCommand.parse({ type: 'TRANSACTION_IMAGE', command, ...commandScope(scope) })
			),
		transferEditCommand: (command: WorkerTransferEditCommand, scope: WorkerCommandScope) =>
			post(financeWorkerCommand.parse({ type: 'TRANSFER_EDIT', command, ...commandScope(scope) })),
		transferEntryCommand: (command: WorkerFormCommand, scope: WorkerCommandScope) =>
			post(financeWorkerCommand.parse({ type: 'TRANSFER_ENTRY', command, ...commandScope(scope) })),
		transactionEditCommand: (command: WorkerFormCommand, scope: WorkerCommandScope) => {
			const current = get(state)
			if (
				current.status === 'closed' ||
				current.status === 'closing' ||
				current.status === 'failed'
			)
				return
			post(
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
			post(
				financeWorkerCommand.parse({
					type: 'TRANSACTION_ENTRY',
					sessionRevision: scope.sessionRevision,
					selection: scope.selection,
					command
				})
			)
		},
		selectAccount: (accountId: string, checked: boolean, scope: WorkerCommandScope) =>
			post(
				financeWorkerCommand.parse({
					type: 'SET_ACCOUNT_SELECTED',
					accountId,
					checked,
					...commandScope(scope)
				})
			),
		selectAllAccounts: (checked: boolean, scope: WorkerCommandScope) =>
			post(
				financeWorkerCommand.parse({
					type: 'SET_ALL_ACCOUNTS_SELECTED',
					checked,
					...commandScope(scope)
				})
			),
		selectLedgerPage: (page: number, scope: WorkerCommandScope) => {
			post(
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
			return post(
				financeWorkerCommand.parse({
					type: 'INITIALIZE_OVERVIEW_FILTERS',
					filters,
					...commandScope(scope)
				})
			)
		},
		setOverviewFilters: (filters: Partial<TransactionListFilters>, scope: WorkerCommandScope) => {
			const current = get(state)
			if (!currentFinancialScope(current, scope)) return
			return post(
				financeWorkerCommand.parse({
					type: 'SET_OVERVIEW_FILTERS',
					filters,
					...commandScope(scope)
				})
			)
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
			post(
				financeWorkerCommand.parse({
					type: 'SET_LEDGER_FILTERS',
					filters: { ...current.ledger.filters, ...change },
					sessionRevision: scope.sessionRevision,
					selection: scope.selection
				})
			)
		},
		close: () => {
			const snapshot = host?.getSnapshot()
			if (snapshot?.status === 'done' && snapshot.output.outcome === 'unavailable') {
				closed()
				return
			}
			host?.send({ type: 'SHUTDOWN' })
			state.update((view) => (view.status === 'closed' ? view : { ...view, status: 'closing' }))
		}
	}
}
