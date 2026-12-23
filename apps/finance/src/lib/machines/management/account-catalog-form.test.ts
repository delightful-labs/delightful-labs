import { expect, it, vi, afterEach } from 'vitest'
import { Transaction } from 'jazz-tools'
import { createActor, waitFor, toPromise } from 'xstate'
import { createAccountCatalogFormOptions } from './account-catalog-form.js'
import { createScopedFormMachine, selectScopedFormView } from '../forms/scoped-form.js'
import { selectAccountCatalog } from '../../domain/account-availability.js'
import type { ManagementObservation } from '../../contracts/management-contract.js'

afterEach(() => vi.restoreAllMocks())

function fixture() {
	const organizationId = crypto.randomUUID(),
		identityId = crypto.randomUUID(),
		binding = {}
	const account = {
		id: crypto.randomUUID(),
		organizationId,
		name: 'Empty',
		kind: 'cash',
		currency: 'USD',
		archivedAt: null
	} satisfies ManagementObservation['accounts'][number]
	const category = {
		id: crypto.randomUUID(),
		organizationId,
		name: 'Unused',
		kind: 'expense',
		isSystem: false,
		deleted: false,
		archivedAt: null
	} satisfies ManagementObservation['categories'][number]
	const tag = {
		id: crypto.randomUUID(),
		organizationId,
		name: 'Unused tag',
		kind: 'expense',
		categoryId: category.id,
		archivedAt: null
	} satisfies ManagementObservation['tags'][number]
	const facts: ManagementObservation = {
		organizationId,
		identityId,
		binding,
		sessionReady: true,
		loading: false,
		failed: false,
		accounts: [account],
		categories: [category],
		tags: [tag],
		accountCategories: [],
		accountTags: [],
		grants: [],
		membership: {
			id: crypto.randomUUID(),
			userId: identityId,
			organizationId,
			role: 'owner',
			accountAccessMode: 'all',
			profileId: null
		}
	}
	return {
		account,
		category,
		tag,
		facts,
		selection: { accountId: account.id, categoryIds: [], tagIds: [tag.id] }
	}
}

it('adds the same tag and parent IDs to an empty account, deduplicating observed links', () => {
	const f = fixture()
	expect(selectAccountCatalog(f.facts, f.selection)).toEqual({
		organizationId: f.facts.organizationId,
		accountId: f.account.id,
		categoryIds: [f.category.id],
		tagIds: [f.tag.id]
	})
	expect(
		selectAccountCatalog(
			{
				...f.facts,
				accountCategories: [
					{
						id: crypto.randomUUID(),
						organizationId: f.account.organizationId,
						accountId: f.account.id,
						categoryId: f.category.id
					}
				],
				accountTags: [
					{
						id: crypto.randomUUID(),
						organizationId: f.account.organizationId,
						accountId: f.account.id,
						tagId: f.tag.id
					}
				]
			},
			f.selection
		)
	).toEqual({
		organizationId: f.facts.organizationId,
		accountId: f.account.id,
		categoryIds: [],
		tagIds: []
	})
})

