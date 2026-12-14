import { m } from '../../paraglide/messages.js'
import { createSharingLabels } from 'delightful-local-first/workspace/sharing/messages'
import { canManageSharing } from '../../domain/organization-permissions.js'
import {
	createSharingMachine,
	selectSharingView
} from 'delightful-local-first/workspace/sharing/workflow'
import type { SharingLink } from 'delightful-local-first/workspace/sharing/contracts'
import type { AccountSharingBundle } from '../../validation/accounts.js'
import {
	type WorkerSharingMessage,
	type WorkerSharingLabels,
	type WorkerSharingCommand,
	type WorkerSharingView
} from '../../contracts/worker-sharing.js'
import { workerWorkspaceSeed } from '../workspaces/workspace-fake-data.js'
import {
	createWorkspaceCreationMachine,
	selectWorkspaceCreationReport
} from '../workspaces/workspace-creation.js'
import { type workerWorkspaceCreationCommand } from '../../contracts/worker-forms.js'
import type { z } from 'zod'
import type { ProfileObservation } from '../../contracts/profile-contract.js'
import { workerProfileFormView, type WorkerProfileForms } from '../../contracts/worker-forms.js'
import type { NavigationReport } from '../../contracts/workspace-orchestration-contract.js'
import {
	setup,
	types,
	matchesState,
	type SnapshotFrom,
	type InputFrom,
	type OutputFrom
} from 'xstate'
import { workspaceInitialization } from '../workspaces/workspace-initialization.js'
import { createWorkspaceStartupOwner } from 'delightful-local-first/workspace/startup'
import type { WorkspaceInitializationReport } from 'delightful-local-first/workspace/startup-contracts'
import {
	createScopedFormMachine,
	selectScopedFormView,
	selectScopedFormObservation
} from '../forms/scoped-form.js'
import {
	type WorkerFormCommand,
	type FinanceFormsObservation
} from '../../contracts/worker-forms.js'
import type { FinanceIdentityDependencies } from './worker-form-dependencies.js'

type InitializationResult = OutputFrom<typeof workspaceInitialization>
const workspaceStartup = createWorkspaceStartupOwner<
	InputFrom<typeof workspaceInitialization>,
	InitializationResult,
	SnapshotFrom<typeof workspaceInitialization>
>({
	initialize: workspaceInitialization,
	provenance: (result) =>
		result.outcome === 'ready'
			? { identityId: result.identityId, initialWorkspaceId: result.workspaceId }
			: undefined
})

