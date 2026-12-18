import { afterEach, describe, expect, it, vi } from 'vitest'
import { createActor, toPromise, waitFor } from 'xstate'
import { createSharingMachine, selectSharingView } from './sharing.js'
import { captureInvitationSecret, readInvitationSecret } from './invitation-secret.js'
import type {
	SharingCapability,
	SharingMessages,
	SharingReply,
	SharingScope
} from '../../contracts/workspace-sharing.js'

type Role = 'writer' | 'writerWithSettings'
const messages: SharingMessages<string> = {
	loading: 'test-loading',
	offline: 'test-offline',
	sessionUnavailable: 'test-session',
	unavailable: 'test-unavailable',
	unknown: 'test-unknown',
	saved: 'test-saved',
	copied: 'test-copied',
	failed: 'test-failed'
}
const target = { workspaceId: 'workspace', scopeId: 'account', name: 'Test account' }
const review: SharingReply<Role> = {
	kind: 'reviewed',
	review: { target, role: 'writer', expiresAt: 100 }
}
const accepted: SharingReply<Role> = {
	kind: 'accepted',
	workspaceId: 'workspace',
	membershipId: 'member'
}
const active = new Set<{ stop: () => void }>()
afterEach(() => {
	for (const actor of active) actor.stop()
	active.clear()
})
function link() {
	return { invitationId: 'invitation', secret: captureInvitationSecret('a'.repeat(43)) }
}
function fixture(online = true) {
	const scope: SharingScope = {
		binding: {},
		identityId: 'identity',
		generation: 1,
		authenticated: true
	}
	let number = 0
	const capability = {
		assess: vi.fn<SharingCapability<Role>['assess']>(() => ({ kind: 'ready' })),
		newOperationId: vi.fn<SharingCapability<Role>['newOperationId']>(() => `operation-${++number}`),
		execute: vi.fn<SharingCapability<Role>['execute']>(async () => ({ kind: 'applied' })),
		copy: vi.fn<SharingCapability<Role>['copy']>(async () => {})
	}
	const actor = createActor(createSharingMachine<Role, string>({ capability, messages }), {
		input: { scope, online }
	})
	active.add(actor)
	actor.start()
	return {
		actor,
		scope,
		capability,
		view: () => selectSharingView(actor.getSnapshot(), messages),
		settled: () =>
			waitFor(
				actor,
				(s) =>
					!s.matches('admitting') &&
					!s.matches('generating') &&
					!s.matches('operating') &&
					!s.matches('copying')
			)
	}
}
async function issued(f: ReturnType<typeof fixture>) {
	const child = await waitFor(f.actor, (s) => s.matches('operating'))
	if (!child.children.operation) throw new Error('Missing authority child')
	await waitFor(child.children.operation, (s) => s.matches({ redeeming: 'active' }))
}

