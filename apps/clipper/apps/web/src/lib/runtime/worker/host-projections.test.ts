import { expect, it } from 'vitest'
import { SimulatedClock, waitFor } from 'xstate'
import { createWorkerHostFixture } from './host-machine.test-support.js'
import { nativeSessionFixture, readyAccount } from '../../machines/runtime/session.test-support.js'
import { testLibraryCapability } from '../../machines/capture/library.test-support.js'
import { selectLibraryView, selectLibraryBindingData } from '../../machines/capture/library.js'
import { defaultPreferences } from '../../reader/preferences.js'
import { projectRuntime } from './views.js'
import type { LibraryArticle } from '../../contracts/articles.js'

it('bounds render rows while preserving totals, pagination, progress and immutable old views across independent observations', async () => {
	const clock = new SimulatedClock()
	let current = true
	const id = crypto.randomUUID()
	const cap = testLibraryCapability(
		{
			id,
			title: 'Fixture',
			text: '',
			html: '',
			submittedUrl: 'https://example.com/',
			finalUrl: 'https://example.com/',
			provenance: '{}',
			imagesMissing: false
		},
		{
			isCurrent: () => current,
			reader: {
				isCurrent: () => current,
				subscribe: (next) => {
					next(defaultPreferences)
					return () => {}
				},
				subscribeDocuments: (next) => {
					next([])
					return () => {}
				},
				spawnWrite: () => {
					throw new Error('Unexpected projection write')
				}
			}
		}
	)
	const account = readyAccount(id)
	const native = nativeSessionFixture({
		...account,
		capabilities: { ...account.capabilities, createLibrary: () => cap }
	})
	const f = createWorkerHostFixture(undefined, undefined, undefined, { account: native, clock })
	try {
		f.actor.start()
		await waitFor(f.actor, (s) => !!s.context.library)
		const library = f.actor.getSnapshot().context.library
		if (!library) throw new Error('Missing library')
		const reader = library.getSnapshot().children.readerExperience
		if (!reader) throw new Error('Missing reader')
		await waitFor(reader, (s) => s.matches({ active: { data: { observing: 'ready' } } }))
		const rows: LibraryArticle[] = Array.from({ length: 70 }, (_, i) => ({
			id: crypto.randomUUID(),
			title: 'Article ' + i,
			url: 'https://example.com/' + i,
			createdAt: '2026-01-01',
			readingProgress: 0,
			failure: null,
			status: 'inbox',
			favorite: false,
			readable: true,
			tags: []
		}))
		const firstRow = rows[0],
			lastRow = rows.at(-1)
		if (!firstRow || !lastRow) throw new Error('Missing fixture rows')
		library.send({ type: 'ROWS', rows })
		const initial = projectRuntime(f.actor.getSnapshot())
		const facts = selectLibraryBindingData(library.getSnapshot())
		expect(initial.library?.rows).toHaveLength(50)
		expect(initial.library?.total).toBe(70)
		expect(initial.library?.hasMore).toBe(true)
		expect(Object.keys(initial.library?.view.readable ?? {})).toHaveLength(50)
		expect(selectLibraryView(library.getSnapshot()).rows).toHaveLength(70)
		expect(selectLibraryView(library.getSnapshot(), true, 0).emptyMessage).toBeUndefined()
		reader.send({
			type: 'DOCUMENTS',
			rows: [{ id: firstRow.id, readingProgress: 0.4, resumePosition: null }]
		})
		const live = projectRuntime(f.actor.getSnapshot())
		expect(live.library?.rows[0]?.readingProgress).toBe(0.4)
		expect(initial.library?.rows[0]?.readingProgress).toBe(0)
		library.send({
			type: 'ROWS',
			rows: rows.map((row) => (row.id === firstRow.id ? { ...row, readingProgress: 0.8 } : row))
		})
		expect(projectRuntime(f.actor.getSnapshot()).library?.rows[0]?.readingProgress).toBe(0.8)
		reader.send({
			type: 'DOCUMENTS',
			rows: [{ id: firstRow.id, readingProgress: 0.6, resumePosition: null }]
		})
		expect(projectRuntime(f.actor.getSnapshot()).library?.rows[0]?.readingProgress).toBe(0.8)
		expect(live.library?.rows[0]?.readingProgress).toBe(0.4)
		expect(selectLibraryBindingData(library.getSnapshot()).tags).toBe(facts.tags)
		f.actor.send({ type: 'MORE', scope: f.actor.getSnapshot().context.scope })
		const expanded = projectRuntime(f.actor.getSnapshot())
		expect(expanded.library?.rows).toHaveLength(70)
		expect(expanded.library?.hasMore).toBe(false)
		expect(expanded.library?.rows.at(-1)?.id).toBe(lastRow.id)
		library.send({
			type: 'ROWS',
			rows: [
				{ ...lastRow, readable: false, tags: [{ key: 'work', name: 'Work' }] },
				...rows.slice(0, -1)
			]
		})
		const reordered = projectRuntime(f.actor.getSnapshot())
		expect(reordered.library?.rows[0]).toMatchObject({
			id: lastRow.id,
			readable: false,
			tags: [{ name: 'Work' }]
		})
		expect(reordered.library?.view.readable[lastRow.id]).toBe(false)
		expect(facts.tags[lastRow.id]).toEqual([])
		expect(expanded.library?.rows.at(-1)?.readable).toBe(true)
		current = false
		const expired = projectRuntime(f.actor.getSnapshot())
		expect(expired.library?.rows).toEqual([])
		expect(expired.library?.total).toBe(0)
		expect(expired.library?.reader).toBeUndefined()
		expect(selectLibraryBindingData(library.getSnapshot())).toEqual({
			active: false,
			documentId: undefined,
			tags: {}
		})
		f.actor.send({ type: 'SHUTDOWN' })
		await waitFor(f.actor, (s) => s.status === 'done')
		expect(library.getSnapshot().context.rowIndex.metadata).toEqual([])
	} finally {
		f.actor.stop()
		f.owner.stop()
	}
})
