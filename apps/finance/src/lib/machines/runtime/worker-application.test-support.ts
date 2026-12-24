import { createAccountRenameFormOptions } from '../accounts/account-rename.js'
import { createAccountCatalogFormOptions } from '../management/account-catalog-form.js'
import type { SharingCapability } from 'delightful-local-first/workspace/sharing/contracts'
import type { AccountSharingBundle } from '../../validation/accounts.js'
import { createTagManagementPersistence } from '../management/tag-persistence.js'
import type { Db } from 'jazz-tools'
import { createAccountDeleteGrantMachine } from '../accounts/account-delete-grants.js'
import { createWorkspaceBackupMachine } from '../workspaces/workspace-backup.js'
import { createWorkspaceRestoreController } from '../workspaces/workspace-restore.js'
import { createProfileFormOptions } from '../identity/profile.js'
import { createWorkspaceRenameFormOptions } from '../workspaces/workspace-rename.js'
import {
	createCategoryManagementFormOptions,
	createTagManagementFormOptions
} from '../management/classification-forms.js'
import { createWorkspaceNavigationMachine } from '../workspaces/workspace-navigation.js'
import type { WorkspaceNavigate } from '../../contracts/workspace-orchestration-contract.js'
import { sessionRecoveryMachine } from 'delightful-local-first/recovery/coordination'
import type { RecoveryRequest } from 'delightful-local-first/recovery/coordination'
import type { SessionRuntimeIdentityChange } from 'delightful-local-first/session/runtime'
import { createActor, waitFor, type ActorFromLogic } from 'xstate'
import { vi } from 'vitest'
import {
	createSessionRuntimeMachine,
	createSessionRuntimeConnection,
	type SessionRuntimeObservation,
	type SessionRuntimeResource
} from 'delightful-local-first/session/runtime'
import {
	createFinanceWorkerMachine,
	selectFinanceWorkerView,
	selectFinanceRestorationAdmission,
	selectFinanceNavigationRetry,
	selectFinanceFormObservations
} from './worker-application.js'
import type {
	FinanceWorkerCapabilities,
	WorkerAccount,
	WorkerAccountRecord,
	WorkerWorkspace,
	WorkerLedgerRecord
} from '../../contracts/worker-application.js'
import type { TransactionEntryObservation } from '../../contracts/transaction-entry-contract.js'
import type { InputFrom } from 'xstate'
import type { workspaceInitialization } from '../workspaces/workspace-initialization.js'
import { creationFixture } from '../transactions/transaction-create.fixture.js'
import {
	createFinanceFormsMachine,
	createFinanceFormGroups,
	type FinanceFormsDependencies
} from './worker-forms.js'
import type { WorkerFormCommand } from '../../contracts/worker-forms.js'
import type { ArchiveObservation } from '../accounts/account-archive-operation.js'

export const userId = '10000000-0000-4000-8000-000000000001',
	a = '20000000-0000-4000-8000-000000000001',
	b = '20000000-0000-4000-8000-000000000002'