type Input = {
	observation: Pick<
		FinanceFormsObservation,
		'profile' | 'navigation' | 'creation' | 'accountAccess'
	>
	selectionRevision: number
	offline: boolean
}
type Context = Input & {
	sharing: Omit<WorkerSharingView, 'labels'> | undefined
	sharingGeneration: number
	workspaceCreation: ReturnType<typeof selectWorkspaceCreationReport> | undefined
	profileName: WorkerProfileForms['name'] | undefined
	profileNameObservation: ProfileObservation | undefined
	profileAvatar: WorkerProfileForms['avatar'] | undefined
	profileAvatarObservation: ProfileObservation | undefined
	navigation: NavigationReport | undefined
	seedClosed: boolean
	initialization: InitializationResult | undefined
}
export function createFinanceIdentityControlsMachine(dependencies: FinanceIdentityDependencies) {
	const sharing = createSharingMachine<AccountSharingBundle, WorkerSharingMessage>({
		capability: dependencies.sharing,
		messages: {
			loading: { text: m['status.loading'](), variant: 'loading' },
			offline: { text: m['database.offline'](), variant: 'info' },
			sessionUnavailable: { text: m['login.atproto_sign_in'](), variant: 'info', action: 'signIn' },
			unavailable: {
				text: m['status.unavailable_subject']({ subject: m['nouns.account']({ count: 1 }) }),
				variant: 'error'
			},
			unknown: { text: m['forms.unknown'](), variant: 'info' },
			saved: { text: m['status.saved'](), variant: 'success' },
			copied: { text: m['status.done'](), variant: 'success' },
			failed: { text: m['errors.unexpected_title'](), variant: 'error' }
		}
	})
	function sharingScope(observation: Input['observation'], generation: number) {
		const p = observation.profile
		return p.sessionReady && p.binding === dependencies.binding && p.identityId
			? {
					binding: dependencies.binding,
					identityId: p.identityId,
					generation,
					authenticated: dependencies.sharingSignedIn
				}
			: null
	}
	function changedSharingScope(context: Context, event: Input) {
		const before = context.observation.creation,
			after = event.observation.creation
		return (
			context.selectionRevision !== event.selectionRevision ||
			before.organizationId !== after.organizationId ||
			before.membership?.id !== after.membership?.id ||
			before.membership?.role !== after.membership?.role ||
			before.membership?.accountAccessMode !== after.membership?.accountAccessMode ||
			context.observation.profile.sessionReady !== event.observation.profile.sessionReady ||
			context.observation.profile.identityId !== event.observation.profile.identityId
		)
	}
	const workspaceCreation = createWorkspaceCreationMachine(dependencies.db)
	const profileName = createScopedFormMachine(dependencies.profile.name)
	const profileAvatar = createScopedFormMachine(dependencies.profile.avatar)
	function creationBinding(observation: Input['observation']) {
		const profile = observation.profile
		return profile.sessionReady &&
			profile.binding === dependencies.binding &&
			profile.identityId &&
			profile.profile?.id &&
			profile.profile.userId === profile.identityId
			? { key: dependencies.creationKey, userId: profile.identityId, profileId: profile.profile.id }
			: undefined
	}
	return setup({
		schemas: {
			input: types<Input>(),
			context: types<Context>(),
			meta: types<{
				sharingLabels?: (name: string | undefined) => WorkerSharingLabels
				profileLabels?: WorkerProfileForms['labels']
			}>(),
			output: types<{ outcome: 'closed' }>(),
			internalEvents: {
				SHARING_CLOSED: types(),
				WORKSPACE_CREATION_CLOSED: types(),
				PROFILE_NAME_CLOSED: types(),
				PROFILE_AVATAR_CLOSED: types(),
				NAVIGATION_CLOSED: types(),
				SEED_CLOSED: types(),
				INITIALIZATION_CLOSED: types()
			},
			events: {
				WORKSPACE_INITIALIZATION_RESULT:
					types<Omit<WorkspaceInitializationReport<InitializationResult>, 'type'>>(),
				OBSERVE: types<Input>(),
				BANK_NETWORK: types<{ offline: boolean }>(),
				SHARING: types<{ command: WorkerSharingCommand }>(),
				REVIEW_INVITATION: types<{ link: SharingLink }>(),
				NAVIGATION_STATUS: types<{ report: NavigationReport }>(),
				SELECT_WORKSPACE: types<{ workspaceId: string }>(),
				NAVIGATE: types<{ destination: string; replace: boolean }>(),
				RETRY_NAVIGATION: types(),
				WORKSPACE_CREATION: types<{ command: z.output<typeof workerWorkspaceCreationCommand> }>(),
				PROFILE: types<{ form: 'name' | 'avatar'; command: WorkerFormCommand }>(),
				SHUTDOWN: types()
			},
			children: {
				sharing: types<import('xstate').ActorRefFrom<typeof sharing>>(),
				workspaceCreation: types<import('xstate').ActorRefFrom<typeof workspaceCreation>>(),
				profileName: types<import('xstate').ActorRefFrom<typeof profileName>>(),
				profileAvatar: types<import('xstate').ActorRefFrom<typeof profileAvatar>>(),
				navigation: types<import('xstate').ActorRefFrom<typeof dependencies.navigation>>(),
				seed: types<import('xstate').ActorRefFrom<typeof workerWorkspaceSeed>>(),
				initialization: types<import('xstate').ActorRefFrom<typeof workspaceStartup>>()
			}
		},
		actors: {
			sharing,
			workspaceCreation,
			profileName,
			profileAvatar,
			navigation: dependencies.navigation,
			seed: workerWorkspaceSeed,
			workspaceStartup
		}
	}).createMachine({
		id: 'finance-identity-controls',
		meta: {
			profileLabels: {
				name: {
					profile: m['nouns.profile']({ count: 1 }),
					description: m['profile.name_description'](),
					displayName: m['labels.display_name'](),
					save: m['actions.save']()
				},
				avatar: {
					formats: m['images.formats'](),
					maxSize: m['images.max_file_size'](),
					resize: m['images.avatar_resize'](),
					avatar: m['nouns.avatar']({ count: 1 }),
					select: m['actions.select_subject']({ subject: m['nouns.image']({ count: 1 }) }),
					details: m['labels.subject_details']({ subject: m['nouns.avatar']({ count: 1 }) }),
					close: m['actions.close'](),
					remove: m['actions.remove_subject']({ subject: m['nouns.avatar']({ count: 1 }) }),
					clear: m['actions.clear_selected_subject']({ subject: m['nouns.image']({ count: 1 }) }),
					edit: m['actions.edit_subject']({ subject: m['nouns.avatar']({ count: 1 }) }),
					invalid: m['forms.validation_error'](),
					save: m['actions.save_subject']({ subject: m['nouns.avatar']({ count: 1 }) }),
					cropTitle: m['images.crop_avatar_title']()
				}
			},
			sharingLabels: (name) => {
				const heading = name ?? m['nouns.account']({ count: 1 })
				return {
					heading,
					...createSharingLabels('en', {
						resource: heading,
						status: m['labels.status_subject']({ subject: m['nouns.permission']({ count: 1 }) }),
						workspace: m['nouns.workspace']({ count: 1 }),
						settings: m['labels.subject_settings']({ subject: m['nouns.account']({ count: 1 }) })
					}),
					removeAccess: m['actions.remove_subject']({
						subject: m['nouns.permission']({ count: 1 })
					}),
					signIn: m['login.atproto_sign_in']()
				}
			}
		},
		initial: 'active',
		context: ({ input }) => ({
			...input,
			sharing: undefined,
			sharingGeneration: 0,
			workspaceCreation: undefined,
			profileName: undefined,
			profileNameObservation: undefined,
			profileAvatar: undefined,
			profileAvatarObservation: undefined,
			navigation: undefined,
			seedClosed: false,
			initialization: undefined
		}),
		output: () => ({ outcome: 'closed' }),
		on: { REVIEW_INVITATION: ({ event }, enq) => enq(() => event.link.secret.release()) },
		invoke: [
			{
				id: 'sharing',
				src: 'sharing',
				input: ({ context }) => ({
					scope: sharingScope(context.observation, context.sharingGeneration),
					online: !context.offline
				}),
				onSnapshot: ({ context, event, value }, enq) => {
					const view = selectSharingView<AccountSharingBundle, WorkerSharingMessage>(event.snapshot)
					if (
						matchesState('active', value) &&
						view.accepted &&
						view.accepted.operationId !== context.sharing?.accepted?.operationId
					)
						enq.sendTo('navigation', {
							type: 'NAVIGATE',
							destination: `/?workspace=${encodeURIComponent(view.accepted.workspaceId)}`,
							replace: false
						})
					return {
						context: {
							sharing: {
								...view,
								review: view.review
									? {
											...view.review,
											allowSettings: view.review.role === 'collaboratorWithSettings'
										}
									: null
							}
						}
					}
				},
				onDone: ({ value }, enq) => {
					if (!matchesState('closing', value)) return { target: '.failed' }
					enq.raise({ type: 'SHARING_CLOSED' })
				},
				onError: { target: '.failed' }
			},
			{
				id: 'workspaceCreation',
				src: 'workspaceCreation',
				input: ({ context }) => ({ binding: creationBinding(context.observation) }),
				onSnapshot: ({ event }) => ({
					context: { workspaceCreation: selectWorkspaceCreationReport(event.snapshot) }
				}),
				onDone: ({ value }, enq) => {
					if (!matchesState('closing', value)) return { target: '.failed' }
					enq.raise({ type: 'WORKSPACE_CREATION_CLOSED' })
				},
				onError: { target: '.failed' }
			},
			{
				id: 'profileName',
				src: 'profileName',
				input: ({ context }) => context.observation.profile,
				onSnapshot: ({ context, event }) => {
					if (selectScopedFormObservation(event.snapshot) !== context.observation.profile) return
					const view = workerProfileFormView.safeParse(
						selectScopedFormView(event.snapshot, dependencies.profile.name)
					)
					return view.success
						? {
								context: {
									profileName: view.data,
									profileNameObservation: context.observation.profile
								}
							}
						: { target: '.failed' }
				},
				onDone: ({ value }, enq) => {
					if (!matchesState('closing', value)) return { target: '.failed' }
					enq.raise({ type: 'PROFILE_NAME_CLOSED' })
				},
				onError: { target: '.failed' }
			},
			{
				id: 'profileAvatar',
				src: 'profileAvatar',
				input: ({ context }) => context.observation.profile,
				onSnapshot: ({ context, event }) => {
					if (selectScopedFormObservation(event.snapshot) !== context.observation.profile) return
					const view = workerProfileFormView.safeParse(
						selectScopedFormView(event.snapshot, dependencies.profile.avatar)
					)
					return view.success
						? {
								context: {
									profileAvatar: view.data,
									profileAvatarObservation: context.observation.profile
								}
							}
						: { target: '.failed' }
				},
				onDone: ({ value }, enq) => {
					if (!matchesState('closing', value)) return { target: '.failed' }
					enq.raise({ type: 'PROFILE_AVATAR_CLOSED' })
				},
				onError: { target: '.failed' }
			},
			{
				id: 'navigation',
				src: 'navigation',
				input: ({ context, self }) => ({ facts: context.observation.navigation, recipient: self }),
				onDone: ({ value }, enq) => {
					if (!matchesState('closing', value)) return { target: '.failed' }
					enq.raise({ type: 'NAVIGATION_CLOSED' })
				},
				onError: { target: '.failed' }
			},
			{
				id: 'seed',
				src: 'seed',
				input: () => ({ db: dependencies.db, userId: dependencies.initialization.userId }),
				onDone: ({ event, value }, enq) => {
					if (event.output.outcome !== 'closed') return { target: '.failed' }
					if (matchesState('closing', value)) enq.raise({ type: 'SEED_CLOSED' })
					return { context: { seedClosed: true } }
				},
				onError: { target: '.failed' }
			},
			{
				id: 'initialization',
				src: 'workspaceStartup',
				input: ({ self }) => ({
					binding: dependencies.binding,
					initialization: dependencies.initialization,
					recipient: self
				}),
				onDone: ({ value, event }, enq) => {
					if (!matchesState('closing', value) || event.output.outcome !== 'closed')
						return { target: '.failed' }
					enq.raise({ type: 'INITIALIZATION_CLOSED' })
					return { context: { initialization: event.output.initialization } }
				},
				onError: { target: '.failed' }
			}
		],
		states: {
			active: {
				on: {
					REVIEW_INVITATION: ({ event }, enq) =>
						enq.sendTo('sharing', { type: 'REVIEW', link: event.link }),
					BANK_NETWORK: ({ context, event }, enq) => {
						enq.sendTo('sharing', {
							type: 'OBSERVE',
							scope: sharingScope(context.observation, context.sharingGeneration),
							online: !event.offline
						})
						return { context: { offline: event.offline } }
					},
					SHARING: ({ context, event }, enq) => {
						const command = event.command,
							source = context.observation.creation
						if (command.type === 'OPEN') {
							const account = source.accounts.find(
								(row) =>
									row.id === command.accountId && row.organizationId === source.organizationId
							)
							if (
								!account ||
								!canManageSharing(source.membership) ||
								source.membership.userId !== context.observation.profile.identityId
							)
								return
							enq.sendTo('sharing', {
								type: 'OPEN',
								target: {
									workspaceId: account.organizationId,
									scopeId: account.id,
									name: account.name
								}
							})
							return
						}
						if (command.type === 'ISSUE') {
							enq.sendTo('sharing', {
								type: 'ISSUE',
								role: command.allowSettings ? 'collaboratorWithSettings' : 'collaborator'
							})
							return
						}
						if (command.type === 'LEAVE' && command.workspaceId !== source.organizationId) return
						enq.sendTo('sharing', command)
					},
					NAVIGATION_STATUS: ({ context, event }) =>
						event.report.generation === context.observation.navigation.generation
							? { context: { navigation: event.report } }
							: undefined,
					SELECT_WORKSPACE: ({ event }, enq) =>
						enq.sendTo('navigation', { type: 'SELECT', workspaceId: event.workspaceId }),
					NAVIGATE: ({ event }, enq) => enq.sendTo('navigation', event),
					RETRY_NAVIGATION: (_, enq) => enq.sendTo('navigation', { type: 'RETRY' }),
					WORKSPACE_CREATION: ({ event }, enq) => enq.sendTo('workspaceCreation', event.command),
					PROFILE: ({ event }, enq) =>
						enq.sendTo(event.form === 'name' ? 'profileName' : 'profileAvatar', event.command),
					WORKSPACE_INITIALIZATION_RESULT: ({ event }, enq) => {
						if (event.binding !== dependencies.binding) return
						if (event.provenance)
							enq.sendTo('seed', {
								type: 'INITIALIZED',
								workspaceId: event.provenance.initialWorkspaceId
							})
						return { context: { initialization: event.initialization } }
					},
					OBSERVE: ({ context, event }, enq) => {
						const sharingGeneration =
							context.sharingGeneration + (changedSharingScope(context, event) ? 1 : 0)
						enq.sendTo('sharing', {
							type: 'OBSERVE',
							scope: sharingScope(event.observation, sharingGeneration),
							online: !event.offline
						})
						enq.sendTo('workspaceCreation', {
							type: 'OBSERVED',
							binding: creationBinding(event.observation)
						})
						enq.sendTo('profileName', { type: 'OBSERVE', observation: event.observation.profile })
						enq.sendTo('profileAvatar', { type: 'OBSERVE', observation: event.observation.profile })
						enq.sendTo('navigation', { type: 'OBSERVED', facts: event.observation.navigation })
						return {
							context: {
								observation: event.observation,
								sharingGeneration,
								offline: event.offline,
								selectionRevision: event.selectionRevision
							}
						}
					},
					SHUTDOWN: ({ self }, enq) => {
						const seed = self.getSnapshot().children.seed
						if (seed?.getSnapshot().status === 'active') enq.sendTo(seed, { type: 'SHUTDOWN' })
						enq.sendTo('sharing', { type: 'SHUTDOWN' })
						enq.sendTo('initialization', { type: 'SHUTDOWN' })
						enq.sendTo('workspaceCreation', { type: 'SHUTDOWN' })
						enq.sendTo('profileName', { type: 'SHUTDOWN' })
						enq.sendTo('profileAvatar', { type: 'SHUTDOWN' })
						enq.sendTo('navigation', { type: 'SHUTDOWN' })
						return { target: 'closing' }
					}
				}
			},
			closing: {
				type: 'parallel',
				on: { SHUTDOWN: {}, NAVIGATION_STATUS: {} },
				onDone: { target: 'closed' },
				states: {
					sharing: {
						initial: 'waiting',
						states: {
							waiting: { on: { SHARING_CLOSED: { target: 'closed' } } },
							closed: { type: 'final' }
						}
					},
					profileName: {
						initial: 'waiting',
						states: {
							waiting: { on: { PROFILE_NAME_CLOSED: { target: 'closed' } } },
							closed: { type: 'final' }
						}
					},
					profileAvatar: {
						initial: 'waiting',
						states: {
							waiting: { on: { PROFILE_AVATAR_CLOSED: { target: 'closed' } } },
							closed: { type: 'final' }
						}
					},
					workspaceCreation: {
						initial: 'waiting',
						states: {
							waiting: { on: { WORKSPACE_CREATION_CLOSED: { target: 'closed' } } },
							closed: { type: 'final' }
						}
					},
					navigation: {
						initial: 'waiting',
						states: {
							waiting: { on: { NAVIGATION_CLOSED: { target: 'closed' } } },
							closed: { type: 'final' }
						}
					},
					seed: {
						initial: 'assessing',
						states: {
							assessing: {
								type: 'choice',
								choice: ({ context }) => ({ target: context.seedClosed ? 'closed' : 'waiting' })
							},
							waiting: { on: { SEED_CLOSED: { target: 'closed' } } },
							closed: { type: 'final' }
						}
					},
					initialization: {
						initial: 'waiting',
						states: {
							waiting: { on: { INITIALIZATION_CLOSED: { target: 'closed' } } },
							closed: { type: 'final' }
						}
					}
				}
			},
			failed: { on: { SHUTDOWN: {} } },
			closed: { type: 'final' }
		}
	})
}
/** Public identity facts; lifecycle remains owned by the identity statechart. */
export function selectFinanceIdentityControls(
	snapshot: SnapshotFrom<ReturnType<typeof createFinanceIdentityControlsMachine>>
) {
	const c = snapshot.context
	const labels = Object.values(snapshot.getMeta())
		.find((meta) => meta?.sharingLabels)
		?.sharingLabels?.(c.sharing?.target?.name)
	const canOpenSharing =
		canManageSharing(c.observation.creation.membership) &&
		c.observation.creation.membership.userId === c.observation.profile.identityId
	const target = c.sharing?.target,
		access = c.observation.accountAccess
	const collaborators =
		canOpenSharing && target && !access.loading && !access.failed
			? access.grants.flatMap((grant) => {
					const member = access.members.find(
						(row) =>
							row.userId === grant.userId &&
							row.id === grant.membershipId &&
							row.organizationId === target.workspaceId &&
							row.accountAccessMode === 'selected' &&
							row.role !== 'owner'
					)
					return grant.accountId === target.scopeId &&
						grant.organizationId === target.workspaceId &&
						member
						? [{ userId: member.userId, name: member.displayName ?? null }]
						: []
				})
			: []
	return {
		status:
			snapshot.status === 'done' && snapshot.matches('closed')
				? 'closed'
				: snapshot.status !== 'active' || snapshot.matches('failed')
					? 'failed'
					: snapshot.matches('closing')
						? 'closing'
						: 'active',
		sharing:
			c.sharing && labels && (!c.sharing.open || c.sharing.scopeGeneration === c.sharingGeneration)
				? { ...c.sharing, labels }
				: undefined,
		sharingObservation: c.observation,
		selectionRevision: c.selectionRevision,
		canOpenSharing,
		collaborators,
		canLeaveWorkspace: Boolean(
			c.observation.creation.membership &&
			c.observation.creation.membership.userId === c.observation.profile.identityId
		),
		workspaceCreation: c.workspaceCreation,
		profileLabels: Object.values(snapshot.getMeta()).find((meta) => meta?.profileLabels)
			?.profileLabels,
		profileName: c.profileName,
		profileNameObservation: c.profileNameObservation,
		profileAvatar: c.profileAvatar,
		profileAvatarObservation: c.profileAvatarObservation,
		navigation: c.navigation,
		initialization: c.initialization
	}
}
