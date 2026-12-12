import { expect, it, vi, afterEach } from 'vitest'
import { Transaction } from 'jazz-tools'
import { createActor, toPromise } from 'xstate'
import { createTagManagementPersistence } from './tag-persistence.js'
import type { InputFrom } from 'xstate'
import { app } from '../../queries.js'

afterEach(() => vi.restoreAllMocks())
function fixture() {
	const tx = new Transaction('mergeable', () => {
		throw new Error('No native runtime in this unit fixture')
	})
	const tag = {
		id: crypto.randomUUID(),
		organizationId: crypto.randomUUID(),
		name: 'Garden',
		kind: 'expense',
		categoryId: crypto.randomUUID(),
		archivedAt: null,
		transactionTags: [{ id: crypto.randomUUID() }]
	}
	const all = vi.spyOn(tx, 'all').mockResolvedValue([tag])
	const update = vi.spyOn(tx, 'update').mockImplementation(() => {})
	const remove = vi.spyOn(tx, 'delete').mockImplementation(() => {})
	const wait = vi.fn(async () => {})
	const commit = vi.spyOn(tx, 'commit').mockImplementation(vi.fn().mockReturnValue({ wait }))
	const rollback = vi.spyOn(tx, 'rollback').mockResolvedValue(true)
	const machine = createTagManagementPersistence({ beginTransaction: () => tx }, () => true)
	const scope = { identityId: crypto.randomUUID(), organizationId: tag.organizationId, binding: {} }
	function input(
		action: 'rename' | 'archive' | 'restore' | 'delete',
		name?: string
	): InputFrom<typeof machine> {
		return {
			request: {
				id: 1,
				scope,
				scopeRevision: 1,
				values: {
					organizationId: tag.organizationId,
					tagId: tag.id,
					action,
					...(name !== undefined ? { name } : {})
				}
			},
			observation: {
				revision: 1,
				facts: {
					...scope,
					sessionReady: true,
					membership: {
						id: crypto.randomUUID(),
						organizationId: tag.organizationId,
						userId: scope.identityId,
						role: 'owner',
						accountAccessMode: 'all',
						profileId: null
					},
					loading: false,
					failed: false,
					categories: [],
					tags: []
				}
			}
		}
	}
	return { tag, all, update, remove, wait, commit, rollback, machine, input }
}
it('renames only the tag name and waits for local persistence', async () => {
	const f = fixture()
	const result = await toPromise(
		createActor(f.machine, { input: f.input('rename', ' Renamed ') }).start()
	)
	expect(result).toMatchObject({
		outcome: 'succeeded',
		value: { name: 'Renamed', message: 'status.saved_subject_name' },
		settlement: 'locallyPersisted'
	})
	expect(f.update).toHaveBeenCalledExactlyOnceWith(app.tags, f.tag.id, { name: 'Renamed' })
	expect(f.remove).not.toHaveBeenCalled()
	expect(f.wait).toHaveBeenCalledWith({ tier: 'local' })
})
it('deletes assignments and the tag together without deleting transactions', async () => {
	const f = fixture()
	expect(
		await toPromise(createActor(f.machine, { input: f.input('delete') }).start())
	).toMatchObject({ outcome: 'succeeded' })
	expect(f.remove.mock.calls).toEqual([
		[app.transactionTags, f.tag.transactionTags[0]?.id],
		[app.tags, f.tag.id]
	])
	expect(f.commit).toHaveBeenCalledOnce()
})
it('rolls back a collision found after the form assessment', async () => {
	const f = fixture()
	f.all.mockResolvedValue([f.tag, { ...f.tag, id: crypto.randomUUID(), name: 'Straße' }])
	expect(
		await toPromise(createActor(f.machine, { input: f.input('rename', 'STRASSE') }).start())
	).toMatchObject({ outcome: 'failed' })
	expect(f.update).not.toHaveBeenCalled()
	expect(f.commit).not.toHaveBeenCalled()
	expect(f.rollback).toHaveBeenCalledOnce()
})

it('retains an issued write through shutdown and reports its actual settlement', async () => {
	const f = fixture()
	const settled = Promise.withResolvers<void>()
	f.wait.mockImplementation(() => settled.promise)
	const actor = createActor(f.machine, { input: f.input('archive') }).start()
	const finished = toPromise(actor)
	await vi.waitFor(() => expect(f.wait).toHaveBeenCalledOnce())
	actor.send({ type: 'SHUTDOWN' })
	expect(f.rollback).not.toHaveBeenCalled()
	settled.resolve()
	expect(await finished).toMatchObject({ outcome: 'closed', settlement: 'locallyPersisted' })
	expect(f.commit).toHaveBeenCalledOnce()
})

it('retains settlement ownership after an observation revokes management access', async () => {
	const f = fixture()
	const settled = Promise.withResolvers<void>()
	f.wait.mockImplementation(() => settled.promise)
	const input = f.input('archive')
	const actor = createActor(f.machine, { input }).start()
	const finished = toPromise(actor)
	await vi.waitFor(() => expect(f.wait).toHaveBeenCalledOnce())
	actor.send({
		type: 'OBSERVE',
		observation: { ...input.observation, facts: { ...input.observation.facts, membership: null } }
	})
	expect(f.rollback).not.toHaveBeenCalled()
	settled.resolve()
	expect(await finished).toMatchObject({ outcome: 'scopeChanged', settlement: 'locallyPersisted' })
	expect(f.commit).toHaveBeenCalledOnce()
})
