import { afterEach, describe, expect, it, vi } from 'vitest'
import { createActor, waitFor } from 'xstate'
import { createInvitationAuthorityMachine } from './invitation-authority.js'
import type {
	InvitationAuthorityAdmission,
	InvitationAuthorityAssessment,
	InvitationAuthorityCapability,
	InvitationAuthorityEvent,
	InvitationAuthorityEvidence,
	InvitationAuthorityObservation,
	InvitationAuthorityRecords,
	InvitationAuthorityTransactions
} from '../../contracts/workspace-invitation-authority.js'

type Credentials = { bearer: string }
type Transaction = { token: object }
type Write = { token: object }
type Role = 'editor' | 'reader'
type Capability = InvitationAuthorityCapability<Credentials, Transaction, Write, Role>
type Transactions = InvitationAuthorityTransactions<Transaction, Write>
type Admission = InvitationAuthorityAdmission<Transaction, Write>
type Records = InvitationAuthorityRecords<Role>
type Phase =
	| 'admitting'
	| 'acquiring'
	| 'reading'
	| 'verifyingCode'
	| 'preparing'
	| 'staging'
	| 'committing'
	| 'confirming'
	| 'rollingBack'
const phases: Phase[] = [
	'admitting',
	'acquiring',
	'reading',
	'verifyingCode',
	'preparing',
	'staging',
	'committing',
	'confirming',
	'rollingBack'
]
const interruptions = [
	{ type: 'CANCEL', outcome: 'cancelled' },
	{ type: 'SHUTDOWN', outcome: 'closed' }
] satisfies { type: InvitationAuthorityEvent['type']; outcome: 'cancelled' | 'closed' }[]
const active = new Set<{ stop: () => void }>()
afterEach(() => {
	for (const actor of active) actor.stop()
	active.clear()
})
function fixture(
	change: Partial<{ operationId: string; invitationId: string; code: string }> = {},
	purpose: 'redeem' | 'status' | 'review' = 'redeem'
) {
	const transaction = { token: {} },
		write = { token: {} }
	const credentials = { bearer: 'synthetic-private-bearer' }
	const request = {
		operationId: 'operation',
		invitationId: 'invitation',
		code: 'synthetic-private-code',
		...change
	}
	const invitation: NonNullable<Records['invitation']> = {
		id: 'invitation',
		workspaceId: 'notebook',
		codeDigest: 'synthetic-private-digest',
		role: 'editor',
		expiresAt: 2000,
		revoked: false,
		consumed: null
	}
	const records: Records = { invitation, membership: null, evidence: null, policy: undefined }
	const transactions = {
		retainDetached: vi.fn<Transactions['retainDetached']>(),
		open: vi.fn<Transactions['open']>(() => transaction),
		commit: vi.fn<Transactions['commit']>(() => ({ write })),
		confirm: vi.fn<Transactions['confirm']>(async () => {}),
		rollback: vi.fn<Transactions['rollback']>(async () => true)
	}
	const admission: Admission = { outcome: 'admitted', accountId: 'verified-reader', transactions }
	const capability = {
		...transactions,
		admit: vi.fn<Capability['admit']>(() => admission),
		read: vi.fn<Capability['read']>(() => ({ outcome: 'observed', records })),
		assess: vi.fn<Capability['assess']>((snapshot) => ({
			access: snapshot.membership ? 'accepted' : 'missing',
			authority: 'allowed'
		})),
		verifyCode: vi.fn<Capability['verifyCode']>(async () => true),
		describe: vi.fn<NonNullable<Capability['describe']>>(() => ({
			scopeId: 'library',
			subjectName: 'Shared library'
		})),
		now: vi.fn<Capability['now']>(() => 1000),
		newMembershipId: vi.fn<Capability['newMembershipId']>(async () => 'new-membership'),
		stage: vi.fn<Capability['stage']>(async () => {})
	}
	const actor = createActor(createInvitationAuthorityMachine(capability), {
		input: {
			credentials,
			request:
				purpose === 'status'
					? { kind: 'status', operationId: request.operationId, invitationId: request.invitationId }
					: purpose === 'review'
						? { ...request, kind: 'review' }
						: request
		}
	})
	active.add(actor)
	return {
		actor,
		transaction,
		write,
		credentials,
		request,
		records,
		invitation,
		transactions,
		admission,
		capability,
		observe: (patch: Partial<Records>) =>
			capability.read.mockReturnValue({ outcome: 'observed', records: { ...records, ...patch } }),
		done: () => waitFor(actor, (s) => s.status === 'done', { timeout: 1000 }),
		at: (phase: Phase) => {
			const effects = {
				admitting: capability.admit,
				acquiring: transactions.open,
				reading: capability.read,
				verifyingCode: capability.verifyCode,
				preparing: capability.newMembershipId,
				staging: capability.stage,
				committing: transactions.commit,
				confirming: transactions.confirm,
				rollingBack: transactions.rollback
			}
			return vi.waitFor(() => expect(effects[phase].mock.calls.length).toBeGreaterThan(0), {
				timeout: 1000
			})
		}
	}
}
type Fixture = ReturnType<typeof fixture>
type Snapshot = ReturnType<Fixture['actor']['getSnapshot']>
function evidence(change: Partial<InvitationAuthorityEvidence> = {}): InvitationAuthorityEvidence {
	return {
		operationId: 'operation',
		invitationId: 'invitation',
		workspaceId: 'notebook',
		accountId: 'verified-reader',
		membershipId: 'existing-membership',
		...change
	}
}
const member = { id: 'existing-membership', workspaceId: 'notebook', accountId: 'verified-reader' }
function assertCleared(f: Fixture, snapshot: Snapshot) {
	for (const value of Object.values(snapshot.context.resources)) expect(value).toBeUndefined()
	expect(Object.keys(snapshot.children)).toHaveLength(0)
	for (const secret of [f.credentials.bearer, 'synthetic-private-code', 'synthetic-private-digest'])
		expect(JSON.stringify(snapshot.context)).not.toContain(secret)
}
function assertNoWrites(f: Fixture) {
	expect(f.capability.stage).not.toHaveBeenCalled()
	expect(f.transactions.commit).not.toHaveBeenCalled()
	expect(f.transactions.confirm).not.toHaveBeenCalled()
}
function pause(f: Fixture, phase: Phase) {
	const gates = {
		admitting: () => {
			const p = Promise.withResolvers<Admission>()
			f.capability.admit.mockReturnValue(p.promise)
			return () => p.resolve(f.admission)
		},
		acquiring: () => {
			const p = Promise.withResolvers<Transaction>()
			f.transactions.open.mockReturnValue(p.promise)
			return () => p.resolve(f.transaction)
		},
		reading: () => {
			const p = Promise.withResolvers<InvitationAuthorityObservation<Role>>()
			f.capability.read.mockReturnValue(p.promise)
			return () => p.resolve({ outcome: 'observed', records: f.records })
		},
		verifyingCode: () => {
			const p = Promise.withResolvers<boolean>()
			f.capability.verifyCode.mockReturnValue(p.promise)
			return () => p.resolve(true)
		},
		preparing: () => {
			const p = Promise.withResolvers<string>()
			f.capability.newMembershipId.mockReturnValue(p.promise)
			return () => p.resolve('new-membership')
		},
		staging: () => {
			const p = Promise.withResolvers<void>()
			f.capability.stage.mockReturnValue(p.promise)
			return () => p.resolve()
		},
		committing: () => {
			const p = Promise.withResolvers<{ write: Write }>()
			f.transactions.commit.mockReturnValue(p.promise)
			return () => p.resolve({ write: f.write })
		},
		confirming: () => {
			const p = Promise.withResolvers<void>()
			f.transactions.confirm.mockReturnValue(p.promise)
			return () => p.resolve()
		},
		rollingBack: () => {
			const p = Promise.withResolvers<boolean>()
			f.capability.verifyCode.mockResolvedValue(false)
			f.transactions.rollback.mockReturnValue(p.promise)
			return () => p.resolve(true)
		}
	}
	return gates[phase]()
}

