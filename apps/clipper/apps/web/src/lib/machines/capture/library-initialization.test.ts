import { expect, it, vi } from 'vitest'
import { createActor, toPromise, waitFor } from 'xstate'
import { createWorkspaceCreationTransaction } from 'delightful-local-first/workspace/creation/workflow'
import { libraryMachine } from './library.js'
import { testLibraryCapability } from './library.test-support.js'
import type { SyncReceipt } from '../../contracts/storage.js'

const id = crypto.randomUUID()
const article = {
	id,
	title: 'Saved',
	text: '',
	html: '',
	finalUrl: 'https://example.com',
	submittedUrl: 'https://example.com',
	provenance: '{}',
	imagesMissing: false
}
function fixture(
	options: {
		read?: () => Promise<void>
		local?: () => Promise<void>
		global?: () => Promise<void>
		current?: () => boolean
	} = {}
) {
	const current = options.current ?? (() => true)
	const transaction = createWorkspaceCreationTransaction<
		{ libraryId: string },
		object,
		null,
		SyncReceipt,
		object
	>({
		retainDetached: vi.fn(),
		open: () => ({}),
		readLocal: async () => {
			await options.read?.()
			return null
		},
		assess: () => ({ outcome: 'eligible' }),
		stage: () => ({ global: options.global ?? (async () => {}) }),
		commit: () => ({}),
		persistLocal: options.local ?? (async () => {}),
		rollback: () => true
	})
	const subscribe = vi.fn(() => () => {}),
		organize = vi.fn(() => {
			throw new Error('Early command admitted')
		})
	const actor = createActor(libraryMachine, {
		input: testLibraryCapability(article, {
			isCurrent: current,
			subscribe,
			spawnOrganization: organize,
			spawnOrganizationInitialization: (spawn, operationId) =>
				spawn(transaction, {
					input: {
						attempt: {
							operationId,
							workspaceId: operationId,
							membershipId: operationId,
							draft: { libraryId: id }
						}
					}
				})
		})
	}).start()
	return { actor, subscribe, organize }
}
it.each(['read', 'local'])(
	'drains initialization through shutdown during %s without opening the collection or admitting commands',
	async (boundary) => {
		const entered = Promise.withResolvers<void>(),
			release = Promise.withResolvers<void>()
		const hold = async () => {
			entered.resolve()
			await release.promise
		}
		const f = fixture(boundary === 'read' ? { read: hold } : { local: hold })
		try {
			await entered.promise
			f.actor.send({
				type: 'ROWS',
				rows: [
					{
						id,
						title: 'Saved',
						readingProgress: 0,
						url: null,
						readable: false,
						createdAt: '',
						failure: null
					}
				]
			})
			f.actor.send({ type: 'ORGANIZE', request: { id, field: 'favorite', value: true } })
			f.actor.send({ type: 'SHUTDOWN' })
			f.actor.send({ type: 'SHUTDOWN' })
			expect(f.actor.getSnapshot().status).toBe('active')
			expect(f.subscribe).not.toHaveBeenCalled()
			expect(f.organize).not.toHaveBeenCalled()
			release.resolve()
			expect(await toPromise(f.actor)).toEqual({ outcome: 'released' })
			expect(f.subscribe).not.toHaveBeenCalled()
		} finally {
			release.resolve()
			f.actor.stop()
		}
	}
)
it('opens the collection after local import without waiting for global acceptance and reports later rejection', async () => {
	const authority = Promise.withResolvers<void>()
	const f = fixture({ global: () => authority.promise })
	try {
		await waitFor(f.actor, (snapshot) =>
			snapshot.matches({ running: { collectionLifecycle: 'active' } })
		)
		expect(f.subscribe).toHaveBeenCalledOnce()
		expect(Object.values(f.actor.getSnapshot().context.sync)).toContain('pending')
		authority.reject(new Error('Import denied'))
		await waitFor(f.actor, (snapshot) => snapshot.context.listFailed)
		expect(Object.values(f.actor.getSnapshot().context.sync)).toContain('rejected')
		f.actor.send({ type: 'SHUTDOWN' })
		expect(await toPromise(f.actor)).toEqual({ outcome: 'released' })
	} finally {
		authority.resolve()
		f.actor.stop()
	}
})
it('reports import failure and drains shutdown without subscribing or replaying', async () => {
	const f = fixture({
		read: async () => {
			throw new Error('Import read failed')
		}
	})
	try {
		await waitFor(f.actor, (snapshot) =>
			snapshot.matches({ running: { collectionLifecycle: 'failed' } })
		)
		expect(f.actor.getSnapshot().context.listFailed).toBe(true)
		expect(f.subscribe).not.toHaveBeenCalled()
		f.actor.send({ type: 'SHUTDOWN' })
		expect(await toPromise(f.actor)).toEqual({ outcome: 'released' })
	} finally {
		f.actor.stop()
	}
})

it('rejects a late import completion after account scope expires', async () => {
	const entered = Promise.withResolvers<void>(),
		release = Promise.withResolvers<void>()
	let current = true
	const f = fixture({
		current: () => current,
		local: async () => {
			entered.resolve()
			await release.promise
		}
	})
	try {
		await entered.promise
		current = false
		release.resolve()
		await waitFor(f.actor, (snapshot) =>
			snapshot.matches({ running: { collectionLifecycle: 'failed' } })
		)
		expect(f.subscribe).not.toHaveBeenCalled()
		f.actor.send({ type: 'SHUTDOWN' })
		expect(await toPromise(f.actor)).toEqual({ outcome: 'released' })
	} finally {
		release.resolve()
		f.actor.stop()
	}
})
