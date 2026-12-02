import { setup, types, createAsyncLogic } from 'xstate'
import {
	limitsSchema,
	preparationVersion,
	preparedBookSchema,
	classifyEpubFailure,
	type EpubLimits,
	type EpubPublication,
	type PreparedChapter,
	type PreparedBook,
	type EpubFailureCode,
	type EpubPreparationOutcome
} from './contracts.js'
import { createEpubEngine, type EpubEngine } from './engine.js'
import { prepareChapter } from './prepare.js'

export type EpubPreparationInput = { file: Blob; limits?: Partial<EpubLimits> }
type Context = {
	engine: EpubEngine
	limits: EpubLimits
	sourceBytes: number
	publication: EpubPublication | undefined
	chapters: PreparedChapter[]
	chapterBytes: Uint8Array | undefined
	resources: PreparedBook['resources']
	failure: EpubFailureCode | undefined
	result: EpubPreparationOutcome | undefined
}
function publication(context: Context) {
	if (!context.publication) throw new Error('Missing admitted publication')
	return context.publication
}
function currentChapter(context: Context) {
	const chapter = publication(context).chapters[context.chapters.length]
	if (!chapter) throw new Error('Missing selected chapter')
	return chapter
}
function resourceReferences(context: Context) {
	return [
		...new Map(
			context.chapters.flatMap((chapter) => chapter.resources).map((entry) => [entry.path, entry])
		).values()
	]
}
function currentResource(context: Context) {
	const resource = resourceReferences(context)[context.resources.length]
	if (!resource) throw new Error('Missing selected resource')
	return resource
}

const actors = {
	acquire: createAsyncLogic<void, { engine: EpubEngine }>({
		run: ({ input, signal }) => input.engine.acquire(signal)
	}),
	inspect: createAsyncLogic<EpubPublication, { engine: EpubEngine }>({
		run: ({ input, signal }) => input.engine.inspect(signal)
	}),
	readChapter: createAsyncLogic<Uint8Array, { engine: EpubEngine; path: string }>({
		run: ({ input, signal }) => input.engine.readChapter(input.path, signal)
	}),
	prepare: createAsyncLogic<
		PreparedChapter,
		{
			bytes: Uint8Array
			chapter: EpubPublication['chapters'][number]
			publication: EpubPublication
			limits: EpubLimits
		}
	>({
		run: ({ input }) => prepareChapter(input.bytes, input.chapter, input.publication, input.limits)
	}),
	readResource: createAsyncLogic<Uint8Array<ArrayBuffer>, { engine: EpubEngine; path: string }>({
		run: ({ input, signal }) => input.engine.readResource(input.path, signal)
	}),
	release: createAsyncLogic<void, { engine: EpubEngine }>({
		run: ({ input }) => input.engine.release()
	})
}