export const row = (name: string): WorkerAccount => ({
	id: '30000000-0000-4000-8000-000000000001',
	name,
	kind: 'cash',
	currency: 'USD'
})
export function fixture(
	initialization?: InputFrom<typeof workspaceInitialization>['db'],
	navigateProvider?: (url: string) => Promise<void>,
	clearAppSession?: () => Promise<void>,
	sharing?: SharingCapability<AccountSharingBundle>,
	identityKind: 'device' | 'backend' = sharing ? 'backend' : 'device',
	workspaceDeletion?: FinanceWorkerCapabilities['workspaceDeletion']
) {
	const order: string[] = []
	let observed = (_: SessionRuntimeObservation<FinanceWorkerCapabilities>) => {}
	const directory: {
		publish: (rows: Pick<WorkerWorkspace, 'id' | 'name'>[]) => void
		failed: () => void
		release: ReturnType<typeof vi.fn<() => void>>
	}[] = []
	const workspaceSettings: Parameters<FinanceWorkerCapabilities['observeWorkspace']>[1][] = []
	const queries: {
		workspaceId: string
		publish: (rows: WorkerAccount[]) => void
		failed: () => void
		release: ReturnType<typeof vi.fn<() => void>>
	}[] = []
	const memberships: {
		publish: (row: ArchiveObservation['membership']) => void
		failed: () => void
	}[] = []
	const grants: { publish: (rows: ArchiveObservation['grants']) => void; failed: () => void }[] = []
	const transactionDb = creationFixture()
	const formDb = {
		...transactionDb.db,
		one: (async () => null) satisfies Db['one'],
		subscribe: vi.fn<Db['subscribe']>(() => () => {}),
		onMutationError: vi.fn<Db['onMutationError']>(() => () => {}),
		insert: (() => {
			throw new Error('Unexpected fixture insert')
		}) satisfies Db['insert'],
		insertStreaming: (() => {
			throw new Error('Unexpected fixture insertStreaming')
		}) satisfies Db['insertStreaming'],
		update: (() => {
			throw new Error('Unexpected fixture update')
		}) satisfies Db['update'],
		delete: (() => {
			throw new Error('Unexpected fixture delete')
		}) satisfies Db['delete'],
		transaction: (() => {
			throw new Error('Unexpected fixture transaction')
		}) satisfies Db['transaction'],
		beginSerializableTransaction: (() => {
			throw new Error('Unexpected fixture beginSerializableTransaction')
		}) satisfies Db['beginSerializableTransaction'],
		getConfig: vi.fn<Db['getConfig']>(() => ({})),
		getAuthState: (() => {
			throw new Error('Unexpected fixture getAuthState')
		}) satisfies Db['getAuthState']
	}

	const ledgers: { publish: (rows: WorkerLedgerRecord[]) => void; failed: () => void }[] = []
	const details: {
		publish: (row: TransactionEntryObservation['transaction']) => void
		failed: () => void
		release: ReturnType<typeof vi.fn>
	}[] = []
	const recoveryRead = vi.fn(async () => 'fixture phrase')
	const saveProfileName = vi.fn<Parameters<typeof createProfileFormOptions>[0]['saveName']>(
		async () => {}
	)
	const navigate = vi.fn<WorkspaceNavigate>(async () => {})
	const archiveWrite = vi.fn(async (_accountId: string) => {})
	const createCategoryWrite = vi.fn<
		Parameters<typeof createCategoryManagementFormOptions>[0]['create']
	>(async (organizationId, values) => ({
		...values,
		id: crypto.randomUUID(),
		organizationId,
		isSystem: false,
		archivedAt: null,

		deleted: false
	}))
	const createTagWrite = vi.fn<Parameters<typeof createTagManagementFormOptions>[0]['create']>(
		async (organizationId, values) => ({
			...values,

			id: crypto.randomUUID(),
			organizationId,
			archivedAt: null
		})
	)
	const archiveCategoryWrite = vi.fn(async (_id: string) => {})

	const accountOrderRead = vi.fn(async (_key: string): Promise<readonly string[]> => [])
	const accountOrderWrite = vi.fn(async (_key: string, _ids: readonly string[]) => {})
	const createWrite = vi.fn(
		async (
			organizationId: string,
			values: { name: string; kind: 'cash' | 'bank' | 'card'; currency: 'USD' | 'TZS' }
		): Promise<WorkerAccountRecord> => ({
			...values,
			organizationId,
			id: crypto.randomUUID(),

			archivedAt: null
		})
	)
	const capabilities: Omit<FinanceWorkerCapabilities, 'createForms'> = {
		...(workspaceDeletion ? { workspaceDeletion } : {}),
		observeBankConnections: (_id, publish) => {
			publish([])
			return () => {}
		},
		observeBankLinks: (_id, publish) => {
			publish([])
			return () => {}
		},
		observeTransfers: (_id, publish) => {
			publish([])
			return () => {}
		},
		observeWorkspaceMembers: (_id, publish) => {
			publish([])
			return () => {}
		},
		observeAccountGrants: (_id, publish) => {
			publish([])
			return () => {}
		},
		observeProfile: (publish) => {
			publish({
				id: '22222222-2222-4222-8222-222222222222',
				userId,
				displayName: null,
				avatarData: null,
				avatarMimeType: null
			})
			return () => {}
		},
		observeWorkspace: (id, publish) => {
			workspaceSettings.push(publish)
			publish({
				id,
				name: 'Fixture workspace',
				ownerId: userId,
				kind: 'personal',
				defaultCurrency: 'USD'
			})
			return () => {}
		},
		prepareWorkspaceRestore: () => {
			throw new Error('Restore is outside this root fixture')
		},

		observeWorkspaces: (publish, failed) => {
			const release = vi.fn(() => {
				order.push('directory')
			})
			directory.push({
				publish: (rows) => publish(rows.map((row) => ({ ...row, defaultCurrency: 'USD' }))),
				failed,
				release
			})
			return release
		},
		observeAccounts: (workspaceId, publish, failed) => {
			const release = vi.fn(() => {
				order.push('query')
			})
			queries.push({
				workspaceId,
				publish: (rows) =>
					publish(
						rows.map((row) => ({
							...row,
							organizationId: workspaceId,
							archivedAt: null
						}))
					),
				failed,
				release
			})
			return release
		},
		observeMembership: (workspaceId, publish, failed) => {
			memberships.push({ publish, failed })
			publish({
				id: '40000000-0000-4000-8000-000000000001',
				organizationId: workspaceId,
				userId,
				role: 'owner',
				accountAccessMode: 'all',
				profileId: null
			})
			return () => {
				order.push('membership')
			}
		},
		observeGrants: (_workspaceId, publish, failed) => {
			grants.push({ publish, failed })
			publish([])
			return () => {
				order.push('grants')
			}
		},
		observeCategories: (organizationId, publish) => {
			publish([
				{
					id: '50000000-0000-4000-8000-000000000001',
					organizationId,
					name: 'Expense',
					kind: 'expense',
					archivedAt: null,
					isSystem: true,

					deleted: false
				},
				{
					id: '50000000-0000-4000-8000-000000000002',
					organizationId,
					name: 'Income',
					kind: 'income',
					archivedAt: null,
					isSystem: true,

					deleted: false
				}
			])
			return () => {}
		},
		observeAccountCategories: (_id, publish) => {
			publish([])
			return () => {}
		},
		observeAccountTags: (_id, publish) => {
			publish([])
			return () => {}
		},
		observeTags: (_id, publish) => {
			publish([])
			return () => {}
		},
		observeTransactions: (_id, publish, failed) => {
			ledgers.push({ publish, failed })
			return () => {
				order.push('ledger')
			}
		},
		observeTransaction: (_workspaceId, _id, publish, failed) => {
			const release = vi.fn()
			details.push({ publish, failed, release })
			return release
		},
		readRecoveryPhrase: recoveryRead,
		archiveAccount: archiveWrite
	}
	let capturedForms: FinanceFormsDependencies | undefined
	const buildForms = (dependencies: FinanceFormsDependencies) => {
		capturedForms = dependencies
		return createFinanceFormsMachine(dependencies)
	}
	const ready = (
		binding: object
	): Extract<SessionRuntimeObservation<FinanceWorkerCapabilities>, { status: 'ready' }> => ({
		status: 'ready',
		binding,
		identityId: userId,
		identityKind,
		localFirst: true,
		capabilities: {
			...capabilities,
			createForms: (
				observe,
				_archive,
				navigate,
				accountOrderStorage,
				transferDispatch,
				_routeObserved,
				contentObserved,
				reportDisposalFailure
			) => {
				transactionDb.category.mockImplementation(async () => {
					const facts = observe().transaction
					return facts.categories.find((category) => category.kind === facts.kind) ?? null
				})
				return buildForms({
					content: capabilities,
					contentObserved,
					reportDisposalFailure,
					transferDispatch,
					creationKey: JSON.stringify(['unit', userId]),
					sharingAuthenticated: Boolean(sharing),
					sharing: sharing ?? {
						assess: () => ({ kind: 'blocked', reason: 'sessionUnavailable' }),
						newOperationId: () => crypto.randomUUID(),
						execute: async () => ({ kind: 'unavailable', reason: 'sessionUnavailable' }),
						copy: async () => {}
					},
					accountAccess: createAccountDeleteGrantMachine(
						vi.fn(async () => {}),
						() => observe().accountAccess
					),
					backup: createWorkspaceBackupMachine({
						db: formDb,
						observe: () => observe().backup,
						environment: 'unit',
						handoff: { dispatch: async () => 'dispatched' }
					}),
					restore: createWorkspaceRestoreController(vi.fn(async () => {})),
					reload: vi.fn(),
					profile: createProfileFormOptions({
						binding,
						observe: () => observe().profile,
						saveName: saveProfileName,
						saveAvatar: vi.fn(async () => {})
					}),
					workspace: createWorkspaceRenameFormOptions({
						binding,
						observe: () => observe().workspace,
						issueRename: () => ({ write: async () => {} }),
						persistLocal: vi.fn(async () => {})
					}),
					binding,
					accountOrderStorage,
					classification: {
						renameAccount: createAccountRenameFormOptions({
							binding,
							db: formDb,
							isCurrent: () => true,
							observe: () => observe().classification
						}),
						catalog: createAccountCatalogFormOptions({
							binding,
							observe: () => observe().classification,
							db: formDb,
							isCurrent: () => true
						}),
						categories: createCategoryManagementFormOptions({
							binding,
							observe: () => observe().classification,
							create: createCategoryWrite,
							manage: archiveCategoryWrite
						}),
						tags: createTagManagementFormOptions({
							binding,
							observe: () => observe().classification,
							create: createTagWrite,
							persistence: createTagManagementPersistence(formDb, () => true)
						})
					},
					observe,
					create: createWrite,
					archive: archiveWrite,
					navigation: createWorkspaceNavigationMachine({ one: async () => null }, navigate),
					db: formDb,
					initialization: {
						db: initialization ?? {
							...transactionDb.db,
							beginSerializableTransaction: () => {
								throw new Error('Unconfigured initialization must not bootstrap')
							},
							getConfig: () => ({ serverUrl: '' })
						},
						userId
					}
				})
			}
		}
	})
	const nativeClose = vi.fn(async () => {
		order.push('sdk')
	})
	const changeIdentity = vi.fn(
		async (_change: SessionRuntimeIdentityChange): Promise<'completed' | 'bindingChanged'> =>
			'completed'
	)
	const resource: SessionRuntimeResource<FinanceWorkerCapabilities> = {
		observe: (publish) => {
			observed = publish
			publish(ready({}))
			return () => {
				order.push('observer')
			}
		},
		close: nativeClose,
		changeIdentity
	}
	const open = vi.fn(async () => resource)
	const binding = {},
		brokerIdentity = { scope: 'host', requestId: 'close-receipt' }
	const runtime = createActor(createSessionRuntimeMachine<FinanceWorkerCapabilities>(), {
		input: { binding, capability: { open } }
	})
	const closeAccountStore = vi.fn(async () => {
		order.push('store')
	})
	const closeBroker = vi.fn(async () => {
		order.push('broker')
		return brokerIdentity
	})
	let owner: ActorFromLogic<ReturnType<typeof createFinanceWorkerMachine>> | undefined
	const machine = createFinanceWorkerMachine({
		observeForms: () => selectFinanceFormObservations(owner?.getSnapshot())
	})
	const actor = createActor(machine, {
		input: {
			session: createSessionRuntimeConnection(runtime, binding),
			accountOrderStorage: { read: accountOrderRead, write: accountOrderWrite },
			closeAccountStore,
			closeBroker,
			brokerIdentity,
			navigate,
			...(navigateProvider ? { navigateProvider } : {}),
			...(clearAppSession ? { clearAppSession } : {})
		}
	})
	owner = actor
	const start = async () => {
		actor.start()
		runtime.start()
		await waitFor(actor, (s) => !!s.context.ready)
	}
	const select = (workspaceId: string, revision: number) =>
		actor.send({ type: 'SELECT_CONTEXT', selection: { workspaceId, revision }, kind: 'expense' })
	return {
		actor,
		runtime,
		resource,
		changeIdentity,
		open,
		nativeClose,
		closeAccountStore,
		closeBroker,
		order,
		directory,
		workspaceSettings,
		queries,
		memberships,
		grants,
		ledgers,
		details,
		accountOrderRead,
		accountOrderWrite,
		archiveWrite,
		createCategoryWrite,
		createTagWrite,
		archiveCategoryWrite,
		navigate,
		recoveryRead,
		saveProfileName,
		createWrite,
		transactionDb,
		formDatabase: formDb,
		enter: (command: WorkerFormCommand, scope = selectFinanceWorkerView(actor.getSnapshot())) =>
			actor.send({
				type: 'TRANSACTION_ENTRY',
				command,
				selection: scope.selection,
				sessionRevision: scope.sessionRevision
			}),
		selectKind: (kind: 'income' | 'expense', revision: number) =>
			actor.send({
				type: 'SELECT_CONTEXT',
				kind,
				selection: { ...selectFinanceWorkerView(actor.getSnapshot()).selection, revision }
			}),
		create: (command: WorkerFormCommand, scope = selectFinanceWorkerView(actor.getSnapshot())) =>
			actor.send({
				type: 'ACCOUNT_CREATION',
				command,
				selection: scope.selection,
				sessionRevision: scope.sessionRevision
			}),
		financialGroup: () => {
			if (!capturedForms) throw new Error('Missing fixture form producer')
			return createFinanceFormGroups(capturedForms).financial
		},
		start,
		select,
		ready,
		publishSession: (value: SessionRuntimeObservation<FinanceWorkerCapabilities>) =>
			observed(value),
		view: () => selectFinanceWorkerView(actor.getSnapshot()),
		stop: () => {
			actor.stop()
			runtime.stop()
		}
	}
}
export function last<T>(rows: T[]): T {
	const value = rows.at(-1)
	if (!value) throw new Error('Missing test observation')
	return value
}

