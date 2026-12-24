import { afterEach, expect, it, vi } from 'vitest'
import { Transaction } from 'jazz-tools'
import { createActor, toPromise, waitFor, type InputFrom } from 'xstate'
import { createAccountRenameFormOptions, createAccountRenamePersistence } from './account-rename.js'
import { canRenameAccount } from '../management/management.js'
import { createScopedFormMachine, selectScopedFormView } from '../forms/scoped-form.js'
import type { ManagementObservation } from '../../contracts/management-contract.js'
import { accountRenameSchema } from '../../validation/accounts.js'

afterEach(() => vi.restoreAllMocks())

function fixture() {
	const organizationId = crypto.randomUUID(),
		identityId = crypto.randomUUID(),
		binding = {}
	const account = {
		id: crypto.randomUUID(),
		organizationId,
		name: 'Wallet',
		kind: 'cash',
		currency: 'USD',
		archivedAt: null
	} satisfies ManagementObservation['accounts'][number]
	const membership = {
		id: crypto.randomUUID(),
		organizationId,
		userId: identityId,
		role: 'owner',
		accountAccessMode: 'all',
		profileId: null
	} satisfies NonNullable<ManagementObservation['membership']>
	let facts: ManagementObservation = {
		organizationId,
		identityId,
		binding,
		sessionReady: true,
		loading: false,
		failed: false,
		accounts: [account],
		membership,
		grants: [],
		categories: [],
		tags: [],
		accountCategories: [],
		accountTags: []
	}
	const tx = new Transaction('mergeable', () => {
		throw new Error('Unexpected native runtime')
	})
	const all = vi.spyOn(tx, 'all').mockResolvedValueOnce([account]).mockResolvedValueOnce([])
	const one = vi.spyOn(tx, 'one').mockResolvedValue(membership)
	const update = vi.spyOn(tx, 'update').mockImplementation(() => {})
	const wait = vi.fn(async () => {})
	const commit = vi.spyOn(tx, 'commit').mockImplementation(vi.fn().mockReturnValue({ wait }))
	const rollback = vi.spyOn(tx, 'rollback').mockResolvedValue(true)
	const beginTransaction = vi.fn(() => tx)
	const dependencies = {
		binding,
		observe: () => facts,
		db: { beginTransaction },
		isCurrent: () => true
	}
	const options = createAccountRenameFormOptions(dependencies)
	const persistence = createAccountRenamePersistence(dependencies)
	const input: InputFrom<typeof persistence> = {
		request: {
			id: 1,
			scopeRevision: 1,
			scope: { organizationId, identityId, binding },
			values: { organizationId, accountId: account.id, name: '  Everyday cash  ' }
		},
		observation: { revision: 1, facts }
	}
	return {
		account,
		membership,
		facts,
		options,
		persistence,
		input,
		all,
		one,
		update,
		wait,
		commit,
		rollback,
		beginTransaction,
		observe: (next: ManagementObservation) => {
			facts = next
		}
	}
}

it('validates and trims names without accepting changes to other account settings', () => {
	const f = fixture()
	expect(accountRenameSchema.parse(f.input.request.values).name).toBe('Everyday cash')
	expect(accountRenameSchema.safeParse({ ...f.input.request.values, name: '   ' }).success).toBe(
		false
	)
	expect(
		accountRenameSchema.safeParse({ ...f.input.request.values, currency: 'TZS' }).success
	).toBe(false)
})

it('updates only the name and reports success after local settlement', async () => {
	const f = fixture(),
		local = Promise.withResolvers<void>()
	f.wait.mockImplementation(() => local.promise)
	const actor = createActor(f.persistence, { input: f.input }).start()
	try {
		await vi.waitFor(() => expect(f.wait).toHaveBeenCalledWith({ tier: 'local' }))
		expect(f.update).toHaveBeenCalledWith(expect.anything(), f.account.id, {
			name: 'Everyday cash'
		})
		expect(actor.getSnapshot().status).toBe('active')
		local.resolve()
		expect(await toPromise(actor)).toEqual({
			outcome: 'succeeded',
			value: { name: 'Everyday cash' },
			settlement: 'locallyPersisted'
		})
		expect(f.commit).toHaveBeenCalledOnce()
	} finally {
		local.resolve()
		actor.stop()
	}
})

it('rechecks settings access inside the transaction before staging', async () => {
	const f = fixture()
	f.one.mockResolvedValue({ ...f.membership, role: 'member' })
	const actor = createActor(f.persistence, { input: f.input }).start()
	expect(await toPromise(actor)).toMatchObject({ outcome: 'failed', settlement: 'rejected' })
	expect(f.update).not.toHaveBeenCalled()
	expect(f.commit).not.toHaveBeenCalled()
	expect(f.rollback).toHaveBeenCalledOnce()
})

