import type { InvitationReadiness } from './workspace-invitation.js'

export type InvitationSecret = Readonly<{
	release(): void
	toJSON(): { type: 'invitation-secret' }
}>
export type SharingLink = Readonly<{ invitationId: string; secret: InvitationSecret }>
export type SharingScope = Readonly<{
	binding: object
	identityId: string
	generation: number
	authenticated: boolean
}>
export type SharingTarget = Readonly<{ workspaceId: string; scopeId: string; name: string }>
export type SharingIntent<Role> =
	| Readonly<{ kind: 'issue'; target: SharingTarget; role: Role }>
	| Readonly<{ kind: 'accept'; invitationId: string }>
	| Readonly<{ kind: 'remove'; target: SharingTarget; subjectId: string }>
	| Readonly<{ kind: 'leave'; workspaceId: string }>
export type SharingCommand<Role> =
	| Exclude<SharingIntent<Role>, { kind: 'accept' }>
	| Readonly<{ kind: 'review'; link: SharingLink }>
	| Readonly<{ kind: 'accept'; link: SharingLink; target: SharingTarget }>
	| Readonly<{ kind: 'status'; original: SharingIntent<Role> }>
export type SharingRequest<Role> = Readonly<{
	operationId: string
	scope: SharingScope
	command: SharingCommand<Role>
}>
export type SharingReview<Role> = Readonly<{
	target: SharingTarget
	role: Role
	expiresAt: number | null
}>
export type SharingReply<Role> =
	| Readonly<{ kind: 'reviewed'; review: SharingReview<Role> }>
	| Readonly<{ kind: 'issued'; link: SharingLink; expiresAt: number }>
	| Readonly<{ kind: 'accepted'; workspaceId: string; membershipId: string }>
	| Readonly<{ kind: 'applied' }>
	| Readonly<{ kind: 'unknown' }>
	| Readonly<{
			kind: 'unavailable'
			reason: 'sessionUnavailable' | 'authorityUnavailable' | 'denied' | 'invitationUnavailable'
	  }>
export type SharingCapability<Role> = Readonly<{
	assess: (scope: SharingScope) => InvitationReadiness
	newOperationId: () => string | PromiseLike<string>
	/** One selected HTTP exchange, with a validated and correlated bounded reply. */
	execute: (request: SharingRequest<Role>) => PromiseLike<SharingReply<Role>>
	/** One Window-only clipboard effect; the worker owns the request lifetime. */
	copy: (link: SharingLink) => PromiseLike<void | 'manual'>
}>
export type SharingMessages<Message> = Readonly<{
	loading: Message
	offline: Message
	sessionUnavailable: Message
	unavailable: Message
	unknown: Message
	saved: Message
	copied: Message
	failed: Message
}>
export type SharingView<Role, Message> = Readonly<{
	open: boolean
	scopeGeneration: number | null
	online: boolean
	canReview: boolean
	canOpen: boolean
	busy: boolean
	target: SharingTarget | null
	review: SharingReview<Role> | null
	issued: { invitationId: string; expiresAt: number } | null
	accepted: { operationId: string; workspaceId: string; membershipId: string } | null
	canIssue: boolean
	canAccept: boolean
	canCopy: boolean
	canCheckStatus: boolean
	message: Message | null
}>
export type SharingCommandEvent<Role> =
	| { type: 'OPEN'; target: SharingTarget }
	| { type: 'REVIEW'; link: SharingLink }
	| { type: 'ISSUE'; role: Role }
	| { type: 'ACCEPT' }
	| { type: 'REMOVE'; subjectId: string }
	| { type: 'LEAVE'; workspaceId: string }
	| { type: 'CHECK_STATUS' }
	| { type: 'COPY' }
	| { type: 'CLOSE' }
