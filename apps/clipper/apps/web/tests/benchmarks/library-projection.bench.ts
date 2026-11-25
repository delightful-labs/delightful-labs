import { expect, it, vi } from 'vitest'
import { createActor, SimulatedClock, waitFor } from 'xstate'
import { writeFile } from 'node:fs/promises'
import { createWorkerHostFixture } from '../../src/lib/runtime/worker/host-machine.test-support.js'
import {
	nativeSessionFixture,
	readyAccount
} from '../../src/lib/machines/runtime/session.test-support.js'
import { testLibraryCapability } from '../../src/lib/machines/capture/library.test-support.js'
import { createArticleCollectionMachine } from '../../src/lib/machines/capture/article-collection.js'
import { fixtureDocument, fixtureAttachment } from '../../src/lib/capture/fixtures.test-support.js'
import { projectRuntime } from '../../src/lib/runtime/worker/views.js'
import { defaultPreferences } from '../../src/lib/reader/preferences.js'
import type { CaptureDocument, LibraryArticle } from '../../src/lib/contracts/articles.js'
import type { ReaderDocumentState } from '../../src/lib/reader/schema.js'
import * as organization from '../../src/lib/capture/organization.js'
import * as excerpts from '../../src/lib/capture/excerpt.js'

const reports: object[] = []
const filter = vi.spyOn(organization, 'matchesLibraryFilter'),
	excerpt = vi.spyOn(excerpts, 'makeExcerpt')
for (const size of [100, 10000])
	for (const kind of ['live', 'collection'])
		it(`${kind} projection for ${size} documents`, async () => {
			const clock = new SimulatedClock(),
				id = crypto.randomUUID()
			let documents = Array.from({ length: size }, (_, i) =>
				fixtureDocument({
					id: crypto.randomUUID(),
					createdAt: new Date(1700000000000 - i),
					attachment: fixtureAttachment({
						id: crypto.randomUUID(),
						title: 'Article ' + i,
						text: 'Bounded excerpt fixture ' + i
					})
				})
			)
			let reading: ReaderDocumentState[] = documents.map((row) => ({
				id: row.id,
				readingProgress: 0,
				resumePosition: null
			}))
			let source: (rows: CaptureDocument[]) => void = () => {}
			let latest: LibraryArticle[] = []
			const candidate = {
				id,
				title: 'Benchmark',
				text: '',
				html: '',
				finalUrl: 'https://example.com/',
				submittedUrl: 'https://example.com/',
				provenance: '{}',
				imagesMissing: false
			}
			const cap = testLibraryCapability(candidate, {
				reader: {
					isCurrent: () => true,
					subscribe: (next) => {
						next(defaultPreferences)
						return () => {}
					},
					subscribeDocuments: (next) => {
						next(reading)
						return () => {}
					},
					spawnWrite: () => {
						throw new Error('Benchmark must not issue writes')
					}
				},
				subscribe: (next, error) => {
					const collection = createActor(
						createArticleCollectionMachine({
							isCurrent: () => true,
							articles: (publish) => {
								source = publish
								publish(documents)
								return () => {}
							}
						}),
						{
							clock,
							input: {
								next: (rows) => {
									latest = rows
									next(rows)
								},
								error
							}
						}
					).start()
					return () => {
						collection.send({ type: 'STOP' })
						collection.stop()
					}
				}
			})
			const account = readyAccount(id)
			const native = nativeSessionFixture({
				...account,
				capabilities: { ...account.capabilities, createLibrary: () => cap }
			})
			const f = createWorkerHostFixture(undefined, undefined, undefined, { account: native, clock })
			const started = performance.now()
			f.actor.start()
			await waitFor(f.actor, (s) => !!s.context.library)
			clock.increment(0)
			const library = f.actor.getSnapshot().context.library
			if (!library) throw new Error('Missing benchmark library')
			const reader = library.getSnapshot().children.readerExperience
			if (!reader) throw new Error('Missing reader owner')
			await waitFor(reader, (s) => s.matches({ active: { data: { observing: 'ready' } } }))
			clock.increment(0)
			const initial = projectRuntime(f.actor.getSnapshot())
			expect(initial.library?.rows).toHaveLength(50)
			expect(initial.library?.total).toBe(size)
			const setupMs = performance.now() - started
			let messages = 0,
				bytes = 0,
				projectionMs = 0,
				tagMapVersions = 0
			let previousTags = f.actor.getSnapshot().context.facts?.tags
			const subscription = f.actor.subscribe(() => {
				const begin = performance.now(),
					view = projectRuntime(f.actor.getSnapshot())
				projectionMs += performance.now() - begin
				messages++
				bytes += Buffer.byteLength(JSON.stringify(view))
				const tags = f.actor.getSnapshot().context.facts?.tags
				if (tags !== previousTags) {
					tagMapVersions++
					previousTags = tags
				}
			})
			// A subscription may synchronously publish its initial value.
			messages = 0
			bytes = 0
			projectionMs = 0
			tagMapVersions = 0
			filter.mockClear()
			excerpt.mockClear()
			let changedRows = 0
			const samples: number[] = []
			const steps = kind === 'live' ? 20 : 5
			try {
				for (let step = 0; step < steps; step++) {
					const target = step % 2 === 0 ? 0 : size - 1,
						value = (step + 1) / (steps + 1)
					const before = latest
					if (kind === 'collection')
						documents = documents.map((row, i) =>
							i === target ? { ...row, readingProgress: value } : row
						)
					else
						reading = reading.map((row, i) =>
							i === target ? { ...row, readingProgress: value } : row
						)
					const begin = performance.now()
					if (kind === 'collection') {
						source(documents)
						clock.increment(0)
					} else reader.send({ type: 'DOCUMENTS', rows: reading })
					samples.push(performance.now() - begin)
					changedRows += latest.filter((row, i) => row !== before[i]).length
				}
				const final = projectRuntime(f.actor.getSnapshot())
				expect(final.library?.total).toBe(size)
				expect(final.library?.rows).toHaveLength(50)
				expect(final.library?.rows[0]?.readingProgress).toBeGreaterThan(0)
				const sorted = [...samples].sort((a, b) => a - b)
				const report = {
					size,
					kind,
					steps,
					setupMs,
					updateMedianMs: sorted[Math.floor(sorted.length / 2)],
					updateMaxMs: sorted.at(-1),
					projectionMs,
					filterCalls: filter.mock.calls.length,
					excerptCalls: excerpt.mock.calls.length,
					changedRows,
					tagMapVersions,
					messages,
					jsonBytes: bytes
				}
				reports.push(report)
				console.info(JSON.stringify(report))
			} finally {
				subscription.unsubscribe()
				f.actor.stop()
				f.owner.stop()
			}
			if (process.env.CLIPPER_PROJECTION_REPORT)
				await writeFile(process.env.CLIPPER_PROJECTION_REPORT, JSON.stringify(reports, null, 2))
		})