it.each(['cancel', 'scopeChange'])(
	'drains a pending catalog read without publishing after %s',
	async (interruption) => {
		const f = fixture()
		const tx = new Transaction('mergeable', () => {
			throw new Error('Unexpected native staging')
		})
		const read = Promise.withResolvers<ManagementObservation['accounts'][number][]>()
		vi.spyOn(tx, 'all')
			.mockReturnValueOnce(read.promise)
			.mockResolvedValueOnce([...f.facts.categories])
			.mockResolvedValueOnce([...f.facts.tags])
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([])
		const insert = vi.spyOn(tx, 'insert')
		const commit = vi.spyOn(tx, 'commit')
		const rollback = vi.spyOn(tx, 'rollback').mockResolvedValue(true)
		const beginTransaction = vi.fn(() => tx)
		let facts = f.facts
		const options = createAccountCatalogFormOptions({
			binding: facts.binding ?? {},
			db: { beginTransaction },
			observe: () => facts,
			isCurrent: () => true
		})
		const actor = createActor(createScopedFormMachine(options), { input: facts }).start()
		try {
			await waitFor(actor, (snapshot) => selectScopedFormView(snapshot, options).canSubmit)
			actor.send({ type: 'SUBMIT', values: f.selection })
			await vi.waitFor(() => expect(beginTransaction).toHaveBeenCalledOnce())
			if (interruption === 'cancel') actor.send({ type: 'CANCEL' })
			else {
				facts = { ...facts, binding: {}, membership: null }
				actor.send({ type: 'OBSERVE', observation: facts })
			}
			actor.send({ type: 'SHUTDOWN' })
			expect(actor.getSnapshot().status).toBe('active')
			expect(rollback).not.toHaveBeenCalled()
			read.resolve([...f.facts.accounts])
			await toPromise(actor)
			expect(rollback).toHaveBeenCalledOnce()
			expect(insert).not.toHaveBeenCalled()
			expect(commit).not.toHaveBeenCalled()
			expect(beginTransaction).toHaveBeenCalledOnce()
		} finally {
			read.resolve([...f.facts.accounts])
			actor.stop()
		}
	}
)

it.each([
	'archivedTag',
	'archivedCategory',
	'deletedCategory',
	'foreignTag',
	'foreignCategory',
	'wrongKind',
	'archivedAccount',
	'unknownAccount',
	'member',
	'lostMembership',
	'staleIdentity'
])('refuses %s before acquiring a transaction', async (reason) => {
	const f = fixture()
	const facts: ManagementObservation = {
		...f.facts,
		identityId: reason === 'staleIdentity' ? crypto.randomUUID() : f.facts.identityId,
		accounts: [
			{
				...f.account,
				id: reason === 'unknownAccount' ? crypto.randomUUID() : f.account.id,
				archivedAt: reason === 'archivedAccount' ? new Date() : null
			}
		],
		categories: [
			{
				...f.category,
				archivedAt: reason === 'archivedCategory' ? new Date() : null,
				deleted: reason === 'deletedCategory',
				organizationId:
					reason === 'foreignCategory' ? crypto.randomUUID() : f.account.organizationId,
				kind: reason === 'wrongKind' ? 'income' : 'expense'
			}
		],
		tags: [
			{
				...f.tag,
				archivedAt: reason === 'archivedTag' ? new Date() : null,
				organizationId: reason === 'foreignTag' ? crypto.randomUUID() : f.account.organizationId
			}
		],
		membership:
			reason === 'lostMembership'
				? null
				: {
						id: crypto.randomUUID(),
						userId: f.facts.identityId ?? '',
						organizationId: f.account.organizationId,
						role: reason === 'member' ? 'member' : 'owner',
						accountAccessMode: 'all',
						profileId: null
					}
	}
	const beginTransaction = vi.fn(() => {
		throw new Error('Refused selection must not acquire native resources')
	})
	const options = createAccountCatalogFormOptions({
		binding: f.facts.binding ?? {},
		db: { beginTransaction },
		observe: () => facts,
		isCurrent: () => true
	})
	const actor = createActor(createScopedFormMachine(options), { input: facts }).start()
	try {
		await waitFor(
			actor,
			(snapshot) => selectScopedFormView(snapshot, options).readiness.kind !== 'observing'
		)
		actor.send({ type: 'SUBMIT', values: f.selection })
		await waitFor(
			actor,
			(snapshot) => selectScopedFormView(snapshot, options).activity.kind === 'idle'
		)
		expect(beginTransaction).not.toHaveBeenCalled()
		expect(selectScopedFormView(actor.getSnapshot(), options).feedback).not.toMatchObject({
			result: { outcome: 'succeeded' }
		})
	} finally {
		actor.send({ type: 'SHUTDOWN' })
		await toPromise(actor)
	}
})