/** One ephemeral preparation owner. Native storage and Worker hosting stay outside. */
export const epubPreparationMachine = setup({
	schemas: {
		context: types<Context>(),
		input: types<EpubPreparationInput>(),
		output: types<EpubPreparationOutcome>(),
		events: { CANCEL: types<{}>(), FAIL: types<{ code: EpubFailureCode }>() }
	},
	actors,
	delays: { processingDeadline: ({ context }) => context.limits.processingMs }
}).createMachine({
	id: 'epub-preparation',
	initial: 'active',
	context: ({ input }) => {
		const limits = limitsSchema.parse(input.limits ?? {})
		return {
			engine: createEpubEngine(input.file, limits),
			limits,
			sourceBytes: input.file.size,
			publication: undefined,
			chapters: [],
			chapterBytes: undefined,
			resources: [],
			failure: undefined,
			result: undefined
		}
	},
	output: ({ context }) => {
		if (!context.result) throw new Error('Missing EPUB preparation outcome')
		return context.result
	},
	states: {
		active: {
			initial: 'acquiring',
			after: {
				processingDeadline: () => ({
					target: '#epub-preparation.releasing',
					context: { failure: 'timedOut' }
				})
			},
			on: {
				CANCEL: () => ({ target: '#epub-preparation.releasing', context: { failure: 'canceled' } }),
				FAIL: ({ event }) => ({
					target: '#epub-preparation.releasing',
					context: { failure: event.code }
				})
			},
			states: {
				acquiring: {
					invoke: {
						src: 'acquire',
						input: ({ context }) => ({ engine: context.engine }),
						onDone: { target: 'opening' },
						onError: ({ event }) => ({
							target: '#epub-preparation.releasing',
							context: { failure: classifyEpubFailure(event.error) }
						})
					}
				},
				opening: {
					invoke: {
						src: 'inspect',
						input: ({ context }) => ({ engine: context.engine }),
						onDone: ({ event }) => ({
							target: 'nextChapter',
							context: { publication: event.output }
						}),
						onError: ({ event }) => ({
							target: '#epub-preparation.releasing',
							context: { failure: classifyEpubFailure(event.error) }
						})
					}
				},
				nextChapter: {
					type: 'choice',
					choice: ({ context }) =>
						context.chapters.length < publication(context).chapters.length
							? { target: 'readingChapter' }
							: { target: 'nextResource' }
				},
				readingChapter: {
					invoke: {
						src: 'readChapter',
						input: ({ context }) => ({
							engine: context.engine,
							path: currentChapter(context).path
						}),
						onDone: ({ event }) => ({
							target: 'preparingChapter',
							context: { chapterBytes: event.output }
						}),
						onError: ({ event }) => ({
							target: '#epub-preparation.releasing',
							context: { failure: classifyEpubFailure(event.error) }
						})
					}
				},
				preparingChapter: {
					invoke: {
						src: 'prepare',
						input: ({ context }) => {
							if (!context.chapterBytes) throw new Error('Missing selected chapter bytes')
							return {
								bytes: context.chapterBytes,
								chapter: currentChapter(context),
								publication: publication(context),
								limits: context.limits
							}
						},
						onDone: ({ context, event }) => ({
							target: 'nextChapter',
							context: { chapters: [...context.chapters, event.output], chapterBytes: undefined }
						}),
						onError: ({ event }) => ({
							target: '#epub-preparation.releasing',
							context: { failure: classifyEpubFailure(event.error) }
						})
					}
				},
				nextResource: {
					type: 'choice',
					choice: ({ context }) =>
						context.resources.length < resourceReferences(context).length
							? { target: 'readingResource' }
							: { target: '#epub-preparation.releasing' }
				},
				readingResource: {
					invoke: {
						src: 'readResource',
						input: ({ context }) => ({
							engine: context.engine,
							path: currentResource(context).path
						}),
						onDone: ({ context, event }) => ({
							target: 'nextResource',
							context: {
								resources: [
									...context.resources,
									{ ...currentResource(context), bytes: event.output }
								]
							}
						}),
						onError: ({ event }) => ({
							target: '#epub-preparation.releasing',
							context: { failure: classifyEpubFailure(event.error) }
						})
					}
				}
			}
		},
		releasing: {
			on: {
				CANCEL: () => ({ context: { failure: 'canceled' } }),
				FAIL: ({ context, event }) => ({ context: { failure: context.failure ?? event.code } })
			},
			invoke: {
				src: 'release',
				input: ({ context }) => ({ engine: context.engine }),
				onDone: ({ context }) => ({
					target: 'done',
					context: {
						chapterBytes: undefined,
						result: context.failure
							? { kind: 'failed', code: context.failure }
							: {
									kind: 'prepared',
									book: preparedBookSchema.parse({
										publication: publication(context),
										chapters: context.chapters,
										resources: context.resources,
										sourceBytes: context.sourceBytes,
										preparationVersion
									})
								}
					}
				}),
				onError: () => ({
					target: 'done',
					context: { chapterBytes: undefined, result: { kind: 'failed', code: 'releaseFailed' } }
				})
			}
		},
		done: { type: 'final' }
	}
})