describe('identity-owned sharing interaction', () => {
	it.each([
		{ reason: 'sessionUnavailable', message: messages.sessionUnavailable },
		{ reason: 'invitationUnavailable', message: messages.unavailable },
		{ reason: 'authorityUnavailable', message: messages.failed },
		{ reason: 'denied', message: messages.failed }
	] satisfies {
		reason: Extract<SharingReply<Role>, { kind: 'unavailable' }>['reason']
		message: string
	}[])(
		'selects the approved message for $reason without replaying the command',
		async ({ reason, message }) => {
			const f = fixture()
			f.capability.execute.mockResolvedValue({ kind: 'unavailable', reason })
			f.actor.send({ type: 'OPEN', target })
			f.actor.send({ type: 'ISSUE', role: 'writer' })
			await f.settled()
			expect(f.view().message).toBe(message)
			expect(f.capability.execute).toHaveBeenCalledOnce()
		}
	)
	it('keeps pending feedback ahead of offline feedback until the issued command settles', async () => {
		const f = fixture(),
			pending = Promise.withResolvers<SharingReply<Role>>()
		f.capability.execute.mockReturnValue(pending.promise)
		f.actor.send({ type: 'OPEN', target })
		f.actor.send({ type: 'ISSUE', role: 'writer' })
		await issued(f)
		f.actor.send({ type: 'OBSERVE', scope: f.scope, online: false })
		expect(f.view().message).toBe(messages.loading)
		pending.resolve({ kind: 'applied' })
		await f.settled()
		expect(f.view().message).toBe(messages.offline)
		f.actor.send({ type: 'OBSERVE', scope: f.scope, online: true })
		expect(f.view().message).toBe(messages.saved)
		expect(f.capability.execute).toHaveBeenCalledOnce()
	})
	it('retains uncertain intent when a status attempt is made offline, without issuing or queuing it', async () => {
		const f = fixture()
		f.capability.execute.mockResolvedValue({ kind: 'unknown' })
		f.actor.send({ type: 'OPEN', target })
		f.actor.send({ type: 'ISSUE', role: 'writer' })
		await f.settled()
		f.actor.send({ type: 'OBSERVE', scope: f.scope, online: false })
		f.actor.send({ type: 'CHECK_STATUS' })
		await f.settled()
		expect(f.view().message).toBe(messages.offline)
		expect(f.capability.execute).toHaveBeenCalledTimes(1)
		f.actor.send({ type: 'OBSERVE', scope: f.scope, online: true })
		expect(f.view().canCheckStatus).toBe(true)
		expect(f.view().message).toBe(messages.unknown)
		expect(f.capability.execute).toHaveBeenCalledTimes(1)
		f.actor.send({ type: 'CHECK_STATUS' })
		await f.settled()
		expect(f.capability.execute.mock.calls[1]?.[0].operationId).toBe('operation-1')
	})
	it('explains unavailable sign-in before offering any administration action', () => {
		const f = fixture()
		f.actor.send({ type: 'OBSERVE', scope: null, online: true })
		f.actor.send({ type: 'OPEN', target })
		expect(f.view()).toMatchObject({
			open: true,
			canIssue: false,
			message: messages.sessionUnavailable
		})
		expect(f.capability.execute).not.toHaveBeenCalled()
	})

	it('reviews without accepting, then accepts only the explicit command and clears the private code', async () => {
		const f = fixture(),
			incoming = link()
		f.capability.execute.mockResolvedValueOnce(review).mockResolvedValueOnce(accepted)
		f.actor.send({ type: 'REVIEW', link: incoming })
		await f.settled()
		expect(f.view()).toMatchObject({
			open: true,
			canAccept: true,
			review: review.review,
			accepted: null
		})
		expect(f.capability.execute).toHaveBeenCalledTimes(1)
		expect(readInvitationSecret(incoming.secret)).toBe('a'.repeat(43))
		expect(JSON.stringify(f.actor.getSnapshot().context)).not.toContain('a'.repeat(43))
		f.actor.send({ type: 'ACCEPT' })
		await f.settled()
		expect(
			f.capability.execute.mock.calls.map(([request]) => [
				request.operationId,
				request.command.kind
			])
		).toEqual([
			['operation-1', 'review'],
			['operation-2', 'accept']
		])
		expect(f.view()).toMatchObject({
			accepted: { operationId: 'operation-2', workspaceId: 'workspace', membershipId: 'member' },
			message: messages.saved,
			canAccept: false
		})
		expect(() => readInvitationSecret(incoming.secret)).toThrow()
	})
	it('checks uncertain acceptance with the original identity and no secret or write replay', async () => {
		const f = fixture(),
			incoming = link()
		f.capability.execute
			.mockResolvedValueOnce(review)
			.mockRejectedValueOnce(new Error('test-disconnect'))
			.mockResolvedValueOnce(accepted)
		f.actor.send({ type: 'REVIEW', link: incoming })
		await f.settled()
		f.actor.send({ type: 'ACCEPT' })
		await f.settled()
		expect(f.view()).toMatchObject({
			canCheckStatus: true,
			canAccept: false,
			message: messages.unknown
		})
		expect(() => readInvitationSecret(incoming.secret)).toThrow()
		f.actor.send({ type: 'ACCEPT' })
		expect(f.capability.execute).toHaveBeenCalledTimes(2)
		f.actor.send({ type: 'CHECK_STATUS' })
		await f.settled()
		expect(f.capability.execute.mock.calls[2]?.[0]).toEqual({
			operationId: 'operation-2',
			scope: f.scope,
			command: { kind: 'status', original: { kind: 'accept', invitationId: 'invitation' } }
		})
		expect(f.capability.newOperationId).toHaveBeenCalledTimes(2)
		expect(f.view().accepted?.workspaceId).toBe('workspace')
	})
	it('releases a late issued secret after close and lets shutdown retain priority', async () => {
		const f = fixture(),
			pending = Promise.withResolvers<SharingReply<Role>>(),
			created = link()
		f.capability.execute.mockReturnValue(pending.promise)
		f.actor.send({ type: 'OPEN', target })
		f.actor.send({ type: 'ISSUE', role: 'writer' })
		await issued(f)
		f.actor.send({ type: 'CLOSE' })
		f.actor.send({ type: 'SHUTDOWN' })
		f.actor.send({ type: 'CLOSE' })
		expect(f.view().open).toBe(false)
		expect(f.actor.getSnapshot().status).toBe('active')
		pending.resolve({ kind: 'issued', link: created, expiresAt: 100 })
		expect(await toPromise(f.actor)).toEqual({ outcome: 'closed' })
		expect(() => readInvitationSecret(created.secret)).toThrow()
		expect(f.actor.getSnapshot().context.resources).toEqual({
			link: undefined,
			selected: undefined,
			request: undefined
		})
	})
	it('hides stale subjects immediately across A to B to A while draining the original request', async () => {
		const f = fixture(),
			pending = Promise.withResolvers<SharingReply<Role>>(),
			incoming = link()
		f.capability.execute.mockReturnValue(pending.promise)
		f.actor.send({ type: 'REVIEW', link: incoming })
		await issued(f)
		f.actor.send({
			type: 'OBSERVE',
			scope: { ...f.scope, identityId: 'other', generation: 2 },
			online: true
		})
		expect(f.view()).toMatchObject({ open: false, target: null, review: null })
		f.actor.send({ type: 'OBSERVE', scope: f.scope, online: true })
		expect(f.view().open).toBe(false)
		pending.resolve(review)
		await f.settled()
		expect(f.view().open).toBe(false)
		expect(() => readInvitationSecret(incoming.secret)).toThrow()
	})
	it('does not queue offline administration when connectivity later returns', async () => {
		const f = fixture(false)
		f.actor.send({ type: 'OPEN', target })
		f.actor.send({ type: 'ISSUE', role: 'writer' })
		await f.settled()
		expect(f.view().message).toBe(messages.offline)
		f.actor.send({ type: 'OBSERVE', scope: f.scope, online: true })
		expect(f.capability.execute).not.toHaveBeenCalled()
		expect(f.capability.newOperationId).not.toHaveBeenCalled()
	})
	it('keeps the currently owned secret when the same review command is duplicated', async () => {
		const f = fixture(),
			pending = Promise.withResolvers<SharingReply<Role>>(),
			incoming = link(),
			duplicate = link()
		f.capability.execute.mockReturnValue(pending.promise)
		f.actor.send({ type: 'REVIEW', link: incoming })
		await issued(f)
		f.actor.send({ type: 'REVIEW', link: incoming })
		f.actor.send({ type: 'REVIEW', link: duplicate })
		expect(readInvitationSecret(incoming.secret)).toBe('a'.repeat(43))
		expect(() => readInvitationSecret(duplicate.secret)).toThrow()
		pending.resolve(review)
		await f.settled()
		f.actor.send({ type: 'CLOSE' })
		expect(() => readInvitationSecret(incoming.secret)).toThrow()
	})
	it('retains a selected clipboard effect through shutdown and releases its secret afterward', async () => {
		const f = fixture(),
			created = link(),
			copied = Promise.withResolvers<void>()
		f.capability.execute.mockResolvedValue({ kind: 'issued', link: created, expiresAt: 100 })
		f.capability.copy.mockReturnValue(copied.promise)
		f.actor.send({ type: 'OPEN', target })
		f.actor.send({ type: 'ISSUE', role: 'writerWithSettings' })
		await f.settled()
		expect(f.view()).toMatchObject({ issued: { expiresAt: 100 }, canCopy: true })
		expect(JSON.stringify(f.view())).not.toContain('a'.repeat(43))
		f.actor.send({ type: 'COPY' })
		f.actor.send({ type: 'SHUTDOWN' })
		expect(f.actor.getSnapshot().status).toBe('active')
		expect(readInvitationSecret(created.secret)).toBe('a'.repeat(43))
		copied.resolve()
		await toPromise(f.actor)
		expect(() => readInvitationSecret(created.secret)).toThrow()
	})
	it('keeps a manually copied link available without claiming clipboard success', async () => {
		const f = fixture(),
			created = link()
		f.capability.execute.mockResolvedValue({ kind: 'issued', link: created, expiresAt: 100 })
		f.capability.copy.mockResolvedValue('manual')
		f.actor.send({ type: 'OPEN', target })
		f.actor.send({ type: 'ISSUE', role: 'writer' })
		await f.settled()
		f.actor.send({ type: 'COPY' })
		await f.settled()
		expect(f.view()).toMatchObject({ canCopy: true, message: null })
		expect(readInvitationSecret(created.secret)).toBe('a'.repeat(43))
		f.actor.send({ type: 'CLOSE' })
		expect(() => readInvitationSecret(created.secret)).toThrow()
	})
	it('does not issue after dismissal during operation ID generation', async () => {
		const f = fixture(),
			pending = Promise.withResolvers<string>()
		f.capability.newOperationId.mockReturnValue(pending.promise)
		f.actor.send({ type: 'OPEN', target })
		f.actor.send({ type: 'ISSUE', role: 'writer' })
		f.actor.send({ type: 'CLOSE' })
		pending.resolve('late-operation')
		await Promise.resolve()
		await Promise.resolve()
		expect(f.capability.execute).not.toHaveBeenCalled()
		expect(f.view().open).toBe(false)
	})
	it('keeps an unresolved status tied to the original exact issuance intent', async () => {
		const f = fixture()
		f.capability.execute.mockResolvedValue({ kind: 'unknown' })
		f.actor.send({ type: 'OPEN', target })
		f.actor.send({ type: 'ISSUE', role: 'writerWithSettings' })
		await f.settled()
		f.actor.send({ type: 'CHECK_STATUS' })
		await f.settled()
		expect(f.capability.execute.mock.calls[1]?.[0].command).toEqual({
			kind: 'status',
			original: { kind: 'issue', target, role: 'writerWithSettings' }
		})
		expect(f.capability.execute.mock.calls[1]?.[0].operationId).toBe('operation-1')
		expect(f.view()).toMatchObject({ canCheckStatus: true, canIssue: false })
	})
	it('delegates access removal and voluntary workspace departure without inventing grants', async () => {
		const f = fixture()
		f.actor.send({ type: 'OPEN', target })
		f.actor.send({ type: 'REMOVE', subjectId: 'collaborator' })
		await f.settled()
		expect(f.capability.execute.mock.calls[0]?.[0].command).toEqual({
			kind: 'remove',
			target,
			subjectId: 'collaborator'
		})
		f.actor.send({ type: 'CLOSE' })
		f.actor.send({ type: 'LEAVE', workspaceId: 'workspace' })
		await f.settled()
		expect(f.capability.execute.mock.calls[1]?.[0].command).toEqual({
			kind: 'leave',
			workspaceId: 'workspace'
		})
		expect(f.view().message).toBe(messages.saved)
	})
})