export function restoreFixture(
	f: ReturnType<typeof fixture>,
	parse = vi.fn(async (_phrase: string) => 'synthetic-secret'),
	navigate = vi.fn(async (_destination: string) => {}),
	request: RecoveryRequest = {
		kind: 'restore',
		phrase: 'private input',
		origin: '/from',
		destination: '/to'
	}
) {
	if (!f.actor.getSnapshot().context.href) f.actor.send({ type: 'OBSERVE_LOCATION', href: '/from' })
	const select =
		request.kind === 'restore' ? selectFinanceRestorationAdmission : selectFinanceNavigationRetry
	const admitted = select(f.actor.getSnapshot(), f.view().sessionRevision)
	if (!admitted) throw new Error('Restoration not admitted')
	const { session, scope } = admitted
	const actor = createActor(sessionRecoveryMachine, {
		input: {
			attempt: scope.attempt,
			request,
			session,
			navigate,
			readHref: () => f.actor.getSnapshot().context.href ?? '/from',
			reportTo: f.actor,
			restorationBinding: {
				binding: scope.binding,
				invalidate: () => {},
				capability: {
					runtime: session,
					parsePhrase: parse,
					isCurrentBinding: (binding) =>
						binding === session.binding && session.view.get().stage === 'active',
					readIdentity: async () => {
						const observation = session.view.get().observation
						return observation?.status === 'ready'
							? { kind: 'ready', identityId: observation.identityId }
							: { kind: 'unavailable' }
					}
				}
			}
		}
	})
	actor.subscribe({
		complete: () => {
			const result = actor.getSnapshot().output
			if (result)
				f.actor.send({ type: 'RESTORATION_FINISHED', scope, result, view: session.view.get() })
			else f.actor.send({ type: 'RESTORATION_FAILED', ...scope })
		}
	})
	f.actor.send({
		type: 'REGISTER_RESTORATION',
		scope,
		owner: actor,
		operation: request.kind,
		sessionRevision: f.view().sessionRevision
	})
	actor.start()
	return { actor, scope, parse, navigate }
}