it.each(['cancel', 'scopeChange'])(
	'drains pending reads and rolls back after %s',
	async (interruption) => {
		const f = fixture(),
			read = Promise.withResolvers<ManagementObservation['accounts'][number][]>()
		f.all.mockReset().mockReturnValueOnce(read.promise).mockResolvedValueOnce([])
		const actor = createActor(f.persistence, { input: f.input }).start()
		try {
			await vi.waitFor(() => expect(f.one).toHaveBeenCalledOnce())
			if (interruption === 'cancel') actor.send({ type: 'CANCEL' })
			else
				actor.send({
					type: 'OBSERVE',
					observation: { revision: 2, facts: { ...f.facts, binding: {} } }
				})
			read.resolve([f.account])
			expect(await toPromise(actor)).toMatchObject({
				outcome: interruption === 'cancel' ? 'cancelled' : 'scopeChanged'
			})
			expect(f.update).not.toHaveBeenCalled()
			expect(f.commit).not.toHaveBeenCalled()
			expect(f.rollback).toHaveBeenCalledOnce()
		} finally {
			read.resolve([f.account])
			actor.stop()
		}
	}
)

it('retains an issued write through shutdown', async () => {
	const f = fixture(),
		local = Promise.withResolvers<void>()
	f.wait.mockImplementation(() => local.promise)
	const actor = createActor(f.persistence, { input: f.input }).start()
	try {
		await vi.waitFor(() => expect(f.wait).toHaveBeenCalledOnce())
		actor.send({ type: 'SHUTDOWN' })
		expect(actor.getSnapshot().status).toBe('active')
		expect(f.rollback).not.toHaveBeenCalled()
		local.resolve()
		expect(await toPromise(actor)).toMatchObject({
			outcome: 'closed',
			settlement: 'locallyPersisted'
		})
	} finally {
		local.resolve()
		actor.stop()
	}
})

it('retains settlement ownership when settings access is revoked after commit', async () => {
	const f = fixture(),
		local = Promise.withResolvers<void>()
	f.wait.mockImplementation(() => local.promise)
	const actor = createActor(f.persistence, { input: f.input }).start()
	try {
		await vi.waitFor(() => expect(f.wait).toHaveBeenCalledOnce())
		actor.send({
			type: 'OBSERVE',
			observation: { revision: 2, facts: { ...f.facts, membership: null } }
		})
		expect(actor.getSnapshot().status).toBe('active')
		expect(f.rollback).not.toHaveBeenCalled()
		local.resolve()
		expect(await toPromise(actor)).toMatchObject({
			outcome: 'scopeChanged',
			settlement: 'locallyPersisted'
		})
		expect(f.commit).toHaveBeenCalledOnce()
	} finally {
		local.resolve()
		actor.stop()
	}
})

it('does not acquire a transaction for a blank form submission', async () => {
	const f = fixture(),
		actor = createActor(createScopedFormMachine(f.options), { input: f.facts }).start()
	try {
		await waitFor(actor, (snapshot) => selectScopedFormView(snapshot, f.options).canSubmit)
		actor.send({ type: 'SUBMIT', values: { ...f.input.request.values, name: '   ' } })
		await waitFor(actor, (snapshot) => {
			const feedback = selectScopedFormView(snapshot, f.options).feedback
			return feedback.kind === 'result' && feedback.result.outcome === 'invalid'
		})
		expect(f.beginTransaction).not.toHaveBeenCalled()
	} finally {
		actor.send({ type: 'SHUTDOWN' })
		await toPromise(actor)
	}
})

it('requires the settings bundle rather than ordinary transaction write access', () => {
	const f = fixture()
	const member: ManagementObservation = {
		...f.facts,
		membership: { ...f.membership, role: 'member' },
		grants: [{ accountId: f.account.id, access: 'write', membershipId: f.membership.id }]
	}
	expect(canRenameAccount(member, f.account.id)).toBe(false)
	expect(
		canRenameAccount(
			{
				...member,
				grants: member.grants.map((grant) => ({
					...grant,
					sharingBundle: 'collaboratorWithSettings'
				}))
			},
			f.account.id
		)
	).toBe(true)
	expect(
		canRenameAccount(
			{ ...f.facts, accounts: [{ ...f.account, archivedAt: new Date() }] },
			f.account.id
		)
	).toBe(false)
	expect(canRenameAccount({ ...f.facts, identityId: crypto.randomUUID() }, f.account.id)).toBe(
		false
	)
})