describe('invitation authority resource owner', () => {
	it('reviews verified scope without staging, consuming or committing the offer', async () => {
		const f = fixture({}, 'review')
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toEqual({
			operationId: 'operation',
			invitationId: 'invitation',
			outcome: 'reviewed',
			settlement: { kind: 'notStarted' },
			review: {
				workspaceId: 'notebook',
				scopeId: 'library',
				subjectName: 'Shared library',
				role: 'editor',
				expiresAt: 2000
			}
		})
		expect(f.transactions.rollback).toHaveBeenCalledOnce()
		expect(f.transactions.commit).not.toHaveBeenCalled()
		expect(f.capability.stage).not.toHaveBeenCalled()
		expect(f.capability.newMembershipId).not.toHaveBeenCalled()
		assertCleared(f, snapshot)
	})
	it.each(['code', 'expired', 'revoked', 'consumed', 'authority'])(
		'does not disclose review details for %s refusal',
		async (reason) => {
			const f = fixture({}, 'review')
			if (reason === 'code') f.capability.verifyCode.mockResolvedValue(false)
			if (reason === 'expired') f.observe({ invitation: { ...f.invitation, expiresAt: 1000 } })
			if (reason === 'revoked') f.observe({ invitation: { ...f.invitation, revoked: true } })
			if (reason === 'consumed')
				f.observe({
					invitation: {
						...f.invitation,
						consumed: { accountId: 'someone', operationId: 'other', membershipId: 'other-member' }
					}
				})
			if (reason === 'authority')
				f.capability.assess.mockReturnValue({ access: 'missing', authority: 'denied' })
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output?.outcome).not.toBe('reviewed')
			expect(f.capability.describe).not.toHaveBeenCalled()
			expect(f.capability.stage).not.toHaveBeenCalled()
			expect(f.transactions.commit).not.toHaveBeenCalled()
			assertCleared(f, snapshot)
		}
	)
	it('stages one verified plan in one transaction and acknowledges only authority confirmation', async () => {
		const f = fixture(),
			confirmation = Promise.withResolvers<void>()
		f.transactions.confirm.mockReturnValue(confirmation.promise)
		f.actor.start()
		await f.at('confirming')
		expect(f.actor.getSnapshot().status).toBe('active')
		expect(f.capability.admit).toHaveBeenCalledExactlyOnceWith(f.credentials)
		expect(f.capability.read).toHaveBeenCalledExactlyOnceWith(
			f.transaction,
			{ operationId: 'operation', invitationId: 'invitation' },
			'verified-reader',
			'redeem'
		)
		expect(f.capability.verifyCode).toHaveBeenCalledExactlyOnceWith(
			'synthetic-private-code',
			'synthetic-private-digest'
		)
		expect(f.capability.stage).toHaveBeenCalledExactlyOnceWith(f.transaction, {
			operationId: 'operation',
			invitationId: 'invitation',
			accountId: 'verified-reader',
			workspaceId: 'notebook',
			membershipId: 'new-membership',
			role: 'editor',
			acceptedAt: 1000,
			membership: 'create',
			policy: undefined
		})
		expect(f.transactions.open).toHaveBeenCalledOnce()
		expect(f.transactions.commit).toHaveBeenCalledExactlyOnceWith(f.transaction)
		expect(f.transactions.confirm).toHaveBeenCalledExactlyOnceWith(f.write)
		expect(f.transactions.rollback).not.toHaveBeenCalled()
		confirmation.resolve()
		const snapshot = await f.done()
		expect(snapshot.output).toEqual({
			operationId: 'operation',
			invitationId: 'invitation',
			outcome: 'completed',
			settlement: {
				kind: 'confirmed',
				decision: { outcome: 'joined', membershipId: 'new-membership' }
			}
		})
		assertCleared(f, snapshot)
	})
	it('snapshots the original body before caller mutation during admission', async () => {
		const f = fixture(),
			release = pause(f, 'admitting')
		f.actor.start()
		await f.at('admitting')
		f.request.operationId = 'changed-operation'
		f.request.invitationId = 'changed-invitation'
		f.request.code = 'changed-code'
		release()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({
			operationId: 'operation',
			invitationId: 'invitation',
			outcome: 'completed'
		})
		expect(f.capability.verifyCode).toHaveBeenCalledWith(
			'synthetic-private-code',
			'synthetic-private-digest'
		)
		expect(f.capability.stage.mock.calls[0]?.[1]).toMatchObject({
			operationId: 'operation',
			invitationId: 'invitation'
		})
		assertCleared(f, snapshot)
	})
	it.each(['operationId', 'invitationId', 'code'] satisfies (keyof Fixture['request'])[])(
		'rejects empty %s before admission',
		async (field) => {
			const f = fixture({ [field]: ' ' })
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				outcome: 'invalidRequest',
				settlement: { kind: 'notStarted' }
			})
			expect(f.capability.admit).not.toHaveBeenCalled()
			expect(f.transactions.open).not.toHaveBeenCalled()
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it.each(['unauthenticated', 'unavailable'] satisfies ('unauthenticated' | 'unavailable')[])(
		'returns admission %s without acquiring a transaction',
		async (outcome) => {
			const f = fixture()
			f.capability.admit.mockReturnValue({ outcome })
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({ outcome, settlement: { kind: 'notStarted' } })
			expect(f.transactions.open).not.toHaveBeenCalled()
			assertCleared(f, snapshot)
		}
	)
	it('sanitizes an unexpected admission rejection', async () => {
		const f = fixture()
		f.capability.admit.mockImplementation(() => {
			throw new Error(f.credentials.bearer)
		})
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({
			outcome: 'unavailable',
			settlement: { kind: 'notStarted' }
		})
		expect(f.transactions.open).not.toHaveBeenCalled()
		assertCleared(f, snapshot)
	})
	it('does not invent an acquired handle when acquisition fails', async () => {
		const f = fixture()
		f.transactions.open.mockImplementation(() => {
			throw new Error(f.request.code)
		})
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({ outcome: 'failed', settlement: { kind: 'notStarted' } })
		expect(f.transactions.rollback).not.toHaveBeenCalled()
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
	it.each(['unavailable', 'exception'])(
		'rolls back after an %s read instead of authorizing from absence',
		async (kind) => {
			const f = fixture()
			if (kind === 'unavailable') f.capability.read.mockReturnValue({ outcome: 'unavailable' })
			else
				f.capability.read.mockImplementation(() => {
					throw new Error(f.request.code)
				})
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				outcome: 'failed',
				settlement: { kind: 'notStarted' }
			})
			expect(f.capability.verifyCode).not.toHaveBeenCalled()
			expect(f.transactions.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it.each(['redeem', 'review', 'status'] satisfies ('redeem' | 'review' | 'status')[])(
		'releases a missing %s observation without issuing writes or checking a code',
		async (purpose) => {
			const f = fixture({}, purpose)
			f.capability.read.mockReturnValue({ outcome: 'missing' })
			f.actor.start()
			const snapshot = await f.done()
			if (purpose === 'status')
				expect(snapshot.output).toMatchObject({
					outcome: 'reconciled',
					status: { outcome: 'unresolved' },
					settlement: { kind: 'notStarted' }
				})
			else
				expect(snapshot.output).toMatchObject({
					outcome: 'completed',
					settlement: { kind: 'confirmed', decision: { outcome: 'invalid' } }
				})
			expect(f.capability.verifyCode).not.toHaveBeenCalled()
			expect(f.capability.assess).not.toHaveBeenCalled()
			expect(f.transactions.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it.each(['missing', 'wrongId'])(
		'denies a %s invitation without issuing membership writes',
		async (kind) => {
			const f = fixture()
			f.observe({
				invitation: kind === 'missing' ? null : { ...f.invitation, id: 'another-invite' }
			})
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				outcome: 'completed',
				settlement: { kind: 'confirmed', decision: { outcome: 'invalid' } }
			})
			expect(f.capability.verifyCode).not.toHaveBeenCalled()
			expect(f.transactions.rollback).toHaveBeenCalledOnce()
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it.each(['workspaceId', 'accountId'] satisfies ('workspaceId' | 'accountId')[])(
		'fails closed on a membership with mismatched %s',
		async (field) => {
			const f = fixture()
			f.observe({ membership: { ...member, [field]: 'different' } })
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				outcome: 'failed',
				settlement: { kind: 'notStarted' }
			})
			expect(f.capability.verifyCode).not.toHaveBeenCalled()
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it.each([
		'operationId',
		'invitationId',
		'workspaceId',
		'accountId'
	] satisfies (keyof InvitationAuthorityEvidence)[])(
		'fails closed on evidence with mismatched %s',
		async (field) => {
			const f = fixture()
			f.observe({ evidence: evidence({ [field]: 'different' }) })
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				outcome: 'failed',
				settlement: { kind: 'notStarted' }
			})
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it('checks the code before returning membership or operation evidence', async () => {
		const f = fixture()
		f.observe({ membership: member, evidence: evidence() })
		f.capability.verifyCode.mockResolvedValue(false)
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome: 'invalid' } }
		})
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
	it('contains verifier errors and rolls back before failing', async () => {
		const f = fixture()
		f.capability.verifyCode.mockRejectedValue(new Error(f.request.code))
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({ outcome: 'failed', settlement: { kind: 'notStarted' } })
		expect(f.transactions.rollback).toHaveBeenCalledOnce()
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
	it('returns an accepted operation only while its exact membership still exists', async () => {
		const f = fixture()
		f.observe({
			membership: member,
			evidence: evidence(),
			invitation: {
				...f.invitation,
				revoked: true,
				expiresAt: 0,
				consumed: {
					accountId: 'verified-reader',
					operationId: 'operation',
					membershipId: member.id
				}
			}
		})
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({
			outcome: 'completed',
			settlement: { kind: 'confirmed', decision: { outcome: 'joined', membershipId: member.id } }
		})
		expect(f.capability.newMembershipId).not.toHaveBeenCalled()
		expect(f.transactions.rollback).toHaveBeenCalledOnce()
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
	it.each(['removed', 'replaced'])(
		'does not restore access when the previous membership was %s',
		async (kind) => {
			const f = fixture()
			f.observe({
				evidence: evidence(),
				membership: kind === 'removed' ? null : { ...member, id: 'replacement' }
			})
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				settlement: { kind: 'confirmed', decision: { outcome: 'denied' } }
			})
			expect(f.capability.newMembershipId).not.toHaveBeenCalled()
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it('preserves an existing membership without regranting roles from an expired/revoked link', async () => {
		const f = fixture()
		f.observe({ membership: member, invitation: { ...f.invitation, revoked: true, expiresAt: 0 } })
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({
			settlement: {
				kind: 'confirmed',
				decision: { outcome: 'alreadyMember', membershipId: member.id }
			}
		})
		expect(f.capability.now).not.toHaveBeenCalled()
		expect(f.capability.newMembershipId).not.toHaveBeenCalled()
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
	it('adds offered scope to an existing membership without creating or replacing it', async () => {
		const f = fixture()
		f.observe({ membership: member })
		f.capability.assess.mockReturnValue({ access: 'missing', authority: 'allowed' })
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome: 'joined', membershipId: member.id } }
		})
		expect(f.capability.newMembershipId).not.toHaveBeenCalled()
		expect(f.capability.stage).toHaveBeenCalledExactlyOnceWith(f.transaction, {
			operationId: 'operation',
			invitationId: 'invitation',
			accountId: 'verified-reader',
			workspaceId: 'notebook',
			membershipId: member.id,
			role: 'editor',
			acceptedAt: 1000,
			membership: 'existing',
			policy: undefined
		})
		expect(f.transactions.commit).toHaveBeenCalledOnce()
		assertCleared(f, snapshot)
	})
	it.each(['denied', 'unavailable'] satisfies InvitationAuthorityAssessment['authority'][])(
		'refuses a new grant with %s authority even for an existing member',
		async (authority) => {
			const f = fixture()
			f.observe({ membership: member })
			f.capability.assess.mockReturnValue({ access: 'missing', authority })
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject(
				authority === 'denied'
					? {
							outcome: 'completed',
							settlement: { kind: 'confirmed', decision: { outcome: 'denied' } }
						}
					: { outcome: 'failed', settlement: { kind: 'notStarted' } }
			)
			expect(f.capability.newMembershipId).not.toHaveBeenCalled()
			expect(f.transactions.rollback).toHaveBeenCalledOnce()
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it.each(['denied', 'unavailable'] satisfies InvitationAuthorityAssessment['authority'][])(
		"preserves accepted scope independently of the inviter's %s authority",
		async (authority) => {
			const f = fixture()
			f.observe({
				membership: member,
				invitation: { ...f.invitation, revoked: true, expiresAt: 0 }
			})
			f.capability.assess.mockReturnValue({ access: 'accepted', authority })
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				settlement: {
					kind: 'confirmed',
					decision: { outcome: 'alreadyMember', membershipId: member.id }
				}
			})
			expect(f.capability.now).not.toHaveBeenCalled()
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it('does not replay old operation evidence when its scoped grant is gone but membership remains', async () => {
		const f = fixture()
		f.observe({ membership: member, evidence: evidence() })
		f.capability.assess.mockReturnValue({ access: 'missing', authority: 'allowed' })
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome: 'denied' } }
		})
		expect(f.capability.newMembershipId).not.toHaveBeenCalled()
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
	it('fails closed on policy exceptions without retaining a secret or granting access', async () => {
		const f = fixture()
		f.capability.assess.mockImplementation(() => {
			throw new Error(f.request.code)
		})
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({ outcome: 'failed', settlement: { kind: 'notStarted' } })
		expect(f.transactions.rollback).toHaveBeenCalledOnce()
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
	it('refuses an accepted-access assessment without a matching membership', async () => {
		const f = fixture()
		f.capability.assess.mockReturnValue({ access: 'accepted', authority: 'allowed' })
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({ outcome: 'failed', settlement: { kind: 'notStarted' } })
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
	it.each(interruptions)(
		'honors $type between pure assessment and further native work',
		async ({ type, outcome }) => {
			const f = fixture()
			f.capability.assess.mockImplementation(() => {
				// A host event can arrive after the synchronous policy returns, before
				// the next native effect settles. Assessment itself is not async I/O.
				queueMicrotask(() => f.actor.send({ type }))
				return { access: 'missing', authority: 'allowed' }
			})
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({ outcome, settlement: { kind: 'notStarted' } })
			expect(f.transactions.rollback).toHaveBeenCalledOnce()
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it.each(['revoked', 'expired', 'used'] satisfies ('revoked' | 'expired' | 'used')[])(
		'refuses a nonmember when the invitation is %s',
		async (outcome) => {
			const f = fixture()
			const patches = {
				revoked: { revoked: true },
				expired: { expiresAt: 1000 },
				used: {
					consumed: { accountId: 'other', operationId: 'earlier', membershipId: 'other-member' }
				}
			}
			f.observe({ invitation: { ...f.invitation, ...patches[outcome] } })
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				settlement: { kind: 'confirmed', decision: { outcome } }
			})
			expect(f.capability.newMembershipId).not.toHaveBeenCalled()
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it.each([
		{ expiresAt: 1000, outcome: 'expired' },
		{ expiresAt: 1001, outcome: 'joined' },
		{ expiresAt: null, outcome: 'joined' }
	])('uses the expiry boundary $expiresAt at the trusted clock', async ({ expiresAt, outcome }) => {
		const f = fixture()
		f.observe({ invitation: { ...f.invitation, expiresAt } })
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome } }
		})
		assertCleared(f, snapshot)
	})
	it('samples trusted time after verification rather than using the client or initial time', async () => {
		const f = fixture()
		f.capability.verifyCode.mockImplementation(async () => {
			f.capability.now.mockReturnValue(2000)
			return true
		})
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({
			settlement: { kind: 'confirmed', decision: { outcome: 'expired' } }
		})
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
	it.each([NaN, Infinity, -Infinity])('fails closed on invalid service time %s', async (value) => {
		const f = fixture()
		f.capability.now.mockReturnValue(value)
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({ outcome: 'failed', settlement: { kind: 'notStarted' } })
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
	it.each([NaN, Infinity, -Infinity])(
		'fails closed on invalid persisted expiry %s',
		async (expiresAt) => {
			const f = fixture()
			f.observe({ invitation: { ...f.invitation, expiresAt } })
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				outcome: 'failed',
				settlement: { kind: 'notStarted' }
			})
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it.each(['clock', 'prepare', 'stage'] satisfies ('clock' | 'prepare' | 'stage')[])(
		'rolls back a %s exception before acknowledging no write',
		async (leaf) => {
			const f = fixture(),
				failure = new Error(f.request.code)
			const failures = {
				clock: () =>
					f.capability.now.mockImplementation(() => {
						throw failure
					}),
				prepare: () => f.capability.newMembershipId.mockRejectedValue(failure),
				stage: () => f.capability.stage.mockRejectedValue(failure)
			}
			failures[leaf]()
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				outcome: 'failed',
				settlement: { kind: 'notStarted' }
			})
			expect(f.transactions.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
			expect(f.transactions.commit).not.toHaveBeenCalled()
			assertCleared(f, snapshot)
		}
	)
	it('rejects an empty prepared membership ID before staging', async () => {
		const f = fixture()
		f.capability.newMembershipId.mockResolvedValue(' ')
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({ outcome: 'failed', settlement: { kind: 'notStarted' } })
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
	for (const interruption of interruptions) {
		it.each(phases)(
			`${interruption.type} drains %s and preserves the actual settlement`,
			async (phase) => {
				const f = fixture(),
					release = pause(f, phase)
				f.actor.start()
				await f.at(phase)
				f.actor.send({ type: interruption.type })
				f.actor.send({ type: interruption.type })
				expect(f.actor.getSnapshot().status).toBe('active')
				release()
				const snapshot = await f.done()
				expect(snapshot.output?.outcome).toBe(interruption.outcome)
				if (phase === 'committing' || phase === 'confirming') {
					expect(snapshot.output).toMatchObject({
						settlement: { kind: 'confirmed', decision: { outcome: 'joined' } }
					})
					expect(f.transactions.rollback).not.toHaveBeenCalled()
				} else if (phase === 'rollingBack') {
					expect(snapshot.output).toMatchObject({
						settlement: { kind: 'confirmed', decision: { outcome: 'invalid' } }
					})
				} else {
					expect(snapshot.output).toMatchObject({ settlement: { kind: 'notStarted' } })
					expect(f.transactions.commit).not.toHaveBeenCalled()
					if (phase !== 'admitting')
						expect(f.transactions.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
				}
				assertCleared(f, snapshot)
			}
		)
	}
	it.each(interruptions)(
		'handles $type during a synchronous clock effect without staging',
		async ({ type, outcome }) => {
			const f = fixture()
			f.capability.now.mockImplementation(() => {
				f.actor.send({ type })
				return 1000
			})
			f.actor.start()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({ outcome, settlement: { kind: 'notStarted' } })
			expect(f.transactions.rollback).toHaveBeenCalledOnce()
			assertNoWrites(f)
			assertCleared(f, snapshot)
		}
	)
	it.each([
		['CANCEL', 'SHUTDOWN'],
		['SHUTDOWN', 'CANCEL']
	] satisfies InvitationAuthorityEvent['type'][][])(
		'shutdown wins across interruption order %j',
		async (...events) => {
			const f = fixture(),
				release = pause(f, 'staging')
			f.actor.start()
			await f.at('staging')
			for (const type of events) f.actor.send({ type })
			release()
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				outcome: 'closed',
				settlement: { kind: 'notStarted' }
			})
			expect(f.transactions.commit).not.toHaveBeenCalled()
			assertCleared(f, snapshot)
		}
	)
	it.each(['commit', 'confirm'] satisfies ('commit' | 'confirm')[])(
		'hands uncertain %s resources to the host instead of retrying or rolling back',
		async (phase) => {
			const f = fixture()
			f.transactions[phase].mockImplementation(() => {
				throw new Error(f.request.code)
			})
			f.actor.start()
			const snapshot = await f.done()
			const result = snapshot.output
			expect(result).toMatchObject({ outcome: 'failed', settlement: { kind: 'unknown' } })
			const retained = f.transactions.retainDetached.mock.calls[0]?.[0]
			if (!retained?.commit) throw new Error('Missing native custody')
			expect(await retained.acquisition).toBe(f.transaction)
			if (phase === 'confirm') expect((await retained.commit).write).toBe(f.write)
			else await expect(retained.commit).rejects.toThrow()
			expect(result).not.toHaveProperty('settlement.retained')
			expect(f.transactions.retainDetached).toHaveBeenCalledOnce()
			expect(f.transactions.commit).toHaveBeenCalledOnce()
			expect(f.transactions.rollback).not.toHaveBeenCalled()
			f.actor.send({ type: 'CANCEL' })
			expect(f.transactions.commit).toHaveBeenCalledOnce()
			assertCleared(f, snapshot)
		}
	)
	it.each(['false', 'exception'])(
		'transfers ownership after a %s rollback result',
		async (mode) => {
			const f = fixture()
			f.capability.stage.mockRejectedValue(new Error(f.request.code))
			if (mode === 'false') f.transactions.rollback.mockResolvedValue(false)
			else f.transactions.rollback.mockRejectedValue(new Error(f.credentials.bearer))
			f.actor.start()
			const snapshot = await f.done()
			const result = snapshot.output
			expect(result).toMatchObject({ outcome: 'failed', settlement: { kind: 'unknown' } })
			const retained = f.transactions.retainDetached.mock.calls[0]?.[0]
			if (!retained) throw new Error('Missing native custody')
			expect(await retained.acquisition).toBe(f.transaction)
			expect(retained.commit).toBeUndefined()
			expect(f.transactions.retainDetached).toHaveBeenCalledOnce()
			f.transactions.rollback.mockImplementation(function (this: Transactions, transaction) {
				expect(this).toBe(f.transactions)
				expect(transaction).toBe(f.transaction)
				return true
			})
			expect(await f.transactions.rollback(f.transaction)).toBe(true)
			expect(f.transactions.commit).not.toHaveBeenCalled()
			assertCleared(f, snapshot)
		}
	)
	it.each(interruptions)(
		'preserves unknown confirmation after $type',
		async ({ type, outcome }) => {
			const f = fixture(),
				confirmation = Promise.withResolvers<void>()
			f.transactions.confirm.mockReturnValue(confirmation.promise)
			f.actor.start()
			await f.at('confirming')
			f.actor.send({ type })
			confirmation.reject(new Error(f.request.code))
			const snapshot = await f.done()
			expect(snapshot.output).toMatchObject({
				outcome,
				settlement: { kind: 'unknown' }
			})
			expect(f.transactions.rollback).not.toHaveBeenCalled()
			assertCleared(f, snapshot)
		}
	)
	it('contains a pure domain-policy crash and still rolls back the acquired handle', async () => {
		const f = fixture()
		f.capability.assess.mockImplementation(() => {
			throw new Error(f.request.code)
		})
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output).toMatchObject({ outcome: 'failed', settlement: { kind: 'notStarted' } })
		expect(f.transactions.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
		assertNoWrites(f)
		assertCleared(f, snapshot)
	})
})

describe('invitation detached native custody', () => {
	it('retains late acquisition after abrupt stop without issuing a read or rollback', async () => {
		const f = fixture(),
			opening = Promise.withResolvers<Transaction>()
		f.transactions.open.mockReturnValue(opening.promise)
		f.actor.start()
		await vi.waitFor(() => expect(f.transactions.open).toHaveBeenCalledOnce())
		f.actor.stop()
		const receipt = f.transactions.retainDetached.mock.calls[0]?.[0]
		if (!receipt) throw new Error('Missing custody')
		opening.resolve(f.transaction)
		expect(await receipt.acquisition).toBe(f.transaction)
		expect(f.capability.read).not.toHaveBeenCalled()
		expect(f.transactions.rollback).not.toHaveBeenCalled()
	})
	it('retains a pending stage before any host cleanup decision', async () => {
		const f = fixture(),
			stage = Promise.withResolvers<void>()
		f.capability.stage.mockReturnValue(stage.promise)
		f.actor.start()
		await vi.waitFor(() => expect(f.capability.stage).toHaveBeenCalledOnce())
		f.actor.stop()
		const receipt = f.transactions.retainDetached.mock.calls[0]?.[0]
		if (!receipt) throw new Error('Missing custody')
		stage.resolve()
		await receipt.pending
		expect(await receipt.acquisition).toBe(f.transaction)
		expect(receipt.commit).toBeUndefined()
		expect(f.transactions.commit).not.toHaveBeenCalled()
		expect(f.transactions.rollback).not.toHaveBeenCalled()
	})
	it('hands off an uncertain commit without issuing confirmation or rollback after stop', async () => {
		const f = fixture(),
			commit = Promise.withResolvers<{ write: Write }>()
		f.transactions.commit.mockReturnValue(commit.promise)
		f.actor.start()
		await vi.waitFor(() => expect(f.transactions.commit).toHaveBeenCalledOnce())
		f.actor.stop()
		const receipt = f.transactions.retainDetached.mock.calls[0]?.[0]
		if (!receipt?.commit) throw new Error('Missing commit custody')
		commit.resolve({ write: f.write })
		expect((await receipt.commit).write).toBe(f.write)
		expect(f.transactions.confirm).not.toHaveBeenCalled()
		expect(f.transactions.rollback).not.toHaveBeenCalled()
	})
	it('transfers uncertain custody once before publishing its bounded result', async () => {
		const f = fixture()
		f.transactions.confirm.mockRejectedValue(new Error('uncertain'))
		f.actor.start()
		const snapshot = await f.done()
		expect(snapshot.output?.settlement.kind).toBe('unknown')
		expect(f.transactions.retainDetached).toHaveBeenCalledOnce()
		expect(snapshot.output).not.toHaveProperty('settlement.retained')
	})
	it('does not detach confirmed success or graceful cancellation', async () => {
		const f = fixture()
		f.actor.start()
		await f.done()
		expect(f.transactions.retainDetached).not.toHaveBeenCalled()
		const cancelled = fixture(),
			opening = Promise.withResolvers<Transaction>()
		cancelled.transactions.open.mockReturnValue(opening.promise)
		cancelled.actor.start()
		await vi.waitFor(() => expect(cancelled.transactions.open).toHaveBeenCalledOnce())
		cancelled.actor.send({ type: 'CANCEL' })
		opening.resolve(cancelled.transaction)
		await cancelled.done()
		expect(cancelled.transactions.rollback).toHaveBeenCalledOnce()
		expect(cancelled.transactions.retainDetached).not.toHaveBeenCalled()
	})
})

it('retains the actual pending native read when its host owner crashes after acquisition', async () => {
	const f = fixture(),
		errors: unknown[] = []
	const pending = Promise.withResolvers<InvitationAuthorityObservation<Role>>()
	f.capability.read.mockReturnValue(pending.promise)
	const logic = createInvitationAuthorityMachine(f.capability).provide({
		guards: {
			transacting: () => {
				throw new Error('Owner failed')
			}
		}
	})
	const actor = createActor(logic, { input: { credentials: f.credentials, request: f.request } })
	active.add(actor)
	actor.subscribe({ error: (error) => errors.push(error) })
	actor.start()
	await vi.waitFor(() => expect(f.capability.read).toHaveBeenCalledOnce())
	actor.send({ type: 'CANCEL' })
	await vi.waitFor(() => expect(errors).toHaveLength(1))
	const receipt = f.transactions.retainDetached.mock.calls[0]?.[0]
	if (!receipt) throw new Error('Missing native custody')
	pending.resolve({ outcome: 'unavailable' })
	await receipt.pending
	expect(await receipt.acquisition).toBe(f.transaction)
	expect(f.transactions.retainDetached).toHaveBeenCalledOnce()
	expect(f.transactions.rollback).not.toHaveBeenCalled()
})

describe('code-free authority status in the shared resource owner', () => {
	function statusFixture(patch: Partial<Records> = {}) {
		const f = fixture({}, 'status')
		f.observe({ invitation: null, membership: member, evidence: evidence(), ...patch })
		return f
	}
	function noMutation(f: Fixture) {
		expect(f.capability.verifyCode).not.toHaveBeenCalled()
		expect(f.capability.now).not.toHaveBeenCalled()
		expect(f.capability.newMembershipId).not.toHaveBeenCalled()
		expect(f.capability.stage).not.toHaveBeenCalled()
		expect(f.transactions.commit).not.toHaveBeenCalled()
		expect(f.transactions.confirm).not.toHaveBeenCalled()
	}
	it('returns only own exact accepted access without a code or private offer', async () => {
		const f = statusFixture()
		expect(f.actor.getSnapshot().context.resources.request).not.toHaveProperty('code')
		f.actor.start()
		const result = await f.done()
		expect(result.output).toEqual({
			operationId: 'operation',
			invitationId: 'invitation',
			outcome: 'reconciled',
			settlement: { kind: 'notStarted' },
			status: { outcome: 'accepted', workspaceId: 'notebook', membershipId: member.id }
		})
		expect(f.capability.read).toHaveBeenCalledExactlyOnceWith(
			f.transaction,
			{ operationId: 'operation', invitationId: 'invitation' },
			'verified-reader',
			'status'
		)
		expect(f.transactions.rollback).toHaveBeenCalledExactlyOnceWith(f.transaction)
		noMutation(f)
		assertCleared(f, result)
	})
	it('leaves absent evidence unresolved even with other current access', async () => {
		const f = statusFixture({ evidence: null })
		f.actor.start()
		const result = await f.done()
		expect(result.output).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'unresolved' }
		})
		expect(JSON.stringify(result.output)).not.toContain('notebook')
		expect(f.capability.assess).not.toHaveBeenCalled()
		noMutation(f)
	})
	it.each([{ membership: null }, { membership: { ...member, id: 'replacement-membership' } }])(
		'reports ended access after membership removal/replacement: %j',
		async (patch) => {
			const f = statusFixture(patch)
			f.actor.start()
			expect((await f.done()).output).toMatchObject({
				outcome: 'reconciled',
				status: { outcome: 'accessEnded' }
			})
			noMutation(f)
		}
	)
	it('reports ended access when the exact scoped grant is missing, without checking inviter authority', async () => {
		const f = statusFixture()
		f.capability.assess.mockReturnValue({ access: 'missing', authority: 'unavailable' })
		f.actor.start()
		expect((await f.done()).output).toMatchObject({
			outcome: 'reconciled',
			status: { outcome: 'accessEnded' }
		})
		noMutation(f)
	})
	it.each([
		{ accountId: 'other' },
		{ operationId: 'other' },
		{ invitationId: 'other' },
		{ workspaceId: '' },
		{ membershipId: '' }
	])('refuses miscorrelated evidence before assessment: %j', async (patch) => {
		const f = statusFixture({ evidence: evidence(patch) })
		f.actor.start()
		expect((await f.done()).output).toMatchObject({
			outcome: 'failed',
			settlement: { kind: 'notStarted' }
		})
		expect(f.capability.assess).not.toHaveBeenCalled()
		noMutation(f)
	})
	it('refuses a status projection carrying a private invitation', async () => {
		const f = statusFixture()
		f.observe({ evidence: evidence(), membership: member })
		f.actor.start()
		expect((await f.done()).output).toMatchObject({ outcome: 'failed' })
		noMutation(f)
	})
	it.each(interruptions)(
		'drains status read on $type and suppresses its projection',
		async (interruption) => {
			const f = statusFixture()
			const gate = Promise.withResolvers<InvitationAuthorityObservation<Role>>()
			f.capability.read.mockReturnValue(gate.promise)
			f.actor.start()
			await f.at('reading')
			f.actor.send({ type: interruption.type })
			expect(f.transactions.rollback).not.toHaveBeenCalled()
			gate.resolve({
				outcome: 'observed',
				records: { ...f.records, invitation: null, evidence: evidence(), membership: member }
			})
			const result = await f.done()
			expect(result.output).toEqual({
				operationId: 'operation',
				invitationId: 'invitation',
				outcome: interruption.outcome,
				settlement: { kind: 'notStarted' }
			})
			expect(f.transactions.rollback).toHaveBeenCalledOnce()
			noMutation(f)
			assertCleared(f, result)
		}
	)
	it.each(['unauthenticated', 'unavailable'] satisfies ('unauthenticated' | 'unavailable')[])(
		'requires fresh authenticated admission: %s',
		async (outcome) => {
			const f = statusFixture()
			f.capability.admit.mockReturnValue({ outcome })
			f.actor.start()
			expect((await f.done()).output).toMatchObject({ outcome, settlement: { kind: 'notStarted' } })
			expect(f.transactions.open).not.toHaveBeenCalled()
			noMutation(f)
		}
	)
	it('refuses unavailable observations without reporting ended access', async () => {
		const f = statusFixture()
		f.capability.read.mockReturnValue({ outcome: 'unavailable' })
		f.actor.start()
		expect((await f.done()).output).toMatchObject({
			outcome: 'failed',
			settlement: { kind: 'notStarted' }
		})
		expect(f.capability.assess).not.toHaveBeenCalled()
		noMutation(f)
	})
	it('sanitizes policy failure and releases the read transaction', async () => {
		const f = statusFixture()
		f.capability.assess.mockImplementation(() => {
			throw new Error('synthetic-private-error')
		})
		f.actor.start()
		const result = await f.done()
		expect(result.output).toMatchObject({ outcome: 'failed', settlement: { kind: 'notStarted' } })
		expect(JSON.stringify(result.output)).not.toContain('synthetic-private-error')
		expect(f.transactions.rollback).toHaveBeenCalledOnce()
		noMutation(f)
	})
	it.each([{ operationId: '' }, { invitationId: ' ' }])(
		'rejects an empty status identity: %j',
		async (change) => {
			const f = fixture(change, 'status')
			f.actor.start()
			expect((await f.done()).output).toMatchObject({ outcome: 'invalidRequest' })
			expect(f.capability.admit).not.toHaveBeenCalled()
			noMutation(f)
		}
	)
	it('retains unresolved cleanup instead of publishing accepted access', async () => {
		const f = statusFixture()
		f.transactions.rollback.mockResolvedValue(false)
		f.actor.start()
		const result = await f.done()
		expect(result.output).toMatchObject({
			outcome: 'failed',
			settlement: { kind: 'unknown' }
		})
		expect(result.output).not.toHaveProperty('status')
		noMutation(f)
	})
})
